// Enkel offline-støtte: appens egne filer lagres; kart, terreng og værdata hentes alltid fra nett.
const V = 'turvaer-v11';
const SHELL = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/spots.js', 'js/sun.js', 'js/weather.js', 'js/dem.js', 'js/shadow-worker.js', 'js/ut.js', 'js/air.js', 'js/places.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // Nett først (alltid nyeste versjon), lagret kopi når du er offline
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(V).then((ca) => ca.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
