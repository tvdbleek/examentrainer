import { GeneratedExam, QuestionProgress, Subject } from '@/types/exam';

const PROGRESS_STORAGE_KEY = 'vwo_question_progress_v1';
const MOCK_ATTEMPTS_STORAGE_KEY = 'vwo_mock_attempts_v1';
const GENERATED_EXAMS_STORAGE_KEY = 'vwo_generated_exams_v1';
const MAX_STORED_GENERATED_EXAMS = 25;
const MAX_STORED_MOCK_ATTEMPTS = 50;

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

export function getRecentGeneratedExams(): GeneratedExam[] {
  return safeReadJson<GeneratedExam[]>(GENERATED_EXAMS_STORAGE_KEY, []);
}

export function saveGeneratedExam(exam: GeneratedExam): void {
  const existing = getRecentGeneratedExams().filter((e) => e.id !== exam.id);
  const next = [exam, ...existing].slice(0, MAX_STORED_GENERATED_EXAMS);
  safeWriteJson(GENERATED_EXAMS_STORAGE_KEY, next);
}

export function getGeneratedExamById(id: string): GeneratedExam | null {
  const all = getRecentGeneratedExams();
  return all.find((e) => e.id === id) ?? null;
}
