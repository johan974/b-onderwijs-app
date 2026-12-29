import { Component, computed, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Content, Study } from './inhoud';
import { github, issueLink, paragraphPattern, ReviewIssue } from './review';

const prefix = 'onderwijs:' + location.pathname + ':review:';

function loadDrafts() {
  const drafts: ReviewIssue[] = [];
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
        && item.replacement.match(paragraphPattern)?.[0] === item.replacement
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

// Keep the existing verse links in order. Only insert user input as text.
function edit(html: string, value: string) {
  const block = paragraph(html);
  const wrapper = block.children.length === 1 && block.firstElementChild?.matches('strong,em')
    && block.childNodes.length === 1 ? block.firstElementChild : block;
  const nodes: Node[] = [];
  let rest = value;
  for (const child of Array.from(wrapper.children)) {
    const label = child.textContent ?? '';
    const index = rest.indexOf(label);
    if (!label || index < 0) return '';
    nodes.push(document.createTextNode(rest.slice(0,index)),child);
    rest = rest.slice(index+label.length);
  }
  wrapper.replaceChildren(...nodes,document.createTextNode(rest));
  return block.outerHTML.replaceAll('\n','<br>');
}

@Component({
  selector:'app-review',
  templateUrl:'./review.html'
})
export class Review {
  private readonly content = inject(Content);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('panel');
  readonly github = github;
  readonly online = input.required<boolean>();
  readonly drafts = signal(loadDrafts());
  readonly current = signal<ReviewIssue | null>(null);
  readonly value = signal('');
  readonly error = signal('');
  readonly removing = signal<ReviewIssue | null>(null);
  readonly issueLink = issueLink;
  readonly text = (html:string) => paragraph(html).textContent ?? '';
  readonly original = computed(() => this.text(this.current()?.old || '<p></p>'));

  select(study: Study, element: Element) {
    const source = this.content.html();
    const index = Array.from(document.querySelectorAll('article p, article li')).indexOf(element);
    const match = Array.from(source.matchAll(paragraphPattern))[index];
    if (!match || (this.text(match[0]) !== element.textContent && !element.querySelector('br'))) return;
    const line = source.slice(0,match.index).split('\n').length;
    const current: ReviewIssue = {
      path:'public/'+study.path, title:study.title, line, old:match[0], replacement:match[0],
      date:new Date().toLocaleDateString('sv-SE'), revision:this.content.catalog()?.revision ?? ''
    };
    this.open(this.drafts().find(item => draftKey(item) === draftKey(current)) ?? current);
  }

  open(item: ReviewIssue | null) {
    this.current.set(item);
    this.value.set(item ? this.text(item.replacement) : '');
    this.error.set('');
    this.removing.set(null);
    const panel = this.dialog().nativeElement;
    if (!panel.open) panel.showModal();
    panel.scrollTop = 0;
  }

  openList() { this.open(null); }

  save(item: ReviewIssue) {
    const replacement = edit(item.old,this.value());
    if (!replacement) {
      this.error.set('Laat Bijbelverwijzingen en opgemaakte woorden in dezelfde volgorde staan.');
      return;
    }
    const saved = {...item,replacement};
    const key = draftKey(item);
    try {
      localStorage.setItem(key,JSON.stringify(saved));
    } catch {
      this.error.set('Opslaan lukt niet. Controleer de beschikbare opslagruimte en browserinstellingen.');
      return;
    }
    this.drafts.set([saved,...this.drafts().filter(d => draftKey(d) !== key)]);
    this.dialog().nativeElement.close();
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
