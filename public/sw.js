/*
 * The service worker of Quotes. It does three things and nothing else:
 *
 *  1. It makes the site installable and gives it a page to show when there is no network, instead of the
 *     browser's own error page (offline.html, kept from the install).
 *  2. It keeps the build's static files (scripts, styles, fonts: /_next/static/, whose names change with
 *     their content) and the icons, so a second visit and a launch from the home screen do not fetch them again.
 *  3. It leaves everything else alone. A page is never kept: accounts, creations and the back office are
 *     private, and a page kept on a shared phone would still be there after somebody signed out. Nothing that
 *     is not a GET, nothing under /api/, nothing from another site goes through here.
 *
 * Change VERSION when this file changes in a way the old caches must not survive.
 */
const VERSION = "v1";
const STATIC_CACHE = `quotes-static-${VERSION}`;
const OFFLINE_CACHE = `quotes-offline-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const PRECACHE = [OFFLINE_URL, "/offline.css", "/offline.js", "/icons/icon-192.png", "/icons/icon-512.png"];
const STATIC_LIMIT = 150;

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(OFFLINE_CACHE);
      await cache.addAll(PRECACHE);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      // Caches of earlier versions are dropped.
      for (const name of await caches.keys()) {
        if (name.startsWith("quotes-") && name !== STATIC_CACHE && name !== OFFLINE_CACHE) await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});

/** The oldest files go first when there are too many: every build has files of its own. */
async function trim(cache) {
  const keys = await cache.keys();
  if (keys.length > STATIC_LIMIT) await Promise.all(keys.slice(0, keys.length - STATIC_LIMIT).map((key) => cache.delete(key)));
}

async function fromCacheOrNetwork(request) {
  const cache = await caches.open(STATIC_CACHE);
  const kept = await cache.match(request);
  if (kept) return kept;
  const response = await fetch(request);
  if (response.ok && response.type === "basic") {
    await cache.put(request, response.clone());
    await trim(cache);
  }
  return response;
}

/** The offline page's own files (and the icons that went with the install) come from what the install kept, not from a network that may be down. */
async function fromInstall(request) {
  const cache = await caches.open(OFFLINE_CACHE);
  return (await cache.match(request)) || fetch(request);
}

async function pageOrOfflinePage(request) {
  try {
    return await fetch(request);
  } catch {
    // The network failed (not "the server said no": that answer is passed on as it is).
    const cache = await caches.open(OFFLINE_CACHE);
    return (await cache.match(OFFLINE_URL)) || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(pageOrOfflinePage(request));
    return;
  }
  if (PRECACHE.includes(url.pathname)) {
    event.respondWith(fromInstall(request));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(fromCacheOrNetwork(request));
  }
  // Anything else: not handled here, the browser goes to the network as usual.
});
