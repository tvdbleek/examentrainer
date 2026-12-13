import { ExamContext, GeneratedExam, QuestionProgress, Subject } from '@/types/exam';

const PROGRESS_STORAGE_KEY = 'vwo_question_progress_v1';
const MOCK_ATTEMPTS_STORAGE_KEY = 'vwo_mock_attempts_v1';
const GENERATED_EXAMS_STORAGE_KEY = 'vwo_generated_exams_v1';
const HIGHLIGHTS_STORAGE_KEY = 'vwo_question_highlights_v1';
const MAX_STORED_GENERATED_EXAMS = 25;
const MAX_STORED_MOCK_ATTEMPTS = 50;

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

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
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
  return next;
}

export function toggleQuestionCompleted(
  questionId: string,
  completed?: boolean,
  selfScore?: number | null
): Record<string, QuestionProgress> {
  const all = getAllProgress();
  const existing = all[questionId];
  const nextCompleted = completed ?? !(existing?.completed ?? false);
  const updated: QuestionProgress = {
    question_id: questionId,
    completed: nextCompleted,
    self_score: selfScore !== undefined ? selfScore : (existing?.self_score ?? null),
    completed_at: nextCompleted ? new Date().toISOString() : null,
    notes: existing?.notes ?? null,
    canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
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
  };
  return saveQuestionProgress(updated);
}

export function getQuestionHighlights(questionId: string): TextHighlight[] {
  const map = safeReadJson<Record<string, TextHighlight[]>>(
    HIGHLIGHTS_STORAGE_KEY,
    {}
  );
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
  const map = safeReadJson<Record<string, TextHighlight[]>>(
    HIGHLIGHTS_STORAGE_KEY,
    {}
  );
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
  const map = safeReadJson<Record<string, TextHighlight[]>>(
    HIGHLIGHTS_STORAGE_KEY,
    {}
  );
  const current = Array.isArray(map[questionId]) ? map[questionId] : [];
  const next = current.filter((h) => h.id !== highlightId);
  safeWriteJson(HIGHLIGHTS_STORAGE_KEY, { ...map, [questionId]: next });
  return next;
}

export function clearQuestionHighlights(questionId: string): TextHighlight[] {
  const map = safeReadJson<Record<string, TextHighlight[]>>(
    HIGHLIGHTS_STORAGE_KEY,
    {}
  );
  const nextMap = { ...map };
  delete nextMap[questionId];
  safeWriteJson(HIGHLIGHTS_STORAGE_KEY, nextMap);
  return [];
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
  if (!isBrowser()) return;
  try {
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function getMockExamAttempts(): MockExamAttempt[] {
  return safeReadJson<MockExamAttempt[]>(MOCK_ATTEMPTS_STORAGE_KEY, []);
}

export function saveMockExamAttempt(attempt: MockExamAttempt): MockExamAttempt[] {
  const existing = getMockExamAttempts();
  const next = [attempt, ...existing].slice(0, MAX_STORED_MOCK_ATTEMPTS);
  safeWriteJson(MOCK_ATTEMPTS_STORAGE_KEY, next);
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
