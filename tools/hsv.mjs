import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from 'parse5';
import { execFileSync } from 'node:child_process';
import { linesFor } from '../src/verzen.ts';
import { readCatalog } from './catalogus.mjs';

async function download(chapter) {
  const [book, number] = chapter.split(/ (?=\d+$)/);
  const slug = encodeURIComponent(book.toLowerCase().replaceAll(' ', ''));
  const url = 'https://herzienestatenvertaling.nl/teksten/' + slug + '/' + number;
  const response = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(20000)});
  if (!response.ok) throw Error(url + ' HTTP ' + response.status);
  return response.text();
}

export function parseChapter(html, chapter) {
  const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
  const verses = {};
  let title;
  let content;
  function locate(node) {
    if (attr(node,'id') === 'currentBookName') title = node.childNodes[0]?.value?.trim();
    // The second bible-content on the same page contains the Statenvertaling.
    if (!content && attr(node,'class')?.trim() === 'bible-content') content = node;
    node.childNodes?.forEach(locate);
  }
  locate(parse(html));
  if (title !== chapter || !content) throw Error('Controleer de HSV-bron voor ' + chapter);

  let number = 0;
  let active = false;
  let text = '';
  function visit(node) {
    if (node.nodeName === '#comment') {
      if (node.data === 'SOV:' + (number + 1)) {
        number++;
        active = true;
        text = '';
      } else if (active && node.data === 'EOV:' + number) {
        verses[chapter + ':' + number] = text.replace(/\s+/g,' ').trim();
        active = false;
      }
      return;
    }
    if (node.nodeName === '#text') {
      if (active) text += node.value;
      return;
    }
    // Skip cross-references, footnotes and printed verse numbers.
    if (['x','f','v'].includes(attr(node,'class'))) return;
    if (active && node.tagName === 'p') text += ' ';
    node.childNodes.forEach(visit);
  }
  visit(content);
  if (!number || active) throw Error('Onvolledig HSV-hoofdstuk: ' + chapter);
  return verses;
}

export async function complete(books, references, load = download) {
  const result = {...books};
  const chapters = new Map();
  async function source(name) {
    if (!chapters.has(name)) chapters.set(name, parseChapter(await load(name), name));
    return chapters.get(name);
  }
  for (const ref of references) {
    const [,book,first,start,last,end] = /^(.+) (\d+)(?::(\d+))?-(\d+)(?::(\d+))?$/.exec(ref) ?? [];
    const required = [];
    if (!ref.includes(':')) {
      const [,name,from,to = from] = /^(.+) (\d+)(?:-(\d+))?$/.exec(ref);
      if (+from > 0 && +to <= 150 && (!last || +to > +from)) {
        for (let chapter = +from; chapter <= +to; chapter++) required.push(name + ' ' + chapter + ':1');
      }
    } else if (start && end) {
      // Only the source can tell where an explicitly requested passage crosses a chapter boundary.
      const passage = {};
      if (+first > 0 && +last > +first && +last <= 150) {
        for (let chapter = +first; chapter < +last; chapter++) {
          Object.assign(passage, await source(book + ' ' + chapter));
        }
      }
      for (const line of linesFor(ref,passage)) required.push(book + ' ' + line.n);
    } else {
      const chapter = ref.split(':')[0];
      for (const line of linesFor(ref,result)) required.push(chapter + ':' + line.n);
    }
    if (!required.length) throw Error('Ongeldige verwijzing: ' + ref);
    for (const key of required) {
      if (result[key]?.trim()) continue;
      const chapter = await source(key.split(':')[0]);
      if (!chapter[key]) throw Error('Vers ontbreekt in de HSV-bron: ' + key + ' (' + ref + ')');
      result[key] = chapter[key];
      console.log('Toegevoegd:', key);
    }
  }
  return result;
}

export function changedPages(base) {
  const git = (...args) => execFileSync('git',args,{encoding:'utf8'}).split('\0');
  const files = git('diff','--name-only','--diff-filter=ACMRT','-z',base,'--','public');
  files.push(...git('ls-files','--others','--exclude-standard','-z','--','public'));
  return new Set(files.filter(file => file.endsWith('.html')).map(file => file.slice('public/'.length)));
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const changed = process.argv[2] === '--changed' ? changedPages(process.argv[3] ?? 'HEAD') : undefined;
  const {index, refs} = await readCatalog('public',changed);
  if (changed && index.vertaling !== 'HSV') {
    console.log('HSV-aanvulling overgeslagen voor ' + index.vertaling);
    process.exit(0);
  }
  if (index.vertaling !== 'HSV') throw Error('Selecteer HSV in de catalogus.');
  const path = 'public/inhoud/hsv.json';
  const original = JSON.parse(await readFile(path,'utf8'));
  const updated = await complete(original,refs);
  if (Object.keys(updated).some(key => updated[key] !== original[key])) {
    await writeFile(path, JSON.stringify(updated,null,2)+'\n');
  } else {
    console.log('Alle benodigde HSV-verzen zijn aanwezig.');
  }
}
