import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

const SW_SOURCE = fs.readFileSync(
  path.join(process.cwd(), 'public', 'sw.js'),
  'utf8'
);

interface MockResponseInit {
  status?: number;
  body?: string;
  headers?: Record<string, string>;
}

class MockResponse {
  status: number;
  ok: boolean;
  bodyText: string;
  headers: Map<string, string>;

  constructor(body = '', init: MockResponseInit = {}) {
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.bodyText = body;
    this.headers = new Map(Object.entries(init.headers ?? {}));
  }

  clone(): MockResponse {
    return new MockResponse(this.bodyText, {
      status: this.status,
      headers: Object.fromEntries(this.headers.entries()),
    });
  }

  async text(): Promise<string> {
    return this.bodyText;
  }

  async json(): Promise<unknown> {
    return JSON.parse(this.bodyText);
  }
}

interface MockCacheStore {
  match: (req: string | { url: string }) => Promise<MockResponse | undefined>;
  put: (req: string | { url: string }, res: MockResponse) => Promise<void>;
  keys: () => Promise<Array<{ url: string }>>;
  store: Map<string, MockResponse>;
}

function createSwHarness(options: {
  swUrl: string;
  initialCaches?: Record<string, Record<string, MockResponse>>;
  fetchImpl?: (input: string | { url: string }) => Promise<MockResponse>;
}) {
  const cacheBuckets = new Map<string, Map<string, MockResponse>>();

  if (options.initialCaches) {
    for (const [name, entries] of Object.entries(options.initialCaches)) {
      cacheBuckets.set(name, new Map(Object.entries(entries)));
    }
  }

  const getBucket = (name: string): Map<string, MockResponse> => {
    let bucket = cacheBuckets.get(name);
    if (!bucket) {
      bucket = new Map();
      cacheBuckets.set(name, bucket);
    }
    return bucket;
  };

  const toKey = (req: string | { url: string }): string =>
    typeof req === 'string' ? req : req.url;

  const makeCacheObj = (bucket: Map<string, MockResponse>): MockCacheStore => ({
    store: bucket,
    match: async (req) => bucket.get(toKey(req)),
    put: async (req, res) => {
      bucket.set(toKey(req), res);
    },
    keys: async () => Array.from(bucket.keys()).map((url) => ({ url })),
  });

  const caches = {
    open: vi.fn(async (name: string) => makeCacheObj(getBucket(name))),
    keys: vi.fn(async () => Array.from(cacheBuckets.keys())),
    delete: vi.fn(async (name: string) => cacheBuckets.delete(name)),
    match: vi.fn(async (req: string | { url: string }) => {
      const key = toKey(req);
      for (const bucket of cacheBuckets.values()) {
        const hit = bucket.get(key);
        if (hit) return hit;
      }
      return undefined;
    }),
  };

  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const skipWaiting = vi.fn(async () => undefined);
  const claim = vi.fn(async () => undefined);

  const parsedSwUrl = new URL(options.swUrl);
  const fetchMock = vi.fn(
    options.fetchImpl ??
      (async () => new MockResponse('ok', { status: 200 }))
  );

  const selfObj: Record<string, unknown> = {
    location: {
      origin: parsedSwUrl.origin,
      pathname: parsedSwUrl.pathname,
      href: parsedSwUrl.href,
    },
    skipWaiting,
    clients: { claim },
    addEventListener: (type: string, cb: (event: unknown) => void) => {
      const arr = listeners.get(type) ?? [];
      arr.push(cb);
      listeners.set(type, arr);
    },
  };
  selfObj.self = selfObj;

  const context = vm.createContext({
    self: selfObj,
    caches,
    fetch: fetchMock,
    Response: MockResponse,
    URL,
    Set,
    Promise,
  });

  vm.runInContext(SW_SOURCE, context);

  const dispatchExtendable = async (
    type: 'install' | 'activate' | 'message',
    extra: Record<string, unknown> = {}
  ) => {
    const promises: Promise<unknown>[] = [];
    const event = {
      ...extra,
      waitUntil: (p: Promise<unknown>) => {
        promises.push(p);
      },
    };
    for (const cb of listeners.get(type) ?? []) {
      cb(event);
    }
    await Promise.all(promises);
  };

  const dispatchFetch = async (request: {
    url: string;
    method?: string;
    mode?: string;
  }): Promise<{ intercepted: boolean; response?: MockResponse }> => {
    let respondedPromise: Promise<MockResponse> | null = null;
    const event = {
      request: {
        url: request.url,
        method: request.method ?? 'GET',
        mode: request.mode ?? 'cors',
      },
      respondWith: (p: Promise<MockResponse> | MockResponse) => {
        respondedPromise = Promise.resolve(p);
      },
    };
    for (const cb of listeners.get('fetch') ?? []) {
      cb(event);
    }
    if (!respondedPromise) {
      return { intercepted: false };
    }
    return {
      intercepted: true,
      response: await respondedPromise,
    };
  };

  return {
    cacheBuckets,
    caches,
    fetchMock,
    skipWaiting,
    claim,
    dispatchExtendable,
    dispatchFetch,
  };
}

describe('public/sw.js Service Worker', () => {
  it('derives dynamic BASE_PATH for root (/sw.js) and GitHub Pages (/examentrainer/sw.js) without precaching exams-bundle.json', async () => {
    const rootFetchedUrls: string[] = [];
    const rootSw = createSwHarness({
      swUrl: 'https://vwo.example.com/sw.js',
      fetchImpl: async (req) => {
        const url = typeof req === 'string' ? req : req.url;
        rootFetchedUrls.push(url);
        return new MockResponse('ok', { status: 200 });
      },
    });

    await rootSw.dispatchExtendable('install');
    expect(rootFetchedUrls).toContain('/');
    expect(rootFetchedUrls).toContain('/manifest.json');
    expect(rootFetchedUrls).toContain('/icons/icon-192.png');
    expect(rootFetchedUrls).not.toContain('/exams-bundle.json');
    expect(rootSw.skipWaiting).toHaveBeenCalledTimes(1);

    const ghFetchedUrls: string[] = [];
    const ghSw = createSwHarness({
      swUrl: 'https://user.github.io/examentrainer/sw.js',
      fetchImpl: async (req) => {
        const url = typeof req === 'string' ? req : req.url;
        ghFetchedUrls.push(url);
        return new MockResponse('ok', { status: 200 });
      },
    });

    await ghSw.dispatchExtendable('install');
    expect(ghFetchedUrls).toContain('/examentrainer/');
    expect(ghFetchedUrls).toContain('/examentrainer/manifest.json');
    expect(ghFetchedUrls).toContain('/examentrainer/icons/icon-512.png');
    expect(ghFetchedUrls).not.toContain('/examentrainer/exams-bundle.json');
    expect(ghSw.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it('install does not fail when optional precache URLs return 404 or reject', async () => {
    const sw = createSwHarness({
      swUrl: 'https://vwo.example.com/sw.js',
      fetchImpl: async (req) => {
        const url = typeof req === 'string' ? req : req.url;
        if (url.includes('apple-touch-icon')) {
          return new MockResponse('Not Found', { status: 404 });
        }
        if (url.includes('icon-512')) {
          throw new Error('Network failure');
        }
        return new MockResponse('ok', { status: 200 });
      },
    });

    await expect(sw.dispatchExtendable('install')).resolves.toBeUndefined();
    expect(sw.skipWaiting).toHaveBeenCalledTimes(1);

    const shellBucket = sw.cacheBuckets.get('vwo-examentrainer-shell-v1');
    expect(shellBucket?.has('https://vwo.example.com/')).toBe(true);
    expect(shellBucket?.has('https://vwo.example.com/icons/apple-touch-icon.png')).toBe(
      false
    );
  });

  it('activate removes stale cache versions and claims clients', async () => {
    const sw = createSwHarness({
      swUrl: 'https://vwo.example.com/sw.js',
      initialCaches: {
        'vwo-examentrainer-shell-v0': {
          'https://vwo.example.com/': new MockResponse('old'),
        },
        'vwo-examentrainer-shell-v1': {
          'https://vwo.example.com/': new MockResponse('current'),
        },
      },
    });

    await sw.dispatchExtendable('activate');
    expect(sw.cacheBuckets.has('vwo-examentrainer-shell-v0')).toBe(false);
    expect(sw.cacheBuckets.has('vwo-examentrainer-shell-v1')).toBe(true);
    expect(sw.claim).toHaveBeenCalledTimes(1);
  });

  it('bypasses non-GET requests, cross-origin AI/Firebase hosts, and dynamic PDF/BSM API routes', async () => {
    const sw = createSwHarness({
      swUrl: 'https://vwo.example.com/sw.js',
    });

    const bypassCases = [
      { url: 'https://vwo.example.com/api/exams', method: 'POST' },
      { url: 'https://generativelanguage.googleapis.com/v1beta/models/gemini', method: 'GET' },
      { url: 'https://api.openai.com/v1/chat/completions', method: 'GET' },
      { url: 'https://api.anthropic.com/v1/messages', method: 'GET' },
      { url: 'https://firestore.googleapis.com/v1/projects/x', method: 'GET' },
      { url: 'https://identitytoolkit.googleapis.com/v1/accounts', method: 'GET' },
      { url: 'https://securetoken.googleapis.com/v1/token', method: 'GET' },
      { url: 'https://vwo.example.com/api/export-pdf?kind=test', method: 'GET' },
      { url: 'https://vwo.example.com/api/generate-bsm', method: 'GET' },
    ];

    for (const req of bypassCases) {
      const result = await sw.dispatchFetch(req);
      expect(result.intercepted).toBe(false);
    }
  });

  it('caches 200 OK /api/exams & /examentrainer/exams-bundle.json responses and serves cached data when offline', async () => {
    let online = true;
    const sw = createSwHarness({
      swUrl: 'https://user.github.io/examentrainer/sw.js',
      fetchImpl: async (req) => {
        if (!online) {
          throw new Error('Offline');
        }
        const url = typeof req === 'string' ? req : req.url;
        return new MockResponse(JSON.stringify({ exams: [{ id: url }] }), {
          status: 200,
        });
      },
    });

    // Online fetch populates cache
    const onlineRes = await sw.dispatchFetch({
      url: 'https://user.github.io/examentrainer/exams-bundle.json',
    });
    expect(onlineRes.intercepted).toBe(true);
    expect(onlineRes.response?.status).toBe(200);

    // Offline fetch falls back to cached response
    online = false;
    const offlineRes = await sw.dispatchFetch({
      url: 'https://user.github.io/examentrainer/exams-bundle.json',
    });
    expect(offlineRes.intercepted).toBe(true);
    expect(offlineRes.response?.status).toBe(200);
    expect(await offlineRes.response?.json()).toEqual({
      exams: [{ id: 'https://user.github.io/examentrainer/exams-bundle.json' }],
    });
  });

  it('caches /exam-assets/ figures cache-first and serves them offline', async () => {
    let networkCalls = 0;
    const sw = createSwHarness({
      swUrl: 'https://vwo.example.com/sw.js',
      fetchImpl: async () => {
        networkCalls += 1;
        return new MockResponse('png-bytes', { status: 200 });
      },
    });

    const assetUrl =
      'https://vwo.example.com/exam-assets/vwo-natuurkunde-2024-1/fig-01.png';

    const first = await sw.dispatchFetch({ url: assetUrl });
    expect(first.intercepted).toBe(true);
    expect(first.response?.status).toBe(200);
    expect(networkCalls).toBe(1);

    // Second fetch served from cache without hitting network
    const second = await sw.dispatchFetch({ url: assetUrl });
    expect(second.intercepted).toBe(true);
    expect(second.response?.status).toBe(200);
    expect(await second.response?.text()).toBe('png-bytes');
    expect(networkCalls).toBe(1);
  });

  it('falls back to cached app shell on navigate when offline', async () => {
    let online = true;
    const sw = createSwHarness({
      swUrl: 'https://user.github.io/examentrainer/sw.js',
      fetchImpl: async () => {
        if (!online) throw new Error('Offline');
        return new MockResponse('<html><body>App Shell</body></html>', {
          status: 200,
        });
      },
    });

    await sw.dispatchExtendable('install');
    online = false;

    const navRes = await sw.dispatchFetch({
      url: 'https://user.github.io/examentrainer/vragen',
      mode: 'navigate',
    });
    expect(navRes.intercepted).toBe(true);
    expect(navRes.response?.status).toBe(200);
    expect(await navRes.response?.text()).toContain('App Shell');
  });

  it('handles WARM_URLS messages gracefully, caching 200 OK same-origin assets and skipping 404/cross-origin URLs', async () => {
    const sw = createSwHarness({
      swUrl: 'https://vwo.example.com/sw.js',
      fetchImpl: async (req) => {
        const url = typeof req === 'string' ? req : req.url;
        if (url.endsWith('/exams-bundle.json')) {
          return new MockResponse('Not Found', { status: 404 });
        }
        return new MockResponse(`cached:${url}`, { status: 200 });
      },
    });

    await sw.dispatchExtendable('message', {
      data: {
        type: 'WARM_URLS',
        urls: [
          'https://vwo.example.com/api/exams',
          'https://vwo.example.com/_next/static/chunks/main.js',
          'https://vwo.example.com/exams-bundle.json', // 404 -> ignored
          'https://api.openai.com/v1/models', // cross-origin -> ignored
          'https://vwo.example.com/api/export-pdf', // bypass path -> ignored
        ],
      },
    });

    const dataBucket = sw.cacheBuckets.get('vwo-examentrainer-data-v1');
    const shellBucket = sw.cacheBuckets.get('vwo-examentrainer-shell-v1');

    expect(dataBucket?.has('https://vwo.example.com/api/exams')).toBe(true);
    expect(dataBucket?.has('https://vwo.example.com/exams-bundle.json')).toBe(false);
    expect(
      shellBucket?.has('https://vwo.example.com/_next/static/chunks/main.js')
    ).toBe(true);
    expect(shellBucket?.has('https://api.openai.com/v1/models')).toBe(false);
    expect(shellBucket?.has('https://vwo.example.com/api/export-pdf')).toBe(false);
  });
});
