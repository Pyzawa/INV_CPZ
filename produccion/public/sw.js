// Deja abrir la app sin señal: primero la red y, si falla, la última copia guardada.
const CACHE = 'produccion-v1';
const ARCHIVOS = ['/', '/estilo.css', '/registro.js', '/comun.js', '/calculo.js', '/guardado.js', '/formulario.js', '/icono.svg', '/manifest.webmanifest'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || !ARCHIVOS.includes(url.pathname)) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); caches.open(CACHE).then((c) => c.put(url.pathname, copia)); }
    return r;
  }).catch(() => caches.match(url.pathname)));
});
