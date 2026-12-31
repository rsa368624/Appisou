'use strict';

/*
 * Service worker da versão iPhone (PWA) da iSOU.
 *
 * Segurança e atualização:
 * - guarda somente o esqueleto do PWA, o manifest e os ícones;
 * - iphone.html e offline.html são buscados na rede primeiro, para a
 *   versão nova chegar ao abrir com internet;
 * - index.html, TV, Central, boleto, conta, APIs e qualquer outro
 *   endereço passam direto pela rede, sem entrar no cache.
 */
const CACHE_NAME = 'isou-iphone-v1';
const SHELL_FILES = [
  './iphone.html',
  './offline.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png'
];

function pathEndsWith(url, suffix) {
  return url.pathname.endsWith(suffix);
}

function isShellPage(url) {
  return pathEndsWith(url, '/iphone.html') ||
    pathEndsWith(url, '/offline.html');
}

function isStaticShellAsset(url) {
  return pathEndsWith(url, '/manifest.webmanifest') ||
    /\/icons\/(icon-192|icon-512|maskable-512|apple-touch-icon)\.png$/.test(url.pathname);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names
        .filter((name) => name.startsWith('isou-iphone-') && name !== CACHE_NAME)
        .map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Tudo que não for o esqueleto do PWA passa direto: site principal,
  // TV, Central do Assinante, boleto/conta, APIs, version.json e APK.
  if (!isShellPage(url) && !isStaticShellAsset(url)) return;

  if (isShellPage(url)) {
    // Rede primeiro: atualização automática ao abrir com internet.
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request, { ignoreSearch: true });
          if (cached) return cached;
          return caches.match('./offline.html');
        })
    );
    return;
  }

  // Manifest e ícones: responde rápido do cache e atualiza em segundo plano.
  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
