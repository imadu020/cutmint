/* CutMint service worker — offline tools.
   Strategy: precache the editor shell only (guide pages and music tracks are runtime-cached when visited/played) on install; navigations are
   network-first (fresh pages online, cached copy offline); same-origin
   static assets are stale-while-revalidate. Ads and analytics are never
   intercepted or cached (and the FFmpeg CDN engine is the one cross-origin exception, cache-first after first online use), so ad code can never go stale
   in this cache. Bump VERSION when the precache list changes. */
const VERSION = 'v6-20261217search-rounded18';
const SHELL_CACHE = 'cutmint-shell-' + VERSION;
const RUNTIME_CACHE = 'cutmint-runtime-v1';
const FFMPEG_CACHE = 'cutmint-ffmpeg-v1'; /* kept across shell updates: the engine is ~32 MB */
const KEEP_CACHES = [SHELL_CACHE, RUNTIME_CACHE, FFMPEG_CACHE];
const PRECACHE = [
  "/",
  "/404.html",
  "/assets/css/showcase.css",
  "/assets/css/style.css?v=rounded18",
  "/assets/js/analysis.js",
  "/assets/js/app.js",
  "/assets/js/autoedit.js",
  "/assets/js/beatgrid.js",
  "/assets/js/bin.js",
  "/assets/js/bundle.js",
  "/assets/js/captions.js",
  "/assets/js/core.js",
  "/assets/js/export.js",
  "/assets/js/ffargs.js",
  "/assets/js/ffworker/const.js",
  "/assets/js/ffworker/errors.js",
  "/assets/js/ffworker/worker.js",
  "/assets/js/ffwrap.js",
  "/assets/js/filters.js",
  "/assets/js/preview.js",
  "/assets/js/projects.js",
  "/assets/js/shell.js",
  "/assets/js/showcase.js",
  "/assets/js/state.js",
  "/assets/js/textstyles.js",
  "/assets/js/timeline.js",
  "/assets/js/voiceover.js",
  "/assets/js/pwa.js",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png",
  "/favicon-48.png",
  "/favicon.ico",
  "/logo.svg"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('cutmint-') && !KEEP_CACHES.includes(k))
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function putInCache(cacheName, request, response) {
  if (!response || (response.status !== 200 && response.type !== 'opaque')) return Promise.resolve();
  const copy = response.clone();
  return caches.open(cacheName).then((c) => c.put(request, copy)).catch(() => {});
}

/* Navigations: network-first so online visitors always get the fresh
   page (and the fresh copy replaces the cached one); offline, serve
   the cached page, else the cached 404 page. */
function handleNavigate(request, url) {
  return fetch(request).then((response) => {
    if (response && response.ok) putInCache(RUNTIME_CACHE, request, response);
    return response;
  }).catch(async () => {
    const hit = await caches.match(request, { ignoreSearch: true })
      || (url.pathname.endsWith('/') ? null : await caches.match(url.pathname + '/', { ignoreSearch: true }));
    if (hit) return hit;
    const notFound = await caches.match('/404.html');
    if (notFound) return notFound;
    return new Response('You are offline and this page was not saved yet.', {
      status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  });
}

/* Same-origin static assets: serve the cached copy instantly, refresh
   it in the background for next time. */
function handleAsset(request) {
  return caches.match(request).then((hit) => {
    const network = fetch(request).then((response) => {
      putInCache(RUNTIME_CACHE, request, response);
      return response;
    });
    if (hit) { network.catch(() => {}); return hit; }
    return network;
  });
}

/* Google Fonts: stylesheet stale-while-revalidate, font files are
   immutable so cache-first. Without this the tools still work offline,
   just in a fallback font. */
function handleFont(request, url) {
  if (url.hostname === 'fonts.gstatic.com') {
    return caches.match(request).then((hit) => hit || fetch(request).then((response) => {
      putInCache(RUNTIME_CACHE, request, response);
      return response;
    }));
  }
  return handleAsset(request);
}

/* FFmpeg.wasm engine from the pinned CDN (see assets/js/ffwrap.js):
   cache-first in its own cache, filled only after the first online
   analysis/export that actually loads it. The versions are pinned in
   the URL, so a cached copy can never be the wrong version. If the
   engine was never loaded online, offline export honestly cannot run
   — the badge in assets/js/pwa.js says so. */
function handleFfmpeg(request) {
  return caches.match(request).then((hit) => hit || fetch(request).then((response) => {
    putInCache(FFMPEG_CACHE, request, response);
    return response;
  }));
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    if ((url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'unpkg.com')
        && url.pathname.includes('/@ffmpeg/')) {
      event.respondWith(handleFfmpeg(request));
      return;
    }
    if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
      event.respondWith(handleFont(request, url));
    }
    /* Everything else cross-origin (ads, analytics) is
       left completely alone: no interception, no caching. */
    return;
  }

  /* Ad loader: never intercept, never cache — ads stay exactly as
     served, online or not at all. */
  if (url.pathname === '/assets/js/ads.js') return;

  if (request.mode === 'navigate') {
    event.respondWith(handleNavigate(request, url));
    return;
  }

  /* Media range requests: serve a fully cached copy if we have one
     (e.g. a music track fetched in full before), otherwise let the
     network handle the range — 206 responses are never cached. */
  if (request.headers.has('range')) {
    event.respondWith(caches.match(request.url).then((hit) => hit || fetch(request)));
    return;
  }

  event.respondWith(handleAsset(request));
});
