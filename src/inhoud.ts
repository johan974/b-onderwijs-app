import { Injectable, signal } from '@angular/core';
import { indexDocuments } from './zoeken';

export interface Study {
  path: string;
  title: string;
  minutes: number;
}
export interface Subject {
  id: string;
  title: string;
  description: string;
  parts: Study[];
}
export interface Theme {
  id: string;
  title: string;
  subjects: Subject[];
}
export interface Catalog {
  revision?: string;
  publishedAt?: string;
  themes: Theme[];
  pages: Study[];
  bible: string;
  translation: 'HSV' | 'EBV';
  move: string;
}

@Injectable({providedIn:'root'})
export class Content {
  readonly catalog = signal<Catalog | null>(null);
  readonly error = signal(false);
  readonly html = signal('');
  readonly failedPage = signal(false);
  verses: Record<string,string> = {};
  private request?: AbortController;

  private async get(path: string, signal?: AbortSignal) {
    const url = new URL(path, document.baseURI);
    if (!url.href.startsWith(document.baseURI)) throw Error('Onjuist pad');
    const response = await fetch(url, { signal, redirect:'error', cache:'no-store' });
    if (!response.ok) throw Error('Bestand ontbreekt');
    return response;
  }

  async loadSearchIndex(catalog:Catalog, signal:AbortSignal) {
    const response = await this.get('zoekindex.json',signal);
    return indexDocuments(catalog,await response.json());
  }

  async load() {
    this.error.set(false);
    try {
      const data: Catalog = await (await this.get('catalogus.json')).json();
      if (!Array.isArray(data.themes) || !data.themes.length || !Array.isArray(data.pages)
        || !data.themes.every(theme => Array.isArray(theme.subjects) && theme.subjects.every(subject =>
          Array.isArray(subject.parts) && subject.parts.every(part => typeof part.title === 'string'
            && /^inhoud\/[a-z0-9-]+\/[a-z0-9-]+\/[a-z0-9-]+\.html$/.test(part.path))))
        || data.bible !== 'inhoud/' + data.translation.toLowerCase() + '.json') throw Error();
      this.verses = await (await this.get(data.bible)).json();
      this.catalog.set(data);
    } catch {
      this.error.set(true);
    }
  }

  async open(study?: Study) {
    this.request?.abort();
    this.failedPage.set(false);
    this.html.set('');
    if (!study) return;
    const controller = new AbortController();
    this.request = controller;
    try {
      const html = await (await this.get(study.path, controller.signal)).text();
      if (controller.signal.aborted) return;
      if (!html.trimStart().startsWith('<h1>')) throw Error();
      this.html.set(html);
    } catch {
      if (!controller.signal.aborted) this.failedPage.set(true);
    }
  }
}
