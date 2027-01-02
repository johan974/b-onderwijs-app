import { bootstrapApplication } from '@angular/platform-browser';
import { provideAppInitializer, Component, computed, inject, resource, signal, HostListener, effect, afterNextRender, Injector } from '@angular/core';
import { searchDocuments } from './zoeken';
import { linesFor } from './verzen';
import { Content, Study, Subject } from './inhoud';
import { readingKey, resolveRoute, startRoute, studyRoute } from './leesplek';
import { Installation } from './installatie';
import { ReadingData } from './leesgegevens';
import { readBackup, shareBackup } from './leesbestand';
import { Review } from './review-component';
import { Redactie } from './redactie-component';

@Component({
  selector:'onderwijs-app',
  standalone:true,
  imports:[Review,Redactie],
  templateUrl:'./app.html',
  host: { '[class.nacht]':'dark()' }
})
class App {
  readonly personal = inject(ReadingData);
  readonly studentSite = location.hostname.endsWith('.github.io');
  readonly contactBusy = signal(false);
  readonly contactError = signal('');
  readonly backupAction = signal<'share' | 'import' | null>(null);
  readonly backupError = signal('');
  readonly reviewing = signal<'text' | 'html' | null>(null);
  readonly checkingLogin = signal(false);
  readonly deskOpen = signal(Review.editorSite && new URLSearchParams(location.search).has('redactie'));
  readonly content = inject(Content);
  readonly pwa = inject(Installation);
  private injector = inject(Injector);
  readonly preview = new URL(document.baseURI).pathname.endsWith('/test/');
  readonly searchLabel = 'Zoeken in alle docs';
  readonly menu = ['Introductie','Onderwerpen',this.searchLabel,'Over','Stijlen','Externe hulpmiddelen'];
  readonly route = signal(location.hash.slice(1));
  readonly catalog = this.content.catalog;
  readonly publicationDate = computed(() => {
    const stamp = this.catalog()?.publishedAt;
    if (!stamp || !Number.isFinite(Date.parse(stamp))) return '';
    return new Intl.DateTimeFormat('nl-NL',{
      timeZone:'Europe/Amsterdam', day:'numeric', month:'long', year:'numeric',
      hour:'2-digit', minute:'2-digit', second:'2-digit', timeZoneName:'short'
    }).format(new Date(stamp));
  });
  readonly dark = signal(this.personal.get('thema') === 'nacht');
  readonly size = signal(Math.min(30,Math.max(16,Number(this.personal.get('grootte')) || 19)));
  readonly section = computed(() => this.route().split('/')[0]);
  readonly searching = computed(() => this.route() === this.menuRoute(this.searchLabel));
  readonly query = signal('');
  private readonly needsIndex = computed(() => this.searching() && !!this.query());
  readonly searchIndex = resource({
    params:() => this.needsIndex() ? this.catalog() ?? undefined : undefined,
    loader:({params,abortSignal}) => this.content.loadSearchIndex(params,abortSignal)
  });
  readonly matches = computed(() => {
    if (!this.searchIndex.hasValue()) return [];
    return searchDocuments(this.searchIndex.value(),this.query());
  });
  readonly theme = computed(() => this.catalog()?.themes.find(t => t.id === this.section()));
  readonly selected = signal(this.personal.get('rubriek'));
  readonly activeTheme = computed(() => this.theme() ?? this.catalog()?.themes.find(t => t.id === this.selected())
    ?? this.catalog()?.themes.find(t => t.id === 'onderwerpen'));
  readonly subject = computed(() => this.theme()?.subjects.find(s => s.id === this.route().split('/')[1]));
  readonly list = computed(() => this.subject()?.parts);
  readonly bookTheme = computed(() => this.section() === 'boeken' || this.section() === 'bijbelboeken');
  readonly group = computed(() => this.study() && this.singleBook(this.subject())
    ? this.section() : this.section()+'/'+this.subject()?.id);
  readonly study = computed(() => this.list()?.find(s => studyRoute(s) === this.route()));
  readonly nextLabels: Record<string,string> = {
    onderwerpen:'Volgend onderwerp',
    studies:'Volgend deel',
    boeken:'Volgend boek',
    artikelen:'Volgend artikel',
    bijbelboeken:'Volgend Bijbelboek',
    themas:'Volgend thema'
  };
  readonly nextSubject = computed(() => {
    const subjects = this.theme()?.subjects;
    const current = this.subject();
    if (!subjects || !current) return;
    return subjects[subjects.indexOf(current)+1];
  });
  readonly expanded = signal('');
  readonly key = readingKey;
  readonly link = studyRoute;
  readonly index = computed(() => this.list()?.findIndex(s => s === this.study()) ?? -1);
  readonly page = computed(() => this.study() ?? this.catalog()?.pages.find(p => p.path === this.route()+'.html'));
  readonly ref = signal('');
  readonly verses = computed(() => linesFor(this.ref(),this.content.verses));
  readonly offset = signal(0);
  readonly visibleVerses = computed(() => this.verses().slice(this.offset(),this.offset()+20));
  readonly search = signal('');
  readonly results = computed(() => {
    const query = this.search().trim().toLowerCase();
    return this.theme()?.subjects.map(subject => {
      if (!query || subject.title.toLowerCase().includes(query)) return subject;
      return {...subject, parts:subject.parts.filter(p => p.title.toLowerCase().includes(query))};
    }).filter(subject => subject.parts.length);
  });
  readonly resume = signal(this.personal.get('laatste-studie'));
  readonly last = computed(() => {
    const theme = this.activeTheme();
    if (!theme) return;
    const saved = this.resume();
    if (!saved) return;
    return theme.subjects.flatMap(s => s.parts).find(part => readingKey(part) === saved);
  });
  readonly online = signal(navigator.onLine);
  private tap?: {time:number; x:number; y:number};
  private scrollKey = '';
  private scrollTimer = 0;

  constructor() {
    if (this.deskOpen()) history.replaceState(history.state,'',location.pathname+location.hash);
    history.scrollRestoration = 'manual';
    this.content.load();
    effect(() => {
      const catalog = this.catalog();
      if (!catalog) return;
      const route = this.route();
      const target = route ? resolveRoute(catalog,route) : startRoute(catalog,this.personal.get('laatste-studie'));
      if (target !== route) {
        history.replaceState(history.state,'','#'+target);
        this.route.set(target);
        return;
      }
      const page = this.page();
      document.title = (page?.title ?? this.subject()?.title ?? this.theme()?.title ?? (this.searching() ? this.searchLabel : this.section())) + ' · Berea gemeente onderwijs' + (this.preview ? ' (test)' : '');
      const theme = this.theme();
      if (theme) {
        this.selected.set(theme.id);
        this.personal.set('rubriek',theme.id);
        const study = this.study();
        const key = 'verder/'+theme.id;
        if (study) this.personal.set(key,readingKey(study));
        this.resume.set(this.personal.get(key) || (theme.id === 'onderwerpen' && this.personal.get('onderwerpen')) || this.personal.get('laatste-studie'));
      }
      this.expanded.set(this.subject()?.id ?? '');
      this.content.open(page);
      if (!page && route) this.position('');
    });
    effect(() => {
      const study = this.study();
      if (this.content.html()) this.position(study ? readingKey(study) : '');
    });
  }

  menuRoute(label: string) {
    return label.toLowerCase().replaceAll(' ', '-');
  }

  findDocuments(value:string) {
    const term = value.trim();
    this.query.set(term);
    if (term && this.searchIndex.error()) this.searchIndex.reload();
  }

  filter(value:string) {
    this.search.set(value);
    this.expanded.set(value.trim() ? this.results()?.[0]?.id ?? '' : '');
  }

  singleBook(subject?: Subject) {
    return this.bookTheme() && subject?.parts.length === 1 && subject.parts[0].title === subject.title;
  }

  toggleSubject(id:string) {
    this.expanded.update(current => current === id ? '' : id);
  }

  openMenuLink(event: MouseEvent, drawer: HTMLDialogElement) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.currentTarget as HTMLAnchorElement;
    event.preventDefault();
    drawer.close();
    location.hash = link.hash;
  }

  @HostListener('window:hashchange')
  navigate() {
    this.save();
    this.reviewing.set(null);
    this.scrollKey = '';
    this.tap = undefined;
    this.search.set('');
    document.querySelectorAll('dialog[open]').forEach(dialog => (dialog as HTMLDialogElement).close());
    this.route.set(location.hash.slice(1) || 'introductie');
  }

  private position(key:string) {
    afterNextRender(() => {
      document.querySelector('main')?.focus({preventScroll:true});
      const study = this.study();
      if (key && (!study || key !== readingKey(study))) return;
      const top = key ? Number(this.personal.get('positie:'+key)) : 0;
      window.scrollTo(0,top);
      const subject = this.subject();
      if (!key && subject) document.getElementById('subject-'+subject.id)?.scrollIntoView({block:'nearest'});
      this.scrollKey = key;
      if (key) this.personal.set('laatste-studie',key);
    }, {injector:this.injector});
  }

  @HostListener('window:scroll')
  scrolled() {
    clearTimeout(this.scrollTimer);
    this.scrollTimer = window.setTimeout(() => this.save(),160);
  }

  @HostListener('document:visibilitychange')
  @HostListener('window:pagehide')
  save() {
    clearTimeout(this.scrollTimer);
    if (this.scrollKey && this.content.html()) {
      this.personal.set('positie:'+this.scrollKey,String(Math.max(0,Math.round(window.scrollY))));
    }
  }

  @HostListener('window:online')
  @HostListener('window:offline')
  connectivity() { this.online.set(navigator.onLine); }

  changeSize(delta:number) {
    this.size.update(n => Math.max(16,Math.min(30,n+delta)));
    this.personal.set('grootte',String(this.size()));
  }

  toggleDark() {
    this.dark.update(n => !n);
    this.personal.set('thema',this.dark() ? 'nacht' : 'dag');
  }

  async openMail(dialog:HTMLDialogElement) {
    if (this.contactBusy()) return;
    this.contactBusy.set(true);
    this.contactError.set('');
    try {
      if (await this.personal.reserveContactDraft()) {
        dialog.close();
        location.href = 'mailto:berea.student.squander395@simplelogin.com?subject=Berea%20student';
      }
    } catch {
      this.contactError.set('Het e-mailconcept kon niet worden geopend. Controleer de opslaginstellingen van je browser.');
    } finally {
      this.contactBusy.set(false);
    }
  }

  async exportData(action:'download' | 'share') {
    if (this.backupAction()) return;
    this.backupError.set('');
    this.save();
    let file:File;
    try {
      file = this.personal.backup();
    } catch (error) {
      this.backupError.set(error instanceof Error ? error.message : 'De back-up kon niet worden gemaakt.');
      return;
    }
    try {
      if (action === 'download') {
        const link = document.createElement('a');
        link.download = file.name;
        link.href = URL.createObjectURL(file);
        window.setTimeout(()=>URL.revokeObjectURL(link.href),30000);
        link.click();
        return;
      }
      this.backupAction.set('share');
      const sharing = shareBackup(file,navigator);
      if (!sharing) {
        this.backupError.set('Deze browser kan geen back-up delen. Kies Exporteren en deel het opgeslagen bestand.');
        return;
      }
      await sharing;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      this.backupError.set(action === 'share' ? 'Delen is mislukt. Kies Exporteren en deel het opgeslagen bestand.'
        : 'Exporteren is mislukt. Controleer of je browser downloads toestaat.');
    } finally {
      this.backupAction.set(null);
    }
  }

  async importData(file:File | undefined) {
    if (!file || this.backupAction()) return;
    this.backupAction.set('import');
    this.backupError.set('');
    try {
      const {values,skipped} = await readBackup(file);
      if (skipped) {
        const message = `Bruikbare gegevens: ${values.size}. Overgeslagen: ${skipped}. Wil je de bruikbare gegevens importeren?`;
        if (!window.confirm(message)) {
          this.backupAction.set(null);
          return;
        }
      }
      await this.personal.restore(values);
    } catch (error) {
      this.backupAction.set(null);
      this.backupError.set(error instanceof Error && error.name === 'Error' ? error.message
        : 'Importeren is mislukt. Controleer de beschikbare opslagruimte.');
      return;
    }
    // Prevent pagehide from overwriting the imported position with the old page's scroll offset.
    this.scrollKey = '';
    history.replaceState(history.state,'',location.pathname);
    location.reload();
  }

  async startReview(mode: 'text' | 'html', review: Review, connect: HTMLDialogElement) {
    if (this.checkingLogin()) return;
    if (this.reviewing() || !review.editorSite || !this.online()) {
      this.toggleReview(mode);
      return;
    }
    const study = this.study();
    this.checkingLogin.set(true);
    try {
      await review.checkSession();
    } catch {
      // Keep the offline account hint. Sending always checks the session again.
    } finally {
      this.checkingLogin.set(false);
    }
    if (this.study() !== study || document.querySelector('dialog[open]')) return;
    this.toggleReview(mode);
    if (this.online() && !review.editor()) connect.showModal();
  }

  toggleReview(mode: 'text' | 'html' | null) {
    this.tap = undefined;
    this.reviewing.update(active => active === mode ? null : mode);
    for (const paragraph of document.querySelectorAll('article p, article li')) {
      if (this.reviewing()) {
        paragraph.setAttribute('tabindex','0');
        paragraph.setAttribute('role','button');
      } else {
        paragraph.removeAttribute('tabindex');
        paragraph.removeAttribute('role');
      }
    }
  }

  read(event: Event, dialog: HTMLDialogElement, review: Review) {
    if (!(event.target instanceof Element)) return;
    if (this.reviewing()) {
      event.preventDefault();
      const paragraph = event.target.closest('p,li');
      const study = this.study();
      if (paragraph && study) review.select(study,paragraph,this.reviewing() === 'html');
      return;
    }
    if (!(event instanceof MouseEvent)) return;
    const anchor = event.target.closest('a');
    if (anchor) {
      if (anchor.target === '_blank') return;
      event.preventDefault();
      this.tap = undefined;
      const href = anchor.getAttribute('href') ?? '';
      if (href.startsWith('#vers/')) {
        this.ref.set(href.slice(6).replaceAll('_',' '));
        this.offset.set(0);
        dialog.showModal();
        dialog.scrollTop = 0;
      }
      return;
    }
    if (!this.study() || !event.detail) return;
    const last = this.tap;
    if (last && event.timeStamp-last.time < 380 && Math.hypot(last.x-event.clientX,last.y-event.clientY)<40) {
      location.hash = this.group();
    }
    this.tap = {time:event.timeStamp,x:event.clientX,y:event.clientY};
  }

  shift(amount:number,dialog:HTMLDialogElement) {
    this.offset.update(n => n+amount);
    dialog.scrollTop = 0;
  }

  update(worker:ServiceWorker) {
    this.save();
    worker.postMessage('bijwerken');
  }

  reload() { location.reload(); }
}

bootstrapApplication(App, {
  providers:[provideAppInitializer(() => inject(ReadingData).load())]
}).catch(() => {
  document.body.textContent = 'De app kon niet starten. Open de pagina opnieuw met internetverbinding.';
});
