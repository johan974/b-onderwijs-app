import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startRoute } from '../src/leesplek.ts';

const catalog = {
  topics:[{path:'inhoud/gebed.html'}],
  series:[{id:'genade',parts:[{path:'inhoud/genade/gebed.html'}]}]
};

test('De startpagina gebruikt de juiste studie, ook bij identieke bestandsnamen', () => {
  assert.equal(startRoute(catalog,'inhoud/gebed.html'),'onderwerpen/gebed');
  assert.equal(startRoute(catalog,'inhoud/genade/gebed.html'),'series/genade/gebed');
});

test('Bij een eerste bezoek of een verdwenen studie opent de introductie', () => {
  for (const saved of ['','inhoud/verwijderd.html','../gebed.html','over.html']) {
    assert.equal(startRoute(catalog,saved),'introductie');
  }
});
