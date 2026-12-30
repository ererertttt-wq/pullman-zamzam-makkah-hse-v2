/* Pullman Zamzam Makkah HSE — Lightweight Firestore-Safe Service Worker */
const SHELL_CACHE = 'pullman-hse-shell-v5';
const FONT_CACHE = 'pullman-hse-fonts-v1';

const PRECACHE_ASSETS = [
  '/manifest.json?v=3',
  '/icon.svg?v=3',
  '/favicon.ico?v=3',
  '/pwa-192x192.png?v=3',
  '/pwa-512x512.png?v=3',
  '/pwa-maskable-512x512.png?v=3',
  '/apple-touch-icon.png?v=3',
];

const BYPASS_HOSTS = [
  'firestore.googleapis.com',
  'firebase.googleapis.com',
  'firebasestorage.googleapis.com',
  'firebasestorage.app',
  'firebaseio.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'www.googleapis.com',
  'accounts.google.com',
  'oauth2.googleapis.com',
];

const BYPASS_PATH_PREFIXES = [
  '/api/',
  '/@vite',
  '/@react-refresh',
  '/@fs',
  '/src/',
  '/node_modules/',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) =>
        Promise.allSettled(PRECACHE_ASSETS.map((url) => cache.add(url)))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  const validCaches = new Set([SHELL_CACHE, FONT_CACHE]);
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) =>
            validCaches.has(key) ? Promise.resolve() : caches.delete(key)
          )
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

function shouldBypass(request, url) {
  if (request.method !== 'GET') return true;
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return true;

  // Never intercept Cloud Firestore, Firebase Auth/Storage, or Google APIs
  const host = url.hostname.toLowerCase();
  for (const blocked of BYPASS_HOSTS) {
    if (host === blocked || host.endsWith('.' + blocked)) {
      return true;
    }
  }
  if (host.includes('firebase') || host.includes('firestore')) {
    return true;
  }

  // Never intercept backend APIs or Vite dev modules
  if (url.origin === self.location.origin) {
    for (const prefix of BYPASS_PATH_PREFIXES) {
      if (url.pathname.startsWith(prefix)) {
        return true;
      }
    }
    if (url.pathname === '/sw.js') {
      return true;
    }
  }

  return false;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (shouldBypass(request, url)) {
    return;
  }

  // Google Fonts: Cache-First with network fallback
  if (
    url.hostname === 'fonts.googleapis.com' ||
    url.hostname === 'fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        if (cached) return cached;
        try {
          const response = await fetch(request);
          if (response && (response.ok || response.type === 'opaque')) {
            cache.put(request, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          return new Response('', { status: 504 });
        }
      })
    );
    return;
  }

  // Only handle same-origin app shell & static assets beyond this point
  if (url.origin !== self.location.origin) {
    return;
  }

  // HTML page navigations & index.html: strict Network-First (bypassing HTTP cache)
  // so deployed updates load automatically, falling back to cache ONLY when offline.
  if (request.mode === 'navigate' || url.pathname === '/index.html') {
    event.respondWith(
      fetch(
        new Request(url.href, {
          cache: 'no-store',
          credentials: 'same-origin',
        })
      )
        .then((response) => {
          if (response && response.ok) {
            const contentType = response.headers.get('content-type') || '';
            if (contentType.includes('text/html')) {
              const copy = response.clone();
              caches
                .open(SHELL_CACHE)
                .then((cache) => cache.put('/', copy))
                .catch(() => {});
            }
          }
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(SHELL_CACHE);
          const cached =
            (await cache.match(request)) ||
            (await cache.match('/')) ||
            (await cache.match('/index.html'));
          return (
            cached ||
            new Response(
              '<!doctype html><html lang="ar" dir="rtl"><body style="font-family:sans-serif;background:#3B443B;color:#fff;display:flex;align-items:center;justify-content:center;min-height:100vh;text-align:center;padding:24px"><div><h2>فندق بولمان زمزم مكة — إدارة السلامة</h2><p>لا يوجد اتصال بالإنترنت حالياً. يرجى إعادة المحاولة عند عودة الشبكة.</p></div></body></html>',
              { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
            )
          );
        })
    );
    return;
  }

  // Same-origin static assets (built bundles, CSS, images, icons): Stale-While-Revalidate
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?|json)$/i.test(url.pathname);

  if (isStaticAsset) {
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => null);

        if (cached) {
          event.waitUntil(networkPromise);
          return cached;
        }
        const networkResponse = await networkPromise;
        return networkResponse || new Response('', { status: 504 });
      })
    );
  }
});
