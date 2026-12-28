import { Injectable, signal } from '@angular/core';

interface InstallPrompt extends Event {
  prompt(): Promise<{outcome:string} | void>;
  userChoice?: Promise<{outcome:string}>;
}

@Injectable({providedIn:'root'})
export class Installation {
  readonly installed = signal(matchMedia('(display-mode: standalone)').matches ||
    Boolean((navigator as Navigator & {standalone?:boolean}).standalone));
  readonly update = signal<ServiceWorker | null>(null);
  readonly offlineReady = signal(false);
  readonly problem = signal(false);
  readonly prompt = signal<InstallPrompt | null>(null);
  readonly platform = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    ? 'apple' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop';
  readonly link = signal('');
  readonly copyStatus = signal('');
  private registration?: ServiceWorkerRegistration;

  constructor() {
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      this.prompt.set(event as InstallPrompt);
    });
    window.addEventListener('appinstalled', () => this.installed.set(true));
    if ('serviceWorker' in navigator && !document.querySelector('script[src="main.js"]')) {
      this.register();
    }
  }

  private async register() {
    const workers = navigator.serviceWorker;
    let controlled = !!workers.controller;
    workers.addEventListener('controllerchange', () => {
      if (controlled) location.reload();
      controlled = true;
      this.offlineReady.set(true);
    });
    try {
      const reg = await workers.register('./sw.js', { updateViaCache:'none' });
      this.registration = reg;
      const checkWorker = () => {
        if (reg.waiting && workers.controller) this.update.set(reg.waiting);
        const next = reg.installing;
        next?.addEventListener('statechange', () => {
          if (next.state === 'installed' && workers.controller) this.update.set(next);
          if (next.state === 'redundant' && !reg.active) this.problem.set(true);
        });
      };
      checkWorker();
      reg.addEventListener('updatefound',checkWorker);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) this.check();
      });
      window.addEventListener('online', () => this.check());
      window.setInterval(() => {
        if (!document.hidden) this.check();
      }, 3600000);
      await workers.ready;
      this.offlineReady.set(Boolean(workers.controller));
    } catch {
      this.problem.set(true);
    }
  }

  async check() {
    if (!navigator.onLine || !this.registration) return;
    try {
      await this.registration.update();
      this.problem.set(false);
    } catch {
      this.problem.set(true);
    }
  }

  async copy(input: HTMLInputElement) {
    try {
      await navigator.clipboard.writeText(input.value);
      this.copyStatus.set('Link gekopieerd.');
    } catch {
      input.focus();
      input.select();
      this.copyStatus.set('Kies Kopiëren bij de geselecteerde link.');
    }
  }

  async install(dialog: HTMLDialogElement) {
    const event = this.prompt();
    if (event) {
      this.prompt.set(null);
      try {
        const choice = await event.prompt() ?? await event.userChoice;
        if (choice?.outcome === 'accepted') {
          this.installed.set(true);
          return;
        }
      } catch {
        // A browser may withdraw the native prompt in the meantime.
      }
    }
    const url = new URL(document.baseURI);
    url.hash = location.hash;
    this.link.set(url.href);
    this.copyStatus.set('');
    dialog.showModal();
    dialog.scrollTop = 0;
  }
}
