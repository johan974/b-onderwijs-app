import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, writeFile, cp, rm, mkdir } from 'node:fs/promises';
import { inspect, publish, checkPublic } from '../tools/catalogus.mjs';
import { linesFor } from '../src/verzen.ts';

test('Verwijzingen lezen losse verzen, reeksen en hoofdstukken in volgorde', () => {
  const verses = {'Psalm 1:3':'c','Psalm 1:1':'a','Psalm 1:2':'b','Psalm 10:1':'d'};
  assert.deepEqual(linesFor('Psalm 1',verses).map(v=>v.n),[1,2,3]);
  assert.deepEqual(linesFor('Psalm 1:1-2,2,3',verses),linesFor('Psalm 1',verses));
  assert.deepEqual(linesFor('Psalm 1:2-1',verses),[]);
  assert.deepEqual(linesFor('Psalm 1:1-999',verses),[]);
  assert.equal(linesFor('Psalm 1:4',verses)[0].text,undefined);
});

test('Een doorlopende verwijzing behoudt hoofdstuk- en versnummers in het leesvenster', () => {
  const bible = {'1 Johannes 1:2':'b','1 Johannes 1:1':'a','1 Johannes 2:1':'c','1 Johannes 2:2':'d'};
  const page = inspect('<h1>Test</h1><a href="#vers/1_Johannes_1:2-2:1">Lees</a>', 'test.html');
  assert.deepEqual(linesFor(page.references[0],bible), [{n:'1:2',text:'b'},{n:'2:1',text:'c'}]);
  assert.deepEqual(linesFor('1 Johannes 1-2',bible).map(v=>v.n), ['1:1','1:2','2:1','2:2']);
  assert.deepEqual(linesFor('1 Johannes 2:1-1:2',bible), []);
  assert.deepEqual(linesFor('1 Johannes 1-3',bible), []);
  delete bible['1 Johannes 1:1'];
  assert.equal(linesFor('1 Johannes 1',bible)[0].text, undefined);
});

test('Onveilige of onvolledige studieteksten blokkeren publicatie', () => {
  for (const html of ['<script>alert(1)</script>', '<img src="https://example.org/a.png" alt="x">',
    '<a href="javascript:alert(1)">tekst</a>', '<p onclick="test()">test</p>', '<h1>Tweede titel</h1>',
    '<img src="inhoud/beelden/../a.webp" alt="x">','<iframe></iframe>']) {
    assert.throws(() => inspect('<h1>Test</h1>'+html,'test.html'));
  }
  assert.throws(() => inspect('<p>Zonder titel</p>','test.html'));
  const info = inspect('<h1>Gebed</h1><img src="inhoud/beelden/veld.webp" alt="Veld"><a href="#vers/1_Johannes_1:9">Lees</a>','test.html');
  assert.deepEqual(info.images,['inhoud/beelden/veld.webp']);
  assert.deepEqual(info.references,['1 Johannes 1:9']);
});

test('Alleen Externe hulpmiddelen accepteert beveiligde externe links', () => {
  const page = '<h1>Links</h1><a href="https://voorbeeld.nl/" target="_blank" rel="noopener noreferrer">Lees</a>';
  const file = 'externe-hulpmiddelen.html';
  assert.deepEqual(inspect(page,file).references,[]);
  assert.throws(() => inspect(page,'inhoud/studie.html'));
  for (const bad of ['javascript:alert(1)','http://voorbeeld.nl','//voorbeeld.nl','https://naam@voorbeeld.nl']) {
    assert.throws(() => inspect(page.replace('https://voorbeeld.nl/',bad),file));
  }
  assert.throws(() => inspect(page.replace('noopener noreferrer','opener'),file));
  assert.throws(() => inspect(page.replace('_blank','_self'),file));
});

test('Iedere gepubliceerde studie en Bijbelverwijzing is lokaal leesbaar', async () => {
  const data = async file => JSON.parse(await readFile('public/'+file,'utf8'));
  const index = await data('inhoud/catalogus.json');
  const bible = await data('inhoud/'+index.vertaling.toLowerCase()+'.json');
  const files = [];
  for (const theme of index.themas) {
    const folder = 'inhoud/'+theme;
    const manifest = await data(folder+'/catalogus.json');
    if (theme === 'bijbelboeken') {
      for (const part of manifest.delen) files.push(folder+'/'+part+'.html');
      continue;
    }
    for (const subject of manifest.onderwerpen) {
      const dir = folder+'/'+subject;
      const item = await data(dir+'/catalogus.json');
      for (const part of item.delen) files.push(dir+'/'+part+'.html');
    }
  }
  for (const file of [...files,'introductie.html','over.html','stijlen.html','externe-hulpmiddelen.html']) {
    const html = await readFile('public/'+file,'utf8');
    const page = inspect(html,file);
    for (const ref of page.references) {
      const verses = linesFor(ref,bible);
      assert.ok(verses.length && verses.every(v=>v.text),file+': '+ref);
    }
    for (const path of page.images) assert.ok((await readFile('public/'+path)).length);
  }
  assert.equal(new Set(files).size, files.length);
});

test('Lokale catalogi bepalen de volgorde en weigeren ongeldige of dubbele delen',async t => {
  const folder = await mkdtemp(join(tmpdir(),'onderwijs-'));
  t.after(() => rm(folder,{recursive:true,force:true}));
  await cp('public',folder,{recursive:true});
  const manifestPath = join(folder,'inhoud/onderwerpen/basis/catalogus.json');
  const original = await readFile(manifestPath,'utf8');
  for (const invalid of [['../test'],['test','test'],[],[4]]) {
    await writeFile(manifestPath,JSON.stringify({titel:'Basis',delen:invalid}));
    await assert.rejects(publish(folder), /basis\/catalogus\.json/);
  }
  await writeFile(manifestPath,original);
  const indexPath = join(folder,'inhoud/catalogus.json');
  const index = JSON.parse(await readFile(indexPath,'utf8'));
  await publish(folder);
  const catalog = JSON.parse(await readFile(join(folder,'catalogus.json'),'utf8'));
  assert.deepEqual(catalog.themes.map(t => t.id),index.themas);
  const texts = JSON.parse(await readFile(join(folder,'zoekindex.json'),'utf8'));
  const documents = catalog.themes.flatMap(theme=>theme.subjects.flatMap(subject=>subject.parts)).concat(catalog.pages);
  assert.equal(Object.keys(texts).length,documents.length);
  for (const document of documents) assert.ok(texts[document.path]?.startsWith(document.title),document.path);
  for (const theme of catalog.themes) {
    const dir = join(folder,'inhoud',theme.id);
    const manifest = JSON.parse(await readFile(join(dir,'catalogus.json'),'utf8'));
    if (theme.id === 'bijbelboeken') {
      assert.equal(theme.subjects.length,66);
      assert.deepEqual(theme.subjects.map(s => s.id),manifest.delen);
      for (const subject of theme.subjects) {
        assert.deepEqual(subject.parts.map(p => p.path),['inhoud/bijbelboeken/'+subject.id+'.html']);
        assert.equal(subject.title,subject.parts[0].title);
      }
      continue;
    }
    assert.deepEqual(theme.subjects.map(s => s.id),manifest.onderwerpen);
    for (const subject of theme.subjects) {
      const item = JSON.parse(await readFile(join(dir,subject.id,'catalogus.json'),'utf8'));
      assert.deepEqual(subject.parts.map(p => p.path),item.delen.map(id =>
        'inhoud/'+theme.id+'/'+subject.id+'/'+id+'.html'));
    }
  }
});

test('De centrale vertaalkeuze wijzigt de bron en weigert een onvolledige uitgave',async t => {
  const folder = await mkdtemp(join(tmpdir(),'onderwijs-'));
  t.after(() => rm(folder,{recursive:true,force:true}));
  await cp('public',folder,{recursive:true});
  const indexPath = join(folder,'inhoud/catalogus.json');
  const index = JSON.parse(await readFile(indexPath,'utf8'));
  index.vertaling = 'EBV';
  await writeFile(indexPath,JSON.stringify(index));
  const destination = join(folder,'inhoud/ebv.json');
  await writeFile(destination,'{}');
  await assert.rejects(publish(folder), /onvolledig/);
  const fixture = JSON.parse(await readFile('public/inhoud/hsv.json','utf8'));
  for (const key of Object.keys(fixture)) fixture[key]='Testtekst';
  await writeFile(destination,JSON.stringify(fixture));
  await publish(folder);
  const catalog = JSON.parse(await readFile(join(folder,'catalogus.json'),'utf8'));
  assert.equal(catalog.bible,'inhoud/ebv.json');
  assert.equal(catalog.translation,index.vertaling);
});

test('Onbekende en geneste publieke scripts blokkeren de uitgave',async t => {
  const folder = await mkdtemp(join(tmpdir(),'onderwijs-public-'));
  t.after(() => rm(folder,{recursive:true,force:true}));
  await mkdir(join(folder,'inhoud'));
  await writeFile(join(folder,'inhoud','proef.html'),'<script>alert(1)</script>');
  await assert.rejects(checkPublic(folder,new Set()),/proef\.html/);
});
