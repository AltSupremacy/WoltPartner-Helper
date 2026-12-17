/* Service worker для офлайн-работы приложения.
   Все пути строятся относительно расположения sw.js, поэтому работает и в подпапке GitHub Pages. */

const VERSION = 'v2';
const CACHE_PREFIX = 'wolt-courier-cache-';
const CACHE_NAME = CACHE_PREFIX + VERSION;

const BASE = new URL('./', self.location.href).href;
const INDEX_URL = BASE + 'index.html';

const PRECACHE_URLS = [
  BASE,
  INDEX_URL,
  BASE + 'manifest.webmanifest',
  BASE + 'icons/icon-192.png',
  BASE + 'icons/icon-512.png',
  BASE + 'icons/icon-maskable-512.png',
  BASE + 'icons/apple-touch-icon.png'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) {
        return cache.addAll(PRECACHE_URLS.map(function (url) {
          return new Request(url, { cache: 'reload' });
        }));
      })
      .then(function () {
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.map(function (key) {
          if (key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return null;
        }));
      })
      .then(function () {
        return self.clients.claim();
      })
  );
});

self.addEventListener('fetch', function (event) {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Страницы: сначала сеть (свежая версия при наличии интернета), при сбое — кеш.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-cache' })
        .then(function (response) {
          if (response && response.ok && !response.redirected) {
            const copy = response.clone();
            event.waitUntil(
              caches.open(CACHE_NAME).then(function (cache) {
                return Promise.all([
                  cache.put(INDEX_URL, copy.clone()),
                  cache.put(BASE, copy)
                ]);
              }).catch(function () {})
            );
          }
          return response;
        })
        .catch(function () {
          return caches.match(INDEX_URL)
            .then(function (cached) {
              return cached || caches.match(BASE);
            })
            .then(function (cached) {
              if (cached) return cached;
              return new Response(
                '<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Нет сети</title><p style="font-family:sans-serif;padding:24px;line-height:1.5">Нет подключения к интернету, а сохранённая копия приложения не найдена. Откройте приложение при наличии интернета.</p></html>',
                { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
              );
            });
        })
    );
    return;
  }

  // Остальные файлы: сразу из кеша, в фоне — обновление из сети.
  event.respondWith(
    caches.match(request).then(function (cached) {
      const networkPromise = fetch(request).then(function (response) {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            return cache.put(request, copy);
          }).catch(function () {});
        }
        return response;
      });

      if (cached) {
        event.waitUntil(networkPromise.catch(function () {}));
        return cached;
      }

      return networkPromise.catch(function () {
        return new Response('', { status: 503, statusText: 'Offline' });
      });
    })
  );
});
