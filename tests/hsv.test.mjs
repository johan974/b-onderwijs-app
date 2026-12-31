import { test } from 'node:test';
import assert from 'node:assert/strict';
import { complete, parseChapter } from '../tools/hsv.mjs';
import { linesFor } from '../src/verzen.ts';
import { readCatalog } from '../tools/catalogus.mjs';

test('Alleen gewijzigde studies leveren verwijzingen voor de aanvulling',async () => {
  const {themes} = await readCatalog('public');
  const studies = themes.flatMap(t=>t.subjects).find(s=>s.id==='pastoraal').parts;
  assert.deepEqual(studies.map(s=>s.title),['Onze gevoelens in het licht van Gods Woord','Pastoraal omzien naar elkaar']);
  const {refs} = await readCatalog('public',new Set([studies[0].path]));
  assert.ok(refs.has('Johannes 11:35'));
  assert.ok(!refs.has('Ezechiël 34:11-16'));
  assert.equal((await readCatalog('public',new Set())).refs.size,0);
});

function page(chapter) {
  return `<div id="currentBookName">${chapter}</div>
    <div class="bible-content">
      <p><span class="v">1</span><!--SOV:1-->Eén <span class="x">kruisverwijzing</span><span class="add">woord</span><span class="f">noot</span>.</p>
      <p>Vervolg &amp; slot.<!--EOV:1--></p>
      <p><!--SOV:2-->Twee<!--EOV:2--></p>
      <p><!--SOV:3-->Drie<!--EOV:3--></p>
    </div>
    <div class="bible-content"><p>Andere vertaling</p></div>`;
}

test('HSV leest alleen de juiste tekst, zonder voetnoten of andere vertaling', () => {
  const html = page('Psalm 1');
  assert.equal(parseChapter(html,'Psalm 1')['Psalm 1:1'],'Eén woord. Vervolg & slot.');
  assert.throws(() => parseChapter(html,'Psalm 2'), /Psalm 2/);
  assert.throws(() => parseChapter(html.replace('<!--EOV:3-->',''),'Psalm 1'), /Onvolledig/);
});

test('Hoofdstuklinks vullen alleen vers 1 aan en tonen ook bestaande losse verzen', async () => {
  const original = {'Psalm 1:3':'bestaand'};
  const refs = ['Psalm 1','Psalm 1-2'];
  const updated = await complete(original,refs,page);
  assert.deepEqual(updated, {...original,'Psalm 1:1':'Eén woord. Vervolg & slot.','Psalm 2:1':'Eén woord. Vervolg & slot.'});
  assert.deepEqual(linesFor('Psalm 1',updated).map(v=>v.n),[1,3]);
  assert.deepEqual(linesFor('Psalm 1-2',updated).map(v=>v.n),['1:1','1:3','2:1']);
  assert.equal(linesFor('Psalm 1:1-3',updated)[1].text,undefined);
  assert.deepEqual(await complete(updated,refs,assert.fail),updated);
});

test('Expliciete reeksen volgen de hoofdstukgrens van de bron en behouden bestaande tekst', async () => {
  const calls = [];
  const updated = await complete({'1 Johannes 1:2':'eigen tekst'},['1 Johannes 1:2-2:1','1 Johannes 2:1,3'], name => {
    calls.push(name);
    return page(name);
  });
  assert.deepEqual(calls,['1 Johannes 1','1 Johannes 2']);
  assert.deepEqual(updated,{'1 Johannes 1:2':'eigen tekst','1 Johannes 1:3':'Drie',
    '1 Johannes 2:1':'Eén woord. Vervolg & slot.','1 Johannes 2:3':'Drie'});
});

test('Een ongeldige verwijzing of netwerkfout laat de lokale selectie intact', async () => {
  const original = {};
  await assert.rejects(complete(original,['Psalm 1:1-4'],page), /Psalm 1:4/);
  await assert.rejects(complete(original,['Psalm 1:3-2'],page), /Ongeldige verwijzing/);
  await assert.rejects(complete(original,['Psalm 1'],async () => { throw Error('offline'); }), /offline/);
  assert.deepEqual(original,{});
});
