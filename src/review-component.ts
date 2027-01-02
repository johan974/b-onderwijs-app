import { Component, computed, DestroyRef, effect, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Content, Study } from './inhoud';
import { citationPattern, emptyBlock, github, issueLink, paragraphPattern, ReviewIssue, validMarkup, verseHref } from './review';
import { api, Draft, pendingFor, publish } from './publication';

const prefix = 'onderwijs:' + location.pathname + ':review:';

function loadDrafts() {
  const drafts: Draft[] = [];
  try {
    for (let i=0; i<localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key?.startsWith(prefix)) continue;
      let item;
      try {
        item = JSON.parse(localStorage.getItem(key) ?? 'null');
      } catch {
        continue;
      }
      if (item && ['title','path','date','revision','old','replacement'].every(k => typeof item[k] === 'string')
        && Number.isInteger(item.line) && item.old.match(paragraphPattern)?.[0] === item.old
        && validMarkup(item.old,item.replacement,item.html === true)
        && key === draftKey(item)) drafts.push(item);
    }
  } catch {
    // Saving reports denied storage to the reader without closing the editor.
  }
  return drafts.sort((a,b) => b.date.localeCompare(a.date));
}

function draftKey(item: ReviewIssue) {
  return prefix + item.path + ':' + item.line + ':' + item.old;
}

function paragraph(html: string) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const block = template.content.firstElementChild!;
  for (const br of block.querySelectorAll('br')) br.replaceWith('\n');
  return block;
}

// Only generate internal links. All other user input stays plain text.
function edit(html: string, value: string) {
  const block = paragraph(html);
  const wrapper = block.children.length === 1 && block.firstElementChild?.matches('strong,em')
    && block.childNodes.length === 1 ? block.firstElementChild : block;
  const links = new Map(Array.from(wrapper.querySelectorAll('a'),a => [a.textContent,a.getAttribute('href')!]));
  const nodes: Node[] = [];
  function append(text: string) {
    let offset = 0;
    // Keep abbreviated labels such as "1 Kor 14:29" when the surrounding prose changes.
    const matches = Array.from(text.matchAll(citationPattern),m => ({index:m.index,label:m[0]}));
    for (const label of links.keys()) {
      if (!label || label.match(citationPattern)?.[0] === label) continue;
      for (let index = text.indexOf(label); index >= 0; index = text.indexOf(label,index+label.length)) {
        if (!/[\d:-]/.test(text.charAt(index+label.length))
            && !matches.some(m => m.index < index+label.length && m.index+m.label.length > index)) {
          matches.push({index,label});
        }
      }
    }
    for (const {index,label} of matches.sort((a,b)=>a.index-b.index)) {
      const link = document.createElement('a');
      link.setAttribute('href',links.get(label) ?? verseHref(label));
      link.textContent = label;
      nodes.push(document.createTextNode(text.slice(offset,index)),link);
      offset = index + label.length;
    }
    nodes.push(document.createTextNode(text.slice(offset)));
  }
  let rest = value;
  for (const child of Array.from(wrapper.children)) {
    if (child.matches('a')) continue;
    const label = child.textContent ?? '';
    const index = rest.indexOf(label);
    if (!label || index < 0) return '';
    append(rest.slice(0,index));
    nodes.push(child);
    rest = rest.slice(index+label.length);
  }
  append(rest);
  wrapper.replaceChildren(...nodes);
  return block.outerHTML.replaceAll('\n','<br>');
}

@Component({
  selector:'app-review',
  templateUrl:'./review.html'
})
export class Review {
  static readonly editorSite = location.hostname.endsWith('.workers.dev') && location.pathname === '/';
  private readonly content = inject(Content);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  readonly github = github;
  readonly online = input.required<boolean>();
  readonly drafts = signal(loadDrafts());
  readonly current = signal<Draft | null>(null);
  readonly listItem = computed(() => this.current()?.old.startsWith('<li>'));
  readonly value = signal('');
  readonly error = signal('');
  readonly removing = signal<Draft | null>(null);
  readonly editorSite = Review.editorSite;
  readonly editor = signal('');
  readonly reviewer = signal(false);
  readonly sending = signal<Draft | null>(null);
  readonly status = signal('');
  readonly issueLink = issueLink;
  readonly text = (html:string) => html ? paragraph(html).textContent ?? '' : '';
  readonly deleting = computed(() => {
    const item = this.current();
    return !!item && (item.html ? emptyBlock(this.value(),item.old) : !this.value().trim());
  });
  readonly original = computed(() => {
    const item = this.current();
    return item?.html ? item.old : this.text(item?.old || '<p></p>');
  });
  private readonly destroy = inject(DestroyRef);
  private syncing = false;
  private requested = false;
  private signingOut = false;
  private sessionVersion = 0;

  constructor() {
    if (!this.editorSite) return;
    try {
      this.editor.set(sessionStorage.getItem('editor') ?? '');
    } catch {
      // Offline sign-in hints are optional. The server checks every request.
    }
    if (new URLSearchParams(location.search).has('login')) {
      this.status.set('Aanmelden mislukt. Controleer of je GitHub-account toegang heeft.');
      history.replaceState(null,'','/'+location.hash);
      queueMicrotask(() => {
        if (!this.destroy.destroyed) this.openList();
      });
    }
    effect(() => {
      if (this.online()) void this.sync();
    });
  }

  private setEditor(id:string,reviewer=false) {
    this.editor.set(id);
    this.reviewer.set(Boolean(id) && reviewer);
    try {
      if (id) sessionStorage.setItem('editor',id);
      else sessionStorage.removeItem('editor');
    } catch {
      // Session cookies are managed by the server.
    }
  }

  async logout() {
    this.sessionVersion++;
    this.signingOut = true;
    this.setEditor('');
    try {
      const response = await api('logout');
      if (response.ok || response.status === 401) {
        this.status.set('Afgemeld.');
        return;
      }
    } catch {
      // The session may still exist on the server.
    } finally {
      this.signingOut = false;
    }
    this.status.set('Afmelden niet bevestigd. Probeer het opnieuw zodra je online bent.');
  }

  login(redactie = false) {
    location.assign(redactie ? '/api/login?redactie' : '/api/login');
  }

  async checkSession() {
    if (this.signingOut) return;
    const version = this.sessionVersion;
    const response = await api('session');
    if (this.destroy.destroyed || version !== this.sessionVersion) return;
    if (response.status === 401) {
      this.setEditor('');
      if (this.drafts().some(d=>d.requestId && !d.number)) {
        this.status.set('Meld je opnieuw aan om de wachtende voorstellen te versturen.');
      }
      return;
    }
    if (!response.ok) throw Error();
    const {id,reviewer} = await response.json();
    if (this.destroy.destroyed || version !== this.sessionVersion) return;
    if (typeof id !== 'string' || !/^[1-9]\d+$/.test(id)) throw Error();
    this.setEditor(id,reviewer === true);
    return id;
  }

  async sync() {
    this.requested = true;
    if (this.syncing || this.signingOut) return;
    this.syncing = true;
    try {
      while (this.requested && this.online() && !this.destroy.destroyed) {
        this.requested = false;
        const id = await this.checkSession();
        if (!id) return;
        for (const draft of this.drafts()) {
          if (this.destroy.destroyed || !this.online() || this.editor() !== id) return;
          if (!pendingFor(draft,id) || !this.drafts().includes(draft)) continue;
          const key = draftKey(draft);
          if (localStorage.getItem(key) !== JSON.stringify(draft)) continue;
          this.sending.set(draft);
          const outcome = await publish(draft);
          this.sending.set(null);
          if (this.destroy.destroyed) return;
          if (outcome === 'login') {
            this.setEditor('');
            this.status.set('Meld je opnieuw aan om je voorstellen te versturen.');
            return;
          }
          if (outcome === 'invalid') {
            this.status.set('Controleer de brontekst en opmaak van '+draft.title+' en bewerk je voorstel.');
            continue;
          }
          if (outcome === 'unknown' || outcome === 'blocked') {
            this.status.set(outcome === 'blocked' ? 'GitHub weigert het voorstel. Controleer je toegang.'
              : 'Verzending onzeker. Controleer GitHub voordat je het voorstel wijzigt.');
            if (outcome === 'blocked') return;
            continue;
          }
          if (localStorage.getItem(key) === JSON.stringify(draft)) {
            const sent = {...draft,number:outcome};
            localStorage.setItem(key,JSON.stringify(sent));
            this.drafts.update(items=>items.map(d=>d===draft ? sent : d));
          }
          this.status.set('Openbaar GitHub-issue #'+outcome+' aangemaakt.');
        }
      }
    } catch {
      this.status.set('Verbinding mislukt. Je voorstellen staan nog op dit apparaat.');
    } finally {
      this.syncing = false;
    }
  }

  select(study: Study, element: Element, html: boolean) {
    const source = this.content.html();
    const index = Array.from(document.querySelectorAll('article p, article li')).indexOf(element);
    const match = Array.from(source.matchAll(paragraphPattern))[index];
    if (!match || (this.text(match[0]) !== element.textContent && !element.querySelector('br'))) return;
    const line = source.slice(0,match.index).split('\n').length;
    const current: ReviewIssue = {
      path:'public/'+study.path, title:study.title, line, old:match[0], replacement:match[0],
      date:new Date().toLocaleDateString('sv-SE'), revision:this.content.catalog()?.revision ?? ''
    };
    const draft = this.drafts().find(item => draftKey(item) === draftKey(current)) ?? current;
    this.open({...draft,html:html || draft.html === true});
  }

  open(item: Draft | null) {
    this.current.set(item);
    const replacement = item?.replacement ?? '';
    this.value.set(item?.html ? replacement : this.text(replacement));
    this.error.set('');
    this.removing.set(null);
    const panel = this.dialog().nativeElement;
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
  }

  openList() { this.open(null); }

  save(item: Draft) {
    if (this.deleting()) {
      this.queue({...item,replacement:''});
      return;
    }
    const replacement = item.html ? this.value().trim() : edit(item.old,this.value());
    if (item.html && !validMarkup(item.old,replacement,item.html)) {
      this.error.set('Gebruik per regel één volledig blok van hetzelfde type. Controleer de opmaak en Bijbellinks.');
      return;
    }
    if (!replacement) {
      this.error.set('Laat de opgemaakte woorden in dezelfde volgorde staan.');
      return;
    }
    this.queue({...item,replacement});
  }

  queue(item: Draft) {
    const editor = this.editor();
    const saved: Draft = {...item,number:undefined,editor:editor || undefined,
      requestId:editor ? crypto.randomUUID() : undefined};
    const key = draftKey(item);
    try {
      localStorage.setItem(key,JSON.stringify(saved));
    } catch {
      this.error.set('Opslaan lukt niet. Controleer de beschikbare opslagruimte en browserinstellingen.');
      return;
    }
    this.drafts.set([saved,...this.drafts().filter(d => draftKey(d) !== key)]);
    if (editor) {
      this.openList();
      this.status.set('Voorstel wacht op verzending.');
      if (this.online()) void this.sync();
    } else {
      this.dialog().nativeElement.close();
    }
  }

  remove(item: ReviewIssue) {
    try {
      localStorage.removeItem(draftKey(item));
      this.drafts.update(items => items.filter(d => d !== item));
      this.removing.set(null);
    } catch {
      this.error.set('Dit voorstel kon niet worden verwijderd.');
    }
  }
}
