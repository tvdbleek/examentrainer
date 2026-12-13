import { GoogleGenAI, Type } from '@google/genai';
import { NextRequest, NextResponse } from 'next/server';

import {
  BSM_DOMAINS,
  BsmDomain,
  buildFallbackQuestions,
  normalizeRubricAndPoints,
} from '@/lib/bsmFallback';
import { getDifficultyCategory } from '@/lib/cvte';
import { Question } from '@/types/exam';

export const dynamic = 'force-dynamic';

interface GenerateBsmRequestBody {
  domain?: unknown;
  difficulty?: unknown;
  count?: unknown;
}

function validateBody(body: GenerateBsmRequestBody): {
  valid: true;
  domain: BsmDomain;
  difficulty: number;
  count: number;
} | {
  valid: false;
  error: string;
} {
  if (typeof body.domain !== 'string' || !(BSM_DOMAINS as readonly string[]).includes(body.domain)) {
    return {
      valid: false,
      error: `Ongeldig BSM-domein. Kies uit: ${BSM_DOMAINS.join(', ')}.`,
    };
  }

  const diffNum = Number(body.difficulty);
  if (
    typeof body.difficulty !== 'number' &&
    typeof body.difficulty !== 'string'
  ) {
    return { valid: false, error: 'difficulty moet een geheel getal van 1 t/m 10 zijn.' };
  }
  if (!Number.isFinite(diffNum) || !Number.isInteger(diffNum) || diffNum < 1 || diffNum > 10) {
    return { valid: false, error: 'difficulty moet een geheel getal van 1 t/m 10 zijn.' };
  }

  let count = 2;
  if (body.count !== undefined && body.count !== null) {
    const countNum = Number(body.count);
    if (!Number.isFinite(countNum) || !Number.isInteger(countNum) || countNum < 1 || countNum > 6) {
      return { valid: false, error: 'count moet een geheel getal van 1 t/m 6 zijn.' };
    }
    count = countNum;
  }

  return {
    valid: true,
    domain: body.domain as BsmDomain,
    difficulty: diffNum,
    count,
  };
}

interface GeminiQuestionPayload {
  group_title?: string;
  intro_text?: string;
  question_text: string;
  subtopics?: string[];
  rubric: Array<{ criterion: string; points: number; notes?: string | null }>;
  model_answer: string;
  is_multiple_choice?: boolean;
  options?: string[];
}

async function generateWithGemini(
  apiKey: string,
  domain: BsmDomain,
  difficulty: number,
  count: number
): Promise<Question[]> {
  const ai = new GoogleGenAI({ apiKey });

  const prompt = [
    `Je bent een ervaren VWO BSM-examenvoorzitter (Bewegen, Sport en Maatschappij).`,
    `Genereer ${count} realistische, contextrijke VWO BSM-examenvragen binnen het officiële syllabusdomein "${domain}".`,
    `Moeilijkheidsgraad: ${difficulty} op een schaal van 1 t/m 10 (1-2 Instap, 3-4 Basis, 5-6 Gemiddeld examenniveau, 7-8 Uitdagend, 9-10 Topniveau).`,
    `Gebruik helder Nederlands, valide Markdown en waar passend KaTeX ($...$).`,
    `Zorg dat elke vraag een duidelijke casus (intro_text), een concrete vraagstelling (question_text), een gedetailleerde modeluitwerking (model_answer) en een beoordelingsmodel (rubric met deelscores >= 1 punt) bevat.`,
  ].join('\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      temperature: 0.6,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          questions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                group_title: { type: Type.STRING },
                intro_text: { type: Type.STRING },
                question_text: { type: Type.STRING },
                subtopics: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
                rubric: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      criterion: { type: Type.STRING },
                      points: { type: Type.INTEGER },
                      notes: { type: Type.STRING },
                    },
                    required: ['criterion', 'points'],
                  },
                },
                model_answer: { type: Type.STRING },
                is_multiple_choice: { type: Type.BOOLEAN },
                options: {
                  type: Type.ARRAY,
                  items: { type: Type.STRING },
                },
              },
              required: ['question_text', 'rubric', 'model_answer'],
            },
          },
        },
        required: ['questions'],
      },
    },
  });

  const text = response.text;
  if (!text) {
    throw new Error('Lege respons van Gemini API.');
  }

  const parsed = JSON.parse(text) as { questions?: GeminiQuestionPayload[] };
  const items = Array.isArray(parsed.questions) ? parsed.questions : [];
  if (items.length === 0) {
    throw new Error('Gemini API gaf geen vragen terug.');
  }

  const stamp = Date.now().toString(36);
  return items.slice(0, count).map((item, idx) => {
    const { rubric, max_points } = normalizeRubricAndPoints(
      Array.isArray(item.rubric) ? item.rubric : [],
      3
    );
    return {
      id: `bsm-ai-${stamp}-${idx + 1}`,
      exam_id: `vwo-bsm-ai-${stamp}`,
      question_number: idx + 1,
      subject: 'BSM',
      topic: domain,
      subtopics: Array.isArray(item.subtopics) ? item.subtopics : [],
      group_title: item.group_title ?? `Opgave ${idx + 1}: ${domain}`,
      intro_text: item.intro_text ?? null,
      question_text: item.question_text,
      max_points,
      p_value: null,
      difficulty_level: difficulty,
      difficulty_category: getDifficultyCategory(difficulty),
      context_id: null,
      images: [],
      worksheet_image: null,
      rubric,
      model_answer: item.model_answer,
      is_multiple_choice: Boolean(item.is_multiple_choice),
      options: Array.isArray(item.options) ? item.options : [],
      copyright_restricted: false,
    };
  });
}

export async function POST(request: NextRequest) {
  let body: GenerateBsmRequestBody;
  try {
    body = (await request.json()) as GenerateBsmRequestBody;
  } catch {
    return NextResponse.json(
      { error: 'Ongeldige JSON-aanvraag.' },
      { status: 400 }
    );
  }

  const validation = validateBody(body);
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const { domain, difficulty, count } = validation;
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (apiKey) {
    try {
      const questions = await generateWithGemini(apiKey, domain, difficulty, count);
      return NextResponse.json({
        source: 'gemini',
        domain,
        difficulty,
        questions,
      });
    } catch (error) {
      console.warn('Gemini BSM generation failed, using offline fallback:', error);
    }
  }

  const questions = buildFallbackQuestions(domain, difficulty, count);
  return NextResponse.json({
    source: 'fallback',
    domain,
    difficulty,
    questions,
  });
}
