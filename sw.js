// FonoGest Móvil · service worker: guarda la app y los formularios para que abra y funcione en modo avión.
// Cambia VERSION al publicar cambios: el teléfono descarga la versión nueva la próxima vez que abra la app con internet.
const VERSION = 'fgm-2026-12-06-082400';
const ARCHIVOS = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'js/almacen.js', 'js/pin.js', 'js/nube.js', 'js/sobre.js', 'js/cedula.js',
  'js/formulario.js', 'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/apple-touch-icon.png', 'forms/index.json'];

// Además de la app, todos los formularios que lista forms/index.json (anamnesis por edad y tests): así un formulario nuevo no exige
// cambiar este archivo, solo publicarlo desde FonoGest.
self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(async c => {
    await c.addAll(ARCHIVOS);
    const indice = await (await c.match('forms/index.json')).json();
    await c.addAll(indice.formularios.map(f => `forms/${encodeURIComponent(f.form_id)}.json`));
  }).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(nombres => Promise.all(nombres.filter(n => n !== VERSION).map(n => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return;   // el buzón (Supabase) nunca pasa por la caché
  if (url.pathname.includes('/forms/')) {
    // formularios: se responde con lo guardado y se actualiza en segundo plano
    e.respondWith(caches.open(VERSION).then(async c => {
      const guardado = await c.match(e.request);
      const red = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(() => guardado);
      return guardado || red;
    }));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request)));
});
