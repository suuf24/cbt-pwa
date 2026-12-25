/* Service worker CBT SD - cache shell aplikasi.
   Navigasi memakai network-first agar pembaruan cepat sampai,
   aset statis memakai cache-first agar buka cepat dan tetap jalan offline. */

const VERSI = 'cbt-sd-v1.3.9';
const SHELL = [
  './',
  './index.html',
  './template.html',
  './script.html',
  './apps-script/Code.gs',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './fonts/andika-latin-400.woff2',
  './fonts/andika-latin-700.woff2'
];

self.addEventListener('install', (kejadian) => {
  kejadian.waitUntil(
    Promise.all(
      SHELL.map((url) => caches.open(VERSI).then((c) => c.add(url).catch(() => null)))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (kejadian) => {
  kejadian.waitUntil(
    caches
      .keys()
      .then((daftar) => Promise.all(daftar.filter((k) => k !== VERSI).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (kejadian) => {
  const req = kejadian.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // pastebin/appsscript: tidak di-cache
  if (url.pathname.indexOf('/api/') === 0) return; // proxy API: biar browser/Vercel yang cache

  // Halaman (navigasi): network-first, cadangan cache, lalu index.html
  if (req.mode === 'navigate') {
    const halamanTemplate = /^\/template\/?$/.test(url.pathname);
    const halamanScript = /^\/script\/?$/.test(url.pathname);
    const kunciCache = halamanScript ? './script.html' : (halamanTemplate ? './template.html' : './index.html');
    kejadian.respondWith(
      fetch(req)
        .then((res) => {
          const salin = res.clone();
          caches.open(VERSI).then((c) => c.put(kunciCache, salin)).catch(() => null);
          return res;
        })
        .catch(() =>
          caches
            .match(req)
            .then((h) => h || caches.match(kunciCache))
            .then((h) => h || caches.match('./index.html'))
            .then((h) => h || new Response('Offline', { status: 503 }))
        )
    );
    return;
  }

  // Aset lain: cache-first
  kejadian.respondWith(
    caches.match(req).then(
      (h) =>
        h ||
        fetch(req).then((res) => {
          if (res.ok) {
            const salin = res.clone();
            caches.open(VERSI).then((c) => c.put(req, salin)).catch(() => null);
          }
          return res;
        })
    )
  );
});
