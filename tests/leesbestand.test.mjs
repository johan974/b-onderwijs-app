import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readBackup, readingBackup } from '../src/leesbestand.ts';

test('Leesgegevens gaan mee naar een ander apparaat zonder voorstellen of sessies',async ()=>{
  const path = 'inhoud/studies/geloof/deel-1.html';
  const personal = new Map([
    ['thema','nacht'],['grootte','30'],['rubriek','studies'],['laatste-studie',path],
    ['verder/studies',path],['positie:'+path,'987'],['gelezen:'+path,'ja'],
    ['onderwerpen','inhoud/oud.html'],['series/boek','inhoud/boek/oud.html']
  ]);
  const all = new Map([...personal,['review:concept','privé'],['editor','42'],['session','privé']]);
  const file = readingBackup(all,new Date(2027,0,3,4,5,6));
  assert.ok(file instanceof File);
  assert.equal(file.name,'berea-student-20270103-040506.json');
  assert.equal(file.type,'application/json');
  assert.deepEqual(await readBackup(file),{values:personal,skipped:0});
  const defaults = await readBackup(readingBackup(new Map()));
  assert.deepEqual(Object.fromEntries(defaults.values),{thema:'dag',grootte:'19'});
});

test('Oudere back-ups behouden bruikbare waarden en slaan onbekende gegevens over',async ()=>{
  const data = {grootte:21,'positie:inhoud/oud.html':0,'gelezen:inhoud/oud.html':'ja',
    thema:'onbekend',session:'privé','review:concept':'tekst',extra:{}};
  for (const format of ['berea-leesgegevens','berea-leesgegevens-v0','berea-leesgegevens-v1']) {
    const file = new Blob([JSON.stringify({format,data,datum:'2026-01-01'})]);
    const {values,skipped} = await readBackup(file);
    assert.deepEqual(Object.fromEntries(values),{grootte:'21','positie:inhoud/oud.html':'0','gelezen:inhoud/oud.html':'ja'});
    assert.equal(skipped,4);
  }
});

test('Een onherkenbaar bestand of een back-up zonder bruikbare gegevens wordt geweigerd',async ()=>{
  const backup = JSON.parse(await readingBackup(new Map()).text());
  for (const invalid of [{thema:'ander'},{grootte:19.2},{grootte:'31'},{grootte:'15'},
    {'positie:inhoud/oud.html':'-1'},{'gelezen:inhoud/oud.html':'nee'},
    {'laatste-studie':'../privé.html'},{'review:concept':'tekst'},{constructor:'waarde'}]) {
    await assert.rejects(readBackup(new Blob([JSON.stringify({...backup,data:invalid})])),/Geen bruikbare/);
  }
  for (const bad of [null,{},[],{...backup,format:'v2'},{...backup,data:[]},{...backup,format:[backup.format]}]) {
    await assert.rejects(readBackup(new Blob([JSON.stringify(bad)])),/Ongeldig/);
  }
  await assert.rejects(readBackup(new Blob(['{'])),/Ongeldig/);
  await assert.rejects(readBackup(new Blob([new Uint8Array(2*1024*1024+1)])),/2 MB/);
});
