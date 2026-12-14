import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AiChatError,
  generateAiStudyPlan,
  gradeStudentAnswer,
  requestStepwiseHint,
  sendChatMessage,
} from '@/lib/aiProviders';
import { getStudyActivityDays } from '@/lib/progressStorage';
import { AiProviderId } from '@/types/aiChat';
import { EnrichedQuestion, StudyPlan } from '@/types/exam';

function makeQuestion(
  overrides: Partial<EnrichedQuestion> = {}
): EnrichedQuestion {
  return {
    id: 'vwo-na-2024-1-q01',
    exam_id: 'vwo-na-2024-1',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: ['Kracht'],
    group_title: 'Opgave 1',
    intro_text: 'Een blok schuift van een helling.',
    question_text: 'Bereken de versnelling van het blok.',
    max_points: 4,
    p_value: 60,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    context_id: null,
    images: [],
    worksheet_image: null,
    rubric: [
      { criterion: 'Gebruik F_res = m * a', points: 2 },
      { criterion: 'Juiste berekening a = 3,2 m/s^2', points: 2 },
    ],
    model_answer: '$a = 3{,}2\\text{ m s}^{-2}$',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    exam_title: 'VWO Natuurkunde 2024-I',
    year: 2024,
    period: 1,
    is_official_cse: true,
    exam_n_term: 1.0,
    context: null,
    ...overrides,
  };
}

function makeProviderResponse(provider: AiProviderId, text: string): Response {
  const body =
    provider === 'gemini'
      ? { candidates: [{ content: { parts: [{ text }] } }] }
      : provider === 'openai'
        ? { choices: [{ message: { content: text } }] }
        : { content: [{ type: 'text', text }] };

  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AI multimodal encoding, grading, stepwise hints & study plan', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it.each(['gemini', 'openai', 'anthropic'] as const)(
    '%s encodes image attachments cleanly on the final user message',
    async (provider) => {
      const fetchMock = vi.fn<typeof fetch>(async () =>
        makeProviderResponse(provider, 'Afbeelding ontvangen')
      );

      await sendChatMessage({
        provider,
        apiKey: 'test-key-1234',
        messages: [
          {
            id: 'u1',
            role: 'user',
            content: 'Bekijk mijn schrift',
            createdAt: '2026-12-14T10:00:00.000Z',
          },
        ],
        activeContext: null,
        includeContext: false,
        attachments: [{ mimeType: 'image/jpeg', base64Data: 'QUJDRA==' }],
        fetchImpl: fetchMock,
      });

      const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
      if (provider === 'gemini') {
        expect(body.contents[0].parts).toEqual([
          { text: 'Bekijk mijn schrift' },
          { inlineData: { mimeType: 'image/jpeg', data: 'QUJDRA==' } },
        ]);
      } else if (provider === 'openai') {
        expect(body.messages[1].content).toEqual([
          { type: 'text', text: 'Bekijk mijn schrift' },
          {
            type: 'image_url',
            image_url: { url: 'data:image/jpeg;base64,QUJDRA==' },
          },
        ]);
      } else {
        expect(body.messages[0].content).toEqual([
          { type: 'text', text: 'Bekijk mijn schrift' },
          {
            type: 'image',
            source: {
              type: 'base64',
              media_type: 'image/jpeg',
              data: 'QUJDRA==',
            },
          },
        ]);
      }
    }
  );

  it('grades student answers via JSON response and clamps score to [0, max_points]', async () => {
    const jsonPayload = JSON.stringify({
      suggestedScore: 99, // intentionally above max_points=4 to verify clamping
      overallFeedback: 'Goede opzet, maar eindantwoord ontbreekt.',
      rubricBreakdown: [
        {
          criterion: 'Gebruik F_res = m * a',
          maxPoints: 2,
          awardedPoints: 2,
          met: true,
          feedback: 'Correct opgesteld.',
        },
        {
          criterion: 'Juiste berekening a = 3,2 m/s^2',
          maxPoints: 2,
          awardedPoints: 0,
          met: false,
          feedback: 'Rekenstap niet afgemaakt.',
        },
      ],
    });

    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeProviderResponse('openai', `\`\`\`json\n${jsonPayload}\n\`\`\``)
    );

    const result = await gradeStudentAnswer({
      provider: 'openai',
      apiKey: 'sk-test-grade',
      question: makeQuestion(),
      studentAnswerText: 'F_res = m * a',
      fetchImpl: fetchMock,
    });

    expect(result.suggestedScore).toBe(4);
    expect(result.maxPoints).toBe(4);
    expect(result.rubricBreakdown).toHaveLength(2);
    expect(result.rubricBreakdown[0].met).toBe(true);
    expect(result.rubricBreakdown[1].met).toBe(false);
    expect(getStudyActivityDays().length).toBe(1);
  });

  it('falls back cleanly to prose score parsing when AI returns unstructured text', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeProviderResponse(
        'gemini',
        'Je krijgt 2/4 punten omdat de formule klopt maar de eenheid mist.'
      )
    );

    const result = await gradeStudentAnswer({
      provider: 'gemini',
      apiKey: 'AIza-test-grade',
      question: makeQuestion(),
      studentAnswerText: '',
      imageAttachment: { mimeType: 'image/png', base64Data: 'iVBORw0KGgo=' },
      fetchImpl: fetchMock,
    });

    expect(result.suggestedScore).toBe(2);
    expect(result.overallFeedback).toContain('2/4 punten');
    expect(result.rubricBreakdown).toHaveLength(2);
  });

  it('blocks copyright-restricted questions and empty submissions in grading & hints', async () => {
    const fetchMock = vi.fn<typeof fetch>();

    await expect(
      gradeStudentAnswer({
        provider: 'openai',
        apiKey: 'sk-test',
        question: makeQuestion({ copyright_restricted: true }),
        studentAnswerText: 'Mijn antwoord',
        fetchImpl: fetchMock,
      })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    await expect(
      gradeStudentAnswer({
        provider: 'openai',
        apiKey: 'sk-test',
        question: makeQuestion(),
        studentAnswerText: '   ',
        fetchImpl: fetchMock,
      })
    ).rejects.toBeInstanceOf(AiChatError);

    await expect(
      requestStepwiseHint({
        provider: 'anthropic',
        apiKey: 'sk-ant-test',
        question: makeQuestion({
          context: {
            id: 'c1',
            title: 'Bron',
            content: 'Geheim',
            images: [],
            copyright_restricted: true,
          },
        }),
        hintLevel: 1,
        fetchImpl: fetchMock,
      })
    ).rejects.toMatchObject({ code: 'BAD_REQUEST' });

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('requests progressive hints 1/2/3 including previousHints without revealing answer', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeProviderResponse('anthropic', 'Gebruik de tweede wet van Newton.')
    );

    const hint2 = await requestStepwiseHint({
      provider: 'anthropic',
      apiKey: 'sk-ant-test',
      question: makeQuestion(),
      hintLevel: 2,
      previousHints: ['Kijk in Binas tabel 35-A1.'],
      fetchImpl: fetchMock,
    });

    expect(hint2.level).toBe(2);
    expect(hint2.content).toBe('Gebruik de tweede wet van Newton.');
    const reqBody = String(fetchMock.mock.calls[0][1]?.body);
    expect(reqBody).toContain('Kijk in Binas tabel 35-A1.');
    expect(reqBody).toContain('NOOIT');
  });

  it('enriches deterministic StudyPlan with AI tips via generateAiStudyPlan', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeProviderResponse('gemini', 'Focus eerst op Mechanica en gebruik Binas.')
    );

    const plan: StudyPlan = {
      id: 'plan-1',
      created_at: '2026-12-14T10:00:00.000Z',
      config: { subjects: ['Natuurkunde'], weeklyHours: 4 },
      blocks: [
        {
          id: 'b1',
          dayIndex: 0,
          dayLabel: 'Maandag',
          subject: 'Natuurkunde',
          topic: 'Mechanica',
          durationMinutes: 45,
          focusReason: 'foutenboek',
          recommendedQuestionCount: 4,
        },
      ],
    };

    const enriched = await generateAiStudyPlan({
      provider: 'gemini',
      apiKey: 'AIza-plan-key',
      plan,
      fetchImpl: fetchMock,
    });

    expect(enriched.aiSummary).toBe('Focus eerst op Mechanica en gebruik Binas.');
    expect(enriched.blocks).toHaveLength(1);
  });
});
