// The publication script supplies files and version. Isolate other apps on this origin.
const scope = self.registration.scope;
const prefix = 'berea:' + scope + ':';
const current = prefix + version;
const paths = new Set(Object.keys(files).map(name => new URL(name,scope).href));

async function matches(response, expected) {
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
  return actual === expected;
}

async function prepare() {
  const previous = (await caches.keys()).reverse().find(key => key.startsWith(prefix) && key !== current);
  const old = previous && await caches.open(previous);
  const cache = await caches.open(current);

  async function copyOrDownload([name, expected]) {
    const url = new URL(name, scope);
    const cached = await old?.match(url, {ignoreVary:true});
    if (cached?.ok && await matches(cached, expected)) {
      await cache.put(url, cached);
      return;
    }
    const response = await fetch(url, {cache:'no-store', redirect:'error', credentials:'omit'});
    if (!response.ok) throw new Error('Bestand ontbreekt: '+name);
    if (!await matches(response, expected)) throw new Error('Publicatie nog niet compleet: '+name);
    await cache.put(url, response);
  }

  try {
    const entries = Object.entries(files);
    const batchSize = 6;
    for (let i=0; i<entries.length; i+=batchSize) {
      // Finish outstanding writes before discarding an incomplete release.
      const results = await Promise.allSettled(entries.slice(i,i+batchSize).map(copyOrDownload));
      const failure = results.find(result => result.status === 'rejected');
      if (failure) throw failure.reason;
    }
  } catch (error) {
    await caches.delete(current);
    throw error;
  }
}

self.addEventListener('install', event => event.waitUntil(prepare()));
self.addEventListener('message', event => {
  if (event.data === 'bijwerken') event.waitUntil(self.skipWaiting());
});
self.addEventListener('activate', event => event.waitUntil((async () => {
  await self.clients.claim();
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== current) await caches.delete(key);
  }
})()));

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.hash = '';
  if (request.mode === 'navigate') {
    url.search = '';
    if (url.href === scope) url.href = new URL('index.html',scope).href;
  }
  if (!paths.has(url.href)) return;
  event.respondWith(caches.open(current).then(async cache => (await cache.match(url.href, {ignoreVary:true})) || fetch(request)));
});
