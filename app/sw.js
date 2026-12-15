
        const SCOPE = new URL(self.registration.scope).pathname;
        const PREFIX = 'roadgpt-' + SCOPE + '-';
        const CACHE = PREFIX + '9a23e5afd26a';
        const FILES = ["./","manifest.webmanifest","assets/index-uW38I9MW.js","assets/SpendingChart-BzLSoXBB.js","assets/index-Dxo63lDO.css","assets/inter-cyrillic-ext-wght-normal-msQlbvh4.woff2","assets/inter-cyrillic-wght-normal-2agz58b6.woff2","assets/inter-greek-ext-wght-normal-B3KD7d9_.woff2","assets/inter-greek-wght-normal-Cya7PFu9.woff2","assets/inter-latin-ext-wght-normal-D1UEuuI2.woff2","assets/inter-latin-wght-normal-B-_oQOMI.woff2","assets/inter-vietnamese-wght-normal-DhWuCktV.woff2","assets/manrope-cyrillic-wght-normal-DfGDO6bq.woff2","assets/manrope-greek-wght-normal-DYTlBpHj.woff2","assets/manrope-latin-ext-wght-normal-C-cYlMBm.woff2","assets/manrope-latin-wght-normal-B6Sd7_ZV.woff2","assets/manrope-vietnamese-wght-normal-CYN2vEce.woff2","assets/ghats.webp","assets/global-land.geojson","assets/icon-192.png","assets/icon-512.png","assets/icon.svg","assets/western-india.geojson"].map(file => new URL(file, self.registration.scope).pathname);
        self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting())));
        self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
        self.addEventListener('fetch', event => {
          const url = new URL(event.request.url);
          if (event.request.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith(SCOPE) || url.pathname.startsWith(SCOPE + 'api/') || url.pathname.startsWith(SCOPE + 'socket.io/')) return;
          if (event.request.mode === 'navigate') {
            event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then(cache => cache.match(SCOPE))));
          } else if (FILES.includes(url.pathname)) {
            event.respondWith(caches.open(CACHE).then(cache => cache.match(url.pathname)).then(response => response || fetch(event.request)));
          }
        });
      