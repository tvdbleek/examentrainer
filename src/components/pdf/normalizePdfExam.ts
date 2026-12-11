import { calculatePassingScores, calculateRecommendedDuration } from '@/lib/cvte';
import { isQuestionExcluded } from '@/lib/questionBank';
import {
  Exam,
  ExamContext,
  GeneratedExam,
  GeneratedQuestion,
  PassingScores,
  Question,
  Subject,
} from '@/types/exam';

export interface NormalizedPdfQuestion extends Question {
  displayNumber: number;
}

export interface NormalizedPdfExam {
  id: string;
  subject: Subject;
  title: string;
  year: number | null;
  period: 1 | 2 | 3 | null;
  isOfficialCse: boolean;
  isGenerated: boolean;
  totalPoints: number;
  durationMinutes: number;
  officialNTerm: number | null;
  passingScores: PassingScores;
  averageDifficulty: number;
  contexts: ExamContext[];
  questions: NormalizedPdfQuestion[];
  worksheetQuestions: NormalizedPdfQuestion[];
}

export function isGeneratedExamPayload(
  payload: GeneratedExam | Exam
): payload is GeneratedExam {
  return 'passing_scores' in payload && 'total_points' in payload;
}

export function normalizePdfExam(payload: GeneratedExam | Exam): NormalizedPdfExam {
  if (isGeneratedExamPayload(payload)) {
    const restrictedContextIds = new Set<string>();
    const contextMap = new Map<string, ExamContext>();

    // Index both restricted and unrestricted contexts from payload.contexts
    for (const ctx of payload.contexts ?? []) {
      if (ctx.copyright_restricted) {
        restrictedContextIds.add(ctx.id);
      } else if (!contextMap.has(ctx.id)) {
        contextMap.set(ctx.id, ctx);
      }
    }

    const sorted = [...payload.questions].sort(
      (a, b) => a.display_number - b.display_number
    );

    const filtered: GeneratedQuestion[] = [];
    for (const q of sorted) {
      if (q.copyright_restricted) continue;
      if (q.context?.copyright_restricted) continue;
      if (q.context_id && restrictedContextIds.has(q.context_id)) continue;

      if (q.context && !q.context.copyright_restricted && !contextMap.has(q.context.id)) {
        contextMap.set(q.context.id, q.context);
      }

      filtered.push(q);
    }

    const safeQuestions: NormalizedPdfQuestion[] = filtered.map((q, idx) => ({
      ...q,
      displayNumber: idx + 1,
    }));

    const totalPoints = safeQuestions.reduce((sum, q) => sum + q.max_points, 0);

    const usedContextIds = new Set(
      safeQuestions
        .map((q) => q.context_id)
        .filter((id): id is string => Boolean(id))
    );

    const contexts = Array.from(contextMap.values()).filter((ctx) =>
      usedContextIds.has(ctx.id)
    );

    const avgDiff =
      safeQuestions.length > 0
        ? Math.round(
            (safeQuestions.reduce((sum, q) => sum + q.difficulty_level, 0) /
              safeQuestions.length) *
              10
          ) / 10
        : 0;

    const passingScores: PassingScores =
      totalPoints > 0
        ? calculatePassingScores(totalPoints)
        : { n_0_5: 0, n_1_0: 0, n_1_5: 0 };

    const durationMinutes =
      safeQuestions.length === 0
        ? 0
        : safeQuestions.length < payload.questions.length
          ? calculateRecommendedDuration(payload.subject, totalPoints)
          : payload.recommended_duration_minutes ||
            calculateRecommendedDuration(payload.subject, totalPoints);

    return {
      id: payload.id,
      subject: payload.subject,
      title: `VWO ${payload.subject} — Samengestelde Oefentoets`,
      year: null,
      period: null,
      isOfficialCse: false,
      isGenerated: true,
      totalPoints,
      durationMinutes,
      officialNTerm: null,
      passingScores,
      averageDifficulty: avgDiff,
      contexts,
      questions: safeQuestions,
      worksheetQuestions: safeQuestions.filter((q) => Boolean(q.worksheet_image)),
    };
  }

  // Raw Exam payload
  const safeQuestionsRaw = payload.questions.filter(
    (q) => !isQuestionExcluded(q, payload)
  );
  const allIncluded = safeQuestionsRaw.length === payload.questions.length;

  const safeQuestions: NormalizedPdfQuestion[] = safeQuestionsRaw.map((q, idx) => ({
    ...q,
    displayNumber: allIncluded ? q.question_number : idx + 1,
  }));

  const usedContextIds = new Set(
    safeQuestions
      .map((q) => q.context_id)
      .filter((id): id is string => Boolean(id))
  );

  const contexts = payload.contexts.filter(
    (c) => !c.copyright_restricted && usedContextIds.has(c.id)
  );

  const totalPoints = safeQuestions.reduce((sum, q) => sum + q.max_points, 0);

  const avgDiff =
    safeQuestions.length > 0
      ? Math.round(
          (safeQuestions.reduce((sum, q) => sum + q.difficulty_level, 0) /
            safeQuestions.length) *
            10
        ) / 10
      : 0;

  const passingScores: PassingScores =
    totalPoints > 0
      ? calculatePassingScores(totalPoints)
      : { n_0_5: 0, n_1_0: 0, n_1_5: 0 };

  return {
    id: payload.id,
    subject: payload.subject,
    title: payload.title,
    year: payload.year,
    period: payload.period,
    isOfficialCse: payload.is_official_cse,
    isGenerated: false,
    totalPoints,
    durationMinutes: safeQuestions.length === 0 ? 0 : payload.duration_minutes,
    officialNTerm: payload.n_term,
    passingScores,
    averageDifficulty: avgDiff,
    contexts,
    questions: safeQuestions,
    worksheetQuestions: safeQuestions.filter((q) => Boolean(q.worksheet_image)),
  };
}
