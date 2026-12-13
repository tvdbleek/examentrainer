import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { calculatePassingScores, calculateRecommendedDuration } from '@/lib/cvte';
import {
  getGeneratedExamById,
  getRecentGeneratedExams,
  saveGeneratedExam,
} from '@/lib/progressStorage';
import {
  InsufficientQuestionsError,
  filterQuestions,
  generateExam,
} from '@/lib/questionBank';
import { loadExamsFromDirectory } from '@/lib/questionBankServer';
import { Exam, ExamContext, Question, Subject } from '@/types/exam';

function makeContext(overrides: Partial<ExamContext> = {}): ExamContext {
  return {
    id: 'ctx-1',
    title: 'Tekst 1',
    content: 'A'.repeat(2500),
    paragraphs: [
      { number: 1, start_line: 1, text: 'Eerste alinea van de brontekst.' },
    ],
    source_attribution: 'Bron: Examenblad',
    images: [],
    copyright_restricted: false,
    ...overrides,
  };
}

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q-default',
    exam_id: 'exam-default',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: [],
    group_title: 'Opgave 1',
    intro_text: null,
    question_text: 'Bereken de versnelling.',
    max_points: 3,
    p_value: 60,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    context_id: null,
    images: [],
    worksheet_image: null,
    rubric: [
      { criterion: 'Juiste formule', points: 1 },
      { criterion: 'Juiste uitkomst', points: 2 },
    ],
    model_answer: '$a = 2{,}0\\text{ m s}^{-2}$',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    ...overrides,
  };
}

function makeExam(overrides: Partial<Exam> = {}): Exam {
  return {
    id: 'vwo-natuurkunde-2024-1',
    subject: 'Natuurkunde',
    year: 2024,
    period: 1,
    title: 'VWO Natuurkunde 2024-I',
    duration_minutes: 180,
    n_term: 1.0,
    max_points: 10,
    source_url: 'https://www.examenblad.nl',
    is_official_cse: true,
    contexts: [],
    questions: [],
    ...overrides,
  };
}

/**
 * Builds a multi-year synthetic dataset with 55 unrestricted Mechanica questions
 * across 2018-2025 (periods 1 & 2), shared contexts, an Astrofysica question,
 * plus copyright-restricted exams, contexts, and questions.
 */
function buildSyntheticMultiYearDataset(): Exam[] {
  const exams: Exam[] = [];
  const years = [2018, 2019, 2021, 2022, 2023, 2024, 2025];
  let qCounter = 0;

  // Deliberately push exams in scrambled year/period order to ensure sorting is tested
  const yearPeriodPairs: Array<{ year: number; period: 1 | 2; count: number }> = [
    { year: 2021, period: 2, count: 4 },
    { year: 2024, period: 1, count: 5 },
    { year: 2019, period: 1, count: 4 },
    { year: 2025, period: 1, count: 5 },
    { year: 2022, period: 2, count: 4 },
    { year: 2018, period: 2, count: 4 },
    { year: 2023, period: 1, count: 4 },
    { year: 2024, period: 2, count: 4 },
    { year: 2022, period: 1, count: 4 },
    { year: 2025, period: 2, count: 4 },
    { year: 2018, period: 1, count: 4 },
    { year: 2023, period: 2, count: 5 },
    { year: 2021, period: 1, count: 4 },
  ];
  // Total Mechanica questions = 4+5+4+5+4+4+4+4+4+4+4+5+4 = 55
  expect(yearPeriodPairs.reduce((s, x) => s + x.count, 0)).toBe(55);
  expect(years.length).toBeGreaterThan(5);

  for (const { year, period, count } of yearPeriodPairs) {
    const examId = `vwo-natuurkunde-${year}-${period}`;
    const sharedCtxId = `ctx-${year}-${period}`;
    const sharedCtx = makeContext({
      id: sharedCtxId,
      title: `Brontekst ${year}-${period}`,
      content: `Uitgebreide brontekst voor ${year} tijdvak ${period}. ` + 'X'.repeat(2400),
    });
    const restrictedCtxId = `ctx-restricted-${year}-${period}`;
    const restrictedCtx = makeContext({
      id: restrictedCtxId,
      title: `Beschermde tekst ${year}-${period}`,
      content: 'Niet gepubliceerd wegens auteursrecht.',
      copyright_restricted: true,
    });

    const questions: Question[] = [];
    for (let i = 1; i <= count; i++) {
      qCounter += 1;
      const pts = (qCounter % 4) + 1;
      questions.push(
        makeQuestion({
          id: `${examId}-q${String(i).padStart(2, '0')}`,
          exam_id: examId,
          question_number: i,
          subject: 'Natuurkunde',
          topic: 'Mechanica',
          max_points: pts,
          difficulty_level: ((qCounter - 1) % 10) + 1,
          context_id: i <= 2 ? sharedCtxId : null,
          rubric: [{ criterion: 'Correct antwoord', points: pts }],
        })
      );
    }

    // Add a copyright-restricted question & context-restricted question to one exam
    if (year === 2024 && period === 1) {
      questions.push(
        makeQuestion({
          id: `${examId}-q98-restricted`,
          exam_id: examId,
          question_number: 98,
          subject: 'Natuurkunde',
          topic: 'Mechanica',
          copyright_restricted: true,
        }),
        makeQuestion({
          id: `${examId}-q99-ctx-restricted`,
          exam_id: examId,
          question_number: 99,
          subject: 'Natuurkunde',
          topic: 'Mechanica',
          context_id: restrictedCtxId,
        }),
        makeQuestion({
          id: `${examId}-q100-astro`,
          exam_id: examId,
          question_number: 100,
          subject: 'Natuurkunde',
          topic: 'Astrofysica',
          max_points: 4,
        })
      );
    }

    exams.push(
      makeExam({
        id: examId,
        subject: 'Natuurkunde',
        year,
        period,
        title: `VWO Natuurkunde ${year}-${period === 1 ? 'I' : 'II'}`,
        contexts: [sharedCtx, restrictedCtx],
        questions,
        max_points: questions.reduce((acc, q) => acc + q.max_points, 0),
      })
    );
  }

  // Add a 100%-restricted exam for Nederlands (and one unrestricted question in another)
  exams.push(
    makeExam({
      id: 'vwo-nederlands-2023-1',
      subject: 'Nederlands',
      year: 2023,
      period: 1,
      title: 'VWO Nederlands 2023-I',
      contexts: [
        makeContext({
          id: 'nl-ctx-blocked',
          copyright_restricted: true,
        }),
      ],
      questions: [
        makeQuestion({
          id: 'nl-2023-q01',
          exam_id: 'vwo-nederlands-2023-1',
          subject: 'Nederlands',
          topic: 'Tekstbegrip & Structuur',
          context_id: 'nl-ctx-blocked',
          copyright_restricted: false,
        }),
      ],
    })
  );

  return exams;
}

describe('loadExamsFromDirectory sorting', () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('returns exams sorted deterministically by year DESC, period ASC, subject ASC', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vwo-exams-sort-'));
    tempDirs.push(tmpDir);

    const unsortedExams: Array<{ file: string; exam: Exam }> = [
      {
        file: '01-oldest.json',
        exam: makeExam({
          id: 'vwo-scheikunde-2021-2',
          subject: 'Scheikunde',
          year: 2021,
          period: 2,
          title: 'VWO Scheikunde 2021-II',
        }),
      },
      {
        file: '02-mid-p2.json',
        exam: makeExam({
          id: 'vwo-natuurkunde-2024-2',
          subject: 'Natuurkunde',
          year: 2024,
          period: 2,
          title: 'VWO Natuurkunde 2024-II',
        }),
      },
      {
        file: '03-mid-p1-wb.json',
        exam: makeExam({
          id: 'vwo-wiskunde-b-2024-1',
          subject: 'Wiskunde B' as Subject,
          year: 2024,
          period: 1,
          title: 'VWO Wiskunde B 2024-I',
        }),
      },
      {
        file: '04-mid-p1-bio.json',
        exam: makeExam({
          id: 'vwo-biologie-2024-1',
          subject: 'Biologie',
          year: 2024,
          period: 1,
          title: 'VWO Biologie 2024-I',
        }),
      },
      {
        file: '05-newest.json',
        exam: makeExam({
          id: 'vwo-engels-2025-1',
          subject: 'Engels',
          year: 2025,
          period: 1,
          title: 'VWO Engels 2025-I',
        }),
      },
    ];

    for (const item of unsortedExams) {
      fs.writeFileSync(
        path.join(tmpDir, item.file),
        JSON.stringify(item.exam),
        'utf-8'
      );
    }

    const loaded = loadExamsFromDirectory(tmpDir);
    expect(loaded.map((e) => e.id)).toEqual([
      'vwo-engels-2025-1',
      'vwo-biologie-2024-1',
      'vwo-wiskunde-b-2024-1',
      'vwo-natuurkunde-2024-2',
      'vwo-scheikunde-2021-2',
    ]);
  });
});

describe('filterQuestions multi-year completeness & year sorting', () => {
  it('exposes 100% of non-copyright-restricted matching questions sorted by year_desc and year_asc without truncation', () => {
    const exams = buildSyntheticMultiYearDataset();

    const desc = filterQuestions(exams, {
      subject: 'Natuurkunde',
      topic: 'Mechanica',
      sortBy: 'year_desc',
    });

    expect(desc).toHaveLength(55);
    expect(desc.some((q) => q.id.includes('restricted'))).toBe(false);

    for (let i = 1; i < desc.length; i++) {
      const prev = desc[i - 1];
      const curr = desc[i];
      const validOrder =
        prev.year > curr.year ||
        (prev.year === curr.year && prev.period < curr.period) ||
        (prev.year === curr.year &&
          prev.period === curr.period &&
          prev.question_number <= curr.question_number);
      expect(validOrder).toBe(true);
    }
    expect(desc[0].year).toBe(2025);
    expect(desc[0].period).toBe(1);
    expect(desc[desc.length - 1].year).toBe(2018);
    expect(desc[desc.length - 1].period).toBe(2);

    const asc = filterQuestions(exams, {
      subject: 'Natuurkunde',
      topic: 'Mechanica',
      sortBy: 'year_asc',
    });

    expect(asc).toHaveLength(55);
    for (let i = 1; i < asc.length; i++) {
      const prev = asc[i - 1];
      const curr = asc[i];
      const validOrder =
        prev.year < curr.year ||
        (prev.year === curr.year && prev.period < curr.period) ||
        (prev.year === curr.year &&
          prev.period === curr.period &&
          prev.question_number <= curr.question_number);
      expect(validOrder).toBe(true);
    }
    expect(asc[0].year).toBe(2018);
    expect(asc[0].period).toBe(1);
    expect(asc[asc.length - 1].year).toBe(2025);
    expect(asc[asc.length - 1].period).toBe(2);
  });

  it('excludes 100% copyright-restricted exams and context-linked questions', () => {
    const exams = buildSyntheticMultiYearDataset();
    const nl = filterQuestions(exams, { subject: 'Nederlands' });
    expect(nl).toEqual([]);
  });
});

describe('generateExam with mode: topic_practice', () => {
  it('returns ALL 55 matching questions (>40) sorted strictly by year_desc without random shuffling', () => {
    const exams = buildSyntheticMultiYearDataset();

    const examA = generateExam(exams, {
      subject: 'Natuurkunde',
      mode: 'topic_practice',
      topics: ['Mechanica'],
      difficulty_range: [1, 10],
      target_question_count: 10,
      target_points: 15,
      sort_order: 'year_desc',
      seed: 'seed-alpha',
    });

    const examB = generateExam(exams, {
      subject: 'Natuurkunde',
      mode: 'topic_practice',
      topics: ['Mechanica'],
      difficulty_range: [1, 10],
      sort_order: 'year_desc',
      seed: 'seed-beta',
    });

    expect(examA.questions).toHaveLength(55);
    expect(examB.questions).toHaveLength(55);
    // Deterministic year ordering regardless of seed
    expect(examA.questions.map((q) => q.id)).toEqual(
      examB.questions.map((q) => q.id)
    );
    expect(examA.questions.map((q) => q.display_number)).toEqual(
      Array.from({ length: 55 }, (_, i) => i + 1)
    );

    // Strictly year_desc (year DESC, period ASC, question_number ASC)
    for (let i = 1; i < examA.questions.length; i++) {
      const prev = examA.questions[i - 1];
      const curr = examA.questions[i];
      const valid =
        prev.year > curr.year ||
        (prev.year === curr.year && prev.period < curr.period) ||
        (prev.year === curr.year &&
          prev.period === curr.period &&
          prev.question_number <= curr.question_number);
      expect(valid).toBe(true);
    }

    // No copyright-restricted items
    expect(examA.questions.some((q) => q.id.includes('restricted'))).toBe(false);
    expect(examA.contexts.some((c) => c.copyright_restricted)).toBe(false);

    // Deduplicated contexts (unique by id)
    const contextIds = examA.contexts.map((c) => c.id);
    expect(new Set(contextIds).size).toBe(contextIds.length);
    expect(contextIds.length).toBe(13); // 13 year-period exams each with 1 shared context

    // Accurate totals & CvTE passing scores for all 55 questions
    const expectedTotalPoints = examA.questions.reduce(
      (sum, q) => sum + q.max_points,
      0
    );
    expect(examA.total_points).toBe(expectedTotalPoints);
    expect(examA.passing_scores).toEqual(
      calculatePassingScores(expectedTotalPoints)
    );
    expect(examA.recommended_duration_minutes).toBe(
      calculateRecommendedDuration('Natuurkunde', expectedTotalPoints)
    );
  });

  it('supports year_asc sorting, multi-topic selection, and exclude_completed in topic_practice', () => {
    const exams = buildSyntheticMultiYearDataset();

    const ascExam = generateExam(
      exams,
      {
        subject: 'Natuurkunde',
        mode: 'topic_practice',
        topics: ['Mechanica', 'Astrofysica'],
        difficulty_range: [1, 10],
        sort_order: 'year_asc',
        exclude_completed: true,
      },
      ['vwo-natuurkunde-2018-1-q01']
    );

    // 55 Mechanica + 1 Astrofysica - 1 completed = 55
    expect(ascExam.questions).toHaveLength(55);
    expect(
      ascExam.questions.some((q) => q.id === 'vwo-natuurkunde-2018-1-q01')
    ).toBe(false);
    expect(
      ascExam.questions.some((q) => q.topic === 'Astrofysica')
    ).toBe(true);

    for (let i = 1; i < ascExam.questions.length; i++) {
      const prev = ascExam.questions[i - 1];
      const curr = ascExam.questions[i];
      const valid =
        prev.year < curr.year ||
        (prev.year === curr.year && prev.period < curr.period) ||
        (prev.year === curr.year &&
          prev.period === curr.period &&
          prev.question_number <= curr.question_number);
      expect(valid).toBe(true);
    }
    expect(ascExam.questions[0].year).toBe(2018);
    expect(ascExam.questions[ascExam.questions.length - 1].year).toBe(2025);
  });

  it('throws InsufficientQuestionsError when topic_practice only matches copyright-restricted questions', () => {
    const exams = buildSyntheticMultiYearDataset();
    expect(() =>
      generateExam(exams, {
        subject: 'Nederlands',
        mode: 'topic_practice',
        topics: ['Tekstbegrip & Structuur'],
        difficulty_range: [1, 10],
      })
    ).toThrow(InsufficientQuestionsError);
  });
});

describe('progressStorage compact GeneratedExam persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('strips duplicated q.context on save and fully rehydrates q.context from exam.contexts on read for 55+ questions', () => {
    // Build 60 questions sharing 3 large contexts so naive duplication would bloat storage
    const contexts: ExamContext[] = [
      makeContext({
        id: 'shared-ctx-1',
        title: 'Brontekst 1',
        content: 'B'.repeat(4000),
      }),
      makeContext({
        id: 'shared-ctx-2',
        title: 'Brontekst 2',
        content: 'C'.repeat(4000),
      }),
      makeContext({
        id: 'shared-ctx-3',
        title: 'Brontekst 3',
        content: 'D'.repeat(4000),
      }),
    ];

    const questions: Question[] = Array.from({ length: 60 }, (_, idx) => {
      const num = idx + 1;
      const ctx = contexts[idx % contexts.length];
      return makeQuestion({
        id: `nl-60-q${String(num).padStart(2, '0')}`,
        exam_id: 'vwo-nederlands-2024-1',
        question_number: num,
        subject: 'Nederlands',
        topic: 'Tekstbegrip & Structuur',
        context_id: ctx.id,
        max_points: 2,
      });
    });

    const examInput = makeExam({
      id: 'vwo-nederlands-2024-1',
      subject: 'Nederlands',
      year: 2024,
      period: 1,
      contexts,
      questions,
      max_points: 120,
    });

    const generated = generateExam([examInput], {
      subject: 'Nederlands',
      mode: 'topic_practice',
      topics: ['Tekstbegrip & Structuur'],
      difficulty_range: [1, 10],
    });

    expect(generated.questions).toHaveLength(60);
    expect(generated.contexts).toHaveLength(3);

    const naiveSize = JSON.stringify([generated]).length;
    saveGeneratedExam(generated);

    const rawStored = window.localStorage.getItem('vwo_generated_exams_v1');
    expect(rawStored).toBeTruthy();
    const compactSize = rawStored!.length;

    // Compact JSON must be dramatically smaller than duplicating 4KB context x 60 questions
    expect(compactSize).toBeLessThan(naiveSize * 0.5);

    const parsedRaw = JSON.parse(rawStored!);
    expect(parsedRaw).toHaveLength(1);
    expect(parsedRaw[0].contexts).toHaveLength(3);
    for (const storedQ of parsedRaw[0].questions) {
      expect(storedQ.context_id).toBeTruthy();
      expect(storedQ.context == null).toBe(true);
    }

    // Rehydration via getGeneratedExamById
    const byId = getGeneratedExamById(generated.id);
    expect(byId).not.toBeNull();
    expect(byId!.questions).toHaveLength(60);
    expect(byId!.contexts).toHaveLength(3);
    for (const q of byId!.questions) {
      expect(q.context).not.toBeNull();
      expect(q.context?.id).toBe(q.context_id);
      expect(q.context?.content.length).toBe(4000);
    }

    // Rehydration via getRecentGeneratedExams
    const recent = getRecentGeneratedExams();
    expect(recent).toHaveLength(1);
    expect(recent[0].questions).toHaveLength(60);
    for (const q of recent[0].questions) {
      expect(q.context).not.toBeNull();
      expect(q.context?.id).toBe(q.context_id);
      expect(q.context?.content.length).toBe(4000);
    }
  });
});
