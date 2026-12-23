// Offline support: cache the app shell, serve from cache, refresh in background.
const CACHE = 'openkeys-v1'; // bump this when you change files so devices pick up the update
const FILES = [
  './', 'index.html', 'manifest.json', 'css/style.css', 'icons/icon.svg', 'icons/icon-192.png',
  'js/app.js', 'js/audio.js', 'js/input.js', 'js/keyboard.js', 'js/lessons.js', 'js/midifile.js',
  'js/player.js', 'js/quiz.js', 'js/songs.js', 'js/store.js', 'js/theory.js', 'js/ui.js',
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
// Other apps on the same site share this cache storage, so only clear old OpenKeys caches.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('openkeys-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const cached = await c.match(e.request, { ignoreSearch: true });
      const fresh = fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => cached);
      return cached || fresh;
    })
  );
});
