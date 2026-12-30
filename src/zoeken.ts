import type { Catalog, Study } from './inhoud';

interface SearchDocument {
  document: Study;
  group: string;
  text: string;
}

export function indexDocuments(catalog:Catalog, index:unknown):SearchDocument[] {
  if (!index || typeof index !== 'object' || Array.isArray(index)) throw Error('Ongeldige zoekindex');
  const documents:SearchDocument[] = [];
  function add(document:Study, group:string) {
    const text = (index as Record<string,unknown>)[document.path];
    if (typeof text !== 'string' || !text) throw Error('Document ontbreekt in de zoekindex');
    documents.push({document, group, text});
  }
  for (const theme of catalog.themes) {
    for (const subject of theme.subjects) {
      for (const part of subject.parts) add(part,theme.title+' · '+subject.title);
    }
  }
  for (const page of catalog.pages) add(page,'');
  return documents;
}

export function searchDocuments(documents:SearchDocument[], query:string) {
  const term = query.trim().replace(/\s+/g,' ');
  if (!term) return [];
  // Treat punctuation in e.g. a Bible reference as literal text.
  const pattern = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'iu');
  return documents.flatMap(({document,group,text}) => {
    const hit = pattern.exec(text);
    if (!hit) return [];
    const start = Math.max(0,hit.index-60);
    const end = hit.index+hit[0].length;
    return [{
      document, group,
      before:(start ? '…' : '')+text.slice(start,hit.index),
      match:hit[0],
      after:text.slice(end,end+60)+(end+60 < text.length ? '…' : '')
    }];
  });
}
