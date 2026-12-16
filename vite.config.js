import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: 'roadgpt-offline',
    generateBundle(_options, bundle) {
      const publicAssets = readdirSync('public/assets').map(name => 'assets/' + name)
      const files = ['./', 'manifest.webmanifest', ...Object.keys(bundle), ...publicAssets]
      const hash = createHash('sha256').update(JSON.stringify(files))
      for (const name of ['manifest.webmanifest', ...publicAssets]) hash.update(readFileSync('public/' + name))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
        const SCOPE = new URL(self.registration.scope).pathname;
        const PREFIX = 'roadgpt-' + SCOPE + '-';
        const CACHE = PREFIX + '${hash.digest('hex').slice(0, 12)}';
        const FILES = ${JSON.stringify(files)}.map(file => new URL(file, self.registration.scope).pathname);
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
      ` })
    }
  }],
  server: { proxy: { '/api': 'http://127.0.0.1:3000', '/socket.io': { target: 'http://127.0.0.1:3000', ws: true } } }
})
