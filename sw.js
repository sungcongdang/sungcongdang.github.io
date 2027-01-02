/* =========================================================================
   CÔNG KHỐNG ĐẢNG – SỦNG CÔNG ĐẢNG | PROGRESSIVE WEB APP SERVICE WORKER
   - Offline App Shell + Offline Story Reader + Auto-Update Catalog
   ========================================================================= */

const CACHE_VERSION = 'scd-pwa-tet2027-v20270102064936';
const SW_VERSION = CACHE_VERSION;
const SHELL_CACHE = `${SW_VERSION}-shell`;
const STORY_CACHE = 'scd-stories-offline-v1';
const RUNTIME_CACHE = `${SW_VERSION}-runtime`;

const APP_SHELL_FILES = [
  './',
  './index.html',
  './read.html',
  './quiz-gu-truyen.html',
  './game-sung-cong.html',
  './game-me-chong.html',
  './cua-hang-sung-cong.html',
  './manifest.json',
  './assets/styles.css',
  './assets/pwa.js',
  './assets/app-exclusive.css',
  './assets/app-exclusive.js',
  './assets/work-stealth.css',
  './assets/work-stealth.js',
  './assets/coins.js',
  './assets/comments.js',
  './assets/chibi-cong.png',
  './assets/chibi-my-cong.png',
  './assets/chibi-nhuoc-cong.png',
  './assets/chibi-vuong-gia.png',
  './assets/chibi-ma-mi.png',
  './assets/chibi-phe-vat.png',
  './assets/views.js',
  './assets/tet2027.css',
  './assets/tet2027.js',
  './assets/icon-192.svg',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/favicon-64.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-192.png',
  './assets/icons/icon-maskable-512.png',
  './data/catalog.js',
  './data/catalog.json'
];

function stripQuery(urlObj) {
  const clean = new URL(urlObj.href);
  clean.search = '';
  clean.hash = '';
  return clean.toString();
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      await Promise.allSettled(
        APP_SHELL_FILES.map(async (relUrl) => {
          try {
            const req = new Request(relUrl, { cache: 'reload' });
            const res = await fetch(req);
            if (res && res.ok) {
              await cache.put(stripQuery(new URL(relUrl, self.location.origin)), res);
            }
          } catch (err) {
            // Ignore optional shell asset failure during install
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Preserve offline stories downloaded under temporary timestamped story cache names before cleaning old caches
      try {
        const allKeys = await caches.keys();
        const legacyStoryCaches = allKeys.filter((k) => k.startsWith('scd-stories-offline-') && k !== STORY_CACHE);
        if (legacyStoryCaches.length) {
          const targetStoryCache = await caches.open(STORY_CACHE);
          for (const oldName of legacyStoryCaches) {
            const oldCache = await caches.open(oldName);
            const reqs = await oldCache.keys();
            for (const req of reqs) {
              if (!(await targetStoryCache.match(req))) {
                const res = await oldCache.match(req);
                if (res) await targetStoryCache.put(req, res);
              }
            }
          }
        }
        await Promise.all(
          allKeys.map((key) => {
            if (key !== SHELL_CACHE && key !== STORY_CACHE && key !== RUNTIME_CACHE) {
              return caches.delete(key);
            }
            return Promise.resolve();
          })
        );
      } catch (_) {}

      // Refresh ONLY aired / already-cached story bundles in STORY_CACHE (never pre-cache future un-aired stories into Tủ truyện!)
      try {
        const storyCache = await caches.open(STORY_CACHE);
        const existingKeys = await storyCache.keys();
        const existingUrls = new Set(existingKeys.map(k => stripQuery(new URL(k.url))));
        const airedRefresh = [
          './data/stories/anh-trang-huong-ve-toi.js',
          './data/stories/anh-trang-huong-ve-toi.json',
          './data/stories/anh-trang-soi-dinh-tuyet.js',
          './data/stories/anh-trang-soi-dinh-tuyet.json',
          './data/stories/toi-chi-la-mot-dan-cong-so-binh-thuong.js',
          './data/stories/toi-chi-la-mot-dan-cong-so-binh-thuong.json',
          './data/stories/nhung-nam-thang-ay-chang-trai-chung-toi-tung-theo-duoi.js',
          './data/stories/nhung-nam-thang-ay-chang-trai-chung-toi-tung-theo-duoi.json'
        ];
        // Also remove any future/un-aired story accidentally pre-cached earlier unless user explicitly downloaded after air time
        const futureCleanup = [
          './data/stories/bo-toi-cuop-nguoi-dan-ong-cua-toi.js',
          './data/stories/bo-toi-cuop-nguoi-dan-ong-cua-toi.json',
          './data/stories/nhin-ro-tinh-the-di-duoc-khong.js',
          './data/stories/nhin-ro-tinh-the-di-duoc-khong.json',
          './data/stories/ho-tanh-sau-mua-dau.js',
          './data/stories/ho-tanh-sau-mua-dau.json',
          './data/stories/sau-khi-phao-hoi-doan-tinh-tuyet-duc-bon-ho-hoi-han-khong-kip.js',
          './data/stories/sau-khi-phao-hoi-doan-tinh-tuyet-duc-bon-ho-hoi-han-khong-kip.json',
          './data/stories/ban-ve-to-chat-nghe-nghiep-cua-mot-ke-lam-nen.js',
          './data/stories/ban-ve-to-chat-nghe-nghiep-cua-mot-ke-lam-nen.json',
          './data/stories/am-sac-truy-lac.js',
          './data/stories/am-sac-truy-lac.json'
        ];
        await Promise.allSettled(futureCleanup.map(rel => storyCache.delete(stripQuery(new URL(rel, self.location.origin)))));
        // Always evict/refresh anh-trang-huong-ve-toi & bo-toi-cuop-nguoi-dan-ong-cua-toi in STORY_CACHE so no device keeps the broken SCD_STORIES prefix!
        for (const mustFix of ['./data/stories/anh-trang-huong-ve-toi.js', './data/stories/anh-trang-huong-ve-toi.json']) {
          try {
            const abs = new URL(mustFix, self.location.origin);
            const clean = stripQuery(abs);
            const res = await fetch(new Request(abs.href, { cache: 'reload' }));
            if (res && res.ok) await storyCache.put(clean, res);
          } catch (_) {}
        }
        await Promise.allSettled(airedRefresh.map(async (rel) => {
          const abs = new URL(rel, self.location.origin);
          const clean = stripQuery(abs);
          // Only refresh if already in user's offline library (or refresh silently if user had full offline pack)
          if (!existingUrls.has(clean) && existingUrls.size < 20) return;
          const req = new Request(abs.href, { cache: 'reload' });
          const res = await fetch(req);
          if (res && res.ok) await storyCache.put(clean, res);
        }));
      } catch (_) {}
      return self.clients.claim();
    })()
  );
});

function isLiveApiRequest(urlObj) {
  const host = urlObj.hostname.toLowerCase();
  if (
    host.includes('firestore.googleapis.com') ||
    host.includes('firebase') ||
    host.includes('googleapis.com') && !host.includes('fonts.googleapis.com') ||
    host.includes('countapi') ||
    host.includes('counterapi') ||
    host.includes('abacus.jasoncameron.dev')
  ) {
    return true;
  }
  return false;
}

// Network-first with timeout so fresh catalog/HTML always appears immediately when online,
// while falling back seamlessly to offline cache when airplane mode / weak network.
async function networkFirst(request, cacheName, canonicalKey, timeoutMs = 4200) {
  const cache = await caches.open(cacheName);
  const key = canonicalKey || request;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const bypassReq = new Request(request.url, { cache: 'no-cache' });
    const fresh = await fetch(bypassReq, { signal: controller.signal });
    clearTimeout(timer);
    if (fresh && fresh.ok) {
      cache.put(key, fresh.clone());
      return fresh;
    }
  } catch (err) {
    // Network unavailable or timed out -> serve from cache below
  }

  const cached = await cache.match(key) || await caches.match(key) || await caches.match(request);
  if (cached) return cached;

  if (request.mode === 'navigate') {
    const fallbackIndex = await cache.match(stripQuery(new URL('./index.html', self.location.origin)));
    if (fallbackIndex) return fallbackIndex;
  }
  throw new Error('Offline and not cached');
}

// Stale-while-revalidate for assets, fonts, covers, and cached story bundles:
// Instant 0ms load from offline storage + silent update in the background when online!
async function staleWhileRevalidate(request, cacheName, canonicalKey) {
  const cache = await caches.open(cacheName);
  const key = canonicalKey || request;
  const cached = await cache.match(key);

  const networkPromise = fetch(new Request(request.url, { cache: 'no-cache' }))
    .then((fresh) => {
      if (fresh && (fresh.ok || fresh.type === 'opaque')) {
        cache.put(key, fresh.clone());
      }
      return fresh;
    })
    .catch(() => null);

  if (cached) {
    return cached;
  }
  const fresh = await networkPromise;
  if (fresh) return fresh;

  const anyMatch = await caches.match(key) || await caches.match(request);
  if (anyMatch) return anyMatch;
  throw new Error('Asset unavailable offline');
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const urlObj = new URL(req.url);
  if (!urlObj.protocol.startsWith('http')) return;
  if (isLiveApiRequest(urlObj)) return;

  const sameOrigin = urlObj.origin === self.location.origin;

  // Google Fonts: cache for offline typography
  if (urlObj.hostname === 'fonts.googleapis.com' || urlObj.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(req, RUNTIME_CACHE));
    return;
  }

  if (!sameOrigin) return;

  const cleanKey = stripQuery(urlObj);
  const path = urlObj.pathname;

  // 1. Catalog data, HTML pages & core App JS/CSS -> Network-First (always auto-updates new stories & App UI immediately!)
  if (
    req.mode === 'navigate' ||
    path.endsWith('.html') ||
    path.endsWith('/') ||
    path.endsWith('/data/catalog.js') ||
    path.endsWith('/data/catalog.json') ||
    path.endsWith('/manifest.json') ||
    path.endsWith('/assets/pwa.js') ||
    path.endsWith('/assets/app-exclusive.js') ||
    path.endsWith('/assets/app-exclusive.css')
  ) {
    event.respondWith(networkFirst(req, SHELL_CACHE, cleanKey, 4000));
    return;
  }

  // 2. Story data files (.js / .json) & story covers -> Persistent STORY_CACHE
  // Cached automatically on first read OR via "Tải đọc Offline" button, plus silently refreshed online
  if (path.includes('/data/stories/') || path.includes('/assets/covers/')) {
    event.respondWith(staleWhileRevalidate(req, STORY_CACHE, cleanKey));
    return;
  }

  // 3. Static UI assets (CSS, JS, Icons, Chibi images) -> Stale-While-Revalidate in SHELL_CACHE
  event.respondWith(staleWhileRevalidate(req, SHELL_CACHE, cleanKey));
});

// Listen for explicit offline story download / delete / status messages from pwa.js
self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }

  if (data.type === 'CACHE_URLS' && Array.isArray(data.urls)) {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(STORY_CACHE);
        let okCount = 0;
        for (const rawUrl of data.urls) {
          try {
            const absUrl = new URL(rawUrl, self.location.origin);
            const res = await fetch(absUrl.href, { cache: 'reload' });
            if (res && res.ok) {
              await cache.put(stripQuery(absUrl), res);
              okCount++;
            }
          } catch (e) {}
        }
        if (event.ports && event.ports[0]) {
          event.ports[0].postMessage({ ok: true, count: okCount });
        }
      })()
    );
  }
});
