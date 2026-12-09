const PRECACHE_MANIFEST = [];
const PRECACHE_BUILD = 'dev';
const CACHE_PREFIX = 'brother-lpg-';
const PRECACHE_URLS = new Set(PRECACHE_MANIFEST.map((entry) => entry.url));
const STATIC_EXTENSION = /\.(?:js|mjs|jsx|css|woff2?|ttf|otf|eot|svg|png|jpe?g|gif|webp|ico|webmanifest)$/i;

function precacheName() {
  return `${CACHE_PREFIX}precache-${PRECACHE_BUILD}`;
}

function runtimeName() {
  return `${CACHE_PREFIX}runtime-${PRECACHE_BUILD}`;
}

function manifestEntries() {
  if (PRECACHE_MANIFEST.length) return PRECACHE_MANIFEST;
  return [
    { url: '/', revision: 'dev' },
    { url: '/index.html', revision: 'dev' },
  ];
}

function mustBypass(url) {
  if (url.origin !== self.location.origin) return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;
  if (url.pathname === '/sw.js') return true;
  if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return true;
  if (url.pathname === '/auth' || url.pathname.startsWith('/auth/')) return true;
  return false;
}

function storedHeaders(response, contentType) {
  const headers = new Headers();
  const type = contentType || response.headers.get('content-type');
  if (type) headers.set('Content-Type', type);
  return headers;
}

function shellMatchesBuild(html) {
  const references = [...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)].map((match) => match[1].split('?')[0]);
  return references.every((assetUrl) => !assetUrl.startsWith('/assets/') || PRECACHE_URLS.has(assetUrl));
}

function shellResponse(text, response) {
  return new Response(text, {
    status: 200,
    statusText: 'OK',
    headers: storedHeaders(response, 'text/html; charset=utf-8'),
  });
}

async function asCacheable(response, urlPath) {
  if (!response || response.status !== 200) return null;
  const type = (response.headers.get('content-type') || '').toLowerCase();
  if (urlPath === '/' || urlPath === '/index.html') {
    if (!type.includes('text/html')) return null;
    const text = await response.text();
    if (!/id=["']root["']/.test(text) || !shellMatchesBuild(text)) return null;
    return shellResponse(text, response);
  }
  if (type.includes('text/html')) return null;
  if (/\.(?:js|mjs|jsx)$/i.test(urlPath) && !type.includes('javascript') && !type.includes('ecmascript')) {
    return null;
  }
  if (/\.css$/i.test(urlPath) && !type.includes('css')) return null;
  const body = await response.blob();
  return new Response(body, {
    status: 200,
    statusText: 'OK',
    headers: storedHeaders(response),
  });
}

async function precacheOne(cache, url) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch(url, {
        method: 'GET',
        cache: 'reload',
        credentials: 'same-origin',
        redirect: 'follow',
        headers: { 'X-Brother-Lpg-Precache': '1' },
      });
      const stored = await asCacheable(response, url === '/' ? '/' : url);
      if (!stored) continue;
      await cache.put(url, stored);
      return true;
    } catch (error) {
      console.warn('[brother-lpg] Precache attempt failed', url, error);
    }
  }
  return false;
}

async function precacheAll() {
  const cache = await caches.open(precacheName());
  const entries = manifestEntries();
  const pending = [...entries];
  const failures = [];
  const workers = Array.from({ length: Math.min(6, pending.length) }, async () => {
    while (pending.length) {
      const entry = pending.shift();
      const cached = await precacheOne(cache, entry.url);
      if (!cached) failures.push(entry.url);
    }
  });
  await Promise.all(workers);
  if (failures.length) {
    console.error('[brother-lpg] Precache incomplete', failures);
    throw new Error(`Precache incomplete: ${failures.join(', ')}`);
  }
  console.info('[brother-lpg] Precache complete', PRECACHE_BUILD, entries.length);
}

async function cachedShell() {
  const precache = await caches.open(precacheName());
  return (await precache.match('/index.html')) || (await precache.match('/'));
}

async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    const type = (response.headers.get('content-type') || '').toLowerCase();
    if (response.status === 200 && type.includes('text/html')) {
      const text = await response.clone().text();
      const validShell = /id=["']root["']/.test(text);
      if (validShell && shellMatchesBuild(text)) {
        const shell = shellResponse(text, response);
        const precache = await caches.open(precacheName());
        await precache.put('/index.html', shell.clone());
        await precache.put('/', shell.clone());
        return shell;
      }
      if (validShell) return shellResponse(text, response);
    }
    const cached = await cachedShell();
    if (cached) return cached;
    return response;
  } catch (error) {
    const cached = await cachedShell();
    if (cached) return cached;
    console.warn('[brother-lpg] Navigation failed and no shell is cached', error);
    return new Response('Brother LPG is not available offline yet.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

async function cacheFirst(request) {
  const url = new URL(request.url);
  const precache = await caches.open(precacheName());
  const cached = await precache.match(request, { ignoreSearch: true });
  if (cached) return cached;
  const runtime = await caches.open(runtimeName());
  try {
    const response = await fetch(request);
    const stored = await asCacheable(response.clone(), url.pathname);
    if (!stored) return response;
    await runtime.put(request, stored.clone());
    return stored;
  } catch (error) {
    const fallback = await runtime.match(request, { ignoreSearch: true });
    if (fallback) return fallback;
    console.warn('[brother-lpg] Cached asset missing while offline', url.pathname, error);
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

async function networkFirstStatic(request) {
  const url = new URL(request.url);
  const runtime = await caches.open(runtimeName());
  try {
    const response = await fetch(request);
    const stored = await asCacheable(response.clone(), url.pathname);
    if (!stored) return response;
    await runtime.put(request, stored.clone());
    return stored;
  } catch (error) {
    const precache = await caches.open(precacheName());
    const fallback = (await runtime.match(request, { ignoreSearch: true }))
      || (await precache.match(request, { ignoreSearch: true }));
    if (fallback) return fallback;
    console.warn('[brother-lpg] Static asset unavailable offline', url.pathname, error);
    return new Response('', { status: 504, statusText: 'Offline' });
  }
}

self.addEventListener('install', (event) => {
  console.info('[brother-lpg] Service worker installing', PRECACHE_BUILD);
  event.waitUntil(precacheAll().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keep = new Set([precacheName(), runtimeName()]);
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => {
      if (key.startsWith(CACHE_PREFIX) && !keep.has(key)) {
        console.info('[brother-lpg] Removing outdated cache', key);
        return caches.delete(key);
      }
      return undefined;
    }));
    await self.clients.claim();
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    windows.forEach((client) => {
      client.postMessage({ type: 'BROTHER_LPG_ACTIVATED', build: PRECACHE_BUILD });
    });
    console.info('[brother-lpg] Service worker activated', PRECACHE_BUILD);
  })());
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'BROTHER_LPG_SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data?.type !== 'BROTHER_LPG_PRECACHE_STATUS') return;
  event.waitUntil((async () => {
    const cache = await caches.open(precacheName());
    const missing = [];
    for (const entry of manifestEntries()) {
      const hit = await cache.match(entry.url);
      if (!hit) missing.push(entry.url);
    }
    event.source?.postMessage({
      type: 'BROTHER_LPG_PRECACHE_STATUS_RESULT',
      id: event.data.id,
      build: PRECACHE_BUILD,
      total: manifestEntries().length,
      missing,
    });
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (request.headers.get('X-Brother-Lpg-Precache') === '1') return;

  const url = new URL(request.url);
  if (mustBypass(url)) return;

  if (request.mode === 'navigate' || request.destination === 'document') {
    event.respondWith(handleNavigation(request));
    return;
  }

  if (url.pathname.startsWith('/assets/') || PRECACHE_URLS.has(url.pathname)) {
    event.respondWith(cacheFirst(request));
    return;
  }

  if (STATIC_EXTENSION.test(url.pathname)) {
    event.respondWith(networkFirstStatic(request));
  }
});
