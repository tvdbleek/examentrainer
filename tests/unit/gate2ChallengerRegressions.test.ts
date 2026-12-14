import { beforeEach, describe, expect, it, vi } from 'vitest';

import { evaluateMathExpression } from '@/components/CalculatorScratchpadOverlay';
import { gradeStudentAnswer } from '@/lib/aiProviders';
import { sanitizeProgressForCloud } from '@/lib/cloudSync';
import {
  saveQuestionProgress,
  toggleQuestionDifficult,
} from '@/lib/progressStorage';
import {
  getReviewQueueItems,
  isQuestionInErrorBook,
  recordSpacedRepetitionReview,
} from '@/lib/spacedRepetition';
import { EnrichedQuestion, Exam, Question } from '@/types/exam';

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q-reg-1',
    exam_id: 'ex-reg-1',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: ['Kracht'],
    question_text: 'Bereken de grootheid.',
    max_points: 4,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    images: [],
    rubric: [
      { criterion: 'Stap 1', points: 2 },
      { criterion: 'Stap 2', points: 2 },
    ],
    model_answer: '10 N',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    ...overrides,
  };
}

function makeEnrichedQuestion(
  overrides: Partial<EnrichedQuestion> = {}
): EnrichedQuestion {
  return {
    ...makeQuestion(),
    exam_title: 'VWO Natuurkunde 2024-I',
    year: 2024,
    period: 1,
    is_official_cse: true,
    exam_n_term: 1.0,
    context: null,
    ...overrides,
  };
}

function makeExam(questions: Question[]): Exam {
  return {
    id: 'ex-reg-1',
    subject: 'Natuurkunde',
    year: 2024,
    period: 1,
    title: 'VWO Natuurkunde 2024-I',
    duration_minutes: 180,
    n_term: 1.0,
    max_points: questions.reduce((s, q) => s + q.max_points, 0),
    source_url: 'https://www.examenblad.nl/',
    is_official_cse: true,
    contexts: [],
    questions,
  };
}

describe('Gate 2 Challenger Regressions', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('preserves sub-1e-12 scientific notation values in evaluateMathExpression while cleaning trig zero noise', () => {
    // VWO Scheikunde / Natuurkunde constants (< 1e-12) must NOT be clamped to 0
    const kw = evaluateMathExpression('10^-14');
    expect(kw.ok).toBe(true);
    if (kw.ok) {
      expect(kw.value).toBeCloseTo(1e-14, 20);
    }

    const elemCharge = evaluateMathExpression('1,602·10^-19');
    expect(elemCharge.ok).toBe(true);
    if (elemCharge.ok) {
      expect(elemCharge.value).toBeCloseTo(1.602e-19, 25);
    }

    const photonEnergy = evaluateMathExpression('6.626e-34 * 5e14');
    expect(photonEnergy.ok).toBe(true);
    if (photonEnergy.ok) {
      expect(photonEnergy.value).toBeCloseTo(3.313e-19, 25);
    }

    // Trig near-zero noise still resolves to 0
    expect(evaluateMathExpression('sin(180)', { angleMode: 'DEG' })).toMatchObject({
      ok: true,
      value: 0,
    });
    expect(evaluateMathExpression('cos(90)', { angleMode: 'DEG' })).toMatchObject({
      ok: true,
      value: 0,
    });
  });

  it('clears a question from the review queue after 1->3->7 mastery even when both difficult=true and self_score<50% were set', () => {
    const q = makeQuestion({ id: 'q-both-flags', max_points: 4 });
    const exam = makeExam([q]);

    saveQuestionProgress({
      question_id: q.id,
      completed: true,
      self_score: 1,
      completed_at: '2026-12-01T10:00:00.000Z',
      difficult: true,
      spaced_repetition: {
        interval_days: 1,
        repetitions: 0,
        next_review_at: '2026-12-02T10:00:00.000Z',
        last_reviewed_at: null,
        last_reason: 'difficult_flag',
      },
    });

    recordSpacedRepetitionReview(
      q.id,
      { passed: true, maxPoints: q.max_points },
      new Date('2026-12-02T10:00:00.000Z')
    );
    recordSpacedRepetitionReview(
      q.id,
      { passed: true, maxPoints: q.max_points },
      new Date('2026-12-05T10:00:00.000Z')
    );
    const mastered = recordSpacedRepetitionReview(
      q.id,
      { passed: true, maxPoints: q.max_points },
      new Date('2026-12-12T10:00:00.000Z')
    );

    expect(mastered.spaced_repetition).toBeNull();
    expect(mastered.difficult).toBe(false);
    expect(isQuestionInErrorBook(mastered, q)).toBe(false);
    expect(
      getReviewQueueItems(
        [exam],
        { [q.id]: mastered },
        new Date('2026-12-13T10:00:00.000Z')
      )
    ).toHaveLength(0);
  });

  it('preserves low_score spaced repetition when toggling difficult on and off without maxPoints', () => {
    const q = makeQuestion({ id: 'q-diff-toggle', max_points: 4 });
    saveQuestionProgress({
      question_id: q.id,
      completed: true,
      self_score: 1,
      completed_at: '2026-12-01T10:00:00.000Z',
      difficult: false,
      spaced_repetition: {
        interval_days: 3,
        repetitions: 1,
        next_review_at: '2026-12-04T10:00:00.000Z',
        last_reviewed_at: '2026-12-01T10:00:00.000Z',
        last_reason: 'low_score',
      },
    });

    toggleQuestionDifficult(q.id, true);
    const afterOff = toggleQuestionDifficult(q.id, false);
    expect(afterOff[q.id].spaced_repetition).not.toBeNull();
    expect(afterOff[q.id].spaced_repetition?.interval_days).toBe(3);
  });

  it('parses AI grading JSON even when surrounding prose contains LaTeX or curly braces', async () => {
    const proseWithLatex =
      'Hier is de beoordeling voor $\\ce{H2O}$ ($10^{-3}$):\n' +
      '{"suggestedScore": 4, "overallFeedback": "Volledig juist!", "rubricBreakdown": [{"criterion": "Stap 1", "maxPoints": 2, "awardedPoints": 2, "met": true, "feedback": "OK"}, {"criterion": "Stap 2", "maxPoints": 2, "awardedPoints": 2, "met": true, "feedback": "OK"}]}';

    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          choices: [{ message: { content: proseWithLatex } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const res = await gradeStudentAnswer({
      provider: 'openai',
      apiKey: 'sk-test-regression',
      question: makeEnrichedQuestion(),
      studentAnswerText: 'Uitwerking met H2O',
      fetchImpl: fetchMock,
    });

    expect(res.suggestedScore).toBe(4);
    expect(res.overallFeedback).toBe('Volledig juist!');
  });

  it('sanitizes non-finite self_score values (NaN / Infinity) to null for Firestore safety', () => {
    const sanitized = sanitizeProgressForCloud({
      q1: {
        question_id: 'q1',
        completed: true,
        self_score: Number.NaN,
        completed_at: '2026-12-14T10:00:00.000Z',
        canvas_annotation_data_url: null,
      },
      q2: {
        question_id: 'q2',
        completed: true,
        self_score: Number.POSITIVE_INFINITY,
        completed_at: '2026-12-14T10:00:00.000Z',
        canvas_annotation_data_url: null,
      },
    });

    expect(sanitized.q1.self_score).toBeNull();
    expect(sanitized.q2.self_score).toBeNull();
  });
});
