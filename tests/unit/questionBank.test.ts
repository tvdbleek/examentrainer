import { beforeEach, describe, expect, it } from 'vitest';

import {
  getCompletedQuestionIds,
  getGeneratedExamById,
  saveCanvasAnnotation,
  saveGeneratedExam,
  saveQuestionProgress,
  toggleQuestionCompleted,
} from '@/lib/progressStorage';
import {
  InsufficientQuestionsError,
  createQuestionBank,
  enrichQuestion,
  filterQuestions,
  generateExam,
  isQuestionExcluded,
} from '@/lib/questionBank';
import { Exam, Question, SUBJECT_TOPICS } from '@/types/exam';

function makeQuestion(overrides: Partial<Question>): Question {
  return {
    id: 'q-default',
    exam_id: 'exam-1',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: [],
    group_title: 'Opgave 1',
    intro_text: null,
    question_text: 'Bereken de snelheid.',
    max_points: 3,
    p_value: 60,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    context_id: null,
    images: [],
    worksheet_image: null,
    rubric: [
      { criterion: 'Juiste formule', points: 1 },
      { criterion: 'Juiste berekening en eenheid', points: 2 },
    ],
    model_answer: '$v = 12\\text{ m s}^{-1}$',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    ...overrides,
  };
}

const SAMPLE_EXAMS: Exam[] = [
  {
    id: 'vwo-na-2024-1',
    subject: 'Natuurkunde',
    year: 2024,
    period: 1,
    title: 'VWO Natuurkunde 2024-I',
    duration_minutes: 180,
    n_term: 1.1,
    max_points: 18,
    source_url: 'https://www.examenblad.nl/na-2024',
    is_official_cse: true,
    contexts: [],
    questions: [
      makeQuestion({
        id: 'na-1',
        exam_id: 'vwo-na-2024-1',
        question_number: 1,
        topic: 'Mechanica',
        difficulty_level: 2,
        difficulty_category: 'makkelijk',
        max_points: 3,
      }),
      makeQuestion({
        id: 'na-2',
        exam_id: 'vwo-na-2024-1',
        question_number: 2,
        topic: 'Elektriciteit & Magnetisme',
        difficulty_level: 5,
        difficulty_category: 'gemiddeld',
        max_points: 4,
      }),
      makeQuestion({
        id: 'na-3',
        exam_id: 'vwo-na-2024-1',
        question_number: 3,
        topic: 'Straling & Materie',
        difficulty_level: 8,
        difficulty_category: 'moeilijk',
        max_points: 3,
      }),
      makeQuestion({
        id: 'na-4',
        exam_id: 'vwo-na-2024-1',
        question_number: 4,
        topic: 'Trillingen & Golven',
        difficulty_level: 6,
        difficulty_category: 'gemiddeld',
        max_points: 2,
      }),
      makeQuestion({
        id: 'na-5',
        exam_id: 'vwo-na-2024-1',
        question_number: 5,
        topic: 'Astrofysica',
        difficulty_level: 4,
        difficulty_category: 'gemiddeld',
        max_points: 3,
      }),
      makeQuestion({
        id: 'na-6',
        exam_id: 'vwo-na-2024-1',
        question_number: 6,
        topic: 'Quantumwereld & Relativiteit',
        difficulty_level: 9,
        difficulty_category: 'moeilijk',
        max_points: 3,
        question_text: 'Bereken de de Broglie-golflengte van het elektron.',
      }),
    ],
  },
  {
    id: 'vwo-nl-2023-1',
    subject: 'Nederlands',
    year: 2023,
    period: 1,
    title: 'VWO Nederlands 2023-I',
    duration_minutes: 180,
    n_term: 0.9,
    max_points: 9,
    source_url: 'https://www.examenblad.nl/nl-2023',
    is_official_cse: true,
    contexts: [
      {
        id: 'ctx-open',
        title: 'Tekst 1: Openbare tekst',
        content: '[1] Wetenschappers onderzoeken slaapritmes bij jongeren.',
        images: [],
        copyright_restricted: false,
      },
      {
        id: 'ctx-restricted',
        title: 'Tekst 2: Auteursrechtelijk beschermd',
        content: 'Niet gepubliceerd wegens copyright.',
        images: [],
        copyright_restricted: true,
      },
    ],
    questions: [
      makeQuestion({
        id: 'nl-open',
        exam_id: 'vwo-nl-2023-1',
        question_number: 1,
        subject: 'Nederlands',
        topic: 'Tekstbegrip & Structuur',
        context_id: 'ctx-open',
        difficulty_level: 4,
        difficulty_category: 'gemiddeld',
        max_points: 3,
        question_text: 'Wat is de functie van alinea 1?',
      }),
      makeQuestion({
        id: 'nl-ctx-blocked',
        exam_id: 'vwo-nl-2023-1',
        question_number: 2,
        subject: 'Nederlands',
        topic: 'Argumentatieleer',
        context_id: 'ctx-restricted',
        difficulty_level: 5,
        difficulty_category: 'gemiddeld',
        max_points: 3,
        question_text: 'Vraag bij beschermde tekst.',
      }),
      makeQuestion({
        id: 'nl-direct-blocked',
        exam_id: 'vwo-nl-2023-1',
        question_number: 3,
        subject: 'Nederlands',
        topic: 'Stijl & Toon',
        context_id: 'ctx-open',
        difficulty_level: 7,
        difficulty_category: 'gemiddeld',
        max_points: 3,
        copyright_restricted: true,
        question_text: 'Direct geblokkeerde vraag.',
      }),
    ],
  },
];

describe('isQuestionExcluded & copyright exclusion', () => {
  it('excludes questions marked copyright_restricted or linked to restricted context', () => {
    const nlExam = SAMPLE_EXAMS[1];
    expect(isQuestionExcluded(nlExam.questions[0], nlExam)).toBe(false);
    expect(isQuestionExcluded(nlExam.questions[1], nlExam)).toBe(true);
    expect(isQuestionExcluded(nlExam.questions[2], nlExam)).toBe(true);
  });

  it('never returns copyright-restricted questions or contexts in repository', async () => {
    const repo = createQuestionBank(SAMPLE_EXAMS);
    const nlQuestions = await repo.getQuestions({ subject: 'Nederlands' });
    expect(nlQuestions.map((q) => q.id)).toEqual(['nl-open']);

    const sanitizedNlExam = await repo.getExamById('vwo-nl-2023-1');
    expect(sanitizedNlExam).not.toBeNull();
    expect(sanitizedNlExam?.questions.map((q) => q.id)).toEqual(['nl-open']);
    expect(sanitizedNlExam?.contexts.map((c) => c.id)).toEqual(['ctx-open']);
    // Preserves raw total exam max_points so UI can detect partial exam exclusion
    expect(sanitizedNlExam?.max_points).toBe(9);
  });
});

describe('filterQuestions & enrichQuestion', () => {
  it('filters by subject, topic, difficulty range, search query (including context), and completed IDs', () => {
    const byDifficulty = filterQuestions(SAMPLE_EXAMS, {
      subject: 'Natuurkunde',
      minDifficulty: 4,
      maxDifficulty: 8,
      sortBy: 'difficulty_asc',
    });
    expect(byDifficulty.map((q) => q.id)).toEqual(['na-5', 'na-2', 'na-4', 'na-3']);

    const bySearchContext = filterQuestions(SAMPLE_EXAMS, {
      searchQuery: 'slaapritmes',
    });
    expect(bySearchContext.map((q) => q.id)).toEqual(['nl-open']);

    const byCompleted = filterQuestions(SAMPLE_EXAMS, {
      onlyCompleted: true,
      completedIds: new Set(['na-1', 'na-6']),
      sortBy: 'difficulty_desc',
    });
    expect(byCompleted.map((q) => q.id)).toEqual(['na-6', 'na-1']);
  });

  it('enriches question with exam metadata and resolved ExamContext', () => {
    const enriched = enrichQuestion(SAMPLE_EXAMS[1].questions[0], SAMPLE_EXAMS[1]);
    expect(enriched.exam_title).toBe('VWO Nederlands 2023-I');
    expect(enriched.exam_n_term).toBe(0.9);
    expect(enriched.context?.id).toBe('ctx-open');
  });
});

describe('generateExam', () => {
  it('generates balanced exam covering all available topics with sequential 1..N numbering and deterministic seed', () => {
    const examA = generateExam(SAMPLE_EXAMS, {
      subject: 'Natuurkunde',
      mode: 'balanced',
      topics: [...SUBJECT_TOPICS.Natuurkunde],
      difficulty_range: [1, 10],
      target_question_count: 6,
      seed: 'seed-42',
    });
    const examB = generateExam(SAMPLE_EXAMS, {
      subject: 'Natuurkunde',
      mode: 'balanced',
      topics: [...SUBJECT_TOPICS.Natuurkunde],
      difficulty_range: [1, 10],
      target_question_count: 6,
      seed: 'seed-42',
    });

    expect(examA.id).toBe(examB.id);
    expect(examA.questions.map((q) => q.id)).toEqual(examB.questions.map((q) => q.id));
    expect(examA.questions.map((q) => q.display_number)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(examA.total_points).toBe(18);
    expect(examA.average_difficulty).toBe(5.7);
    expect(examA.recommended_duration_minutes).toBe(45);
    expect(examA.passing_scores).toEqual({ n_0_5: 10, n_1_0: 9, n_1_5: 8 });
  });

  it('respects custom topics, exclude_completed, and target_points stopping rule', () => {
    const exam = generateExam(
      SAMPLE_EXAMS,
      {
        subject: 'Natuurkunde',
        mode: 'custom',
        topics: ['Mechanica', 'Elektriciteit & Magnetisme', 'Straling & Materie'],
        difficulty_range: [1, 10],
        target_points: 6,
        exclude_completed: true,
        seed: 123,
      },
      ['na-1']
    );

    expect(exam.questions.every((q) => q.id !== 'na-1')).toBe(true);
    expect(exam.total_points).toBeLessThanOrEqual(6);
    expect(exam.questions.length).toBeGreaterThanOrEqual(1);
  });

  it('throws InsufficientQuestionsError when pool is empty', () => {
    expect(() =>
      generateExam(SAMPLE_EXAMS, {
        subject: 'Natuurkunde',
        mode: 'custom',
        topics: ['Mechanica'],
        difficulty_range: [9, 10],
      })
    ).toThrow(InsufficientQuestionsError);
  });

  it('supports tag filtering and Dutch synonym/typo-tolerant context+rubric search (e.g. "leinen")', () => {
    const lineExam: Exam = {
      ...SAMPLE_EXAMS[0],
      id: 'vwo-na-lines',
      questions: [
        {
          ...SAMPLE_EXAMS[0].questions[0],
          id: 'na-line-1',
          subtopics: ['Lijnen tekenen', 'Tekenen & Construeren', 'Uitwerkbijlage'],
          question_text: 'Bepaal de versnelling op t = 4,0 s met behulp van een raaklijn.',
          rubric: [{ criterion: 'Tekenen van de raaklijn op de uitwerkbijlage', points: 2 }],
        },
      ],
    };

    const byTypo = filterQuestions([lineExam], { searchQuery: 'leinen' });
    expect(byTypo.map((q) => q.id)).toEqual(['na-line-1']);

    const byMultiWord = filterQuestions([lineExam], { searchQuery: 'lijnen uitwerkbijlage' });
    expect(byMultiWord.map((q) => q.id)).toEqual(['na-line-1']);

    const byTag = filterQuestions([lineExam], { tag: 'Lijnen tekenen' });
    expect(byTag.map((q) => q.id)).toEqual(['na-line-1']);
  });
});

describe('progressStorage (localStorage)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists completion state, self score, canvas annotations, and generated exams', () => {
    toggleQuestionCompleted('na-1', true, 3);
    saveCanvasAnnotation('na-1', 'data:image/png;base64,AAA');
    const completed = getCompletedQuestionIds();
    expect(completed.has('na-1')).toBe(true);

    saveQuestionProgress({
      question_id: 'na-2',
      completed: true,
      self_score: 4,
      completed_at: '2026-01-01T12:00:00.000Z',
      notes: 'Goed gelukt',
    });
    expect(getCompletedQuestionIds().has('na-2')).toBe(true);

    const generated = generateExam(SAMPLE_EXAMS, {
      subject: 'Natuurkunde',
      mode: 'balanced',
      topics: [],
      difficulty_range: [1, 10],
      target_question_count: 3,
      seed: 'store-test',
    });
    saveGeneratedExam(generated);
    const loaded = getGeneratedExamById(generated.id);
    expect(loaded?.id).toBe(generated.id);
    expect(loaded?.questions).toHaveLength(3);
  });
});
