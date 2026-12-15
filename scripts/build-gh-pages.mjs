import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const BASE_PATH = '/examentrainer';
const DATA_DIR = path.join(ROOT, 'data', 'exams');
const PUBLIC_DIR = path.join(ROOT, 'public');
const BUNDLES_DIR = path.join(PUBLIC_DIR, 'exam-bundles');
const LEGACY_BUNDLE_PATH = path.join(PUBLIC_DIR, 'exams-bundle.json');
const TEMP_STASH = path.join(ROOT, '.gh-pages-stash');

const DYNAMIC_DIRS = [
  path.join(ROOT, 'src', 'app', 'api'),
  path.join(ROOT, 'src', 'app', 'print', 'test', '[id]'),
  path.join(ROOT, 'src', 'app', 'print', 'answers', '[id]'),
];

function prefixAssetPath(value) {
  if (typeof value !== 'string') return value;
  if (value.startsWith('/exam-assets/')) {
    return `${BASE_PATH}${value}`;
  }
  return value;
}

function prefixExamAssets(exam) {
  return {
    ...exam,
    contexts: Array.isArray(exam.contexts)
      ? exam.contexts.map((ctx) => ({
          ...ctx,
          images: Array.isArray(ctx.images)
            ? ctx.images.map(prefixAssetPath)
            : [],
        }))
      : [],
    questions: Array.isArray(exam.questions)
      ? exam.questions.map((q) => ({
          ...q,
          images: Array.isArray(q.images) ? q.images.map(prefixAssetPath) : [],
          worksheet_image: prefixAssetPath(q.worksheet_image),
        }))
      : [],
  };
}

function compareExamsCanonical(a, b) {
  return (
    b.year - a.year ||
    a.period - b.period ||
    String(a.subject).localeCompare(String(b.subject), 'nl')
  );
}

function subjectToSlug(subject) {
  return String(subject).toLowerCase().replace(/\s+/g, '-');
}

function generateExamsBundles() {
  const files = fs
    .readdirSync(DATA_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort();

  const exams = files
    .map((file) => {
      const raw = fs.readFileSync(path.join(DATA_DIR, file), 'utf8');
      return prefixExamAssets(JSON.parse(raw));
    })
    .sort(compareExamsCanonical);

  if (fs.existsSync(BUNDLES_DIR)) {
    fs.rmSync(BUNDLES_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(BUNDLES_DIR, { recursive: true });

  // Remove legacy monolithic bundle so GitHub Pages stays fast & lean
  if (fs.existsSync(LEGACY_BUNDLE_PATH)) {
    fs.rmSync(LEGACY_BUNDLE_PATH, { force: true });
  }

  const bySubject = new Map();
  for (const exam of exams) {
    const list = bySubject.get(exam.subject) ?? [];
    list.push(exam);
    bySubject.set(exam.subject, list);
  }

  const manifestSubjects = [];
  for (const [subject, subjectExams] of bySubject.entries()) {
    const slug = subjectToSlug(subject);
    const filename = `${slug}.json`;
    const filePath = path.join(BUNDLES_DIR, filename);
    fs.writeFileSync(
      filePath,
      JSON.stringify({ subject, exams: subjectExams }),
      'utf8'
    );
    const questionCount = subjectExams.reduce(
      (sum, ex) => sum + (Array.isArray(ex.questions) ? ex.questions.length : 0),
      0
    );
    manifestSubjects.push({
      subject,
      slug,
      examCount: subjectExams.length,
      questionCount,
      path: `/exam-bundles/${filename}`,
    });
  }

  manifestSubjects.sort((a, b) => a.subject.localeCompare(b.subject, 'nl'));
  fs.writeFileSync(
    path.join(BUNDLES_DIR, 'index.json'),
    JSON.stringify({
      totalExams: exams.length,
      subjects: manifestSubjects,
    }),
    'utf8'
  );

  console.log(
    `Bundled ${exams.length} exams across ${manifestSubjects.length} per-subject bundles in public/exam-bundles/`
  );
}

function stashDynamicRoutes() {
  if (fs.existsSync(TEMP_STASH)) {
    fs.rmSync(TEMP_STASH, { recursive: true, force: true });
  }
  fs.mkdirSync(TEMP_STASH, { recursive: true });

  const moved = [];
  for (let i = 0; i < DYNAMIC_DIRS.length; i++) {
    const src = DYNAMIC_DIRS[i];
    if (fs.existsSync(src)) {
      const dst = path.join(TEMP_STASH, `dir_${i}`);
      fs.renameSync(src, dst);
      moved.push({ src, dst });
    }
  }
  return moved;
}

function restoreDynamicRoutes(moved) {
  for (const { src, dst } of moved) {
    if (fs.existsSync(dst)) {
      fs.renameSync(dst, src);
    }
  }
  if (fs.existsSync(TEMP_STASH)) {
    fs.rmSync(TEMP_STASH, { recursive: true, force: true });
  }
}

function rewriteOutManifest(outDir) {
  const manifestPath = path.join(outDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Expected static export manifest at ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  manifest.start_url = `${BASE_PATH}/`;
  manifest.scope = `${BASE_PATH}/`;
  if (Array.isArray(manifest.icons)) {
    manifest.icons = manifest.icons.map((icon) => {
      if (
        icon &&
        typeof icon.src === 'string' &&
        icon.src.startsWith('/') &&
        !icon.src.startsWith(`${BASE_PATH}/`)
      ) {
        return { ...icon, src: `${BASE_PATH}${icon.src}` };
      }
      return icon;
    });
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`Updated out/manifest.json for ${BASE_PATH}/`);
}

function main() {
  generateExamsBundles();

  const moved = stashDynamicRoutes();
  let exitCode = 0;

  try {
    const nextDir = path.join(ROOT, '.next');
    if (fs.existsSync(nextDir)) {
      fs.rmSync(nextDir, { recursive: true, force: true });
    }

    const result = spawnSync('npx', ['next', 'build'], {
      cwd: ROOT,
      stdio: 'inherit',
      shell: true,
      env: {
        ...process.env,
        GITHUB_PAGES: 'true',
      },
    });
    exitCode = result.status ?? 1;

    if (exitCode === 0) {
      const outDir = path.join(ROOT, 'out');
      rewriteOutManifest(outDir);
      fs.writeFileSync(path.join(outDir, '.nojekyll'), '', 'utf8');
      console.log('Static GitHub Pages export created in out/ (with .nojekyll)');
    }
  } finally {
    restoreDynamicRoutes(moved);
  }

  process.exit(exitCode);
}

main();
