import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'out');
const BASE_PATH = '/examentrainer';
const BUNDLE_PATH = path.join(OUT_DIR, 'exams-bundle.json');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

function resolveChromeOrEdgeExecutable() {
  const candidates = [
    process.env.CHROMIUM_PATH?.trim(),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

function getSafeQuestions(exam) {
  const restrictedContextIds = new Set(
    (exam.contexts ?? [])
      .filter((c) => c.copyright_restricted)
      .map((c) => c.id)
  );
  return (exam.questions ?? []).filter(
    (q) =>
      !q.copyright_restricted &&
      !(q.context_id && restrictedContextIds.has(q.context_id))
  );
}

function stripBasePath(assetPath) {
  if (typeof assetPath !== 'string' || !assetPath) return null;
  if (assetPath.startsWith(`${BASE_PATH}/`)) {
    return assetPath.slice(BASE_PATH.length);
  }
  return assetPath;
}

function verifyStaticBundleAndAssets() {
  assert.ok(
    fs.existsSync(OUT_DIR),
    `Static export directory does not exist: ${OUT_DIR}. Run "npm run build:gh-pages" first.`
  );
  assert.ok(
    fs.existsSync(BUNDLE_PATH),
    `Missing bundle file: ${BUNDLE_PATH}`
  );

  const swPath = path.join(OUT_DIR, 'sw.js');
  assert.ok(fs.existsSync(swPath), `Missing Service Worker file: ${swPath}`);
  assert.ok(fs.statSync(swPath).size > 0, `Empty Service Worker file: ${swPath}`);

  const outManifestPath = path.join(OUT_DIR, 'manifest.json');
  assert.ok(fs.existsSync(outManifestPath), `Missing static manifest: ${outManifestPath}`);
  const outManifest = JSON.parse(fs.readFileSync(outManifestPath, 'utf-8'));
  assert.equal(outManifest.start_url, `${BASE_PATH}/`, 'out/manifest.json start_url must use /examentrainer/');
  assert.equal(outManifest.scope, `${BASE_PATH}/`, 'out/manifest.json scope must use /examentrainer/');
  assert.ok(Array.isArray(outManifest.icons) && outManifest.icons.length >= 3, 'out/manifest.json must contain icons');
  for (const icon of outManifest.icons) {
    assert.ok(
      typeof icon.src === 'string' && icon.src.startsWith(`${BASE_PATH}/icons/`),
      `out/manifest.json icon src must be prefixed with ${BASE_PATH}/icons/: ${icon?.src}`
    );
  }

  const publicManifestPath = path.join(ROOT, 'public', 'manifest.json');
  const publicManifest = JSON.parse(fs.readFileSync(publicManifestPath, 'utf-8'));
  assert.equal(publicManifest.start_url, '/', 'public/manifest.json must remain untouched with start_url "/"');

  const raw = fs.readFileSync(BUNDLE_PATH, 'utf-8');
  const parsed = JSON.parse(raw);
  assert.ok(Array.isArray(parsed.exams), 'exams-bundle.json must contain an exams array');
  assert.ok(parsed.exams.length > 0, 'exams-bundle.json must contain at least 1 exam');

  // Verify exams are sorted by year DESC, period ASC, subject ASC
  for (let i = 1; i < parsed.exams.length; i++) {
    const a = parsed.exams[i - 1];
    const b = parsed.exams[i];
    const cmp =
      (b.year - a.year) ||
      (a.period - b.period) ||
      a.subject.localeCompare(b.subject, 'nl');
    assert.ok(
      cmp <= 0,
      `exams-bundle.json is not sorted canonically at index ${i}: ${a.id} (${a.year}-${a.period} ${a.subject}) before ${b.id} (${b.year}-${b.period} ${b.subject})`
    );
  }

  let checkedAssets = 0;
  for (const exam of parsed.exams) {
    for (const ctx of exam.contexts ?? []) {
      for (const imgPath of ctx.images ?? []) {
        const rel = stripBasePath(imgPath);
        assert.ok(rel, `Invalid context image path in ${exam.id}: ${imgPath}`);
        const diskPath = path.join(OUT_DIR, rel.replace(/^\/+/, ''));
        assert.ok(
          fs.existsSync(diskPath),
          `Missing context asset on disk for ${exam.id}: ${imgPath} -> ${diskPath}`
        );
        const stat = fs.statSync(diskPath);
        assert.ok(stat.size > 0, `Empty context asset file: ${diskPath}`);
        checkedAssets += 1;
      }
    }

    for (const q of exam.questions ?? []) {
      for (const imgPath of q.images ?? []) {
        const rel = stripBasePath(imgPath);
        assert.ok(rel, `Invalid question image path in ${q.id}: ${imgPath}`);
        const diskPath = path.join(OUT_DIR, rel.replace(/^\/+/, ''));
        assert.ok(
          fs.existsSync(diskPath),
          `Missing question asset on disk for ${q.id}: ${imgPath} -> ${diskPath}`
        );
        const stat = fs.statSync(diskPath);
        assert.ok(stat.size > 0, `Empty question asset file: ${diskPath}`);
        checkedAssets += 1;
      }

      if (q.worksheet_image) {
        const rel = stripBasePath(q.worksheet_image);
        assert.ok(
          rel,
          `Invalid worksheet_image path in ${q.id}: ${q.worksheet_image}`
        );
        const diskPath = path.join(OUT_DIR, rel.replace(/^\/+/, ''));
        assert.ok(
          fs.existsSync(diskPath),
          `Missing worksheet asset on disk for ${q.id}: ${q.worksheet_image} -> ${diskPath}`
        );
        const stat = fs.statSync(diskPath);
        assert.ok(stat.size > 0, `Empty worksheet asset file: ${diskPath}`);
        checkedAssets += 1;
      }
    }
  }

  console.log(
    `[smoke] Verified ${parsed.exams.length} sorted exams and ${checkedAssets} non-empty asset files in out/.`
  );
  return parsed.exams;
}

function startStaticServer() {
  const resolvedOutDir = path.resolve(OUT_DIR);

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(reqUrl.pathname);

    if (pathname === BASE_PATH) {
      res.writeHead(302, { Location: `${BASE_PATH}/` });
      res.end();
      return;
    }

    if (!pathname.startsWith(`${BASE_PATH}/`)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    let relativePath = pathname.slice(`${BASE_PATH}/`.length);
    if (!relativePath || relativePath.endsWith('/')) {
      relativePath = path.join(relativePath, 'index.html');
    }

    const candidatePath = path.resolve(resolvedOutDir, relativePath);
    if (
      candidatePath !== resolvedOutDir &&
      !candidatePath.startsWith(resolvedOutDir + path.sep)
    ) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    let finalPath = candidatePath;
    if (fs.existsSync(finalPath) && fs.statSync(finalPath).isDirectory()) {
      finalPath = path.join(finalPath, 'index.html');
    }

    if (!fs.existsSync(finalPath) || !fs.statSync(finalPath).isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(finalPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': contentType });
    fs.createReadStream(finalPath).pipe(res);
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        server,
        port: addr.port,
        baseUrl: `http://127.0.0.1:${addr.port}${BASE_PATH}/`,
      });
    });
  });
}

async function assertVisibleImagesLoaded(page, contextLabel) {
  const imageStates = await page.evaluate(async () => {
    const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
      const style = window.getComputedStyle(img);
      const rect = img.getBoundingClientRect();
      return (
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        (rect.width > 0 || rect.height > 0 || img.offsetParent !== null)
      );
    });

    await Promise.all(
      imgs.map((img) => {
        if (img.complete) return Promise.resolve();
        return new Promise((resolve) => {
          const done = () => resolve();
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
          setTimeout(done, 5000);
        });
      })
    );

    return imgs.map((img) => ({
      src: img.getAttribute('src') || '',
      complete: img.complete,
      naturalWidth: img.naturalWidth,
    }));
  });

  for (const img of imageStates) {
    assert.ok(
      img.complete && img.naturalWidth > 0,
      `[${contextLabel}] Image failed to load: ${img.src} (complete=${img.complete}, naturalWidth=${img.naturalWidth})`
    );
  }
  return imageStates.length;
}

async function runBrowserSmoke(exams, baseUrl) {
  const executablePath = resolveChromeOrEdgeExecutable();
  const browser = await chromium.launch({
    ...(executablePath ? { executablePath } : {}),
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--disable-crash-reporter',
    ],
  });

  const pageErrors = [];
  const consoleErrors = [];
  const failedResponses = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
    });
    const page = await context.newPage();

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        const locUrl = msg.location()?.url ?? '';
        const text = msg.text();
        const isExternalFontDns =
          text.includes('ERR_NAME_NOT_RESOLVED') &&
          (locUrl.includes('fonts.googleapis.com') ||
            locUrl.includes('fonts.gstatic.com') ||
            locUrl === '');
        if (!isExternalFontDns) {
          consoleErrors.push(`${text}${locUrl ? ` (${locUrl})` : ''}`);
        }
      }
    });
    page.on('requestfailed', (req) => {
      const url = req.url();
      if (url.startsWith('http://127.0.0.1:')) {
        failedResponses.push(`FAILED ${url}: ${req.failure()?.errorText ?? 'unknown'}`);
      }
    });
    page.on('response', (res) => {
      if (res.status() >= 400) {
        failedResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    await page
      .getByText('Vragenbank (VWO Examenblad)')
      .waitFor({ state: 'visible', timeout: 15000 });

    // 1. Vragenbank + Topic Practice Mode
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await page.locator('#bank-topic-select').selectOption('Mechanica');

    const safeNa = exams
      .filter((e) => e.subject === 'Natuurkunde')
      .flatMap((e) => getSafeQuestions(e));
    const expectedMechanicaCount = safeNa.filter(
      (q) => q.topic === 'Mechanica'
    ).length;

    const cardCount = await page.locator('[data-testid^="question-card-"]').count();
    assert.equal(
      cardCount,
      expectedMechanicaCount,
      `Expected ${expectedMechanicaCount} Mechanica cards in Vragenbank, got ${cardCount}`
    );

    const topicPracticeBtn = page.getByTestId('topic-practice-all-btn');
    await topicPracticeBtn.waitFor({ state: 'visible', timeout: 10000 });
    await topicPracticeBtn.click();

    const backBtn = page.getByRole('button', { name: /Terug naar overzicht/i });
    await backBtn.waitFor({ state: 'visible', timeout: 10000 });

    // Check lazy WorksheetCanvas toggle if present
    const wsToggle = page
      .getByRole('button', { name: /tekenveld|uitwerkbijlage/i })
      .first();
    if ((await wsToggle.count()) > 0) {
      await wsToggle.click();
      await page
        .getByTestId('worksheet-canvas-container')
        .first()
        .waitFor({ state: 'visible', timeout: 10000 });
    }

    const topicImgCount = await assertVisibleImagesLoaded(
      page,
      'Vragenbank Topic Practice'
    );
    await backBtn.click();

    // 2. Toetsgenerator -> mode-topic-practice-btn
    await page.getByTestId('nav-tab-toetsgenerator').click();
    await page.getByTestId('mode-topic-practice-btn').click();
    await page.getByTestId('generate-exam-btn').click();
    await page
      .getByTestId('generated-exam-summary')
      .waitFor({ state: 'visible', timeout: 15000 });

    // 3. Oefenexamens -> #mock-exam-select
    await page.getByTestId('nav-tab-oefenexamens').click();
    const mockSelect = page.locator('#mock-exam-select');
    await mockSelect.waitFor({ state: 'visible', timeout: 10000 });

    const expectedNonEmptyIds = exams
      .filter((e) => getSafeQuestions(e).length > 0)
      .sort(
        (a, b) =>
          (b.year - a.year) ||
          (a.period - b.period) ||
          a.subject.localeCompare(b.subject, 'nl')
      )
      .map((e) => e.id);

    const actualSelectIds = await mockSelect
      .locator('option')
      .evaluateAll((opts) => opts.map((o) => o.value));

    assert.deepEqual(
      actualSelectIds,
      expectedNonEmptyIds,
      '#mock-exam-select options must exclude 0-question exams and be sorted newest-year-first'
    );

    // Select an exam with images (preferring vwo-natuurkunde-2024-1 if available) so <img> loading is explicitly verified
    const examWithAssets =
      exams.find((e) => e.id === 'vwo-natuurkunde-2024-1') ??
      exams.find((e) =>
        getSafeQuestions(e).some(
          (q) => (q.images && q.images.length > 0) || Boolean(q.worksheet_image)
        )
      );
    if (examWithAssets) {
      await mockSelect.selectOption(examWithAssets.id);
    }

    const mockImgCount = await assertVisibleImagesLoaded(page, 'Oefenexamens');
    console.log(
      `[smoke] Browser verified Vragenbank (${cardCount} Mechanica cards, ${topicImgCount} imgs), Toetsgenerator (topic_practice), and Oefenexamens (${actualSelectIds.length} sorted exams, ${mockImgCount} imgs).`
    );

    assert.deepEqual(pageErrors, [], `Unexpected pageerror(s): ${pageErrors.join(' | ')}`);
    assert.deepEqual(
      consoleErrors,
      [],
      `Unexpected console.error(s): ${consoleErrors.join(' | ')}`
    );
    assert.deepEqual(
      failedResponses,
      [],
      `Unexpected HTTP >= 400 response(s): ${failedResponses.join(' | ')}`
    );

    // 4. Verify Service Worker registration, Cache warming, and Offline practice readiness
    const swScriptUrl = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return reg.active?.scriptURL ?? null;
    });
    assert.ok(
      swScriptUrl && swScriptUrl.endsWith(`${BASE_PATH}/sw.js`),
      `Service Worker must register at ${BASE_PATH}/sw.js, got ${swScriptUrl}`
    );

    await page.waitForFunction(
      async (bundleSuffix) => {
        const names = await caches.keys();
        for (const name of names) {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          if (keys.some((req) => req.url.endsWith(bundleSuffix))) {
            return true;
          }
        }
        return false;
      },
      `${BASE_PATH}/exams-bundle.json`,
      { timeout: 15000 }
    );

    // Reload once online so SW controls the client, then go offline and verify cached load
    await page.reload({ waitUntil: 'networkidle' });
    await context.setOffline(true);

    await page
      .getByTestId('offline-status-badge')
      .waitFor({ state: 'visible', timeout: 10000 });

    const offlineBundleCount = await page.evaluate(async (bundlePath) => {
      const res = await fetch(bundlePath, { cache: 'no-store' });
      if (!res.ok) return -1;
      const data = await res.json();
      return Array.isArray(data.exams) ? data.exams.length : -1;
    }, `${BASE_PATH}/exams-bundle.json`);
    assert.equal(
      offlineBundleCount,
      exams.length,
      `Expected offline fetch of ${BASE_PATH}/exams-bundle.json to return ${exams.length} exams, got ${offlineBundleCount}`
    );

    await page.reload({ waitUntil: 'domcontentloaded' });
    await page
      .getByText('Vragenbank (VWO Examenblad)')
      .waitFor({ state: 'visible', timeout: 15000 });
    await page
      .getByTestId('offline-status-badge')
      .waitFor({ state: 'visible', timeout: 10000 });

    await context.setOffline(false);
    assert.deepEqual(
      pageErrors,
      [],
      `Unexpected pageerror(s) during offline check: ${pageErrors.join(' | ')}`
    );
    console.log(
      `[smoke] Verified Service Worker (${swScriptUrl}) and offline reload with ${offlineBundleCount} cached exams.`
    );
  } finally {
    await browser.close();
  }
}

async function main() {
  const exams = verifyStaticBundleAndAssets();
  const { server, baseUrl } = await startStaticServer();
  console.log(`[smoke] Serving ./out at ${baseUrl}`);

  try {
    await runBrowserSmoke(exams, baseUrl);
    console.log('[smoke] ALL STATIC EXPORT SMOKE CHECKS PASSED.');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

main().catch((err) => {
  console.error('[smoke] FAILED:', err);
  process.exit(1);
});
