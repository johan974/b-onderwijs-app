import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile, readdir, stat } from 'node:fs/promises';
import { join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { linesFor } from '../src/verzen.ts';
import { parseFragment } from 'parse5';

const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const reference = /^#vers\/[1-3]?[A-Za-zëïü_]+_\d{1,3}(-\d{1,3}|:\d{1,3}-\d{1,3}:\d{1,3}|:\d{1,3}(-\d{1,3})?(,\d{1,3}(-\d{1,3})?)*)?$/;
const elements = new Set('h1 h2 h3 p aside ul ol li em strong blockquote img a br pre code'.split(' '));
const hash = data => createHash('sha256').update(data).digest('hex');

function check(condition, message) {
  if (!condition) throw new Error(message);
}

export function inspect(html, path) {
  const tree = parseFragment(html, { onParseError: error => {
    throw new Error(path + ' regel ' + error.startLine + ': ' + error.code);
  }});
  const titles = [];
  const images = [];
  const references = [];
  function visit(node) {
    if (node.nodeName === '#text') return node.value;
    if (node.nodeName === '#comment') return '';
    const name = node.tagName;
    if (name) {
      check(elements.has(name), path + ' ongeldig element: ' + name);
      const attrs = Object.fromEntries(node.attrs.map(a => [a.name, a.value]));
      if (name === 'img') {
        check(/^inhoud\/beelden\/[a-z0-9-]+\.(png|webp|jpe?g)$/.test(attrs.src) && attrs.alt?.trim()
          && node.attrs.length === 2, path + ' controleer afbeelding en alt-tekst');
        images.push(attrs.src);
      } else if (name === 'a' && path === 'externe-hulpmiddelen.html') {
        const url = URL.parse(attrs.href);
        check(url?.protocol === 'https:' && !url.username && !url.password &&
          attrs.target === '_blank' && attrs.rel === 'noopener noreferrer' && node.attrs.length === 3,
          path + ' gebruik een HTTPS-link met target="_blank" en rel="noopener noreferrer"');
      } else if (name === 'a') {
        check(node.attrs.length === 1 && reference.test(attrs.href), path + ' ongeldige verwijzing ' + attrs.href);
        references.push(attrs.href.slice(6).replaceAll('_', ' '));
      } else {
        check(!node.attrs.length, path + ' attributen zijn hier niet toegestaan');
      }
    }
    const value = node.childNodes.map(visit).join('');
    if (name === 'h1') titles.push(value.trim());
    // Separate blocks, but preserve words and punctuation across inline markup.
    return !name || ['a','em','strong','code'].includes(name) ? value : value+'\n';
  }
  check(html.trimStart().startsWith('<h1>'), path + ' moet beginnen met <h1>');
  const text = visit(tree).trim().replace(/\s+/g,' ');
  const words = text.split(' ').length;
  check(titles.length === 1 && titles[0] && tree.childNodes.find(n => n.tagName)?.tagName === 'h1',
    path + ' moet beginnen met één h1');
  return { title: titles[0], words, text, images, references };
}

function checkNames(list, path) {
  check(Array.isArray(list) && list.length && list.every(id => typeof id === 'string' && slug.test(id))
    && new Set(list).size === list.length, 'Controleer namen, volgorde en dubbele bestanden in '+path);
}

// Angular copies public/ verbatim. Check the source before Angular adds its bundles.
export async function checkPublic(folder, assets) {
  const known = new Set(['catalogus.json','zoekindex.json','app.webmanifest','inhoud/hsv.json','inhoud/ebv.json']);
  for (const entry of await readdir(folder,{recursive:true,withFileTypes:true})) {
    const path = relative(folder,join(entry.parentPath,entry.name)).replaceAll('\\','/');
    if (entry.isDirectory()) continue;
    check(entry.isFile() && (assets.has(path) || known.has(path) || /^beelden\/[a-z0-9-]+\.(webp|png)$/.test(path)),
      'Onbekend bestand in public: '+path);
  }
}

export async function readCatalog(folder, changed) {
  const read = path => readFile(join(folder, path), 'utf8');
  const json = async path => JSON.parse(await read(path));
  const assets = new Set();
  async function manifest(folder, field) {
    const path = folder+'/catalogus.json';
    const item = await json(path);
    checkNames(item[field], path);
    if (folder !== 'inhoud') {
      check(typeof item.titel === 'string' && item.titel.trim(), 'Ontbrekende titel in '+path);
      check(item.beschrijving === undefined || typeof item.beschrijving === 'string', 'Controleer de beschrijving in '+path);
    }
    assets.add(path);
    return item;
  }
  const index = await manifest('inhoud','themas');
  check(['HSV','EBV'].includes(index.vertaling), 'Kies HSV of EBV');
  if (index.verhuisadres) {
    const url = new URL(index.verhuisadres);
    check(url.protocol === 'https:' && !url.username && !url.password, 'Ongeldig verhuisadres');
  }

  const refs = new Set();
  const searchIndex = {};
  async function page(path) {
    if (changed && !changed.has(path)) return {path};
    const {title, words, text, images, references} = inspect(await read(path), path);
    searchIndex[path] = text;
    assets.add(path);
    for (const image of images) {
      check((await stat(join(folder,image))).isFile(), 'Afbeelding ontbreekt: '+image);
      assets.add(image);
    }
    for (const ref of references) refs.add(ref);
    return {path, title, minutes:Math.max(1,Math.round(words/200))};
  }
  const themes = [];
  for (const id of index.themas) {
    const folder = 'inhoud/'+id;
    const direct = id === 'bijbelboeken';
    const theme = await manifest(folder,direct ? 'delen' : 'onderwerpen');
    const subjects = [];
    for (const name of direct ? theme.delen : theme.onderwerpen) {
      if (direct) {
        const book = await page(folder+'/'+name+'.html');
        subjects.push({id:name, title:book.title, description:'', parts:[book]});
        continue;
      }
      const dir = folder+'/'+name;
      const subject = await manifest(dir,'delen');
      const parts = await Promise.all(subject.delen.map(part => page(dir+'/'+part+'.html')));
      subjects.push({id:name, title:subject.titel, description:subject.beschrijving || '', parts});
    }
    // Old topic links and reading records identify a study by its filename alone.
    if (id === 'onderwerpen') {
      const names = subjects.flatMap(subject => subject.parts.map(part => part.path.split('/').pop()));
      check(new Set(names).size === names.length, 'Dubbele bestandsnaam binnen Onderwerpen');
    }
    themes.push({id, title:theme.titel, subjects});
  }
  const pages = await Promise.all(['introductie','over','stijlen','externe-hulpmiddelen'].map(id => page(id+'.html')));
  return {index, themes, pages, refs, assets, searchIndex};
}

export async function publish(folder) {
  const {index, themes, pages, refs, assets, searchIndex} = await readCatalog(folder);
  const bible = 'inhoud/' + index.vertaling.toLowerCase() + '.json';
  const verses = JSON.parse(await readFile(join(folder,bible),'utf8'));
  check(verses && typeof verses === 'object' && !Array.isArray(verses) &&
    Object.entries(verses).every(([key, value]) => /^[1-3]?[ A-Za-zëïü]+ \d+:\d+$/.test(key)
    && typeof value === 'string' && value.trim()), 'Controleer de versteksten in ' + bible);
  for (const ref of refs) {
    const lines = linesFor(ref, verses);
    check(lines.length && lines.every(v => v.text), index.vertaling+' onvolledig voor '+ref);
  }
  assets.add(bible);
  assets.add('zoekindex.json');
  if (folder === 'public') await checkPublic(folder, assets);
  const catalog = {themes, pages, bible, translation:index.vertaling, move:index.verhuisadres || ''};
  // The stable checkout and preview can be built in the same Actions job.
  if (process.env.GITHUB_ACTIONS) {
    catalog.revision = execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
    // Ship the release time with the hashed offline version, including the stable preview checkout.
    if (folder !== 'public') catalog.publishedAt = new Date().toISOString();
  }
  await writeFile(join(folder,'catalogus.json'), JSON.stringify(catalog,null,2)+'\n');
  await writeFile(join(folder,'zoekindex.json'), JSON.stringify(searchIndex)+'\n');
  console.log(themes.length, 'thema’s,', refs.size, 'verwijzingen');
  if (folder === 'public') return;

  // Only release the generated worker after every referenced file can be read.
  for (const name of await readdir(folder)) {
    if (/^(index\.html|app\.webmanifest|catalogus\.json|[\w-]+\.(js|css))$/.test(name) && name !== 'sw.js') assets.add(name);
  }
  for (const name of await readdir(join(folder,'media')).catch(error => {
    if (error.code === 'ENOENT') return [];
    throw error;
  })) {
    check(/^[a-z0-9-]+\.webp$/i.test(name), 'Onbekend mediabestand: '+name);
    assets.add('media/'+name);
  }
  for (const name of await readdir(join(folder,'beelden'))) {
    check(/^[a-z0-9-]+\.(webp|png)$/.test(name), 'Onbekend beeld: '+name);
    assets.add('beelden/'+name);
  }
  const files = {};
  for (const name of [...assets].sort()) {
    const path = join(folder,name);
    check((await stat(path)).size < 8000000, name+' is te groot');
    files[name] = hash(await readFile(path));
  }
  const worker = await readFile(new URL('./offline.js',import.meta.url),'utf8');
  const version = hash(JSON.stringify(files)+worker);
  await writeFile(join(folder,'sw.js'), 'const version = '+JSON.stringify(version)+';\nconst files = '+JSON.stringify(files,null,2)+';\n'+worker);
  console.log('Offline beschikbaar:', assets.size, 'bestanden, versie', version.slice(0,10));
}

if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await publish(process.argv[2] || 'public');
}
