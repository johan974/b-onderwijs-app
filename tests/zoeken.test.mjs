import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from '../tools/catalogus.mjs';
import { studyRoute } from '../src/leesplek.ts';
import { indexDocuments, searchDocuments } from '../src/zoeken.ts';

const study = {path:'inhoud/onderwerpen/leven/geloof.html',title:'Geloof'};
const page = {path:'over.html',title:'Over'};
const catalog = {
  themes:[{title:'Onderwerpen',subjects:[{title:'Leven',parts:[study]}]}],
  pages:[page]
};
const index = {
  [study.path]:inspect('<h1>Geloof</h1><p>Een <em>nieuw</em> begin. Nieuw leven.</p>',study.path).text,
  [page.path]:'Over Een nieuw begin.'
};

test('De zoekindex bevat leesbare tekst en koppelt de eerste treffer aan elk document', () => {
  const docs = indexDocuments(catalog,index);
  const hits = searchDocuments(docs,'  NIEUW   begin. ');
  assert.deepEqual(hits.map(hit=>studyRoute(hit.document)),['onderwerpen/leven/geloof','over']);
  assert.equal(hits[0].group,'Onderwerpen · Leven');
  assert.equal(hits[0].before,'Geloof Een ');
  assert.equal(hits[0].match,'nieuw begin.');
  assert.equal(hits[0].after,' Nieuw leven.');
  assert.equal(searchDocuments(docs,'nieuw').length,2);
  assert.equal(searchDocuments(docs,'geloof').length,1);
  for (const query of ['   ','<em>','.*','nieuw begin?','[']) {
    assert.deepEqual(searchDocuments(docs,query),[]);
  }
});

test('Bij lange tekst blijft de treffer tussen twee korte fragmenten staan', () => {
  const text = 'voor '.repeat(60)+'Vrede '+'erna '.repeat(60);
  const [hit] = searchDocuments(indexDocuments(catalog,{...index,[study.path]:text}),'vrede');
  assert.equal(hit.match,'Vrede');
  assert.equal(hit.before,'…'+'voor '.repeat(12));
  assert.equal(hit.after,' '+'erna '.repeat(12).trimEnd()+'…');
});

test('Een onvolledige zoekindex geeft een laadfout in plaats van ontbrekende treffers', () => {
  for (const invalid of [null, [], {}, {[study.path]:42}]) {
    assert.throws(()=>indexDocuments(catalog,invalid),/zoekindex/);
  }
});
