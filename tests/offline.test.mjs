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
  const files = {};
  for (const name of names) {
    const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(name));
    files[name] = Buffer.from(digest).toString('hex');
  }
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
  const broken = runWorker(cache,'2',files,async ()=>new Response('Onvolledige versie'));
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
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256',bytes);
    const manifest = {'index.html':Buffer.from(digest).toString('hex')};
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
