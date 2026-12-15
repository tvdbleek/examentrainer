const CACHE_VERSION = 'v1';
const SHELL_CACHE = `vwo-examentrainer-shell-${CACHE_VERSION}`;
const DATA_CACHE = `vwo-examentrainer-data-${CACHE_VERSION}`;
const ASSETS_CACHE = `vwo-examentrainer-assets-${CACHE_VERSION}`;

const ACTIVE_CACHES = new Set([SHELL_CACHE, DATA_CACHE, ASSETS_CACHE]);

const BASE_PATH = self.location.pathname.replace(/\/sw\.js$/, '');

const CORE_SHELL_URLS = [
  `${BASE_PATH}/`,
  `${BASE_PATH}/manifest.json`,
  `${BASE_PATH}/icons/icon-192.png`,
  `${BASE_PATH}/icons/icon-512.png`,
  `${BASE_PATH}/icons/apple-touch-icon.png`,
];

const BYPASS_HOST_PATTERNS = [
  'generativelanguage.googleapis.com',
  'api.openai.com',
  'api.anthropic.com',
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'workers.dev',
];

function resolveCacheName(pathname) {
  if (
    pathname === `${BASE_PATH}/exams-bundle.json` ||
    pathname.startsWith(`${BASE_PATH}/exam-bundles/`) ||
    pathname.startsWith('/exam-bundles/') ||
    pathname === `${BASE_PATH}/api/exams` ||
    pathname === '/api/exams'
  ) {
    return DATA_CACHE;
  }
  if (
    pathname.startsWith(`${BASE_PATH}/exam-assets/`) ||
    pathname.startsWith('/exam-assets/')
  ) {
    return ASSETS_CACHE;
  }
  return SHELL_CACHE;
}

function isBypassPath(pathname) {
  return (
    pathname.startsWith(`${BASE_PATH}/api/export-pdf`) ||
    pathname.startsWith('/api/export-pdf') ||
    pathname.startsWith(`${BASE_PATH}/api/generate-bsm`) ||
    pathname.startsWith('/api/generate-bsm')
  );
}

function isExamDataPath(pathname) {
  return (
    pathname === `${BASE_PATH}/exams-bundle.json` ||
    pathname.startsWith(`${BASE_PATH}/exam-bundles/`) ||
    pathname.startsWith('/exam-bundles/') ||
    pathname === `${BASE_PATH}/api/exams` ||
    pathname === '/api/exams'
  );
}

function isStaticShellAsset(pathname) {
  return (
    pathname.startsWith(`${BASE_PATH}/_next/static/`) ||
    pathname.startsWith('/_next/static/') ||
    pathname.startsWith(`${BASE_PATH}/icons/`) ||
    pathname.startsWith('/icons/') ||
    pathname === `${BASE_PATH}/manifest.json` ||
    pathname === '/manifest.json'
  );
}

function isExamAssetPath(pathname) {
  return (
    pathname.startsWith(`${BASE_PATH}/exam-assets/`) ||
    pathname.startsWith('/exam-assets/')
  );
}

async function precacheShellUrls(urls) {
  const cache = await caches.open(SHELL_CACHE);
  await Promise.allSettled(
    urls.map(async (url) => {
      try {
        const res = await fetch(url, { credentials: 'same-origin' });
        if (res && res.ok) {
          const resolvedUrl = new URL(url, self.location.origin).href;
          await cache.put(resolvedUrl, res.clone());
        }
      } catch {
        // Ignore individual precache failures so install never aborts
      }
    })
  );
}

async function warmUrls(urls) {
  if (!Array.isArray(urls) || urls.length === 0) return;

  const uniqueUrls = Array.from(new Set(urls.filter((u) => typeof u === 'string' && u.length > 0)));

  await Promise.allSettled(
    uniqueUrls.map(async (rawUrl) => {
      try {
        const parsed = new URL(rawUrl, self.location.origin);
        if (parsed.origin !== self.location.origin) return;
        if (isBypassPath(parsed.pathname)) return;

        const cacheName = resolveCacheName(parsed.pathname);
        const cache = await caches.open(cacheName);
        const existing = await cache.match(parsed.href);
        if (existing) return;

        const res = await fetch(parsed.href, { credentials: 'same-origin' });
        if (res && res.ok) {
          await cache.put(parsed.href, res.clone());
        }
      } catch {
        // Ignore failed or 404 warm requests gracefully
      }
    })
  );
}

async function handleNetworkFirst(request, cacheName, fallbackUrls = []) {
  const url = new URL(request.url);
  const cache = await caches.open(cacheName);

  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      await cache.put(url.href, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    const cached =
      (await cache.match(url.href)) ||
      (await caches.match(url.href)) ||
      (await caches.match(request));
    if (cached) {
      return cached;
    }

    for (const fallback of fallbackUrls) {
      const fallbackHref = new URL(fallback, self.location.origin).href;
      const fallbackMatch = await caches.match(fallbackHref);
      if (fallbackMatch) {
        return fallbackMatch;
      }
    }

    return new Response('Offline en geen gecachete versie beschikbaar.', {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

async function handleCacheFirst(request, cacheName) {
  const url = new URL(request.url);
  const cache = await caches.open(cacheName);
  const cached = (await cache.match(url.href)) || (await caches.match(request));
  if (cached) {
    return cached;
  }

  try {
    const networkResponse = await fetch(request);
    if (networkResponse && networkResponse.ok) {
      await cache.put(url.href, networkResponse.clone());
    }
    return networkResponse;
  } catch {
    return new Response('Offline', {
      status: 503,
      statusText: 'Service Unavailable',
    });
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    precacheShellUrls(CORE_SHELL_URLS).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => !ACTIVE_CACHES.has(key))
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data && data.type === 'WARM_URLS' && Array.isArray(data.urls)) {
    event.waitUntil(warmUrls(data.urls));
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (!request || request.method !== 'GET') {
    return;
  }

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Never intercept cross-origin APIs (AI providers, Firebase, Google Fonts, etc.)
  if (
    url.origin !== self.location.origin ||
    BYPASS_HOST_PATTERNS.some((host) => url.hostname.includes(host))
  ) {
    return;
  }

  // Never intercept dynamic server mutation/PDF routes
  if (isBypassPath(url.pathname)) {
    return;
  }

  // 1. Exam data: network-first with explicit Cache Storage write and offline fallback
  if (isExamDataPath(url.pathname)) {
    event.respondWith(handleNetworkFirst(request, DATA_CACHE));
    return;
  }

  // 2. Navigation requests: network-first with fallback to cached app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      handleNetworkFirst(request, SHELL_CACHE, [`${BASE_PATH}/`, '/'])
    );
    return;
  }

  // 3. Exam figures & worksheet assets: cache-first as viewed
  if (isExamAssetPath(url.pathname)) {
    event.respondWith(handleCacheFirst(request, ASSETS_CACHE));
    return;
  }

  // 4. Static Next.js JS/CSS chunks, icons, and manifest: cache-first
  if (isStaticShellAsset(url.pathname)) {
    event.respondWith(handleCacheFirst(request, SHELL_CACHE));
  }
});
