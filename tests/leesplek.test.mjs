import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startRoute, resolveRoute, readingKey } from '../src/leesplek.ts';

const catalog = {
  themes:[
    {id:'onderwerpen',subjects:[{id:'basis',parts:[{path:'inhoud/onderwerpen/basis/gebed.html'}]}]},
    {id:'boeken',subjects:[{id:'genade',parts:[{path:'inhoud/boeken/genade/gebed.html'}]}]},
    {id:'studies',subjects:[{id:'tbd',parts:[{path:'inhoud/studies/tbd/gebed.html'}]}]}
  ]
};

test('Leesplekken blijven uniek bij dezelfde bestandsnaam in verschillende thema’s', () => {
  assert.equal(startRoute(catalog,'inhoud/gebed.html'),'onderwerpen/basis/gebed');
  assert.equal(startRoute(catalog,'inhoud/genade/gebed.html'),'boeken/genade/gebed');
  assert.equal(startRoute(catalog,'inhoud/studies/tbd/gebed.html'),'studies/tbd/gebed');
  assert.equal(readingKey({path:'inhoud/onderwerpen/leven/gebed.html'}),'inhoud/gebed.html');
});

test('Oude bladwijzers openen het juiste onderwerp, boek of hoofdstuk', () => {
  assert.equal(resolveRoute(catalog,'onderwerpen/gebed'),'onderwerpen/basis/gebed');
  assert.equal(resolveRoute(catalog,'series'),'boeken');
  assert.equal(resolveRoute(catalog,'series/genade'),'boeken/genade');
  assert.equal(resolveRoute(catalog,'series/genade/gebed'),'boeken/genade/gebed');
  for (const route of ['onderwerpen','onderwerpen/basis','onderwerpen/basis/gebed','onderwerpen/verdwenen']) {
    assert.equal(resolveRoute(catalog,route),route);
  }
});

test('Bij een eerste bezoek of een verdwenen studie opent de introductie', () => {
  for (const saved of ['','inhoud/verwijderd.html','../gebed.html','over.html']) {
    assert.equal(startRoute(catalog,saved),'introductie');
  }
});
