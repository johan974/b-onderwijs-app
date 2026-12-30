import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const code = await readFile('tools/offline.js','utf8');
const scope = 'https://voorbeeld.nl/onderwijs/';

function runWorker(storage, version, files, download, scopeUrl = scope) {
  const events = {};
  const self = {
    registration:{scope:scopeUrl}, clients:{claim:async()=>{}},
    addEventListener:(name,fn)=>{events[name]=fn;}
  };
  const caches = {
    open:async name=>{
      if (!storage.has(name)) storage.set(name,new Map());
      const map = storage.get(name);
      return {
        put:(url,response)=>map.set(String(url),response),
        match:async url=>map.get(String(url))?.clone()
      };
    },
    delete: key=>storage.delete(key),
    keys:async ()=>[...storage.keys()]
  };
  vm.runInNewContext(code,{version,files,self,crypto,caches,URL,fetch:download});
  function dispatch(type, data={}) {
    let promise;
    const take = value => { promise=value; };
    events[type]({...data,waitUntil:take,respondWith:take});
    return promise;
  }
  return dispatch;
}

test('Zonder server starten in een submap, inclusief hash en zoekparameters', async () => {
  const cache = new Map([['andere-app',new Map()]]);
  const names = ['index.html','media/pad.webp','inhoud/pagina.html','inhoud/hsv.json'];
  const files = await manifestFor(Object.fromEntries(names.map(name=>[name,name])));
  let online = true;
  const worker = runWorker(cache,'1',files,async url=>{
    if (!online) throw Error('Geen verbinding');
    return new Response(url.href.slice(scope.length));
  });
  await worker('install');
  await worker('activate');
  online=false;
  for (const name of [...names,'?start=1#series/test','#onderwerpen','index.html#introductie']) {
    const request = {method:'GET',mode:'navigate',url:scope+name};
    const response = await worker('fetch',{request});
    assert.equal(await response.text(),names.includes(name) ? name : 'index.html');
  }
  // Unchanged files now come from the old cache. Make this release require a new download.
  const changed = await manifestFor({'index.html':'Nieuwe versie'});
  const broken = runWorker(cache,'2',{...files,...changed},async ()=>new Response('Onvolledige versie'));
  await assert.rejects(broken('install'), /compleet/);
  assert.equal(cache.size,2);
  assert.ok(cache.has('andere-app'));
  const first = await worker('fetch',{request:{method:'GET',mode:'navigate',url:scope}});
  assert.equal(await first.text(),'index.html');
});

test('Productie en testversie behouden hun eigen offlinecache bij een update', async () => {
  const storage = new Map();
  const testScope = scope + 'test/';
  const request = url => ({request:{url,method:'GET',mode:'navigate'}});
  async function install(url, text) {
    const manifest = await manifestFor({'index.html':text});
    const worker = runWorker(storage,text,manifest,async () => new Response(text),url);
    await worker('install');
    await worker('activate');
    return worker;
  }

  const live = await install(scope,'productie');
  await install(testScope,'eerste test');
  const preview = await install(testScope,'tweede test');
  assert.equal(storage.size,2);
  assert.equal(live('fetch',request(testScope)),undefined);
  assert.equal(await (await preview('fetch',request(testScope))).text(),'tweede test');
  assert.equal(await (await live('fetch',request(scope))).text(),'productie');
});

async function manifestFor(contents) {
  const files = {};
  for (const [name,text] of Object.entries(contents)) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256',bytes);
    files[name] = Buffer.from(digest).toString('hex');
  }
  return files;
}

test('Bijwerken hergebruikt alleen intacte bestanden uit de eigen offlineversie', async () => {
  const storage = new Map();
  const original = {'index.html':'oud','studie.html':'studie','foto.png':'foto','oud.html':'weg'};
  const first = runWorker(storage,'oud',await manifestFor(original),
    async url=>new Response(original[url.href.slice(scope.length)]));
  await first('install');
  await first('activate');
  const previous = [...storage.values()][0];
  previous.set(scope+'foto.png',new Response('beschadigd'));
  const next = {'index.html':'nieuw','studie.html':'studie','foto.png':'foto','boek.html':'boek'};
  const requests = [];
  const update = runWorker(storage,'nieuw',await manifestFor(next),async url=>{
    const name = url.href.slice(scope.length);
    requests.push(name);
    return new Response(next[name]);
  });
  await update('install');
  assert.deepEqual(requests.sort(),['boek.html','foto.png','index.html']);
  const page = path=>({request:{method:'GET',url:scope+path}});
  assert.equal(await (await first('fetch',page('index.html'))).text(),'oud');
  await update('activate');
  assert.equal(storage.size,1);
  assert.equal(update('fetch',page('oud.html')),undefined);
  for (const [name,body] of Object.entries(next)) {
    assert.equal(await (await update('fetch',page(name))).text(),body);
  }
  assert.equal(requests.length,3);
});

test('De eerste installatie haalt bestanden parallel op met een bovengrens', async () => {
  const files = Object.fromEntries(Array.from({length:15},(_,i)=>[i+'.html','pagina']));
  let inFlight=0, peak=0, count=0;
  const worker = runWorker(new Map(),'nieuw',await manifestFor(files),async ()=>{
    peak = Math.max(peak,++inFlight);
    await Promise.resolve();
    inFlight--;
    count++;
    return new Response('pagina');
  });
  await worker('install');
  assert.equal(count,15);
  assert.equal(peak,6);
});
