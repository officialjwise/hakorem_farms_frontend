// @ts-check
/// <reference lib="webworker" />
/**
 * The console's service worker (ADR 0061). The build writes it to dist/sw.js with the three values below
 * filled in (`serviceWorkerPlugin` in vite.config.ts); this file is never served as it stands.
 *
 * One strategy per route class:
 * - A page (a navigation) comes from the network, and from this worker's copy of its document when the
 *   network fails or takes too long: pos.html for /pos and /pos/..., index.html for everything else.
 * - A file this build made (scripts, styles, the font, the manifest, the icons) is cached at install and
 *   served from the cache, then from the network if it is somehow missing.
 * - The API is never touched, nor is any other origin or any other request: the browser sends those as if
 *   there were no worker, so a sale is never answered from a cache.
 *
 * A new version waits. It takes over only when the person chooses to reload (`SKIP_WAITING`), which the
 * till offers only with no sale open, so an update never loses a cart.
 */

/** @type {ServiceWorkerGlobalScope} */
const worker = /** @type {any} */ (self);

const VERSION = '__HK_VERSION__';
/** @type {string[]} */
const PRECACHE = JSON.parse('__HK_PRECACHE__');
/** The API's base, as the build was told it (`HK_API_BASE_URL`). */
const API_BASE = '__HK_API_BASE__';

const CACHE = `hk-console-${VERSION}`;
const PRECACHED = new Set(PRECACHE);
/** How long a page waits for the network before the worker's copy is used: a till on a weak signal. */
const NAVIGATION_TIMEOUT_MS = 4000;

const apiBase = new URL(API_BASE, worker.location.origin);
/** The API's path on this origin, or null when the API is on another one (then it is never seen here). */
const apiPath =
  apiBase.origin === worker.location.origin && apiBase.pathname !== '/'
    ? apiBase.pathname.replace(/\/$/, '')
    : null;

/** Which document a page is: the till's or the back office's (ADR 0030). */
function documentFor(/** @type {string} */ pathname) {
  return pathname === '/pos' || pathname.startsWith('/pos/') ? '/pos.html' : '/index.html';
}

worker.addEventListener('install', (event) => {
  // All or nothing: a worker that could not cache every file never takes over.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)));
});

worker.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('hk-console-') && name !== CACHE)
          .map((name) => caches.delete(name)),
      );
      await worker.clients.claim();
    })(),
  );
});

worker.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void worker.skipWaiting();
});

/** The network, unless it fails, answers 5xx, or is slower than the timeout: then the cached document. */
async function page(/** @type {Request} */ request, /** @type {URL} */ url) {
  const cached = () => caches.match(documentFor(url.pathname), { cacheName: CACHE });
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), NAVIGATION_TIMEOUT_MS);
  });
  try {
    const response = /** @type {Response | null} */ (await Promise.race([fetch(request), timeout]));
    if (response !== null && response.status < 500) return response;
    return (await cached()) ?? response ?? fetch(request);
  } catch (error) {
    const copy = await cached();
    if (copy) return copy;
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

/** The cached file, or the network's if it is somehow missing (and then it is kept). */
async function file(/** @type {Request} */ request, /** @type {string} */ pathname) {
  const cache = await caches.open(CACHE);
  const copy = await cache.match(pathname);
  if (copy) return copy;
  const response = await fetch(request);
  if (response.ok) await cache.put(pathname, response.clone());
  return response;
}

worker.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== worker.location.origin) return;
  if (apiPath !== null && (url.pathname === apiPath || url.pathname.startsWith(`${apiPath}/`))) {
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(page(request, url));
  } else if (PRECACHED.has(url.pathname)) {
    event.respondWith(file(request, url.pathname));
  }
});
