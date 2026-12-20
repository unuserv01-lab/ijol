// Ijol service worker — cache app shell, never cache API calls.
var CACHE_NAME = "ijol-v12-navfix-20261220";
var APP_SHELL = [
  "/",
  "/index.html",
  "/style.css",
  "/data.js",
  "/app.js",
  "/auth.js",
  "/exchange.js",
  "/en.js",
  "/prefs.js",
  "/auth.css",
  "/legal/index.html",
  "/legal/syarat.html",
  "/legal/privasi.html",
  "/legal/pedoman-komunitas.html",
  "/legal/keselamatan.html",
  "/legal/sengketa.html",
  "/legal/legal.css",
  "/legal/en.js",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
  "/hero-lampion.webp"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(APP_SHELL);
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key !== CACHE_NAME) return caches.delete(key);
      }));
    })
  );
  self.clients.claim();
});

self.addEventListener("fetch", function (event) {
  var url = new URL(event.request.url);
  // Network-only: Supabase / API calls must never be cached.
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf("/rest/") === 0) return;
  event.respondWith(
    caches.match(event.request).then(function (cached) {
      if (cached) return cached;
      return fetch(event.request).then(function (response) {
        if (response && response.status === 200 && event.request.method === "GET") {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(event.request, copy);
          });
        }
        return response;
      });
    })
  );
});
