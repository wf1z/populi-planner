// ============================================================================
// POPULI PLANNER SERVICE WORKER (sw.js)
// Safe Network-First Cache Strategy for PWA
// Never caches Firestore / Firebase Auth / Google APIs.
// ============================================================================

// Generated at release time; falls back safely to 'dev' in local environments
let swVersion = 'dev';
try {
  importScripts('sw-version.js');
  if (typeof self.__POPULI_SW_VERSION === 'string' && self.__POPULI_SW_VERSION.trim()) {
    swVersion = self.__POPULI_SW_VERSION.trim();
  }
} catch (e) {
  swVersion = 'dev';
}

const CACHE_NAME = 'populi-cache-v7-' + swVersion;

// Static app shell resources to pre-cache on install for offline boot
const PRECACHE_RESOURCES = [
  './',
  './index.html',
  './offline.html',
  './styles.css',
  './manifest.webmanifest',
  './favicon.ico',
  './app.js',
  './themes.js',
  './game.js',
  './pwa.js',
  './guide.js',
  './welcome.js',
  './motion.js',
  './essentials.js',
  './report.js',
  './storage.js',
  './courses.js',
  './schedule.js',
  './calendar.js',
  './archive.js',
  './ics.js',
  './auth.js',
  './firebase-config.js',
  './firebase.js',
  './data/assignments.js',
  './icons/icon-192.png',
  './icons/icon-192-maskable.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png'
];

// Domains/patterns that MUST NEVER be cached (Cloud DB, Realtime Sync, Auth endpoints)
const BYPASS_CACHE_PATTERNS = [
  'firestore.googleapis.com',
  'firebaseio.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'accounts.google.com',
  'apis.google.com',
  'gstatic.com'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(PRECACHE_RESOURCES).catch((err) => {
        console.warn('[SW] Pre-caching non-fatal warning:', err);
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('[SW] Deleting obsolete cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;

  // Only intercept GET requests
  if (req.method !== 'GET') {
    return;
  }

  const url = new URL(req.url);

  // Bypass cache completely for Firebase/Firestore/Google Auth and live version metadata
  const shouldBypass = BYPASS_CACHE_PATTERNS.some((pattern) => url.hostname.includes(pattern)) ||
    url.pathname.endsWith('/version.json') ||
    url.pathname.endsWith('/sw-version.js');
  if (shouldBypass) {
    return;
  }

  // Network-First strategy for local application assets
  event.respondWith(
    fetch(req)
      .then((networkResponse) => {
        // If successful, update the cache in the background
        if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(req, responseClone);
          });
        }
        return networkResponse;
      })
      .catch(async () => {
        // Network failed (offline): Attempt cache match
        const cachedResponse = await caches.match(req);
        if (cachedResponse) {
          return cachedResponse;
        }

        // If this is a page navigation request and not in cache, fallback to index.html or offline.html
        if (req.mode === 'navigate') {
          const cachedIndex = await caches.match('./index.html') || await caches.match('/');
          if (cachedIndex) return cachedIndex;
          const cachedOffline = await caches.match('./offline.html');
          if (cachedOffline) return cachedOffline;
        }

        return new Response('Offline: Resource currently unavailable.', {
          status: 503,
          statusText: 'Service Unavailable',
          headers: { 'Content-Type': 'text/plain; charset=utf-8' }
        });
      })
  );
});

// Listen for message from client to activate waiting worker immediately
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
