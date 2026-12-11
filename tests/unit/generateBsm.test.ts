import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGenerateContent = vi.fn();

vi.mock('@google/genai', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@google/genai')>();
  return {
    ...actual,
    GoogleGenAI: vi.fn().mockImplementation(() => ({
      models: {
        generateContent: mockGenerateContent,
      },
    })),
  };
});

import { POST } from '@/app/api/generate-bsm/route';
import { getDifficultyCategory } from '@/lib/cvte';
import { Question, SUBJECT_TOPICS } from '@/types/exam';

function buildRequest(body: unknown): NextRequest {
  return new NextRequest('http://localhost:3000/api/generate-bsm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/generate-bsm', () => {
  const originalEnv = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
    mockGenerateContent.mockReset();
  });

  afterEach(() => {
    if (originalEnv !== undefined) {
      process.env.GEMINI_API_KEY = originalEnv;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it('returns schema-valid fallback questions across all 4 BSM domains and difficulty levels when GEMINI_API_KEY is absent', async () => {
    const domains = SUBJECT_TOPICS['BSM'];
    const difficulties = [1, 5, 10];

    for (const domain of domains) {
      for (const difficulty of difficulties) {
        const res = await POST(buildRequest({ domain, difficulty, count: 2 }));
        expect(res.status).toBe(200);

        const data = await res.json();
        expect(data.source).toBe('fallback');
        expect(data.questions).toHaveLength(2);

        for (const q of data.questions as Question[]) {
          expect(q.subject).toBe('BSM');
          expect(q.topic).toBe(domain);
          expect(q.difficulty_level).toBe(difficulty);
          expect(q.difficulty_category).toBe(getDifficultyCategory(difficulty));
          expect(q.rubric.length).toBeGreaterThan(0);

          const rubricSum = q.rubric.reduce((acc, r) => acc + r.points, 0);
          expect(rubricSum).toBe(q.max_points);
          expect(q.max_points).toBeGreaterThanOrEqual(1);
          expect(q.model_answer.trim().length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('uses mocked @google/genai when GEMINI_API_KEY is set and enforces schema invariants', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    mockGenerateContent.mockResolvedValueOnce({
      text: JSON.stringify({
        questions: [
          {
            group_title: 'Opgave: Hartfrequentie en lactaatdrempel',
            intro_text: 'Een schaatser traint op de 1500 meter.',
            question_text: 'Verklaar de rol van het aerobe en anaerobe systeem in de laatste ronde.',
            subtopics: ['Energiesystemen', 'Lactaat'],
            rubric: [
              { criterion: 'Juiste rol anaeroob lactisch systeem', points: 2 },
              { criterion: 'Koppeling aan verzuring en spiervermoeidheid', points: 2 },
            ],
            model_answer: 'In de laatste ronde stijgt de ATP-behoefte boven de aerobe capaciteit...',
            is_multiple_choice: false,
            options: [],
          },
        ],
      }),
    });

    const res = await POST(
      buildRequest({ domain: 'Bewegen en regelen', difficulty: 8, count: 1 })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.source).toBe('gemini');
    expect(data.questions).toHaveLength(1);
    const q = data.questions[0] as Question;
    expect(q.difficulty_level).toBe(8);
    expect(q.difficulty_category).toBe('moeilijk');
    expect(q.max_points).toBe(4);
    expect(q.rubric.reduce((s, r) => s + r.points, 0)).toBe(4);
  });

  it('falls back gracefully if @google/genai throws an error', async () => {
    process.env.GEMINI_API_KEY = 'test-gemini-key';
    mockGenerateContent.mockRejectedValueOnce(new Error('Network error'));

    const res = await POST(
      buildRequest({ domain: 'Bewegen en sport', difficulty: 4, count: 1 })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.source).toBe('fallback');
    expect(data.questions).toHaveLength(1);
    expect(data.questions[0].topic).toBe('Bewegen en sport');
  });

  it('returns HTTP 400 on invalid domain, difficulty, count, or malformed JSON', async () => {
    const invalidDomainRes = await POST(
      buildRequest({ domain: 'Niet bestaand domein', difficulty: 5 })
    );
    expect(invalidDomainRes.status).toBe(400);

    const lowDiffRes = await POST(
      buildRequest({ domain: 'Bewegen en regelen', difficulty: 0 })
    );
    expect(lowDiffRes.status).toBe(400);

    const highDiffRes = await POST(
      buildRequest({ domain: 'Bewegen en regelen', difficulty: 11 })
    );
    expect(highDiffRes.status).toBe(400);

    const floatDiffRes = await POST(
      buildRequest({ domain: 'Bewegen en regelen', difficulty: 5.5 })
    );
    expect(floatDiffRes.status).toBe(400);

    const badCountRes = await POST(
      buildRequest({ domain: 'Bewegen en regelen', difficulty: 5, count: 20 })
    );
    expect(badCountRes.status).toBe(400);

    const badJsonReq = new NextRequest('http://localhost:3000/api/generate-bsm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{bad json',
    });
    const badJsonRes = await POST(badJsonReq);
    expect(badJsonRes.status).toBe(400);
  });
});
