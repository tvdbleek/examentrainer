import { doc, getDoc, setDoc } from 'firebase/firestore';

import {
  getAiSettings,
  sanitizeAiSettings,
  saveAiSettings,
} from '@/lib/aiStorage';
import { getFirebaseDb } from '@/lib/firebase';
import {
  MockExamAttempt,
  getAllProgress,
  getMockExamAttempts,
} from '@/lib/progressStorage';
import { AiSettingsState } from '@/types/aiChat';
import { QuestionProgress } from '@/types/exam';

export const AI_SETTINGS_SYNC_EVENT = 'vwo-ai-settings-synced';
export const PROGRESS_SYNC_EVENT = 'vwo-progress-synced';

const PROGRESS_STORAGE_KEY = 'vwo_question_progress_v1';
const MOCK_ATTEMPTS_STORAGE_KEY = 'vwo_mock_attempts_v1';

interface CloudSettingsDoc {
  activeProvider: AiSettingsState['activeProvider'];
  keys: AiSettingsState['keys'];
  models: AiSettingsState['models'];
  updatedAt: string;
}

interface CloudProgressDoc {
  progress: Record<string, QuestionProgress>;
  mockAttempts: MockExamAttempt[];
  updatedAt: string;
}

function sanitizeProgressForCloud(
  raw: Record<string, QuestionProgress>
): Record<string, QuestionProgress> {
  const result: Record<string, QuestionProgress> = {};
  const entries = Object.entries(raw).slice(0, 4500);
  for (const [id, item] of entries) {
    if (!item || typeof item !== 'object') continue;
    // Strip large base64 canvas drawings from cloud sync to stay well within Firestore 1 MiB doc limit
    result[id] = {
      question_id: item.question_id || id,
      completed: Boolean(item.completed),
      self_score: typeof item.self_score === 'number' ? item.self_score : null,
      completed_at: typeof item.completed_at === 'string' ? item.completed_at : null,
      notes: typeof item.notes === 'string' ? item.notes.slice(0, 1000) : null,
      canvas_annotation_data_url: null,
    };
  }
  return result;
}

export function mergeAiSettings(
  local: AiSettingsState,
  cloud: Partial<AiSettingsState> | null
): AiSettingsState {
  if (!cloud) return local;
  const sanitizedCloud = sanitizeAiSettings(cloud);
  return {
    activeProvider: sanitizedCloud.activeProvider || local.activeProvider,
    keys: {
      gemini: sanitizedCloud.keys.gemini || local.keys.gemini,
      openai: sanitizedCloud.keys.openai || local.keys.openai,
      anthropic: sanitizedCloud.keys.anthropic || local.keys.anthropic,
    },
    models: {
      gemini: sanitizedCloud.models.gemini || local.models.gemini,
      openai: sanitizedCloud.models.openai || local.models.openai,
      anthropic: sanitizedCloud.models.anthropic || local.models.anthropic,
    },
  };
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
    if (cloudTime > localTime || (!localItem.completed && cloudItem.completed)) {
      merged[qid] = {
        ...cloudItem,
        canvas_annotation_data_url: localItem.canvas_annotation_data_url ?? null,
      };
    }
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

export async function pushAiSettingsToCloud(
  uid: string,
  settings: AiSettingsState
): Promise<void> {
  const db = getFirebaseDb();
  if (!db) return;
  const sanitized = sanitizeAiSettings(settings);
  const payload: CloudSettingsDoc = {
    activeProvider: sanitized.activeProvider,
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

export async function syncAccountOnSignIn(uid: string): Promise<{
  settings: AiSettingsState;
  completedCount: number;
}> {
  const db = getFirebaseDb();
  const localSettings = getAiSettings();
  const localProgress = getAllProgress();
  const localAttempts = getMockExamAttempts();

  if (!db) {
    return {
      settings: localSettings,
      completedCount: Object.values(localProgress).filter((p) => p.completed).length,
    };
  }

  const [settingsSnap, progressSnap] = await Promise.all([
    getDoc(doc(db, 'users', uid, 'private', 'settings')),
    getDoc(doc(db, 'users', uid, 'private', 'progress')),
  ]);

  const cloudSettings = settingsSnap.exists()
    ? (settingsSnap.data() as Partial<CloudSettingsDoc>)
    : null;
  const cloudProgressData = progressSnap.exists()
    ? (progressSnap.data() as Partial<CloudProgressDoc>)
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

  // Persist merged state locally
  saveAiSettings(mergedSettings);
  if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
    try {
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(mergedProgress));
      window.localStorage.setItem(MOCK_ATTEMPTS_STORAGE_KEY, JSON.stringify(mergedAttempts));
    } catch {
      // Ignore storage quota issues
    }
    window.dispatchEvent(
      new CustomEvent(AI_SETTINGS_SYNC_EVENT, { detail: mergedSettings })
    );
    window.dispatchEvent(new CustomEvent(PROGRESS_SYNC_EVENT));
  }

  // Push merged state back to cloud so both sides are up-to-date
  await Promise.all([
    pushAiSettingsToCloud(uid, mergedSettings),
    pushProgressToCloud(uid, mergedProgress, mergedAttempts),
  ]);

  return {
    settings: mergedSettings,
    completedCount: Object.values(mergedProgress).filter((p) => p.completed).length,
  };
}
