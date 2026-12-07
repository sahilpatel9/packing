// Service worker: keeps every file of the app in step after an update.
//
// Without it, the browser keeps each file for up to ten minutes on its own clock, so right
// after an update the page can be new while the code behind it is still old. Here every file
// of the app is checked with the server each time (a cheap "has this changed?" request), and
// the last good copy is kept so the app still opens with no connection.
//
// Only this site's own files are handled. Weather requests and fonts go straight to the network.

const CACHE = 'packing-files-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(freshFirst(request));
});

async function freshFirst(request) {
  try {
    const fresh = await fetch(request.url, { cache: 'no-cache' });
    if (fresh.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(request.url, fresh.clone());
    }
    return fresh;
  } catch (err) {
    // Offline: fall back to the copy saved last time.
    const saved = await caches.match(request.url, { ignoreSearch: request.mode === 'navigate' });
    if (saved) return saved;
    throw err;
  }
}
