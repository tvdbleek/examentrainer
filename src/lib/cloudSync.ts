import { doc, getDoc, setDoc } from 'firebase/firestore';

import {
  getAiSettings,
  sanitizeAiSettings,
  saveAiSettings,
} from '@/lib/aiStorage';
import { getFirebaseDb } from '@/lib/firebase';
import {
  HighlightColor,
  MockExamAttempt,
  TextHighlight,
  getAllHighlightsMap,
  getAllProgress,
  getBookmarksMap,
  getMockExamAttempts,
} from '@/lib/progressStorage';
import { AiSettingsState } from '@/types/aiChat';
import {
  BookmarkEntry,
  QuestionProgress,
  SpacedRepetitionIntervalDays,
  SpacedRepetitionState,
} from '@/types/exam';

export const AI_SETTINGS_SYNC_EVENT = 'vwo-ai-settings-synced';
export const PROGRESS_SYNC_EVENT = 'vwo-progress-synced';
export const ANNOTATIONS_SYNC_EVENT = 'vwo-annotations-synced';

const PROGRESS_STORAGE_KEY = 'vwo_question_progress_v1';
const MOCK_ATTEMPTS_STORAGE_KEY = 'vwo_mock_attempts_v1';
const HIGHLIGHTS_STORAGE_KEY = 'vwo_question_highlights_v1';
const BOOKMARKS_STORAGE_KEY = 'vwo_question_bookmarks_v1';

export const MAX_CLOUD_HIGHLIGHT_KEYS = 2000;
export const MAX_CLOUD_HIGHLIGHTS_PER_QUESTION = 60;
export const MAX_CLOUD_BOOKMARKS = 2000;
export const MAX_CLOUD_ANNOTATIONS_BYTES = 750_000;

const VALID_HIGHLIGHT_COLORS: readonly HighlightColor[] = [
  'yellow',
  'green',
  'blue',
  'pink',
];

interface CloudSettingsDoc {
  activeProvider: 'gemini' | 'openai' | 'anthropic';
  keys: {
    gemini: string;
    openai: string;
    anthropic: string;
  };
  models: {
    gemini: string;
    openai: string;
    anthropic: string;
  };
  updatedAt: string;
}

interface CloudProgressDoc {
  progress: Record<string, QuestionProgress>;
  mockAttempts: MockExamAttempt[];
  updatedAt: string;
}

export interface CloudAnnotationsDoc {
  highlights: Record<string, TextHighlight[]>;
  bookmarks: Record<string, BookmarkEntry>;
  updatedAt: string;
}

function getUtf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return text.length * 2;
}

function sanitizeSpacedRepetition(
  raw: unknown
): SpacedRepetitionState | null {
  if (!raw || typeof raw !== 'object') return null;
  const sr = raw as Partial<SpacedRepetitionState>;
  const interval: SpacedRepetitionIntervalDays =
    sr.interval_days === 1 || sr.interval_days === 3 || sr.interval_days === 7
      ? sr.interval_days
      : 1;
  const repetitions =
    typeof sr.repetitions === 'number' && Number.isFinite(sr.repetitions)
      ? Math.max(0, Math.round(sr.repetitions))
      : 0;
  const nextReviewAt =
    typeof sr.next_review_at === 'string' && sr.next_review_at.length > 0
      ? sr.next_review_at
      : new Date().toISOString();
  const lastReviewedAt =
    typeof sr.last_reviewed_at === 'string' ? sr.last_reviewed_at : null;
  const lastReason: SpacedRepetitionState['last_reason'] =
    sr.last_reason === 'difficult_flag' ? 'difficult_flag' : 'low_score';

  return {
    interval_days: interval,
    repetitions,
    next_review_at: nextReviewAt,
    last_reviewed_at: lastReviewedAt,
    last_reason: lastReason,
  };
}

export function sanitizeProgressForCloud(
  raw: Record<string, QuestionProgress>
): Record<string, QuestionProgress> {
  const result: Record<string, QuestionProgress> = {};
  const entries = Object.entries(raw).slice(0, 4500);
  for (const [id, item] of entries) {
    if (!item || typeof item !== 'object') continue;
    const difficult = typeof item.difficult === 'boolean' ? item.difficult : undefined;
    const spacedRepetition =
      item.spaced_repetition !== undefined
        ? sanitizeSpacedRepetition(item.spaced_repetition)
        : undefined;

    // Strip large base64 canvas drawings from cloud sync to stay well within Firestore 1 MiB doc limit
    const sanitized: QuestionProgress = {
      question_id: item.question_id || id,
      completed: Boolean(item.completed),
      self_score:
        typeof item.self_score === 'number' && Number.isFinite(item.self_score)
          ? item.self_score
          : null,
      completed_at: typeof item.completed_at === 'string' ? item.completed_at : null,
      notes: typeof item.notes === 'string' ? item.notes.slice(0, 1000) : null,
      canvas_annotation_data_url: null,
    };

    if (difficult !== undefined) {
      sanitized.difficult = difficult;
    }
    if (spacedRepetition !== undefined) {
      sanitized.spaced_repetition = spacedRepetition;
    }

    result[id] = sanitized;
  }
  return result;
}

export function mergeAiSettings(
  local: AiSettingsState,
  cloud: Partial<AiSettingsState> | Partial<CloudSettingsDoc> | null
): AiSettingsState {
  if (!cloud) return local;
  const sanitizedCloud = sanitizeAiSettings(cloud);
  return {
    activeProvider:
      local.activeProvider === 'webllm' || local.activeProvider === 'gemma_cloud'
        ? local.activeProvider
        : sanitizedCloud.activeProvider || local.activeProvider,
    keys: {
      gemma_cloud: '',
      gemini: sanitizedCloud.keys.gemini || local.keys.gemini,
      openai: sanitizedCloud.keys.openai || local.keys.openai,
      anthropic: sanitizedCloud.keys.anthropic || local.keys.anthropic,
      webllm: '',
    },
    models: {
      gemma_cloud: local.models.gemma_cloud || sanitizedCloud.models.gemma_cloud,
      gemini: sanitizedCloud.models.gemini || local.models.gemini,
      openai: sanitizedCloud.models.openai || local.models.openai,
      anthropic: sanitizedCloud.models.anthropic || local.models.anthropic,
      webllm: local.models.webllm || sanitizedCloud.models.webllm,
    },
  };
}

function pickNewerSpacedRepetition(
  localSr: SpacedRepetitionState | null | undefined,
  cloudSr: SpacedRepetitionState | null | undefined
): SpacedRepetitionState | null | undefined {
  if (!localSr && !cloudSr) {
    return localSr === null || cloudSr === null ? null : undefined;
  }
  if (localSr && !cloudSr) return localSr;
  if (!localSr && cloudSr) return cloudSr;
  if (!localSr || !cloudSr) return undefined;

  const localReviewedMs = localSr.last_reviewed_at
    ? Date.parse(localSr.last_reviewed_at) || 0
    : 0;
  const cloudReviewedMs = cloudSr.last_reviewed_at
    ? Date.parse(cloudSr.last_reviewed_at) || 0
    : 0;
  if (cloudReviewedMs !== localReviewedMs) {
    return cloudReviewedMs > localReviewedMs ? cloudSr : localSr;
  }

  const localNextMs = Date.parse(localSr.next_review_at) || 0;
  const cloudNextMs = Date.parse(cloudSr.next_review_at) || 0;
  return cloudNextMs > localNextMs ? cloudSr : localSr;
}

export function mergeProgressMaps(
  local: Record<string, QuestionProgress>,
  cloud: Record<string, QuestionProgress> | null
): Record<string, QuestionProgress> {
  if (!cloud) return local;
  const merged: Record<string, QuestionProgress> = { ...local };
  for (const [qid, cloudItem] of Object.entries(cloud)) {
    const localItem = merged[qid];
    if (!localItem) {
      merged[qid] = cloudItem;
      continue;
    }
    const localTime = localItem.completed_at ? Date.parse(localItem.completed_at) : 0;
    const cloudTime = cloudItem.completed_at ? Date.parse(cloudItem.completed_at) : 0;

    const base: QuestionProgress =
      cloudTime > localTime || (!localItem.completed && cloudItem.completed)
        ? {
            ...cloudItem,
            canvas_annotation_data_url: localItem.canvas_annotation_data_url ?? null,
          }
        : { ...localItem };

    if (localItem.difficult !== undefined || cloudItem.difficult !== undefined) {
      base.difficult = Boolean(localItem.difficult) || Boolean(cloudItem.difficult);
    }

    const mergedSr = pickNewerSpacedRepetition(
      localItem.spaced_repetition,
      cloudItem.spaced_repetition
    );
    if (mergedSr !== undefined) {
      base.spaced_repetition = mergedSr;
    }

    merged[qid] = base;
  }
  return merged;
}

export function mergeMockAttempts(
  local: MockExamAttempt[],
  cloud: MockExamAttempt[] | null
): MockExamAttempt[] {
  if (!cloud || cloud.length === 0) return local;
  const byId = new Map<string, MockExamAttempt>();
  for (const item of [...cloud, ...local]) {
    if (item && typeof item.id === 'string') {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values())
    .sort((a, b) => (b.completed_at || '').localeCompare(a.completed_at || ''))
    .slice(0, 50);
}

function isValidHighlightColor(value: unknown): value is HighlightColor {
  return (
    typeof value === 'string' &&
    (VALID_HIGHLIGHT_COLORS as readonly string[]).includes(value)
  );
}

function sanitizeHighlightList(raw: unknown): TextHighlight[] {
  if (!Array.isArray(raw)) return [];
  const deduped: TextHighlight[] = [];
  const seenIds = new Set<string>();
  const seenTextColor = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const hl = item as Partial<TextHighlight>;
    if (typeof hl.id !== 'string' || !hl.id.trim()) continue;
    if (typeof hl.text !== 'string' || hl.text.trim().length < 2) continue;
    if (!isValidHighlightColor(hl.color)) continue;

    const trimmedText = hl.text.trim().slice(0, 400);
    const dedupeKey = `${trimmedText.toLowerCase()}::${hl.color}`;
    if (seenIds.has(hl.id) || seenTextColor.has(dedupeKey)) continue;

    seenIds.add(hl.id);
    seenTextColor.add(dedupeKey);
    deduped.push({
      id: hl.id.slice(0, 128),
      text: trimmedText,
      color: hl.color,
      created_at:
        typeof hl.created_at === 'string' && hl.created_at
          ? hl.created_at.slice(0, 64)
          : new Date().toISOString(),
    });
  }

  return deduped.slice(-MAX_CLOUD_HIGHLIGHTS_PER_QUESTION);
}

export function mergeHighlightsMaps(
  local: Record<string, TextHighlight[]>,
  cloud: Record<string, TextHighlight[]> | null | undefined
): Record<string, TextHighlight[]> {
  if (!cloud) return local;
  const merged: Record<string, TextHighlight[]> = {};
  const allKeys = new Set([...Object.keys(local), ...Object.keys(cloud)]);

  for (const qid of allKeys) {
    const combined = [
      ...(Array.isArray(cloud[qid]) ? cloud[qid] : []),
      ...(Array.isArray(local[qid]) ? local[qid] : []),
    ];
    const cleaned = sanitizeHighlightList(combined);
    if (cleaned.length > 0) {
      merged[qid] = cleaned;
    }
  }

  return merged;
}

export function mergeBookmarksMaps(
  local: Record<string, BookmarkEntry>,
  cloud: Record<string, BookmarkEntry> | null | undefined
): Record<string, BookmarkEntry> {
  if (!cloud) return local;
  const merged: Record<string, BookmarkEntry> = {};
  const allKeys = new Set([...Object.keys(local), ...Object.keys(cloud)]);

  for (const qid of allKeys) {
    const l = local[qid];
    const c = cloud[qid];
    if (l && !c) {
      merged[qid] = l;
    } else if (!l && c) {
      merged[qid] = c;
    } else if (l && c) {
      const lMs = Date.parse(l.created_at) || 0;
      const cMs = Date.parse(c.created_at) || 0;
      merged[qid] = cMs > lMs ? c : l;
    }
  }

  return merged;
}

export function sanitizeAnnotationsForCloud(
  rawHighlights: Record<string, TextHighlight[]>,
  rawBookmarks: Record<string, BookmarkEntry>,
  updatedAt: string = new Date().toISOString()
): CloudAnnotationsDoc {
  const highlights: Record<string, TextHighlight[]> = {};
  const highlightKeys = Object.keys(rawHighlights);

  // Clean and prioritize newest highlight question keys up to MAX_CLOUD_HIGHLIGHT_KEYS
  const cleanedHighlightEntries: Array<{
    qid: string;
    items: TextHighlight[];
    newestMs: number;
  }> = [];

  for (const qid of highlightKeys) {
    const items = sanitizeHighlightList(rawHighlights[qid]);
    if (items.length === 0) continue;
    const newestMs = items.reduce(
      (max, item) => Math.max(max, Date.parse(item.created_at) || 0),
      0
    );
    cleanedHighlightEntries.push({ qid, items, newestMs });
  }

  cleanedHighlightEntries.sort((a, b) => b.newestMs - a.newestMs);
  for (const entry of cleanedHighlightEntries.slice(0, MAX_CLOUD_HIGHLIGHT_KEYS)) {
    highlights[entry.qid] = entry.items;
  }

  // Clean and sort bookmarks newest-first up to MAX_CLOUD_BOOKMARKS
  const cleanedBookmarks: Array<{ qid: string; entry: BookmarkEntry; ms: number }> = [];
  for (const [qid, bm] of Object.entries(rawBookmarks)) {
    if (!bm || typeof bm !== 'object') continue;
    const createdAt =
      typeof bm.created_at === 'string' && bm.created_at
        ? bm.created_at.slice(0, 64)
        : new Date().toISOString();
    cleanedBookmarks.push({
      qid: qid.slice(0, 128),
      entry: {
        question_id: (bm.question_id || qid).slice(0, 128),
        created_at: createdAt,
      },
      ms: Date.parse(createdAt) || 0,
    });
  }

  cleanedBookmarks.sort((a, b) => b.ms - a.ms);
  const bookmarks: Record<string, BookmarkEntry> = {};
  for (const item of cleanedBookmarks.slice(0, MAX_CLOUD_BOOKMARKS)) {
    bookmarks[item.qid] = item.entry;
  }

  const docPayload: CloudAnnotationsDoc = {
    highlights,
    bookmarks,
    updatedAt,
  };

  // Enforce strict <= 750_000 bytes JSON payload cap by deterministically evicting oldest items
  if (getUtf8ByteLength(JSON.stringify(docPayload)) > MAX_CLOUD_ANNOTATIONS_BYTES) {
    // Flatten highlights ordered oldest-first so we can drop oldest highlights deterministically
    const flatHighlights: Array<{ qid: string; hl: TextHighlight; ms: number }> = [];
    for (const [qid, list] of Object.entries(highlights)) {
      for (const hl of list) {
        flatHighlights.push({ qid, hl, ms: Date.parse(hl.created_at) || 0 });
      }
    }
    flatHighlights.sort((a, b) => a.ms - b.ms);

    let hlCursor = 0;
    while (
      hlCursor < flatHighlights.length &&
      getUtf8ByteLength(JSON.stringify(docPayload)) > MAX_CLOUD_ANNOTATIONS_BYTES
    ) {
      // Drop in batches when way over budget for O(N) efficiency, then 1-by-1 near threshold
      const currentBytes = getUtf8ByteLength(JSON.stringify(docPayload));
      const excess = currentBytes - MAX_CLOUD_ANNOTATIONS_BYTES;
      const step = excess > 20_000 ? Math.min(50, flatHighlights.length - hlCursor) : 1;
      for (let s = 0; s < step && hlCursor < flatHighlights.length; s += 1) {
        const victim = flatHighlights[hlCursor];
        hlCursor += 1;
        const arr = docPayload.highlights[victim.qid];
        if (!arr) continue;
        const nextArr = arr.filter((item) => item.id !== victim.hl.id);
        if (nextArr.length === 0) {
          delete docPayload.highlights[victim.qid];
        } else {
          docPayload.highlights[victim.qid] = nextArr;
        }
      }
    }

    // If still over budget, drop oldest bookmarks
    if (getUtf8ByteLength(JSON.stringify(docPayload)) > MAX_CLOUD_ANNOTATIONS_BYTES) {
      const oldestBookmarks = Object.entries(docPayload.bookmarks).sort(
        (a, b) => (Date.parse(a[1].created_at) || 0) - (Date.parse(b[1].created_at) || 0)
      );
      for (const [qid] of oldestBookmarks) {
        if (getUtf8ByteLength(JSON.stringify(docPayload)) <= MAX_CLOUD_ANNOTATIONS_BYTES) {
          break;
        }
        delete docPayload.bookmarks[qid];
      }
    }
  }

  return docPayload;
}

export async function pushAiSettingsToCloud(
  uid: string,
  settings: AiSettingsState
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  const sanitized = sanitizeAiSettings(settings);
  const cloudProvider: 'gemini' | 'openai' | 'anthropic' =
    sanitized.activeProvider === 'webllm' ||
    sanitized.activeProvider === 'gemma_cloud'
      ? 'gemini'
      : sanitized.activeProvider;
  const payload: CloudSettingsDoc = {
    activeProvider: cloudProvider,
    keys: {
      gemini: sanitized.keys.gemini.slice(0, 512),
      openai: sanitized.keys.openai.slice(0, 512),
      anthropic: sanitized.keys.anthropic.slice(0, 512),
    },
    models: {
      gemini: sanitized.models.gemini.slice(0, 128),
      openai: sanitized.models.openai.slice(0, 128),
      anthropic: sanitized.models.anthropic.slice(0, 128),
    },
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'users', uid, 'private', 'settings'), payload);
}

export async function pushProgressToCloud(
  uid: string,
  progress: Record<string, QuestionProgress>,
  mockAttempts: MockExamAttempt[]
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  const payload: CloudProgressDoc = {
    progress: sanitizeProgressForCloud(progress),
    mockAttempts: mockAttempts.slice(0, 50),
    updatedAt: new Date().toISOString(),
  };
  await setDoc(doc(db, 'users', uid, 'private', 'progress'), payload);
}

export async function pushAnnotationsToCloud(
  uid: string,
  highlights: Record<string, TextHighlight[]>,
  bookmarks: Record<string, BookmarkEntry>
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  const payload = sanitizeAnnotationsForCloud(highlights, bookmarks);
  await setDoc(doc(db, 'users', uid, 'private', 'annotations'), payload);
}

export async function syncAccountOnSignIn(uid: string): Promise<{
  settings: AiSettingsState;
  completedCount: number;
}> {
  const db = getFirebaseDb();
  const localSettings = getAiSettings();
  const localProgress = getAllProgress();
  const localAttempts = getMockExamAttempts();
  const localHighlights = getAllHighlightsMap();
  const localBookmarks = getBookmarksMap();

  if (!db) {
    return {
      settings: localSettings,
      completedCount: Object.values(localProgress).filter((p) => p.completed).length,
    };
  }

  const [settingsSnap, progressSnap, annotationsSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid, 'private', 'settings')),
    getDoc(doc(db, 'users', uid, 'private', 'progress')),
    getDoc(doc(db, 'users', uid, 'private', 'annotations')),
  ]);

  const cloudSettings = settingsSnap.exists()
    ? (settingsSnap.data() as Partial<CloudSettingsDoc>)
    : null;
  const cloudProgressData = progressSnap.exists()
    ? (progressSnap.data() as Partial<CloudProgressDoc>)
    : null;
  const cloudAnnotationsData = annotationsSnap.exists()
    ? (annotationsSnap.data() as Partial<CloudAnnotationsDoc>)
    : null;

  const mergedSettings = mergeAiSettings(localSettings, cloudSettings);
  const mergedProgress = mergeProgressMaps(
    localProgress,
    cloudProgressData?.progress ?? null
  );
  const mergedAttempts = mergeMockAttempts(
    localAttempts,
    Array.isArray(cloudProgressData?.mockAttempts)
      ? cloudProgressData.mockAttempts
      : null
  );
  const mergedHighlights = mergeHighlightsMaps(
    localHighlights,
    cloudAnnotationsData?.highlights ?? null
  );
  const mergedBookmarks = mergeBookmarksMaps(
    localBookmarks,
    cloudAnnotationsData?.bookmarks ?? null
  );

  // Persist merged state locally
  saveAiSettings(mergedSettings);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(mergedProgress));
      window.localStorage.setItem(MOCK_ATTEMPTS_STORAGE_KEY, JSON.stringify(mergedAttempts));
      window.localStorage.setItem(HIGHLIGHTS_STORAGE_KEY, JSON.stringify(mergedHighlights));
      window.localStorage.setItem(BOOKMARKS_STORAGE_KEY, JSON.stringify(mergedBookmarks));
    } catch {
      // Ignore storage quota issues
    }
    window.dispatchEvent(
      new CustomEvent(AI_SETTINGS_SYNC_EVENT, { detail: mergedSettings })
    );
    window.dispatchEvent(new CustomEvent(PROGRESS_SYNC_EVENT));
    window.dispatchEvent(new CustomEvent(ANNOTATIONS_SYNC_EVENT));
  }

  // Push merged state back to cloud so both sides are up-to-date
  await Promise.all([
    pushAiSettingsToCloud(uid, mergedSettings),
    pushProgressToCloud(uid, mergedProgress, mergedAttempts),
    pushAnnotationsToCloud(uid, mergedHighlights, mergedBookmarks),
  ]);

  return {
    settings: mergedSettings,
    completedCount: Object.values(mergedProgress).filter((p) => p.completed).length,
  };
}
