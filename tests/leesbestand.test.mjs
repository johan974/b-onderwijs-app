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
  const file = readingBackup(all);
  assert.equal(file.type,'application/json');
  assert.deepEqual(await readBackup(file),personal);
  assert.deepEqual(Object.fromEntries(await readBackup(readingBackup(new Map()))),{thema:'dag',grootte:'19'});
});

test('Een fout in één waarde blokkeert de volledige import',async ()=>{
  const backup = JSON.parse(await readingBackup(new Map()).text());
  for (const invalid of [{thema:'ander'},{grootte:19},{grootte:'31'},{grootte:'15'},
    {'positie:inhoud/oud.html':'-1'},{'gelezen:inhoud/oud.html':'nee'},
    {'laatste-studie':'../privé.html'},{'review:concept':'tekst'},{constructor:'waarde'}]) {
    const data = {...backup.data,...invalid};
    await assert.rejects(readBackup(new Blob([JSON.stringify({...backup,data})])),/Ongeldig/);
  }
  for (const bad of [null,{},[],{...backup,format:'v2'},{...backup,data:{}},{...backup,editor:'42'}]) {
    await assert.rejects(readBackup(new Blob([JSON.stringify(bad)])),/Ongeldig/);
  }
  await assert.rejects(readBackup(new Blob(['{'])),/Ongeldig/);
  await assert.rejects(readBackup(new Blob([new Uint8Array(2*1024*1024+1)])),/2 MB/);
});
