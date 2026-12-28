import { bootstrapApplication } from '@angular/platform-browser';
import { provideAppInitializer, Component, computed, inject, signal, HostListener, effect, afterNextRender, Injector } from '@angular/core';
import { linesFor } from './verzen';
import { Content, Study } from './inhoud';
import { startRoute, studyRoute } from './leesplek';
import { Installation } from './installatie';
import { ReadingData } from './leesgegevens';

@Component({
  selector:'onderwijs-app',
  standalone:true,
  templateUrl:'./app.html',
  host: { '[class.nacht]':'dark()' }
})
class App {
  readonly personal = inject(ReadingData);
  readonly content = inject(Content);
  readonly pwa = inject(Installation);
  private injector = inject(Injector);
  readonly preview = new URL(document.baseURI).pathname.endsWith('/test/');
  readonly menu = ['Introductie','Onderwerpen','Series','Over','Stijlen','Externe hulpmiddelen'];
  readonly route = signal(location.hash.slice(1));
  readonly catalog = this.content.catalog;
  readonly dark = signal(this.personal.get('thema') === 'nacht');
  readonly size = signal(Math.min(30,Math.max(16,Number(this.personal.get('grootte')) || 19)));
  readonly section = computed(() => this.route().split('/')[0]);
  readonly series = computed(() => this.catalog()?.series.find(s => this.route().split('/')[1] === s.id && this.section() === 'series'));
  readonly list = computed(() => this.section() === 'onderwerpen' ? this.catalog()?.topics : this.series()?.parts);
  readonly group = computed(() => this.series() ? 'series/'+this.series()!.id : 'onderwerpen');
  readonly study = computed(() => this.list()?.find(s => this.link(s) === this.route()));
  readonly index = computed(() => this.list()?.findIndex(s => s === this.study()) ?? -1);
  readonly page = computed(() => this.study() ?? this.catalog()?.pages.find(p => p.path === this.route()+'.html'));
  readonly ref = signal('');
  readonly verses = computed(() => linesFor(this.ref(),this.content.verses));
  readonly offset = signal(0);
  readonly visibleVerses = computed(() => this.verses().slice(this.offset(),this.offset()+20));
  readonly search = signal('');
  readonly results = computed(() => this.list()?.filter(s => s.title.toLowerCase().includes(this.search().trim().toLowerCase())));
  readonly resume = signal(this.personal.get('onderwerpen'));
  readonly last = computed(() => this.catalog()?.topics.find(s => s.path === this.resume()));
  readonly online = signal(navigator.onLine);
  private tap?: {time:number; x:number; y:number};
  private scrollKey = '';
  private scrollTimer = 0;

  constructor() {
    history.scrollRestoration = 'manual';
    this.content.load();
    effect(() => {
      const catalog = this.catalog();
      if (!catalog) return;
      const route = this.route();
      if (!route) {
        // A shared link or explicit menu choice always wins over a saved reading spot.
        const start = startRoute(catalog,this.personal.get('laatste-studie'));
        history.replaceState(history.state,'','#'+start);
        this.route.set(start);
        return;
      }
      const page = this.page();
      document.title = (page?.title ?? this.series()?.title ?? this.section()) + ' · Berea gemeente onderwijs' + (this.preview ? ' (test)' : '');
      if (this.study() && this.section() === 'onderwerpen') {
        this.resume.set(page!.path);
        this.personal.set('onderwerpen',page!.path);
      }
      if (this.study() && this.series()) this.personal.set(this.group(),page!.path);
      this.content.open(page);
      if (!page && route) this.position('');
    });
    effect(() => {
      if (this.content.html()) this.position(this.study()?.path ?? '');
    });
  }

  menuRoute(label: string) {
    return label.toLowerCase().replaceAll(' ', '-');
  }

  link(study: Study) {
    return studyRoute(this.group(),study);
  }

  continueAt(group:string, pages:Study[] = []) {
    const saved = pages.find(s => s.path === this.personal.get(group));
    return saved ? studyRoute(group,saved) : group;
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
    this.scrollKey = '';
    this.tap = undefined;
    this.search.set('');
    document.querySelectorAll('dialog[open]').forEach(dialog => (dialog as HTMLDialogElement).close());
    this.route.set(location.hash.slice(1) || 'introductie');
  }

  private position(key:string) {
    afterNextRender(() => {
      document.querySelector('main')?.focus({preventScroll:true});
      if (key && key !== this.study()?.path) return;
      const top = key ? Number(this.personal.get('positie:'+key)) : 0;
      window.scrollTo(0,top);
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

  read(event: MouseEvent, dialog: HTMLDialogElement) {
    if (!(event.target instanceof Element)) return;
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
