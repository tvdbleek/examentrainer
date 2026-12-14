import { beforeEach, describe, expect, it } from 'vitest';

import {
  getBookmarkedQuestionIds,
  getQuestionProgress,
  getScratchpadNote,
  getStudyActivityDays,
  isQuestionBookmarked,
  saveQuestionProgress,
  saveScratchpadNote,
  toggleQuestionBookmark,
  toggleQuestionDifficult,
} from '@/lib/progressStorage';
import {
  INTERVAL_STEPS_DAYS,
  getReviewQueueItems,
  isQuestionInErrorBook,
  reconcileSpacedRepetitionForProgress,
  recordSpacedRepetitionReview,
} from '@/lib/spacedRepetition';
import { Exam, Question } from '@/types/exam';

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q-sr-1',
    exam_id: 'ex-sr-1',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: ['Kracht'],
    question_text: 'Bereken de kracht.',
    max_points: 4,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    images: [],
    rubric: [{ criterion: 'Formule', points: 4 }],
    model_answer: '10 N',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    ...overrides,
  };
}

function makeExam(questions: Question[]): Exam {
  return {
    id: 'ex-sr-1',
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

describe('spacedRepetition & error book', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('defines canonical 1, 3, 7 day intervals and identifies error book triggers', () => {
    expect(INTERVAL_STEPS_DAYS).toEqual([1, 3, 7]);
    const q = makeQuestion({ max_points: 4 });

    expect(isQuestionInErrorBook(null, q)).toBe(false);
    expect(
      isQuestionInErrorBook(
        {
          question_id: q.id,
          completed: true,
          self_score: null,
          completed_at: '2026-12-10T10:00:00.000Z',
        },
        q
      )
    ).toBe(false);

    // < 50% score -> in error book
    expect(
      isQuestionInErrorBook(
        {
          question_id: q.id,
          completed: true,
          self_score: 1,
          completed_at: '2026-12-10T10:00:00.000Z',
        },
        q
      )
    ).toBe(true);

    // Exactly 50% score -> NOT in error book unless flagged difficult
    expect(
      isQuestionInErrorBook(
        {
          question_id: q.id,
          completed: true,
          self_score: 2,
          completed_at: '2026-12-10T10:00:00.000Z',
          difficult: false,
        },
        q
      )
    ).toBe(false);

    // Difficult flag -> in error book even without score
    expect(
      isQuestionInErrorBook(
        {
          question_id: q.id,
          completed: false,
          self_score: null,
          completed_at: null,
          difficult: true,
        },
        q
      )
    ).toBe(true);
  });

  it('reconciles spaced repetition state on score and difficult changes', () => {
    const now = new Date('2026-12-10T10:00:00.000Z');
    const lowState = reconcileSpacedRepetitionForProgress(
      null,
      1,
      4,
      false,
      true,
      now
    );
    expect(lowState?.interval_days).toBe(1);
    expect(lowState?.last_reason).toBe('low_score');
    expect(lowState?.next_review_at).toBe('2026-12-11T10:00:00.000Z');

    // Raising score >= 50% without difficult flag clears state
    const cleared = reconcileSpacedRepetitionForProgress(
      lowState,
      3,
      4,
      false,
      true,
      now
    );
    expect(cleared).toBeNull();

    // Difficult flag preserves active schedule or initializes 1-day interval
    const flagged = reconcileSpacedRepetitionForProgress(
      { ...lowState!, interval_days: 3 },
      3,
      4,
      true,
      true,
      now
    );
    expect(flagged?.interval_days).toBe(3);
    expect(flagged?.last_reason).toBe('difficult_flag');
  });

  it('advances intervals 1 -> 3 -> 7 -> mastered on passed reviews and resets to 1 on fail', () => {
    const q = makeQuestion({ id: 'q-adv', max_points: 4 });
    saveQuestionProgress({
      question_id: q.id,
      completed: true,
      self_score: 1,
      completed_at: '2026-12-01T10:00:00.000Z',
      difficult: false,
      spaced_repetition: {
        interval_days: 1,
        repetitions: 0,
        next_review_at: '2026-12-02T10:00:00.000Z',
        last_reviewed_at: null,
        last_reason: 'low_score',
      },
    });

    const step1 = recordSpacedRepetitionReview(
      q.id,
      { passed: true },
      new Date('2026-12-02T10:00:00.000Z')
    );
    expect(step1.spaced_repetition?.interval_days).toBe(3);
    expect(step1.spaced_repetition?.next_review_at).toBe(
      '2026-12-05T10:00:00.000Z'
    );

    const step2 = recordSpacedRepetitionReview(
      q.id,
      { passed: true },
      new Date('2026-12-05T10:00:00.000Z')
    );
    expect(step2.spaced_repetition?.interval_days).toBe(7);

    // Fail at 7 -> resets to 1
    const failed = recordSpacedRepetitionReview(
      q.id,
      { passed: false },
      new Date('2026-12-12T10:00:00.000Z')
    );
    expect(failed.spaced_repetition?.interval_days).toBe(1);
    expect(failed.spaced_repetition?.next_review_at).toBe(
      '2026-12-13T10:00:00.000Z'
    );

    // Walk all the way 1 -> 3 -> 7 -> mastered
    recordSpacedRepetitionReview(
      q.id,
      { passed: true },
      new Date('2026-12-13T10:00:00.000Z')
    );
    recordSpacedRepetitionReview(
      q.id,
      { passed: true },
      new Date('2026-12-16T10:00:00.000Z')
    );
    const mastered = recordSpacedRepetitionReview(
      q.id,
      { passed: true },
      new Date('2026-12-23T10:00:00.000Z')
    );
    expect(mastered.spaced_repetition).toBeNull();
    expect(mastered.difficult).toBe(false);
    expect(isQuestionInErrorBook(mastered, q)).toBe(false);
    expect(getStudyActivityDays().length).toBeGreaterThan(0);
  });

  it('orders due items before upcoming items in getReviewQueueItems', () => {
    const qDue = makeQuestion({ id: 'q-due', question_number: 1, max_points: 4 });
    const qUpcoming = makeQuestion({
      id: 'q-upcoming',
      question_number: 2,
      max_points: 4,
    });
    const qExcluded = makeQuestion({
      id: 'q-excluded',
      question_number: 3,
      copyright_restricted: true,
    });
    const exam = makeExam([qDue, qUpcoming, qExcluded]);

    const now = new Date('2026-12-14T12:00:00.000Z');
    const items = getReviewQueueItems(
      [exam],
      {
        'q-due': {
          question_id: 'q-due',
          completed: true,
          self_score: 1,
          completed_at: '2026-12-10T10:00:00.000Z',
          spaced_repetition: {
            interval_days: 1,
            repetitions: 0,
            next_review_at: '2026-12-11T10:00:00.000Z',
            last_reviewed_at: null,
            last_reason: 'low_score',
          },
        },
        'q-upcoming': {
          question_id: 'q-upcoming',
          completed: false,
          self_score: null,
          completed_at: null,
          difficult: true,
          spaced_repetition: {
            interval_days: 3,
            repetitions: 1,
            next_review_at: '2026-12-17T10:00:00.000Z',
            last_reviewed_at: '2026-12-14T10:00:00.000Z',
            last_reason: 'difficult_flag',
          },
        },
        'q-excluded': {
          question_id: 'q-excluded',
          completed: false,
          self_score: null,
          completed_at: null,
          difficult: true,
        },
      },
      now
    );

    expect(items.map((i) => i.question.id)).toEqual(['q-due', 'q-upcoming']);
    expect(items[0].isDue).toBe(true);
    expect(items[1].isDue).toBe(false);
    expect(items[1].dueInDays).toBe(3);
  });

  it('persists difficult toggle, bookmarks, and capped scratchpad notes (max 100)', () => {
    toggleQuestionDifficult('q-diff-1', true, 4);
    expect(getQuestionProgress('q-diff-1')?.difficult).toBe(true);
    expect(getQuestionProgress('q-diff-1')?.spaced_repetition?.interval_days).toBe(1);

    toggleQuestionBookmark('q-bm-1');
    expect(isQuestionBookmarked('q-bm-1')).toBe(true);
    expect(getBookmarkedQuestionIds().has('q-bm-1')).toBe(true);
    toggleQuestionBookmark('q-bm-1');
    expect(isQuestionBookmarked('q-bm-1')).toBe(false);

    for (let i = 0; i < 110; i += 1) {
      saveScratchpadNote(`Notitie ${i}`, `q-${i}`);
    }
    const rawMap = JSON.parse(
      window.localStorage.getItem('vwo_scratchpad_v1') ?? '{}'
    ) as Record<string, unknown>;
    expect(Object.keys(rawMap).length).toBeLessThanOrEqual(100);
    expect(getScratchpadNote('q-109')).toBe('Notitie 109');
  });
});
