import { render, screen } from '@testing-library/react';
import { NextRequest } from 'next/server';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { POST as generateBsmPost } from '@/app/api/generate-bsm/route';
import { MockExamView } from '@/components/MockExamView';
import { ExamAnswersPdf } from '@/components/pdf/ExamAnswersPdf';
import { ExamTestPdf } from '@/components/pdf/ExamTestPdf';
import { normalizePdfExam } from '@/components/pdf/normalizePdfExam';
import {
  InsufficientQuestionsError,
  filterQuestions,
  generateExam,
} from '@/lib/questionBank';
import {
  Exam,
  GeneratedExam,
  Question,
  SUBJECT_TOPICS,
} from '@/types/exam';

function makeQuestion(overrides: Partial<Question>): Question {
  return {
    id: 'q-1',
    exam_id: 'ex-1',
    question_number: 1,
    subject: 'Nederlands',
    topic: 'Tekstbegrip & Structuur',
    subtopics: [],
    group_title: 'Tekst 1',
    intro_text: null,
    question_text: 'Openbare vraagtekst',
    max_points: 3,
    p_value: 60,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    context_id: null,
    images: [],
    worksheet_image: null,
    rubric: [{ criterion: 'Juist antwoord', points: 3 }],
    model_answer: 'Modeluitwerking',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    ...overrides,
  };
}

const RESTRICTED_RAW_EXAM: Exam = {
  id: 'vwo-nl-probe-2024',
  subject: 'Nederlands',
  year: 2024,
  period: 1,
  title: 'VWO Nederlands Probe 2024-I',
  duration_minutes: 180,
  n_term: 1.0,
  max_points: 10,
  source_url: 'https://www.examenblad.nl/',
  is_official_cse: true,
  contexts: [
    {
      id: 'ctx-open',
      title: 'Openbare brontekst',
      content: '[1] Deze alinea is openbaar beschikbaar.',
      images: [],
      copyright_restricted: false,
    },
    {
      id: 'ctx-blocked',
      title: 'Beschermde brontekst',
      content: 'SECRET_CONTEXT_LEAK_TOKEN om copyrightredenen niet opgenomen.',
      images: [],
      copyright_restricted: true,
    },
  ],
  questions: [
    makeQuestion({
      id: 'q-open',
      exam_id: 'vwo-nl-probe-2024',
      question_number: 1,
      context_id: 'ctx-open',
      max_points: 4,
      rubric: [{ criterion: 'Juist antwoord', points: 4 }],
      question_text: 'Wat is de kern van alinea 1?',
    }),
    makeQuestion({
      id: 'q-ctx-blocked',
      exam_id: 'vwo-nl-probe-2024',
      question_number: 2,
      context_id: 'ctx-blocked',
      max_points: 3,
      rubric: [{ criterion: 'Juist antwoord', points: 3 }],
      question_text: 'SECRET_QUESTION_VIA_CONTEXT',
    }),
    makeQuestion({
      id: 'q-direct-blocked',
      exam_id: 'vwo-nl-probe-2024',
      question_number: 3,
      context_id: 'ctx-open',
      max_points: 3,
      rubric: [{ criterion: 'Juist antwoord', points: 3 }],
      copyright_restricted: true,
      question_text: 'SECRET_QUESTION_DIRECT',
    }),
  ],
};

describe('Copyright restriction exclusion across MockExamView, PDFs, and generator', () => {
  it('excludes restricted questions/contexts from MockExamView and uses displayed L=4', () => {
    const { container } = render(<MockExamView exams={[RESTRICTED_RAW_EXAM]} />);
    const html = container.textContent ?? '';

    expect(html).toContain('Wat is de kern van alinea 1?');
    expect(html).toContain('L = 4');
    expect(html).not.toContain('SECRET_CONTEXT_LEAK_TOKEN');
    expect(html).not.toContain('SECRET_QUESTION_VIA_CONTEXT');
    expect(html).not.toContain('SECRET_QUESTION_DIRECT');
  });

  it('excludes restricted questions/contexts from ExamTestPdf & ExamAnswersPdf with valid L', () => {
    const { container: testContainer } = render(
      <ExamTestPdf exam={RESTRICTED_RAW_EXAM} />
    );
    const testText = testContainer.textContent ?? '';
    expect(testText).toContain('4 punten');
    expect(testText).not.toContain('SECRET_CONTEXT_LEAK_TOKEN');
    expect(testText).not.toContain('SECRET_QUESTION_VIA_CONTEXT');
    expect(testText).not.toContain('SECRET_QUESTION_DIRECT');

    const { container: ansContainer } = render(
      <ExamAnswersPdf exam={RESTRICTED_RAW_EXAM} />
    );
    const ansText = ansContainer.textContent ?? '';
    expect(ansText).toContain('4 punten');
    expect(ansText).not.toContain('SECRET_QUESTION_VIA_CONTEXT');
    expect(ansText).not.toContain('SECRET_QUESTION_DIRECT');
  });

  it('excludes GeneratedExam question linked via context_id to restricted context even when no unrestricted contexts exist', () => {
    const generatedWithOnlyRestrictedCtx: GeneratedExam = {
      id: 'NL26-LEAK',
      subject: 'Nederlands',
      created_at: '2026-01-01T00:00:00.000Z',
      config: {
        subject: 'Nederlands',
        mode: 'custom',
        topics: ['Tekstbegrip & Structuur'],
        difficulty_range: [1, 10],
      },
      questions: [
        {
          ...makeQuestion({
            id: 'q-should-exclude',
            context_id: 'ctx-only-restricted',
            copyright_restricted: false,
            question_text: 'LEAKED_BY_CONTEXT_MAP_EMPTY',
          }),
          exam_title: 'Test',
          year: 2024,
          period: 1,
          is_official_cse: true,
          exam_n_term: 1.0,
          context: null,
          display_number: 1,
        },
      ],
      contexts: [
        {
          id: 'ctx-only-restricted',
          title: 'Alleen beschermd',
          content: 'Om copyrightredenen niet opgenomen.',
          images: [],
          copyright_restricted: true,
        },
      ],
      total_points: 3,
      average_difficulty: 5.0,
      recommended_duration_minutes: 15,
      passing_scores: { n_0_5: 2, n_1_0: 2, n_1_5: 1 },
    };

    const normalized = normalizePdfExam(generatedWithOnlyRestrictedCtx);
    expect(normalized.questions).toHaveLength(0);
    expect(normalized.contexts).toHaveLength(0);
  });

  it('renumbers GeneratedExam questions sequentially starting at 1 when an earlier item is excluded', () => {
    const generatedWithSkippedFirst: GeneratedExam = {
      id: 'NL26-RENUM',
      subject: 'Nederlands',
      created_at: '2026-01-01T00:00:00.000Z',
      config: {
        subject: 'Nederlands',
        mode: 'custom',
        topics: ['Tekstbegrip & Structuur'],
        difficulty_range: [1, 10],
      },
      questions: [
        {
          ...makeQuestion({ id: 'q-1', copyright_restricted: true }),
          exam_title: 'Test',
          year: 2024,
          period: 1,
          is_official_cse: true,
          exam_n_term: 1.0,
          context: null,
          display_number: 1,
        },
        {
          ...makeQuestion({ id: 'q-2', copyright_restricted: false }),
          exam_title: 'Test',
          year: 2024,
          period: 1,
          is_official_cse: true,
          exam_n_term: 1.0,
          context: null,
          display_number: 2,
        },
      ],
      contexts: [],
      total_points: 6,
      average_difficulty: 5.0,
      recommended_duration_minutes: 20,
      passing_scores: { n_0_5: 4, n_1_0: 3, n_1_5: 3 },
    };

    const normalized = normalizePdfExam(generatedWithSkippedFirst);
    expect(normalized.questions.map((q) => q.displayNumber)).toEqual([1]);
  });

  it('filterQuestions & generateExam never leak restricted items', () => {
    const filtered = filterQuestions([RESTRICTED_RAW_EXAM], { subject: 'Nederlands' });
    expect(filtered.map((q) => q.id)).toEqual(['q-open']);

    const generated = generateExam([RESTRICTED_RAW_EXAM], {
      subject: 'Nederlands',
      mode: 'balanced',
      topics: [...SUBJECT_TOPICS['Nederlands']],
      difficulty_range: [1, 10],
      seed: 'no-leak',
    });
    expect(generated.questions.map((q) => q.id)).toEqual(['q-open']);
    expect(generated.contexts.map((c) => c.id)).toEqual(['ctx-open']);
  });
});

describe('generateExam & /api/generate-bsm boundary checks', () => {
  const originalEnv = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = '';
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.GEMINI_API_KEY = originalEnv;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it('guarantees at least 1 question when target_points < smallest question max_points', () => {
    const exam: Exam = {
      id: 'na-1',
      subject: 'Natuurkunde',
      year: 2024,
      period: 1,
      title: 'NA',
      duration_minutes: 180,
      n_term: 1.0,
      max_points: 8,
      source_url: 'https://www.examenblad.nl/',
      is_official_cse: true,
      contexts: [],
      questions: [
        makeQuestion({
          id: 'na-q1',
          exam_id: 'na-1',
          subject: 'Natuurkunde',
          topic: 'Mechanica',
          max_points: 4,
          rubric: [{ criterion: 'Stap', points: 4 }],
        }),
        makeQuestion({
          id: 'na-q2',
          exam_id: 'na-1',
          question_number: 2,
          subject: 'Natuurkunde',
          topic: 'Astrofysica',
          max_points: 4,
          rubric: [{ criterion: 'Stap', points: 4 }],
        }),
      ],
    };

    const generated = generateExam([exam], {
      subject: 'Natuurkunde',
      mode: 'balanced',
      topics: ['Mechanica'],
      difficulty_range: [1, 10],
      target_points: 1,
      seed: 'small-budget',
    });
    expect(generated.questions).toHaveLength(1);
    expect(generated.total_points).toBe(4);
    expect(generated.passing_scores).toEqual({ n_0_5: 3, n_1_0: 2, n_1_5: 2 });

    expect(() =>
      generateExam(
        [exam],
        {
          subject: 'Natuurkunde',
          mode: 'custom',
          topics: ['Mechanica', 'Astrofysica'],
          difficulty_range: [1, 10],
          exclude_completed: true,
        },
        ['na-q1', 'na-q2']
      )
    ).toThrow(InsufficientQuestionsError);
  });

  it('handles empty GEMINI_API_KEY string and rejects non-integer/boolean/empty difficulty in /api/generate-bsm', async () => {
    for (const badDiff of ['', true, null, 0, 11, 5.5, '5.5']) {
      const req = new NextRequest('http://localhost:3105/api/generate-bsm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          domain: 'Bewegen en regelen',
          difficulty: badDiff,
        }),
      });
      const res = await generateBsmPost(req);
      expect(res.status).toBe(400);
    }

    const okReq = new NextRequest('http://localhost:3105/api/generate-bsm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        domain: 'Bewegen en samenleving',
        difficulty: 7,
        count: 2,
      }),
    });
    const okRes = await generateBsmPost(okReq);
    expect(okRes.status).toBe(200);
    const data = await okRes.json();
    expect(data.source).toBe('fallback');
    expect(data.questions).toHaveLength(2);
  });
});
