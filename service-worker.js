// ===============================
// 🧩 Skill for Future — Service Worker
// Offline caching + update handling
// ===============================

const CACHE_NAME = "skill-for-future-v2"; // 🔹 bump version when you change files
const ASSETS_TO_CACHE = [
  "/",
  "/index.html",
  "/style.css",
  "/script.js",
  "/manifest.json",
  "/images/icon-192.png",
  "/images/icon-512.png",
  "/images/icon-512-maskable.png",
  "/sounds/background.mp3",
  "/sounds/correct.mp3",
  "/sounds/wrong.mp3",
  "/sounds/click.mp3",
  "/sounds/levelup.mp3"
];

// ✅ INSTALL — Cache all app assets
self.addEventListener("install", event => {
  console.log("📦 Installing Skill for Future service worker...");
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => {
      console.log("🗂️ Caching assets...");
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
  self.skipWaiting(); // activate immediately
});

// ✅ ACTIVATE — Clean old cache versions
self.addEventListener("activate", event => {
  console.log("⚡ Activating new service worker...");
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.map(key => {
          if (key !== CACHE_NAME) {
            console.log("🧹 Removing old cache:", key);
            return caches.delete(key);
          }
        })
      )
    )
  );
  self.clients.claim();
});

// ✅ FETCH — Serve from cache first, fallback to network
self.addEventListener("fetch", event => {
  event.respondWith(
    caches.match(event.request).then(cachedResponse => {
      // Return cached response if found
      if (cachedResponse) {
        return cachedResponse;
      }

      // Else fetch from network and cache dynamically
      return fetch(event.request)
        .then(networkResponse => {
          if (
            !networkResponse ||
            networkResponse.status !== 200 ||
            networkResponse.type === "opaque"
          ) {
            return networkResponse;
          }

          const clonedResponse = networkResponse.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(event.request, clonedResponse);
          });
          return networkResponse;
        })
        .catch(() =>
          // Optional fallback (for offline.html if needed)
          caches.match("/index.html")
        );
    })
  );
});

// ✅ Listen for manual refresh trigger
self.addEventListener("message", event => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});