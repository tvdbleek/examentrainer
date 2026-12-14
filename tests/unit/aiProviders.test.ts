import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BASE_SYSTEM_PROMPT,
  ExamQuestionInput,
  MAX_CONTEXT_CHARS,
  buildGeneratedExamContextSnapshot,
  buildMockExamContextSnapshot,
  buildPracticeSetContextSnapshot,
  buildQuestionContextSnapshot,
  buildSystemPrompt,
  formatExamContextForPrompt,
} from '@/lib/aiContextPrompt';
import {
  AiChatError,
  fetchAvailableProviderModels,
  normalizeProviderMessages,
  sendChatMessage,
} from '@/lib/aiProviders';
import {
  AI_CHAT_SESSION_STORAGE_KEY,
  AI_SETTINGS_STORAGE_KEY,
  MAX_CHAT_MESSAGES,
  clearChatSession,
  deleteProviderApiKey,
  getAiSettings,
  getChatSession,
  maskApiKey,
  saveAiSettings,
  saveChatSession,
  setActiveAiProvider,
  setProviderApiKey,
  setProviderModel,
} from '@/lib/aiStorage';
import {
  AI_PROVIDERS,
  ActiveExamContextData,
  AiProviderId,
  ChatMessage,
} from '@/types/aiChat';
import {
  Exam,
  ExamContext,
  GeneratedExam,
  GeneratedQuestion,
} from '@/types/exam';

const ALL_PROVIDERS: readonly AiProviderId[] = ['gemini', 'openai', 'anthropic'];

function makeChatMessage(
  overrides: Partial<ChatMessage> = {}
): ChatMessage {
  return {
    id: 'msg-1',
    role: 'user',
    content: 'Leg stap voor stap uit hoe ik dit aanpak.',
    createdAt: '2026-12-13T12:00:00.000Z',
    ...overrides,
  };
}

function makeExamContext(overrides: Partial<ExamContext> = {}): ExamContext {
  return {
    id: 'ctx-1',
    title: 'Brontekst Elektrische Velden',
    content: 'Een geladen deeltje beweegt door een homogeen elektrisch veld.',
    paragraphs: [{ number: 1, start_line: 1, text: 'Eerste alinea.' }],
    source_attribution: 'Examenblad',
    images: [],
    copyright_restricted: false,
    ...overrides,
  };
}

function makeQuestion(
  overrides: Partial<ExamQuestionInput> = {}
): ExamQuestionInput {
  return {
    id: 'q-1',
    exam_id: 'exam-2024-1',
    question_number: 2,
    subject: 'Natuurkunde',
    topic: 'Elektriciteit & Magnetisme',
    subtopics: ['Elektrisch veld'],
    group_title: 'Opgave 1: Deeltjesversneller',
    intro_text: 'In een experiment worden protonen versneld.',
    question_text: 'Bereken de eindsnelheid van het proton na 5,0 cm.',
    max_points: 4,
    p_value: 58,
    difficulty_level: 6,
    difficulty_category: 'gemiddeld',
    context_id: null,
    images: [],
    worksheet_image: null,
    rubric: [
      { criterion: 'Gebruik van E_kin = q * U', points: 2 },
      { criterion: 'Juiste numerieke uitkomst in m/s', points: 2, notes: '2 sig. cijfers' },
    ],
    model_answer: '$v = 4{,}4 \\times 10^5\\text{ m s}^{-1}$',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    ...overrides,
  };
}

function makeGeneratedQuestion(
  overrides: Partial<GeneratedQuestion> = {}
): GeneratedQuestion {
  const base = makeQuestion(overrides);
  return {
    ...base,
    exam_title: 'VWO Natuurkunde 2024-I',
    year: 2024,
    period: 1,
    is_official_cse: true,
    exam_n_term: 1.0,
    context: null,
    display_number: 1,
    ...overrides,
  };
}

function makeActiveContext(): ActiveExamContextData {
  return {
    kind: 'question',
    id: 'q-ctx-active',
    label: 'Natuurkunde • Vraag 2 (2024 tv1)',
    subject: 'Natuurkunde',
    topic: 'Elektriciteit & Magnetisme',
    examTitle: 'VWO Natuurkunde 2024-I',
    year: 2024,
    period: 1,
    totalPoints: 4,
    nTerm: 1.1,
    questions: [
      {
        number: 2,
        topic: 'Elektriciteit & Magnetisme',
        maxPoints: 4,
        difficultyLevel: 6,
        groupTitle: 'Opgave 1: Deeltjesversneller',
        introText: 'GEHEIME_INLEIDING_TEXT_MARKER',
        questionText: 'UNIEKE_VRAAGTEKST_MARKER_12345',
        options: [],
        modelAnswer: 'UNIEK_MODELANTWOORD_MARKER_67890',
        rubric: [
          {
            criterion: 'UNIEK_RUBRIC_CRITERION_MARKER_ABCDE',
            points: 4,
          },
        ],
        sourceContext: {
          title: 'UNIEKE_BRONTITEL_MARKER',
          content: 'UNIEKE_BRONTEKST_INHOUD_MARKER',
        },
      },
    ],
  };
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function makeSuccessPayload(provider: AiProviderId, text: string): unknown {
  switch (provider) {
    case 'gemini':
      return {
        candidates: [
          {
            content: {
              parts: [{ text }],
            },
          },
        ],
      };
    case 'openai':
      return {
        choices: [
          {
            message: {
              content: text,
            },
          },
        ],
      };
    case 'anthropic':
      return {
        content: [
          {
            type: 'text',
            text,
          },
        ],
      };
  }
}

describe('aiStorage: settings, key CRUD, masking & chat session', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('returns default settings when storage is empty or contains corrupt/invalid data', () => {
    const emptyDefaults = getAiSettings();
    expect(emptyDefaults).toEqual({
      activeProvider: 'gemma_cloud',
      keys: {
        gemma_cloud: '',
        gemini: '',
        openai: '',
        anthropic: '',
        webllm: '',
      },
      models: {
        gemma_cloud: AI_PROVIDERS.gemma_cloud.defaultModel,
        gemini: AI_PROVIDERS.gemini.defaultModel,
        openai: AI_PROVIDERS.openai.defaultModel,
        anthropic: AI_PROVIDERS.anthropic.defaultModel,
        webllm: AI_PROVIDERS.webllm.defaultModel,
      },
    });

    window.localStorage.setItem(AI_SETTINGS_STORAGE_KEY, '{corrupt json!!!');
    expect(getAiSettings()).toEqual(emptyDefaults);

    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeProvider: 'unknown-provider',
        keys: { gemini: '  AIzaTest123  ', openai: 42 },
        models: { gemini: '   ', openai: 'gpt-4o', anthropic: null },
      })
    );
    expect(getAiSettings()).toEqual({
      activeProvider: 'gemma_cloud',
      keys: {
        gemma_cloud: '',
        gemini: 'AIzaTest123',
        openai: '',
        anthropic: '',
        webllm: '',
      },
      models: {
        gemma_cloud: AI_PROVIDERS.gemma_cloud.defaultModel,
        gemini: AI_PROVIDERS.gemini.defaultModel,
        openai: 'gpt-4o',
        anthropic: AI_PROVIDERS.anthropic.defaultModel,
        webllm: AI_PROVIDERS.webllm.defaultModel,
      },
    });
  });

  it('saves, updates, trims and deletes API keys, switches providers and selects models', () => {
    setProviderApiKey('gemini', '  AIzaGeminiSecret1234  ');
    setProviderApiKey('openai', '  sk-openai-secret-5678  ');
    setProviderApiKey('anthropic', '  sk-ant-secret-9012  ');

    let settings = getAiSettings();
    expect(settings.keys).toEqual({
      gemma_cloud: '',
      gemini: 'AIzaGeminiSecret1234',
      openai: 'sk-openai-secret-5678',
      anthropic: 'sk-ant-secret-9012',
      webllm: '',
    });

    setActiveAiProvider('anthropic');
    setProviderModel('anthropic', '  claude-3-7-sonnet-latest  ');
    setProviderModel('openai', '   '); // falls back to defaultModel
    settings = getAiSettings();
    expect(settings.activeProvider).toBe('anthropic');
    expect(settings.models.anthropic).toBe('claude-3-7-sonnet-latest');
    expect(settings.models.openai).toBe(AI_PROVIDERS.openai.defaultModel);

    // Update existing key & delete another
    setProviderApiKey('openai', 'sk-openai-updated-key');
    deleteProviderApiKey('gemini');
    settings = getAiSettings();
    expect(settings.keys.gemini).toBe('');
    expect(settings.keys.openai).toBe('sk-openai-updated-key');
    expect(settings.keys.anthropic).toBe('sk-ant-secret-9012');

    // saveAiSettings sanitizes and persists directly
    const saved = saveAiSettings({
      activeProvider: 'openai',
      keys: {
        gemma_cloud: '',
        gemini: '  g-key  ',
        openai: '  o-key  ',
        anthropic: '',
        webllm: '',
      },
      models: {
        gemma_cloud: AI_PROVIDERS.gemma_cloud.defaultModel,
        gemini: 'gemini-2.5-pro',
        openai: 'gpt-4.1',
        anthropic: '',
        webllm: AI_PROVIDERS.webllm.defaultModel,
      },
    });
    expect(saved.keys.gemini).toBe('g-key');
    expect(saved.models.anthropic).toBe(AI_PROVIDERS.anthropic.defaultModel);
    expect(getAiSettings()).toEqual(saved);
  });

  it('masks API keys safely across empty, < 8, 8..11, and >= 12 character inputs', () => {
    expect(maskApiKey('')).toBe('');
    expect(maskApiKey('    ')).toBe('');

    // < 8 chars -> completely masked without leaking any characters
    expect(maskApiKey('abc')).toBe('••••');
    expect(maskApiKey('1234567')).toBe('••••');
    expect(maskApiKey('  short  ')).toBe('••••');

    // 8..11 chars -> 2 leading + •••• + 2 trailing (never leaks full key!)
    const eightCharKey = '12345678';
    const maskedEight = maskApiKey(eightCharKey);
    expect(maskedEight).toBe('12••••78');
    expect(maskedEight).not.toBe(eightCharKey);
    expect(maskedEight).not.toContain('3456');

    const elevenCharKey = 'sk-12345678';
    const maskedEleven = maskApiKey(`  ${elevenCharKey}  `);
    expect(maskedEleven).toBe('sk••••78');
    expect(maskedEleven).not.toBe(elevenCharKey);

    // >= 12 chars -> 4 leading + •••• + 4 trailing
    const longKey = 'sk-ant-api03-abcdef9876';
    expect(maskApiKey(longKey)).toBe('sk-a••••9876');
    expect(maskApiKey('123456789012')).toBe('1234••••9012');
  });

  it('persists chat sessions with MAX_CHAT_MESSAGES = 50 cap and preserves includeContext on clearChatSession()', () => {
    expect(getChatSession()).toEqual({ messages: [], includeContext: true });

    window.localStorage.setItem(AI_CHAT_SESSION_STORAGE_KEY, 'not-json');
    expect(getChatSession()).toEqual({ messages: [], includeContext: true });

    const messages: ChatMessage[] = Array.from({ length: 65 }, (_, idx) =>
      makeChatMessage({
        id: `m-${idx + 1}`,
        role: idx % 2 === 0 ? 'user' : 'assistant',
        content: `Bericht ${idx + 1}`,
      })
    );

    const saved = saveChatSession({
      messages,
      includeContext: false,
    });

    expect(saved.messages).toHaveLength(MAX_CHAT_MESSAGES);
    expect(MAX_CHAT_MESSAGES).toBe(50);
    // Retains the 50 most recent messages (16..65)
    expect(saved.messages[0].id).toBe('m-16');
    expect(saved.messages[49].id).toBe('m-65');
    expect(saved.includeContext).toBe(false);

    const cleared = clearChatSession();
    expect(cleared).toEqual({
      messages: [],
      includeContext: false,
    });
    expect(getChatSession()).toEqual({
      messages: [],
      includeContext: false,
    });

    // Also preserves includeContext: true when it was true
    saveChatSession({
      messages: [makeChatMessage({ id: 'm-only' })],
      includeContext: true,
    });
    expect(clearChatSession()).toEqual({
      messages: [],
      includeContext: true,
    });
  });
});

describe('aiContextPrompt: copyright filtering, deduplication & char cap', () => {
  it('buildQuestionContextSnapshot returns null if question or its context is copyright_restricted', () => {
    const safeQuestion = makeQuestion({
      context: makeExamContext({ copyright_restricted: false }),
      year: 2024,
      period: 1,
      exam_title: 'VWO Natuurkunde 2024-I',
    });

    const snapshot = buildQuestionContextSnapshot(safeQuestion);
    expect(snapshot).not.toBeNull();
    expect(snapshot!.kind).toBe('question');
    expect(snapshot!.label).toBe('Natuurkunde • Vraag 2 (2024 tv1)');
    expect(snapshot!.questions).toHaveLength(1);
    expect(snapshot!.questions[0].sourceContext?.title).toBe(
      'Brontekst Elektrische Velden'
    );

    expect(
      buildQuestionContextSnapshot(
        makeQuestion({ copyright_restricted: true })
      )
    ).toBeNull();

    expect(
      buildQuestionContextSnapshot(
        makeQuestion({
          copyright_restricted: false,
          context: makeExamContext({ copyright_restricted: true }),
        })
      )
    ).toBeNull();
  });

  it('buildPracticeSetContextSnapshot filters restricted questions/contexts and returns null when none remain', () => {
    const qSafe = makeQuestion({
      id: 'q-safe',
      max_points: 3,
      context: makeExamContext({ copyright_restricted: false }),
    });
    const qRestrictedSelf = makeQuestion({
      id: 'q-res-self',
      max_points: 5,
      copyright_restricted: true,
    });
    const qRestrictedCtx = makeQuestion({
      id: 'q-res-ctx',
      max_points: 4,
      context: makeExamContext({ copyright_restricted: true }),
    });

    const partial = buildPracticeSetContextSnapshot({
      id: 'ps-1',
      label: 'Oefenset Mechanica',
      subject: 'Natuurkunde',
      topic: 'Mechanica',
      questions: [qSafe, qRestrictedSelf, qRestrictedCtx],
    });

    expect(partial).not.toBeNull();
    expect(partial!.kind).toBe('practice_set');
    expect(partial!.questions).toHaveLength(1);
    expect(partial!.totalPoints).toBe(3);

    expect(
      buildPracticeSetContextSnapshot({
        id: 'ps-all-restricted',
        label: 'Oefenset Nederlands',
        subject: 'Nederlands',
        questions: [qRestrictedSelf, qRestrictedCtx],
      })
    ).toBeNull();
  });

  it('buildGeneratedExamContextSnapshot filters restricted questions & context_id references and returns null if all restricted', () => {
    const safeCtx = makeExamContext({
      id: 'ctx-open',
      title: 'Open Bron',
      copyright_restricted: false,
    });
    const blockedCtx = makeExamContext({
      id: 'ctx-blocked',
      title: 'Geheime Auteursrechtelijke Bron',
      content: 'MAG_NIET_GEPUBLICEERD_WORDEN',
      copyright_restricted: true,
    });

    const q1 = makeGeneratedQuestion({
      id: 'g-1',
      display_number: 2,
      context_id: 'ctx-open',
      max_points: 3,
    });
    const q2 = makeGeneratedQuestion({
      id: 'g-2',
      display_number: 1,
      context_id: 'ctx-blocked',
      max_points: 4,
    });
    const q3 = makeGeneratedQuestion({
      id: 'g-3',
      display_number: 3,
      copyright_restricted: true,
      max_points: 5,
    });

    const generatedExam: GeneratedExam = {
      id: 'gen-1',
      subject: 'Natuurkunde',
      created_at: '2026-12-13T10:00:00.000Z',
      config: {
        subject: 'Natuurkunde',
        mode: 'custom',
        topics: ['Elektriciteit & Magnetisme'],
        difficulty_range: [1, 10],
      },
      contexts: [safeCtx, blockedCtx],
      questions: [q1, q2, q3],
      total_points: 12,
      average_difficulty: 6,
      recommended_duration_minutes: 30,
      passing_scores: { n_0_5: 5, n_1_0: 6, n_1_5: 7 },
    };

    const snapshot = buildGeneratedExamContextSnapshot(generatedExam);
    expect(snapshot).not.toBeNull();
    expect(snapshot!.kind).toBe('generated_exam');
    expect(snapshot!.questions).toHaveLength(1);
    expect(snapshot!.totalPoints).toBe(3);
    expect(snapshot!.questions[0].sourceContext?.title).toBe('Open Bron');
    expect(JSON.stringify(snapshot)).not.toContain('MAG_NIET_GEPUBLICEERD_WORDEN');

    const allRestrictedExam: GeneratedExam = {
      ...generatedExam,
      questions: [q2, q3],
    };
    expect(buildGeneratedExamContextSnapshot(allRestrictedExam)).toBeNull();
  });

  it('buildMockExamContextSnapshot filters restricted questions & context_id references and returns null if all restricted', () => {
    const safeCtx = makeExamContext({
      id: 'mock-ctx-safe',
      title: 'Publieke Tekst',
      copyright_restricted: false,
    });
    const restrictedCtx = makeExamContext({
      id: 'mock-ctx-restricted',
      title: 'Beschermde Tekst',
      content: 'BESCHERMD_NIET_STUREN',
      copyright_restricted: true,
    });

    const examMeta: Pick<Exam, 'id' | 'subject' | 'year' | 'period' | 'title'> & {
      contexts: ExamContext[];
    } = {
      id: 'vwo-nederlands-2024-1',
      subject: 'Nederlands',
      year: 2024,
      period: 1,
      title: 'VWO Nederlands 2024-I',
      contexts: [safeCtx, restrictedCtx],
    };

    const qAllowed = makeQuestion({
      id: 'm-1',
      question_number: 1,
      subject: 'Nederlands',
      context_id: 'mock-ctx-safe',
    });
    const qBlockedByContextId = makeQuestion({
      id: 'm-2',
      question_number: 2,
      subject: 'Nederlands',
      context_id: 'mock-ctx-restricted',
    });
    const qBlockedDirect = makeQuestion({
      id: 'm-3',
      question_number: 3,
      subject: 'Nederlands',
      copyright_restricted: true,
    });

    const snapshot = buildMockExamContextSnapshot(
      examMeta,
      [qAllowed, qBlockedByContextId, qBlockedDirect],
      10,
      1.2
    );
    expect(snapshot).not.toBeNull();
    expect(snapshot!.kind).toBe('mock_exam');
    expect(snapshot!.nTerm).toBe(1.2);
    expect(snapshot!.questions).toHaveLength(1);
    expect(snapshot!.questions[0].sourceContext?.title).toBe('Publieke Tekst');
    expect(JSON.stringify(snapshot)).not.toContain('BESCHERMD_NIET_STUREN');

    expect(
      buildMockExamContextSnapshot(
        examMeta,
        [qBlockedByContextId, qBlockedDirect],
        10,
        1.0
      )
    ).toBeNull();
  });

  it('formatExamContextForPrompt deduplicates shared sourceContext and caps output at MAX_CONTEXT_CHARS (24000)', () => {
    const sharedSource = {
      title: 'Gedeelde Brontekst A',
      content: 'UNIEKE_GEDEELDE_TEKST_VOOR_DEDUP_CHECK',
    };

    const dedupContext: ActiveExamContextData = {
      kind: 'practice_set',
      id: 'dedup-set',
      label: 'Nederlands • Oefenset',
      subject: 'Nederlands',
      questions: [
        {
          number: 1,
          topic: 'Tekstbegrip & Structuur',
          maxPoints: 2,
          difficultyLevel: 5,
          groupTitle: null,
          introText: null,
          questionText: 'Vraag 1 over tekst A.',
          options: [],
          modelAnswer: 'Antwoord 1',
          rubric: [],
          sourceContext: sharedSource,
        },
        {
          number: 2,
          topic: 'Tekstbegrip & Structuur',
          maxPoints: 3,
          difficultyLevel: 6,
          groupTitle: null,
          introText: null,
          questionText: 'Vraag 2 over tekst A.',
          options: [],
          modelAnswer: 'Antwoord 2',
          rubric: [],
          sourceContext: { ...sharedSource },
        },
      ],
    };

    const formattedDedup = formatExamContextForPrompt(dedupContext);
    const occurrences =
      formattedDedup.split('UNIEKE_GEDEELDE_TEKST_VOOR_DEDUP_CHECK').length - 1;
    expect(occurrences).toBe(1);
    expect(formattedDedup).toContain('### Bron 1: Gedeelde Brontekst A');
    expect(formattedDedup).toContain('Brontekst: Bron 1 (Gedeelde Brontekst A)');

    // Oversized exam context -> truncated deterministically to MAX_CONTEXT_CHARS
    const oversizedContext: ActiveExamContextData = {
      kind: 'mock_exam',
      id: 'oversized',
      label: 'Groot Proefexamen',
      subject: 'Biologie',
      questions: Array.from({ length: 40 }, (_, i) => ({
        number: i + 1,
        topic: 'Celbiologie & Stofwisseling',
        maxPoints: 3,
        difficultyLevel: 5,
        groupTitle: null,
        introText: null,
        questionText: `Vraag ${i + 1}: ` + 'L'.repeat(700),
        options: [],
        modelAnswer: 'M'.repeat(200),
        rubric: [{ criterion: 'C'.repeat(100), points: 3 }],
        sourceContext: null,
      })),
    };

    const formattedHuge = formatExamContextForPrompt(oversizedContext);
    expect(MAX_CONTEXT_CHARS).toBe(24000);
    expect(formattedHuge.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(formattedHuge).toContain('[Context ingekort vanwege lengtelimiet]');

    // buildSystemPrompt honors includeContext flag
    const withCtx = buildSystemPrompt(dedupContext, true);
    expect(withCtx.usedContext).toBe(true);
    expect(withCtx.systemPrompt).toContain(BASE_SYSTEM_PROMPT);
    expect(withCtx.systemPrompt).toContain('Vraag 1 over tekst A.');

    const withoutCtx = buildSystemPrompt(dedupContext, false);
    expect(withoutCtx.usedContext).toBe(false);
    expect(withoutCtx.systemPrompt).toBe(BASE_SYSTEM_PROMPT);
  });
});

describe('normalizeProviderMessages', () => {
  it('trims contents, drops whitespace-only entries, strips leading assistant turns and merges consecutive same-role turns for Gemini & Anthropic', () => {
    const rawMessages: ChatMessage[] = [
      makeChatMessage({ id: '1', role: 'assistant', content: 'Welkom! Waarmee kan ik helpen?' }),
      makeChatMessage({ id: '2', role: 'assistant', content: 'Nog een melding' }),
      makeChatMessage({ id: '3', role: 'user', content: '   ' }),
      makeChatMessage({ id: '4', role: 'user', content: '  Eerste vraag  ' }),
      makeChatMessage({ id: '5', role: 'user', content: 'Aanvulling op eerste vraag' }),
      makeChatMessage({ id: '6', role: 'assistant', content: 'Antwoord deel 1' }),
      makeChatMessage({ id: '7', role: 'assistant', content: '   \n\t  ' }),
      makeChatMessage({ id: '8', role: 'assistant', content: 'Antwoord deel 2' }),
      makeChatMessage({ id: '9', role: 'user', content: 'Vervolgvraag' }),
    ];

    for (const provider of ['gemini', 'anthropic'] as const) {
      expect(normalizeProviderMessages(provider, rawMessages)).toEqual([
        {
          role: 'user',
          content: 'Eerste vraag\n\nAanvulling op eerste vraag',
        },
        {
          role: 'assistant',
          content: 'Antwoord deel 1\n\nAntwoord deel 2',
        },
        {
          role: 'user',
          content: 'Vervolgvraag',
        },
      ]);
    }

    // OpenAI keeps trimmed non-empty turns without stripping/merging
    expect(normalizeProviderMessages('openai', rawMessages)).toEqual([
      { role: 'assistant', content: 'Welkom! Waarmee kan ik helpen?' },
      { role: 'assistant', content: 'Nog een melding' },
      { role: 'user', content: 'Eerste vraag' },
      { role: 'user', content: 'Aanvulling op eerste vraag' },
      { role: 'assistant', content: 'Antwoord deel 1' },
      { role: 'assistant', content: 'Antwoord deel 2' },
      { role: 'user', content: 'Vervolgvraag' },
    ]);
  });

  it('throws AiChatError BAD_REQUEST when no user turn remains', () => {
    for (const provider of ALL_PROVIDERS) {
      expect(() => normalizeProviderMessages(provider, [])).toThrow(AiChatError);
      try {
        normalizeProviderMessages(provider, [
          makeChatMessage({ id: 'a1', role: 'assistant', content: 'Alleen assistent' }),
          makeChatMessage({ id: 'u1', role: 'user', content: '   ' }),
        ]);
      } catch (err) {
        expect(err).toBeInstanceOf(AiChatError);
        expect((err as AiChatError).code).toBe('BAD_REQUEST');
        expect((err as AiChatError).provider).toBe(provider);
      }
    }
  });
});

describe('aiProviders: request construction, response parsing & zero /api/* calls', () => {
  it('constructs exact Gemini request (x-goog-api-key header, not URL; role=model) and parses multi-part response', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        candidates: [
          {
            content: {
              parts: [{ text: 'Stap 1: ' }, { text: 'Gebruik $F = m \\cdot a$.' }],
            },
          },
        ],
      })
    );

    const result = await sendChatMessage({
      provider: 'gemini',
      apiKey: '  AIza-secret-gemini-key  ',
      model: 'gemini-2.5-pro',
      messages: [
        makeChatMessage({ id: '1', role: 'user', content: 'Hoi' }),
        makeChatMessage({ id: '2', role: 'assistant', content: 'Hallo!' }),
        makeChatMessage({ id: '3', role: 'user', content: 'Leg uit' }),
      ],
      activeContext: null,
      includeContext: false,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent'
    );
    expect(String(url)).not.toContain('AIza-secret-gemini-key');
    expect(String(url)).not.toContain('/api/');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': 'AIza-secret-gemini-key',
    });

    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody).toEqual({
      systemInstruction: {
        parts: [{ text: BASE_SYSTEM_PROMPT }],
      },
      contents: [
        { role: 'user', parts: [{ text: 'Hoi' }] },
        { role: 'model', parts: [{ text: 'Hallo!' }] },
        { role: 'user', parts: [{ text: 'Leg uit' }] },
      ],
      generationConfig: {
        temperature: 0.4,
      },
    });

    expect(result).toEqual({
      provider: 'gemini',
      model: 'gemini-2.5-pro',
      content: 'Stap 1: Gebruik $F = m \\cdot a$.',
      usedContext: false,
    });
  });

  it('throws INVALID_RESPONSE when Gemini returns promptFeedback.blockReason', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        promptFeedback: { blockReason: 'SAFETY' },
        candidates: [{ content: { parts: [{ text: 'Should be ignored' }] } }],
      })
    );

    await expect(
      sendChatMessage({
        provider: 'gemini',
        apiKey: 'AIza-test-key',
        messages: [makeChatMessage()],
        activeContext: null,
        includeContext: false,
        fetchImpl: fetchMock,
      })
    ).rejects.toMatchObject({
      name: 'AiChatError',
      code: 'INVALID_RESPONSE',
      provider: 'gemini',
    });
  });

  it('constructs exact OpenAI request and parses both string and array-of-parts responses', async () => {
    const fetchMockString = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        choices: [{ message: { content: 'Antwoord als string' } }],
      })
    );

    const resString = await sendChatMessage({
      provider: 'openai',
      apiKey: '  sk-openai-test-123  ',
      model: 'gpt-4o',
      messages: [
        makeChatMessage({ id: '1', role: 'user', content: 'Bereken de pH.' }),
      ],
      activeContext: null,
      includeContext: false,
      fetchImpl: fetchMockString,
    });

    const [url, init] = fetchMockString.mock.calls[0];
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(String(url)).not.toContain('/api/');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer sk-openai-test-123',
    });

    const body = JSON.parse(String(init?.body));
    expect(body).toEqual({
      model: 'gpt-4o',
      messages: [
        { role: 'system', content: BASE_SYSTEM_PROMPT },
        { role: 'user', content: 'Bereken de pH.' },
      ],
      temperature: 0.4,
    });
    expect(resString.content).toBe('Antwoord als string');
    expect(resString.usedContext).toBe(false);

    // Array-of-parts response
    const fetchMockParts = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        choices: [
          {
            message: {
              content: [
                { type: 'text', text: 'Deel 1 ' },
                { type: 'output_text', text: 'Deel 2' },
              ],
            },
          },
        ],
      })
    );

    const resParts = await sendChatMessage({
      provider: 'openai',
      apiKey: 'sk-openai-test-123',
      messages: [makeChatMessage()],
      activeContext: null,
      includeContext: false,
      fetchImpl: fetchMockParts,
    });
    expect(resParts.content).toBe('Deel 1 Deel 2');
    expect(resParts.model).toBe(AI_PROVIDERS.openai.defaultModel);
  });

  it('constructs exact Anthropic request (with anthropic-dangerous-direct-browser-access: true, max_tokens: 2048, top-level system) and parses text blocks', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        content: [
          { type: 'thinking', thinking: 'internal' },
          { type: 'text', text: 'Eerste alinea.\n' },
          { type: 'text', text: 'Tweede alinea.' },
        ],
      })
    );

    const result = await sendChatMessage({
      provider: 'anthropic',
      apiKey: '  sk-ant-test-xyz  ',
      messages: [
        makeChatMessage({ id: '1', role: 'user', content: 'Wat is osmose?' }),
      ],
      activeContext: null,
      includeContext: false,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(String(url)).not.toContain('/api/');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-api-key': 'sk-ant-test-xyz',
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    });

    const body = JSON.parse(String(init?.body));
    expect(body).toEqual({
      model: AI_PROVIDERS.anthropic.defaultModel,
      max_tokens: 2048,
      system: BASE_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: 'Wat is osmose?' }],
      temperature: 0.4,
    });

    expect(result).toEqual({
      provider: 'anthropic',
      model: AI_PROVIDERS.anthropic.defaultModel,
      content: 'Eerste alinea.\nTweede alinea.',
      usedContext: false,
    });
  });
});

describe('aiProviders: active exam/test context inclusion vs omission across all 3 providers', () => {
  it.each(ALL_PROVIDERS)(
    '%s: includes question text, rubric, modelAnswer & sourceContext when includeContext=true and omits them completely when includeContext=false or activeContext=null',
    async (provider) => {
      const activeContext = makeActiveContext();
      const markers = [
        'UNIEKE_VRAAGTEKST_MARKER_12345',
        'UNIEK_MODELANTWOORD_MARKER_67890',
        'UNIEK_RUBRIC_CRITERION_MARKER_ABCDE',
        'UNIEKE_BRONTITEL_MARKER',
        'UNIEKE_BRONTEKST_INHOUD_MARKER',
      ];

      // 1. includeContext = true with activeContext
      const fetchIncluded = vi.fn<typeof fetch>(async () =>
        makeJsonResponse(makeSuccessPayload(provider, 'Antwoord met context'))
      );

      const includedResult = await sendChatMessage({
        provider,
        apiKey: 'test-api-key-123456',
        messages: [makeChatMessage()],
        activeContext,
        includeContext: true,
        fetchImpl: fetchIncluded,
      });

      expect(includedResult.usedContext).toBe(true);
      const includedRawBody = String(fetchIncluded.mock.calls[0][1]?.body);
      for (const marker of markers) {
        expect(includedRawBody).toContain(marker);
      }

      // 2. includeContext = false even though activeContext is non-null
      const fetchExcluded = vi.fn<typeof fetch>(async () =>
        makeJsonResponse(makeSuccessPayload(provider, 'Antwoord zonder context'))
      );

      const excludedResult = await sendChatMessage({
        provider,
        apiKey: 'test-api-key-123456',
        messages: [makeChatMessage()],
        activeContext,
        includeContext: false,
        fetchImpl: fetchExcluded,
      });

      expect(excludedResult.usedContext).toBe(false);
      const excludedRawBody = String(fetchExcluded.mock.calls[0][1]?.body);
      for (const marker of markers) {
        expect(excludedRawBody).not.toContain(marker);
      }

      // 3. activeContext = null with includeContext = true
      const fetchNullCtx = vi.fn<typeof fetch>(async () =>
        makeJsonResponse(makeSuccessPayload(provider, 'Algemene chat'))
      );

      const nullCtxResult = await sendChatMessage({
        provider,
        apiKey: 'test-api-key-123456',
        messages: [makeChatMessage()],
        activeContext: null,
        includeContext: true,
        fetchImpl: fetchNullCtx,
      });

      expect(nullCtxResult.usedContext).toBe(false);
      const nullCtxRawBody = String(fetchNullCtx.mock.calls[0][1]?.body);
      for (const marker of markers) {
        expect(nullCtxRawBody).not.toContain(marker);
      }
    }
  );
});

describe('aiProviders: comprehensive error handling across all 3 providers', () => {
  it.each(ALL_PROVIDERS)(
    '%s: throws MISSING_API_KEY without calling fetch when apiKey is empty/whitespace',
    async (provider) => {
      const fetchMock = vi.fn<typeof fetch>();

      await expect(
        sendChatMessage({
          provider,
          apiKey: '   ',
          messages: [makeChatMessage()],
          activeContext: null,
          includeContext: false,
          fetchImpl: fetchMock,
        })
      ).rejects.toMatchObject({
        name: 'AiChatError',
        code: 'MISSING_API_KEY',
        provider,
      });

      expect(fetchMock).not.toHaveBeenCalled();
    }
  );

  it.each(ALL_PROVIDERS)(
    '%s: maps HTTP 401 and 403 to AUTH_ERROR',
    async (provider) => {
      for (const status of [401, 403]) {
        const fetchMock = vi.fn<typeof fetch>(async () =>
          makeJsonResponse({ error: { message: 'Invalid key' } }, status)
        );

        await expect(
          sendChatMessage({
            provider,
            apiKey: 'valid-looking-key-123',
            messages: [makeChatMessage()],
            activeContext: null,
            includeContext: false,
            fetchImpl: fetchMock,
          })
        ).rejects.toMatchObject({
          name: 'AiChatError',
          code: 'AUTH_ERROR',
          provider,
          status,
        });
      }
    }
  );

  it.each(ALL_PROVIDERS)(
    '%s: maps HTTP 429 to RATE_LIMIT',
    async (provider) => {
      const fetchMock = vi.fn<typeof fetch>(async () =>
        makeJsonResponse({ error: { message: 'Too many requests' } }, 429)
      );

      await expect(
        sendChatMessage({
          provider,
          apiKey: 'valid-looking-key-123',
          messages: [makeChatMessage()],
          activeContext: null,
          includeContext: false,
          fetchImpl: fetchMock,
        })
      ).rejects.toMatchObject({
        name: 'AiChatError',
        code: 'RATE_LIMIT',
        provider,
        status: 429,
      });
    }
  );

  it.each(ALL_PROVIDERS)(
    '%s: maps HTTP 500 and 503 to SERVER_ERROR',
    async (provider) => {
      for (const status of [500, 503]) {
        const fetchMock = vi.fn<typeof fetch>(async () =>
          makeJsonResponse({ error: { message: 'Upstream failure' } }, status)
        );

        await expect(
          sendChatMessage({
            provider,
            apiKey: 'valid-looking-key-123',
            messages: [makeChatMessage()],
            activeContext: null,
            includeContext: false,
            fetchImpl: fetchMock,
          })
        ).rejects.toMatchObject({
          name: 'AiChatError',
          code: 'SERVER_ERROR',
          provider,
          status,
        });
      }
    }
  );

  it.each(ALL_PROVIDERS)(
    '%s: maps HTTP 400 to BAD_REQUEST and never leaks apiKey in error.message even when provider error body echoes it',
    async (provider) => {
      const secretApiKey = 'super-secret-key-MUST-NOT-LEAK-999';
      const fetchMock = vi.fn<typeof fetch>(async () =>
        makeJsonResponse(
          {
            error: {
              message: `Bad payload for key ${secretApiKey}`,
            },
          },
          400
        )
      );

      try {
        await sendChatMessage({
          provider,
          apiKey: secretApiKey,
          messages: [makeChatMessage()],
          activeContext: null,
          includeContext: false,
          fetchImpl: fetchMock,
        });
        expect.unreachable('Expected sendChatMessage to throw AiChatError');
      } catch (err) {
        expect(err).toBeInstanceOf(AiChatError);
        const aiErr = err as AiChatError;
        expect(aiErr.code).toBe('BAD_REQUEST');
        expect(aiErr.provider).toBe(provider);
        expect(aiErr.status).toBe(400);
        expect(aiErr.message).not.toContain(secretApiKey);
        expect(aiErr.message).toContain('[REDACTED]');
      }
    }
  );

  it.each(ALL_PROVIDERS)(
    '%s: maps fetch network rejection to NETWORK_ERROR and AbortError to ABORTED',
    async (provider) => {
      const networkFetch = vi.fn<typeof fetch>(async () => {
        throw new TypeError('Failed to fetch');
      });

      await expect(
        sendChatMessage({
          provider,
          apiKey: 'test-key-1234',
          messages: [makeChatMessage()],
          activeContext: null,
          includeContext: false,
          fetchImpl: networkFetch,
        })
      ).rejects.toMatchObject({
        name: 'AiChatError',
        code: 'NETWORK_ERROR',
        provider,
      });

      const abortFetch = vi.fn<typeof fetch>(async () => {
        const abortErr = new Error('The operation was aborted');
        abortErr.name = 'AbortError';
        throw abortErr;
      });

      await expect(
        sendChatMessage({
          provider,
          apiKey: 'test-key-1234',
          messages: [makeChatMessage()],
          activeContext: null,
          includeContext: false,
          fetchImpl: abortFetch,
        })
      ).rejects.toMatchObject({
        name: 'AiChatError',
        code: 'ABORTED',
        provider,
      });

      // Pre-aborted signal does not call fetch
      const controller = new AbortController();
      controller.abort();
      const uncalledFetch = vi.fn<typeof fetch>();

      await expect(
        sendChatMessage({
          provider,
          apiKey: 'test-key-1234',
          messages: [makeChatMessage()],
          activeContext: null,
          includeContext: false,
          signal: controller.signal,
          fetchImpl: uncalledFetch,
        })
      ).rejects.toMatchObject({
        name: 'AiChatError',
        code: 'ABORTED',
        provider,
      });
      expect(uncalledFetch).not.toHaveBeenCalled();
    }
  );

  it.each(ALL_PROVIDERS)(
    '%s: maps non-JSON and empty/missing content responses to INVALID_RESPONSE',
    async (provider) => {
      const nonJsonFetch = vi.fn<typeof fetch>(
        async () =>
          new Response('<html>502 Bad Gateway</html>', {
            status: 200,
            headers: { 'Content-Type': 'text/html' },
          })
      );

      await expect(
        sendChatMessage({
          provider,
          apiKey: 'test-key-1234',
          messages: [makeChatMessage()],
          activeContext: null,
          includeContext: false,
          fetchImpl: nonJsonFetch,
        })
      ).rejects.toMatchObject({
        name: 'AiChatError',
        code: 'INVALID_RESPONSE',
        provider,
      });

      const emptyPayloadFetch = vi.fn<typeof fetch>(async () =>
        makeJsonResponse(makeSuccessPayload(provider, '   '))
      );

      await expect(
        sendChatMessage({
          provider,
          apiKey: 'test-key-1234',
          messages: [makeChatMessage()],
          activeContext: null,
          includeContext: false,
          fetchImpl: emptyPayloadFetch,
        })
      ).rejects.toMatchObject({
        name: 'AiChatError',
        code: 'INVALID_RESPONSE',
        provider,
      });
    }
  );

  it('supports Gemma 4 in Gemini API (folds systemPrompt into first user turn & keeps gemma-* in model list) and WebLLM', async () => {
    expect(AI_PROVIDERS.webllm.defaultModel).toBe('gemma-4-E2B-it-q4f16_1-MLC');
    expect(AI_PROVIDERS.webllm.availableModels).toContain(
      'gemma-4-E2B-it-q4f16_1-MLC'
    );
    expect(AI_PROVIDERS.webllm.availableModels).toContain(
      'gemma-4-E2B-it-q4f32_1-MLC'
    );
    expect(AI_PROVIDERS.gemini.availableModels).toContain('gemma-4-31b-it');
    expect(AI_PROVIDERS.gemini.availableModels).toContain('gemma-4-26b-a4b-it');

    const gemmaFetch = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        candidates: [{ content: { parts: [{ text: 'Antwoord van Gemma 4' }] } }],
      })
    );

    const res = await sendChatMessage({
      provider: 'gemini',
      apiKey: 'AIza-gemma-test',
      model: 'gemma-4-31b-it',
      messages: [makeChatMessage({ id: 'g1', role: 'user', content: 'Leg kettingregel uit.' })],
      activeContext: null,
      includeContext: false,
      fetchImpl: gemmaFetch,
    });

    expect(res.content).toBe('Antwoord van Gemma 4');
    const [, init] = gemmaFetch.mock.calls[0];
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody.systemInstruction).toBeUndefined();
    expect(parsedBody.contents[0].parts[0].text).toContain(BASE_SYSTEM_PROMPT);
    expect(parsedBody.contents[0].parts[0].text).toContain('Leg kettingregel uit.');

    const listModelsFetch = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        models: [
          { name: 'models/gemini-4-hydrogen', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemma-4-31b-it', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/gemma-4-26b-a4b-it', supportedGenerationMethods: ['generateContent'] },
          { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
        ],
      })
    );

    const fetched = await fetchAvailableProviderModels(
      'gemini',
      'AIza-gemma-test',
      listModelsFetch
    );
    expect(fetched).toContain('gemma-4-31b-it');
    expect(fetched).toContain('gemma-4-26b-a4b-it');
    expect(fetched).toContain('gemini-4-hydrogen');
    expect(fetched).not.toContain('embedding-001');
  });

  it('routes gemma_cloud through the Cloudflare Worker proxy without requiring or sending an API key', async () => {
    const proxyFetch = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        candidates: [{ content: { parts: [{ text: 'Gratis Gemma 4 Cloud antwoord!' }] } }],
      })
    );

    const res = await sendChatMessage({
      provider: 'gemma_cloud',
      apiKey: '',
      model: 'gemma-4-31b-it',
      messages: [makeChatMessage({ id: 'gc1', role: 'user', content: 'Leg integreren uit.' })],
      activeContext: null,
      includeContext: false,
      fetchImpl: proxyFetch,
    });

    expect(res.provider).toBe('gemma_cloud');
    expect(res.model).toBe('gemma-4-31b-it');
    expect(res.content).toBe('Gratis Gemma 4 Cloud antwoord!');
    const [url, init] = proxyFetch.mock.calls[0];
    expect(String(url)).toContain('/chat');
    expect(init?.headers).toEqual({ 'Content-Type': 'application/json' });
    const parsedBody = JSON.parse(String(init?.body));
    expect(parsedBody.model).toBe('gemma-4-31b-it');
    expect(parsedBody.contents[0].parts[0].text).toContain('Leg integreren uit.');
  });
});
