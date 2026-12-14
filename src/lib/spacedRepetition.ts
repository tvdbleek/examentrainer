import {
  getQuestionProgress,
  recordStudyActivityDay,
  saveQuestionProgress,
} from '@/lib/progressStorage';
import { enrichQuestion, isQuestionExcluded } from '@/lib/questionBank';
import {
  EnrichedQuestion,
  Exam,
  Question,
  QuestionProgress,
  SpacedRepetitionIntervalDays,
  SpacedRepetitionState,
} from '@/types/exam';

export const INTERVAL_STEPS_DAYS = [1, 3, 7] as const;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface ReviewQueueItem {
  question: EnrichedQuestion;
  progress: QuestionProgress;
  state: SpacedRepetitionState;
  isDue: boolean;
  reason: 'low_score' | 'difficult_flag';
  dueInDays: number;
}

function addDaysIso(baseDate: Date, days: number): string {
  return new Date(baseDate.getTime() + days * ONE_DAY_MS).toISOString();
}

export function isQuestionInErrorBook(
  progress: QuestionProgress | null | undefined,
  question: Pick<Question, 'max_points'>
): boolean {
  if (!progress) return false;
  if (progress.difficult === true) return true;
  if (
    progress.completed === true &&
    progress.self_score !== null &&
    question.max_points > 0 &&
    progress.self_score / question.max_points < 0.5
  ) {
    return true;
  }
  return false;
}

export function reconcileSpacedRepetitionForProgress(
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
      interval_days: INTERVAL_STEPS_DAYS[0],
      repetitions: 0,
      next_review_at: addDaysIso(now, INTERVAL_STEPS_DAYS[0]),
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
      interval_days: INTERVAL_STEPS_DAYS[0],
      repetitions: 0,
      next_review_at: addDaysIso(now, INTERVAL_STEPS_DAYS[0]),
      last_reviewed_at: null,
      last_reason: 'low_score',
    };
  }

  if (
    nextSelfScore !== null &&
    maxPoints > 0 &&
    nextSelfScore / maxPoints >= 0.5 &&
    !nextDifficult
  ) {
    return null;
  }

  return null;
}

function getNextIntervalDays(
  current: SpacedRepetitionIntervalDays
): SpacedRepetitionIntervalDays | null {
  if (current === 1) return 3;
  if (current === 3) return 7;
  return null;
}

export function recordSpacedRepetitionReview(
  questionId: string,
  outcome: {
    passed: boolean;
    selfScore?: number | null;
    maxPoints?: number;
  },
  now: Date = new Date()
): QuestionProgress {
  const existing = getQuestionProgress(questionId);
  const nowIso = now.toISOString();
  const currentState = existing?.spaced_repetition ?? null;
  const currentInterval: SpacedRepetitionIntervalDays =
    currentState?.interval_days ?? 1;
  const currentRepetitions = currentState?.repetitions ?? 0;
  const reason: 'low_score' | 'difficult_flag' =
    currentState?.last_reason ??
    (existing?.difficult ? 'difficult_flag' : 'low_score');

  const isMasteredLowScore =
    outcome.passed &&
    currentInterval === 7 &&
    outcome.selfScore === undefined &&
    (reason === 'low_score' ||
      (existing?.self_score !== null &&
        existing?.self_score !== undefined &&
        typeof outcome.maxPoints === 'number' &&
        outcome.maxPoints > 0 &&
        existing.self_score / outcome.maxPoints < 0.5));

  const nextSelfScore =
    outcome.selfScore !== undefined
      ? outcome.selfScore
      : isMasteredLowScore
        ? null
        : (existing?.self_score ?? null);

  let nextState: SpacedRepetitionState | null;
  let nextDifficult = Boolean(existing?.difficult);

  if (outcome.passed) {
    const nextInterval = getNextIntervalDays(currentInterval);
    if (nextInterval === null) {
      // Mastered after 7-day interval -> clear from active review queue
      nextState = null;
      nextDifficult = false;
    } else {
      nextState = {
        interval_days: nextInterval,
        repetitions: currentRepetitions + 1,
        next_review_at: addDaysIso(now, nextInterval),
        last_reviewed_at: nowIso,
        last_reason: reason,
      };
    }
  } else {
    nextState = {
      interval_days: 1,
      repetitions: 0,
      next_review_at: addDaysIso(now, 1),
      last_reviewed_at: nowIso,
      last_reason: reason,
    };
  }

  const updated: QuestionProgress = {
    question_id: questionId,
    completed: existing?.completed ?? (outcome.passed || nextSelfScore !== null),
    self_score: nextSelfScore,
    completed_at:
      existing?.completed_at ??
      (outcome.passed || nextSelfScore !== null ? nowIso : null),
    notes: existing?.notes ?? null,
    canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
    difficult: nextDifficult,
    spaced_repetition: nextState,
  };

  saveQuestionProgress(updated);
  recordStudyActivityDay(now);
  return updated;
}

export function getReviewQueueItems(
  exams: readonly Exam[],
  progressMap: Record<string, QuestionProgress>,
  now: Date = new Date()
): ReviewQueueItem[] {
  const items: ReviewQueueItem[] = [];
  const nowMs = now.getTime();

  for (const exam of exams) {
    for (const q of exam.questions) {
      if (isQuestionExcluded(q, exam)) continue;
      const progress = progressMap[q.id];
      if (!isQuestionInErrorBook(progress, q) || !progress) continue;

      const reason: 'low_score' | 'difficult_flag' = progress.difficult
        ? 'difficult_flag'
        : 'low_score';

      let state: SpacedRepetitionState;
      if (progress.spaced_repetition) {
        state = progress.spaced_repetition;
      } else {
        const completedMs = progress.completed_at
          ? Date.parse(progress.completed_at)
          : NaN;
        const nextReviewIso = Number.isFinite(completedMs)
          ? new Date(completedMs + ONE_DAY_MS).toISOString()
          : now.toISOString();
        state = {
          interval_days: 1,
          repetitions: 0,
          next_review_at: nextReviewIso,
          last_reviewed_at: null,
          last_reason: reason,
        };
      }

      const nextMs = Date.parse(state.next_review_at);
      const validNextMs = Number.isFinite(nextMs) ? nextMs : nowMs;
      const isDue = validNextMs <= nowMs;
      const dueInDays = isDue
        ? 0
        : Math.max(1, Math.ceil((validNextMs - nowMs) / ONE_DAY_MS));

      items.push({
        question: enrichQuestion(q, exam),
        progress,
        state,
        isDue,
        reason,
        dueInDays,
      });
    }
  }

  items.sort((a, b) => {
    if (a.isDue !== b.isDue) {
      return a.isDue ? -1 : 1;
    }
    const aMs = Date.parse(a.state.next_review_at) || 0;
    const bMs = Date.parse(b.state.next_review_at) || 0;
    if (aMs !== bMs) {
      return aMs - bMs;
    }
    return (
      b.question.year - a.question.year ||
      a.question.question_number - b.question.question_number
    );
  });

  return items;
}
