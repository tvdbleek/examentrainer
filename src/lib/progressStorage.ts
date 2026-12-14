import {
  BookmarkEntry,
  ExamContext,
  GeneratedExam,
  PomodoroSettings,
  QuestionProgress,
  SpacedRepetitionState,
  StudyPlan,
  Subject,
} from '@/types/exam';

const PROGRESS_STORAGE_KEY = 'vwo_question_progress_v1';
const MOCK_ATTEMPTS_STORAGE_KEY = 'vwo_mock_attempts_v1';
const GENERATED_EXAMS_STORAGE_KEY = 'vwo_generated_exams_v1';
const HIGHLIGHTS_STORAGE_KEY = 'vwo_question_highlights_v1';
const BOOKMARKS_STORAGE_KEY = 'vwo_question_bookmarks_v1';
const STUDY_ACTIVITY_DAYS_STORAGE_KEY = 'vwo_study_activity_days_v1';
const STUDY_PLAN_STORAGE_KEY = 'vwo_study_plan_v1';
const CE_TARGET_DATE_STORAGE_KEY = 'vwo_ce_target_date_v1';
const POMODORO_SETTINGS_STORAGE_KEY = 'vwo_pomodoro_settings_v1';
const SCRATCHPAD_STORAGE_KEY = 'vwo_scratchpad_v1';

const MAX_STORED_GENERATED_EXAMS = 25;
const MAX_STORED_MOCK_ATTEMPTS = 50;
const MAX_SCRATCHPAD_ENTRIES = 100;
const MAX_ACTIVITY_DAYS = 730;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink';

export interface TextHighlight {
  id: string;
  text: string;
  color: HighlightColor;
  created_at: string;
}

export interface MockExamAttempt {
  id: string;
  exam_id: string;
  exam_title: string;
  subject: Subject;
  score: number;
  max_points: number;
  n_term: number;
  grade: number;
  duration_seconds: number;
  completed_at: string;
}

interface ScratchpadEntry {
  text: string;
  updated_at: string;
}

function isBrowser(): boolean {
  try {
    return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
  } catch {
    return false;
  }
}

function safeReadJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / private browsing storage errors gracefully
  }
}

function safeRemoveKey(key: string): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function toLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getStudyActivityDays(): string[] {
  const raw = safeReadJson<unknown>(STUDY_ACTIVITY_DAYS_STORAGE_KEY, []);
  if (!Array.isArray(raw)) return [];
  const unique = new Set<string>();
  for (const item of raw) {
    if (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item)) {
      unique.add(item);
    }
  }
  return Array.from(unique).sort();
}

export function recordStudyActivityDay(date: Date = new Date()): string[] {
  const key = toLocalDateKey(date);
  const existing = getStudyActivityDays();
  if (existing.includes(key)) {
    return existing;
  }
  const next = [...existing, key].sort().slice(-MAX_ACTIVITY_DAYS);
  safeWriteJson(STUDY_ACTIVITY_DAYS_STORAGE_KEY, next);
  return next;
}

function reconcileInlineSpacedRepetition(
  existing: SpacedRepetitionState | null | undefined,
  nextSelfScore: number | null,
  maxPoints: number,
  nextDifficult: boolean,
  nextCompleted: boolean,
  now: Date = new Date()
): SpacedRepetitionState | null {
  if (nextDifficult) {
    if (existing) {
      return {
        ...existing,
        last_reason: 'difficult_flag',
      };
    }
    return {
      interval_days: 1,
      repetitions: 0,
      next_review_at: new Date(now.getTime() + ONE_DAY_MS).toISOString(),
      last_reviewed_at: null,
      last_reason: 'difficult_flag',
    };
  }

  if (
    nextCompleted &&
    nextSelfScore !== null &&
    maxPoints > 0 &&
    nextSelfScore / maxPoints < 0.5
  ) {
    if (existing) {
      return {
        ...existing,
        last_reason: 'low_score',
      };
    }
    return {
      interval_days: 1,
      repetitions: 0,
      next_review_at: new Date(now.getTime() + ONE_DAY_MS).toISOString(),
      last_reviewed_at: null,
      last_reason: 'low_score',
    };
  }

  return null;
}

export function getAllProgress(): Record<string, QuestionProgress> {
  return safeReadJson<Record<string, QuestionProgress>>(PROGRESS_STORAGE_KEY, {});
}

export function getQuestionProgress(questionId: string): QuestionProgress | null {
  const all = getAllProgress();
  return all[questionId] ?? null;
}

export function saveQuestionProgress(
  progress: QuestionProgress
): Record<string, QuestionProgress> {
  const all = getAllProgress();
  const next: Record<string, QuestionProgress> = {
    ...all,
    [progress.question_id]: progress,
  };
  safeWriteJson(PROGRESS_STORAGE_KEY, next);
  if (
    progress.completed ||
    progress.self_score !== null ||
    Boolean(progress.notes) ||
    Boolean(progress.difficult) ||
    Boolean(progress.spaced_repetition)
  ) {
    recordStudyActivityDay();
  }
  return next;
}

export function toggleQuestionCompleted(
  questionId: string,
  completed?: boolean,
  selfScore?: number | null,
  maxPoints?: number
): Record<string, QuestionProgress> {
  const all = getAllProgress();
  const existing = all[questionId];
  const nextCompleted = completed ?? !(existing?.completed ?? false);
  const nextSelfScore =
    selfScore !== undefined ? selfScore : (existing?.self_score ?? null);
  const nextDifficult = Boolean(existing?.difficult);

  let nextSpacedRepetition = existing?.spaced_repetition ?? null;
  if (typeof maxPoints === 'number' && maxPoints > 0) {
    nextSpacedRepetition = reconcileInlineSpacedRepetition(
      existing?.spaced_repetition,
      nextSelfScore,
      maxPoints,
      nextDifficult,
      nextCompleted
    );
  }

  const updated: QuestionProgress = {
    question_id: questionId,
    completed: nextCompleted,
    self_score: nextSelfScore,
    completed_at: nextCompleted ? new Date().toISOString() : null,
    notes: existing?.notes ?? null,
    canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
    ...(existing?.difficult !== undefined ? { difficult: existing.difficult } : {}),
    ...(nextSpacedRepetition !== null || existing?.spaced_repetition !== undefined
      ? { spaced_repetition: nextSpacedRepetition }
      : {}),
  };
  return saveQuestionProgress(updated);
}

export function toggleQuestionDifficult(
  questionId: string,
  difficult?: boolean,
  maxPoints?: number
): Record<string, QuestionProgress> {
  const all = getAllProgress();
  const existing = all[questionId];
  const nextDifficult = difficult ?? !(existing?.difficult ?? false);
  const nextCompleted = existing?.completed ?? false;
  const nextSelfScore = existing?.self_score ?? null;

  let nextSpacedRepetition: SpacedRepetitionState | null;
  if (typeof maxPoints === 'number' && maxPoints > 0) {
    nextSpacedRepetition = reconcileInlineSpacedRepetition(
      existing?.spaced_repetition,
      nextSelfScore,
      maxPoints,
      nextDifficult,
      nextCompleted
    );
    if (
      nextSpacedRepetition &&
      nextDifficult &&
      existing?.spaced_repetition?.last_reason === 'low_score'
    ) {
      nextSpacedRepetition = {
        ...nextSpacedRepetition,
        last_reason: 'low_score',
      };
    }
  } else if (nextDifficult) {
    nextSpacedRepetition = existing?.spaced_repetition
      ? {
          ...existing.spaced_repetition,
          last_reason:
            existing.spaced_repetition.last_reason === 'low_score'
              ? 'low_score'
              : 'difficult_flag',
        }
      : {
          interval_days: 1,
          repetitions: 0,
          next_review_at: new Date(Date.now() + ONE_DAY_MS).toISOString(),
          last_reviewed_at: null,
          last_reason: 'difficult_flag',
        };
  } else {
    nextSpacedRepetition =
      existing?.spaced_repetition?.last_reason === 'low_score'
        ? existing.spaced_repetition
        : null;
  }

  const updated: QuestionProgress = {
    question_id: questionId,
    completed: nextCompleted,
    self_score: nextSelfScore,
    completed_at: existing?.completed_at ?? null,
    notes: existing?.notes ?? null,
    canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
    difficult: nextDifficult,
    spaced_repetition: nextSpacedRepetition,
  };
  return saveQuestionProgress(updated);
}

export function saveCanvasAnnotation(
  questionId: string,
  dataUrl: string | null
): Record<string, QuestionProgress> {
  const all = getAllProgress();
  const existing = all[questionId];
  const updated: QuestionProgress = {
    question_id: questionId,
    completed: existing?.completed ?? false,
    self_score: existing?.self_score ?? null,
    completed_at: existing?.completed_at ?? null,
    notes: existing?.notes ?? null,
    canvas_annotation_data_url: dataUrl,
    ...(existing?.difficult !== undefined ? { difficult: existing.difficult } : {}),
    ...(existing?.spaced_repetition !== undefined
      ? { spaced_repetition: existing.spaced_repetition }
      : {}),
  };
  return saveQuestionProgress(updated);
}

export function saveQuestionNotes(
  questionId: string,
  notes: string | null
): Record<string, QuestionProgress> {
  const all = getAllProgress();
  const existing = all[questionId];
  const cleaned =
    typeof notes === 'string' && notes.trim().length > 0
      ? notes.slice(0, 2000)
      : null;
  const updated: QuestionProgress = {
    question_id: questionId,
    completed: existing?.completed ?? false,
    self_score: existing?.self_score ?? null,
    completed_at: existing?.completed_at ?? null,
    notes: cleaned,
    canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
    ...(existing?.difficult !== undefined ? { difficult: existing.difficult } : {}),
    ...(existing?.spaced_repetition !== undefined
      ? { spaced_repetition: existing.spaced_repetition }
      : {}),
  };
  return saveQuestionProgress(updated);
}

export function getAllHighlightsMap(): Record<string, TextHighlight[]> {
  const raw = safeReadJson<Record<string, TextHighlight[]>>(
    HIGHLIGHTS_STORAGE_KEY,
    {}
  );
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
}

export function saveHighlightsMap(
  map: Record<string, TextHighlight[]>
): Record<string, TextHighlight[]> {
  safeWriteJson(HIGHLIGHTS_STORAGE_KEY, map);
  return map;
}

export function getQuestionHighlights(questionId: string): TextHighlight[] {
  const map = getAllHighlightsMap();
  const list = map[questionId];
  return Array.isArray(list) ? list : [];
}

export function addQuestionHighlight(
  questionId: string,
  text: string,
  color: HighlightColor
): TextHighlight[] {
  const trimmed = text.trim();
  if (trimmed.length < 2) {
    return getQuestionHighlights(questionId);
  }
  const map = getAllHighlightsMap();
  const current = Array.isArray(map[questionId]) ? map[questionId] : [];
  // Avoid exact duplicate with same text & color
  if (
    current.some(
      (h) => h.text.toLowerCase() === trimmed.toLowerCase() && h.color === color
    )
  ) {
    return current;
  }
  const entry: TextHighlight = {
    id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    text: trimmed.slice(0, 400),
    color,
    created_at: new Date().toISOString(),
  };
  const next = [...current, entry].slice(-60);
  safeWriteJson(HIGHLIGHTS_STORAGE_KEY, { ...map, [questionId]: next });
  return next;
}

export function removeQuestionHighlight(
  questionId: string,
  highlightId: string
): TextHighlight[] {
  const map = getAllHighlightsMap();
  const current = Array.isArray(map[questionId]) ? map[questionId] : [];
  const next = current.filter((h) => h.id !== highlightId);
  const nextMap = { ...map };
  if (next.length === 0) {
    delete nextMap[questionId];
  } else {
    nextMap[questionId] = next;
  }
  safeWriteJson(HIGHLIGHTS_STORAGE_KEY, nextMap);
  return next;
}

export function clearQuestionHighlights(questionId: string): TextHighlight[] {
  const map = getAllHighlightsMap();
  const nextMap = { ...map };
  delete nextMap[questionId];
  safeWriteJson(HIGHLIGHTS_STORAGE_KEY, nextMap);
  return [];
}

export function getBookmarksMap(): Record<string, BookmarkEntry> {
  const raw = safeReadJson<Record<string, BookmarkEntry>>(
    BOOKMARKS_STORAGE_KEY,
    {}
  );
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const cleaned: Record<string, BookmarkEntry> = {};
  for (const [qid, entry] of Object.entries(raw)) {
    if (
      entry &&
      typeof entry === 'object' &&
      typeof entry.created_at === 'string'
    ) {
      cleaned[qid] = {
        question_id: typeof entry.question_id === 'string' ? entry.question_id : qid,
        created_at: entry.created_at,
      };
    }
  }
  return cleaned;
}

export function saveBookmarksMap(
  map: Record<string, BookmarkEntry>
): Record<string, BookmarkEntry> {
  safeWriteJson(BOOKMARKS_STORAGE_KEY, map);
  return map;
}

export function isQuestionBookmarked(questionId: string): boolean {
  const map = getBookmarksMap();
  return Boolean(map[questionId]);
}

export function getBookmarkedQuestionIds(): Set<string> {
  return new Set(Object.keys(getBookmarksMap()));
}

export function toggleQuestionBookmark(
  questionId: string,
  bookmarked?: boolean
): Record<string, BookmarkEntry> {
  const map = getBookmarksMap();
  const currentlyBookmarked = Boolean(map[questionId]);
  const nextBookmarked = bookmarked ?? !currentlyBookmarked;
  const next = { ...map };
  if (nextBookmarked) {
    next[questionId] = {
      question_id: questionId,
      created_at: map[questionId]?.created_at ?? new Date().toISOString(),
    };
  } else {
    delete next[questionId];
  }
  return saveBookmarksMap(next);
}

export function getCompletedQuestionIds(): Set<string> {
  const all = getAllProgress();
  const ids = new Set<string>();
  for (const [id, entry] of Object.entries(all)) {
    if (entry.completed) {
      ids.add(id);
    }
  }
  return ids;
}

export function clearAllProgress(): void {
  safeRemoveKey(PROGRESS_STORAGE_KEY);
}

export function getMockExamAttempts(): MockExamAttempt[] {
  return safeReadJson<MockExamAttempt[]>(MOCK_ATTEMPTS_STORAGE_KEY, []);
}

export function saveMockExamAttempt(attempt: MockExamAttempt): MockExamAttempt[] {
  const existing = getMockExamAttempts();
  const next = [attempt, ...existing].slice(0, MAX_STORED_MOCK_ATTEMPTS);
  safeWriteJson(MOCK_ATTEMPTS_STORAGE_KEY, next);
  recordStudyActivityDay();
  return next;
}

export function getStudyPlan(): StudyPlan | null {
  const raw = safeReadJson<StudyPlan | null>(STUDY_PLAN_STORAGE_KEY, null);
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.blocks)) {
    return null;
  }
  return raw;
}

export function saveStudyPlan(plan: StudyPlan | null): StudyPlan | null {
  if (!plan) {
    safeRemoveKey(STUDY_PLAN_STORAGE_KEY);
    return null;
  }
  safeWriteJson(STUDY_PLAN_STORAGE_KEY, plan);
  return plan;
}

export function getCeTargetDate(): string | null {
  if (!isBrowser()) return null;
  try {
    const raw = window.localStorage.getItem(CE_TARGET_DATE_STORAGE_KEY);
    if (!raw) return null;
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
    const parsed = JSON.parse(trimmed) as unknown;
    return typeof parsed === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed)
      ? parsed
      : null;
  } catch {
    return null;
  }
}

export function saveCeTargetDate(dateIso: string | null): string | null {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso.trim())) {
    safeRemoveKey(CE_TARGET_DATE_STORAGE_KEY);
    return null;
  }
  const cleaned = dateIso.trim();
  if (isBrowser()) {
    try {
      window.localStorage.setItem(CE_TARGET_DATE_STORAGE_KEY, cleaned);
    } catch {
      // Ignore
    }
  }
  return cleaned;
}

export function getPomodoroSettings(): PomodoroSettings {
  const raw = safeReadJson<Partial<PomodoroSettings> | null>(
    POMODORO_SETTINGS_STORAGE_KEY,
    null
  );
  const workMinutes =
    typeof raw?.workMinutes === 'number' &&
    Number.isFinite(raw.workMinutes) &&
    raw.workMinutes >= 1 &&
    raw.workMinutes <= 180
      ? Math.round(raw.workMinutes)
      : 25;
  const breakMinutes =
    typeof raw?.breakMinutes === 'number' &&
    Number.isFinite(raw.breakMinutes) &&
    raw.breakMinutes >= 1 &&
    raw.breakMinutes <= 60
      ? Math.round(raw.breakMinutes)
      : 5;
  return { workMinutes, breakMinutes };
}

export function savePomodoroSettings(
  settings: PomodoroSettings
): PomodoroSettings {
  const cleaned: PomodoroSettings = {
    workMinutes: Math.min(180, Math.max(1, Math.round(settings.workMinutes))),
    breakMinutes: Math.min(60, Math.max(1, Math.round(settings.breakMinutes))),
  };
  safeWriteJson(POMODORO_SETTINGS_STORAGE_KEY, cleaned);
  return cleaned;
}

export function getScratchpadNote(questionId = '__global__'): string {
  const key = questionId.trim() || '__global__';
  const map = safeReadJson<Record<string, ScratchpadEntry>>(
    SCRATCHPAD_STORAGE_KEY,
    {}
  );
  if (!map || typeof map !== 'object' || Array.isArray(map)) return '';
  const entry = map[key];
  return typeof entry?.text === 'string' ? entry.text : '';
}

export function saveScratchpadNote(
  note: string,
  questionId = '__global__'
): Record<string, ScratchpadEntry> {
  const key = questionId.trim() || '__global__';
  const map = safeReadJson<Record<string, ScratchpadEntry>>(
    SCRATCHPAD_STORAGE_KEY,
    {}
  );
  const next: Record<string, ScratchpadEntry> =
    map && typeof map === 'object' && !Array.isArray(map) ? { ...map } : {};

  if (note.length === 0) {
    delete next[key];
  } else {
    next[key] = {
      text: note.slice(0, 10000),
      updated_at: new Date().toISOString(),
    };
  }

  const entries = Object.entries(next);
  if (entries.length > MAX_SCRATCHPAD_ENTRIES) {
    entries.sort((a, b) =>
      (b[1]?.updated_at ?? '').localeCompare(a[1]?.updated_at ?? '')
    );
    const trimmed = Object.fromEntries(entries.slice(0, MAX_SCRATCHPAD_ENTRIES));
    safeWriteJson(SCRATCHPAD_STORAGE_KEY, trimmed);
    return trimmed;
  }

  safeWriteJson(SCRATCHPAD_STORAGE_KEY, next);
  return next;
}

function compactGeneratedExamForStorage(exam: GeneratedExam): GeneratedExam {
  const examsByContextId = new Map<string, Set<string>>();
  for (const q of exam.questions ?? []) {
    const rawCtxId =
      q.context && !q.context.copyright_restricted ? q.context.id : q.context_id;
    if (rawCtxId) {
      const set = examsByContextId.get(rawCtxId) ?? new Set<string>();
      set.add(q.exam_id);
      examsByContextId.set(rawCtxId, set);
    }
  }
  const collidingIds = new Set<string>();
  for (const [ctxId, examSet] of examsByContextId.entries()) {
    if (examSet.size > 1) {
      collidingIds.add(ctxId);
    }
  }

  const rawContextById = new Map<string, ExamContext>();
  const contextMap = new Map<string, ExamContext>();
  for (const ctx of exam.contexts ?? []) {
    if (!ctx.copyright_restricted) {
      if (!rawContextById.has(ctx.id)) {
        rawContextById.set(ctx.id, ctx);
      }
      if (!collidingIds.has(ctx.id) && !contextMap.has(ctx.id)) {
        contextMap.set(ctx.id, ctx);
      }
    }
  }

  const compactedQuestions = (exam.questions ?? []).map((q) => {
    const rawCtxId =
      q.context && !q.context.copyright_restricted ? q.context.id : q.context_id;
    const shouldDisambiguate = Boolean(rawCtxId && collidingIds.has(rawCtxId));
    const resolvedCtxId =
      rawCtxId && shouldDisambiguate && !rawCtxId.startsWith(`${q.exam_id}::`)
        ? `${q.exam_id}::${rawCtxId}`
        : (rawCtxId ?? null);

    const sourceCtx =
      q.context && !q.context.copyright_restricted
        ? q.context
        : rawCtxId
          ? (rawContextById.get(rawCtxId) ?? null)
          : null;

    if (sourceCtx && !sourceCtx.copyright_restricted) {
      const storedCtx =
        resolvedCtxId && resolvedCtxId !== sourceCtx.id
          ? { ...sourceCtx, id: resolvedCtxId }
          : sourceCtx;
      if (!contextMap.has(storedCtx.id)) {
        contextMap.set(storedCtx.id, storedCtx);
      }
    }

    return {
      ...q,
      context_id: resolvedCtxId,
      context: null,
    };
  });

  return {
    ...exam,
    contexts: Array.from(contextMap.values()),
    questions: compactedQuestions,
  };
}

function rehydrateGeneratedExam(exam: GeneratedExam): GeneratedExam {
  const contextMap = new Map<string, ExamContext>();
  for (const ctx of exam.contexts ?? []) {
    if (!contextMap.has(ctx.id)) {
      contextMap.set(ctx.id, ctx);
    }
  }

  return {
    ...exam,
    questions: (exam.questions ?? []).map((q) => {
      if (q.context) return q;
      const resolved = q.context_id ? contextMap.get(q.context_id) ?? null : null;
      return {
        ...q,
        context: resolved,
      };
    }),
  };
}

export function getRecentGeneratedExams(): GeneratedExam[] {
  const stored = safeReadJson<GeneratedExam[]>(GENERATED_EXAMS_STORAGE_KEY, []);
  return stored.map(rehydrateGeneratedExam);
}

export function saveGeneratedExam(exam: GeneratedExam): void {
  const compacted = compactGeneratedExamForStorage(exam);
  const existing = safeReadJson<GeneratedExam[]>(GENERATED_EXAMS_STORAGE_KEY, [])
    .filter((e) => e.id !== compacted.id)
    .map(compactGeneratedExamForStorage);
  const next = [compacted, ...existing].slice(0, MAX_STORED_GENERATED_EXAMS);

  if (!isBrowser()) return;
  for (let limit = next.length; limit >= 1; limit = Math.floor(limit / 2)) {
    try {
      window.localStorage.setItem(
        GENERATED_EXAMS_STORAGE_KEY,
        JSON.stringify(next.slice(0, limit))
      );
      return;
    } catch {
      if (limit === 1) break;
    }
  }
}

export function getGeneratedExamById(id: string): GeneratedExam | null {
  const all = getRecentGeneratedExams();
  return all.find((e) => e.id === id) ?? null;
}
