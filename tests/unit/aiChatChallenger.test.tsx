import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AiChatSidebar } from '@/components/AiChatSidebar';
import {
  AiContextProvider,
  useAiChatContext,
} from '@/components/AiContextProvider';
import { BsmGeneratorView } from '@/components/BsmGeneratorView';
import { ExamGeneratorView } from '@/components/ExamGeneratorView';
import { MathMarkdown } from '@/components/MathMarkdown';
import { MockExamView } from '@/components/MockExamView';
import { QuestionBankView } from '@/components/QuestionBankView';
import { QuestionDetailView } from '@/components/QuestionDetailView';
import {
  MAX_CONTEXT_CHARS,
  formatExamContextForPrompt,
} from '@/lib/aiContextPrompt';
import { AiChatError, sendChatMessage } from '@/lib/aiProviders';
import {
  AI_SETTINGS_STORAGE_KEY,
  getAiSettings,
  getChatSession,
} from '@/lib/aiStorage';
import { ActiveExamContextData } from '@/types/aiChat';
import { Exam, Question } from '@/types/exam';

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q-challenger-1',
    exam_id: 'ex-challenger-1',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: ['Kracht'],
    group_title: 'Opgave 1',
    intro_text: 'Inleiding',
    question_text: 'CHALLENGER_OPEN_VRAAG_123',
    max_points: 4,
    p_value: 60,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    context_id: null,
    images: [],
    worksheet_image: null,
    rubric: [{ criterion: 'Stap 1', points: 4 }],
    model_answer: 'Modelantwoord',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    ...overrides,
  };
}

function makeExam(overrides: Partial<Exam> = {}): Exam {
  return {
    id: 'ex-challenger-1',
    subject: 'Natuurkunde',
    year: 2024,
    period: 1,
    title: 'VWO Natuurkunde 2024-I',
    duration_minutes: 180,
    n_term: 1.1,
    max_points: 10,
    source_url: 'https://www.examenblad.nl/',
    is_official_cse: true,
    contexts: [
      {
        id: 'ctx-open',
        title: 'Open Bron',
        content: 'Openbare inhoud',
        images: [],
        copyright_restricted: false,
      },
      {
        id: 'ctx-secret',
        title: 'Geheime Bron',
        content: 'CHALLENGER_RESTRICTED_CTX_SECRET',
        images: [],
        copyright_restricted: true,
      },
    ],
    questions: [
      makeQuestion({
        id: 'q-open-1',
        question_number: 1,
        context_id: 'ctx-open',
        max_points: 4,
      }),
      makeQuestion({
        id: 'q-restricted-ctx',
        question_number: 2,
        context_id: 'ctx-secret',
        question_text: 'CHALLENGER_RESTRICTED_Q_VIA_CTX',
        max_points: 3,
      }),
      makeQuestion({
        id: 'q-restricted-direct',
        question_number: 3,
        copyright_restricted: true,
        question_text: 'CHALLENGER_RESTRICTED_Q_DIRECT',
        max_points: 3,
      }),
    ],
    ...overrides,
  };
}

function ContextInspectorHarness({
  initialOpen = true,
  initialShowSettings = false,
  children,
}: {
  initialOpen?: boolean;
  initialShowSettings?: boolean;
  children?: React.ReactNode;
}) {
  const ctx = useAiChatContext();
  React.useEffect(() => {
    if (initialOpen) {
      ctx.openChat({ showSettings: initialShowSettings });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      <div data-testid="ctx-kind">{ctx.activeContext?.kind ?? 'NONE'}</div>
      <div data-testid="ctx-label">{ctx.activeContext?.label ?? 'NONE'}</div>
      <div data-testid="ctx-count">
        {ctx.activeContext?.questions.length ?? 0}
      </div>
      <div data-testid="ctx-json">
        {ctx.activeContext ? JSON.stringify(ctx.activeContext) : 'NONE'}
      </div>
      {children}
      <AiChatSidebar />
    </div>
  );
}

describe('Gate 2 Challenger: 5-view context publishing & copyright safety', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('publishes safe context across QuestionBankView (topic practice vs QuestionDetailView child), ExamGeneratorView, MockExamView, and BsmGeneratorView', async () => {
    const exam = makeExam();

    // 1. QuestionBankView -> enter QuestionDetailView -> parent re-renders must NOT wipe child context
    const { rerender } = render(
      <AiContextProvider>
        <ContextInspectorHarness initialOpen={false}>
          <QuestionBankView exams={[exam]} onlyCompleted={false} />
        </ContextInspectorHarness>
      </AiContextProvider>
    );

    expect(screen.getByTestId('ctx-kind').textContent).toBe('NONE');

    // Open QuestionDetailView for q-open-1
    fireEvent.click(screen.getByTestId('question-card-q-open-1'));
    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('question');
    });
    expect(screen.getByTestId('ctx-json').textContent).toContain(
      'CHALLENGER_OPEN_VRAAG_123'
    );

    // Trigger parent QuestionBankView re-render via onProgressChange while QuestionDetailView is active
    fireEvent.click(screen.getByTestId('toggle-completed-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('question');
    });
    expect(screen.getByTestId('ctx-json').textContent).toContain(
      'CHALLENGER_OPEN_VRAAG_123'
    );

    // Go back -> context clears
    fireEvent.click(screen.getByText('Terug naar overzicht'));
    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('NONE');
    });

    // Enter topic practice mode -> publishes practice_set
    fireEvent.click(screen.getByRole('button', { name: 'Natuurkunde' }));
    fireEvent.change(screen.getByLabelText('Domein / onderwerp'), {
      target: { value: 'Mechanica' },
    });
    fireEvent.click(screen.getByTestId('topic-practice-all-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('practice_set');
    });
    expect(screen.getByTestId('ctx-count').textContent).toBe('1');
    expect(screen.getByTestId('ctx-json').textContent).not.toContain(
      'CHALLENGER_RESTRICTED'
    );

    // 2. ExamGeneratorView
    rerender(
      <AiContextProvider>
        <ContextInspectorHarness initialOpen={false}>
          <ExamGeneratorView exams={[exam]} />
        </ContextInspectorHarness>
      </AiContextProvider>
    );
    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('NONE');
    });
    fireEvent.click(screen.getByTestId('generate-exam-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('generated_exam');
    });
    expect(screen.getByTestId('ctx-json').textContent).not.toContain(
      'CHALLENGER_RESTRICTED'
    );

    // 3. MockExamView
    rerender(
      <AiContextProvider>
        <ContextInspectorHarness initialOpen={false}>
          <MockExamView exams={[exam]} />
        </ContextInspectorHarness>
      </AiContextProvider>
    );
    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('mock_exam');
    });
    expect(screen.getByTestId('ctx-count').textContent).toBe('1');
    expect(screen.getByTestId('ctx-json').textContent).not.toContain(
      'CHALLENGER_RESTRICTED'
    );

    // 4. BsmGeneratorView (mock fetch for /api/generate-bsm)
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          source: 'fallback',
          questions: [
            makeQuestion({
              id: 'bsm-1',
              subject: 'BSM',
              topic: 'Bewegen en regelen',
              question_text: 'BSM_CHALLENGER_Q',
            }),
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    globalThis.fetch = fetchMock;

    rerender(
      <AiContextProvider>
        <ContextInspectorHarness initialOpen={false}>
          <BsmGeneratorView />
        </ContextInspectorHarness>
      </AiContextProvider>
    );
    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('NONE');
    });
    fireEvent.click(screen.getByTestId('generate-bsm-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('ctx-kind').textContent).toBe('practice_set');
    });
    expect(screen.getByTestId('ctx-json').textContent).toContain(
      'BSM_CHALLENGER_Q'
    );
  });
});

describe('Gate 2 Challenger: provider & prompt edge cases', () => {
  it('handles special characters in model, malformed JSON shapes, empty content arrays, and oversized single question truncation', async () => {
    // Special chars in model
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'OK' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await sendChatMessage({
      provider: 'gemini',
      apiKey: 'AIza-test',
      model: 'models/gemini 2.5+test',
      messages: [
        {
          id: '1',
          role: 'user',
          content: 'Hoi',
          createdAt: '2026-12-13T00:00:00Z',
        },
      ],
      activeContext: null,
      includeContext: false,
      fetchImpl: fetchMock,
    });
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      'models%2Fgemini%202.5%2Btest:generateContent'
    );

    // Malformed / non-string / empty content arrays
    const malformedPayloads: Array<{
      provider: 'gemini' | 'openai' | 'anthropic';
      body: unknown;
    }> = [
      {
        provider: 'gemini',
        body: { candidates: [{ content: { parts: [{ text: 123 }, {}] } }] },
      },
      {
        provider: 'openai',
        body: { choices: [{ message: { content: [{ type: 'refusal', refusal: 'no' }] } }] },
      },
      {
        provider: 'openai',
        body: { choices: [{ message: { content: 42 } }] },
      },
      {
        provider: 'anthropic',
        body: { content: [] },
      },
      {
        provider: 'anthropic',
        body: { content: [{ type: 'text', text: 999 }] },
      },
    ];

    for (const item of malformedPayloads) {
      const badFetch = vi.fn<typeof fetch>(async () =>
        new Response(JSON.stringify(item.body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
      await expect(
        sendChatMessage({
          provider: item.provider,
          apiKey: 'test-key',
          messages: [
            {
              id: '1',
              role: 'user',
              content: 'Hoi',
              createdAt: '2026-12-13T00:00:00Z',
            },
          ],
          activeContext: null,
          includeContext: false,
          fetchImpl: badFetch,
        })
      ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    }

    // Single giant question > 24000 chars + giant source > 6000 chars
    const giantContext: ActiveExamContextData = {
      kind: 'question',
      id: 'giant',
      label: 'Giant',
      subject: 'Nederlands',
      questions: [
        {
          number: 1,
          topic: 'Tekstbegrip',
          maxPoints: 5,
          difficultyLevel: 8,
          groupTitle: null,
          introText: null,
          questionText: 'V'.repeat(30000),
          options: [],
          modelAnswer: 'M'.repeat(5000),
          rubric: [{ criterion: 'C'.repeat(5000), points: 5 }],
          sourceContext: {
            title: 'Grote bron',
            content: 'B'.repeat(10000),
          },
        },
      ],
    };
    const formatted = formatExamContextForPrompt(giantContext);
    expect(formatted.length).toBeLessThanOrEqual(MAX_CONTEXT_CHARS);
    expect(formatted).toContain('[Brontekst ingekort]');
    expect(formatted).toContain('[Context ingekort vanwege lengtelimiet]');
  });

  it('redacts raw and URL-encoded API key from 400 error details', async () => {
    const trickyKey = 'sk+abc/def=123';
    const encodedKey = encodeURIComponent(trickyKey);
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({
          error: { message: `Bad key ${trickyKey} and encoded ${encodedKey}` },
        }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      )
    );

    try {
      await sendChatMessage({
        provider: 'openai',
        apiKey: trickyKey,
        messages: [
          {
            id: '1',
            role: 'user',
            content: 'Hoi',
            createdAt: '2026-12-13T00:00:00Z',
          },
        ],
        activeContext: null,
        includeContext: false,
        fetchImpl: fetchMock,
      });
      expect.unreachable('Should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(AiChatError);
      const msg = (err as AiChatError).message;
      expect(msg).not.toContain(trickyKey);
      expect(msg).not.toContain(encodedKey);
    }
  });
});

describe('Gate 2 Challenger: MathMarkdown & UI composer edge cases', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('MathMarkdown safely renders untrusted/weird model output without crashing or executing scripts', () => {
    const weirdOutput = [
      '<script>window.__xss=1</script>',
      '[bad](javascript:alert(1))',
      'Unclosed chemistry: \\ce{H2O + CO2',
      'Broken KaTeX: $\\nonexistentcommand{$$$',
      'Nested: \\(\\ce{Fe^{2+}}\\) and \\[E = mc^2\\]',
    ].join('\n\n');

    const { container } = render(<MathMarkdown content={weirdOutput} />);
    expect(container.querySelector('script')).toBeNull();
    const anchor = container.querySelector('a');
    if (anchor) {
      expect(anchor.getAttribute('href') ?? '').not.toContain('javascript:');
    }
  });

  it('ignores Enter while isLoading or isComposing=true', async () => {
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeProvider: 'openai',
        keys: { gemini: '', openai: 'sk-test-enter', anthropic: '' },
        models: {
          gemini: 'gemini-2.5-flash',
          openai: 'gpt-4o-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      })
    );

    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    globalThis.fetch = fetchMock;

    render(
      <AiContextProvider>
        <ContextInspectorHarness initialOpen={true} />
      </AiContextProvider>
    );

    const input = screen.getByTestId('ai-chat-input') as HTMLTextAreaElement;

    // IME isComposing should NOT submit
    fireEvent.change(input, { target: { value: 'IME tekst' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(fetchMock).not.toHaveBeenCalled();

    // Normal Enter sends once
    fireEvent.keyDown(input, { key: 'Enter', isComposing: false });
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    // Enter while isLoading should NOT send or clear input
    fireEvent.change(input, { target: { value: 'Volgende bericht' } });
    fireEvent.keyDown(input, { key: 'Enter', isComposing: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(input.value).toBe('Volgende bericht');

    await act(async () => {
      resolveFetch(
        new Response(
          JSON.stringify({ choices: [{ message: { content: 'Klaar' } }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    });
  });
});

describe('Gate 2 Challenger: Reproducible Bugs Found', () => {
  beforeEach(() => {
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('BUG REPRO 1: AiSettingsPanel must NOT wipe unsaved draft key input when switching active provider or model', () => {
    render(
      <AiContextProvider>
        <ContextInspectorHarness initialOpen={true} initialShowSettings={true} />
      </AiContextProvider>
    );

    const openaiInput = screen.getByTestId(
      'ai-key-input-openai'
    ) as HTMLInputElement;
    fireEvent.change(openaiInput, {
      target: { value: 'sk-unsaved-draft-key-999' },
    });
    expect(openaiInput.value).toBe('sk-unsaved-draft-key-999');

    // User switches active provider to OpenAI or picks a model before clicking Save
    fireEvent.click(screen.getByTestId('ai-provider-option-openai'));

    // Unsaved draft key must still be present in the input!
    expect(openaiInput.value).toBe('sk-unsaved-draft-key-999');
  });

  it('BUG REPRO 2: AiContextProvider must retain in-memory settings/preferences across provider switch when localStorage throws QuotaExceededError', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });

    function SettingsProbe() {
      const ctx = useAiChatContext();
      return (
        <div>
          <div data-testid="probe-gemini-key">{ctx.settings.keys.gemini}</div>
          <div data-testid="probe-active">{ctx.settings.activeProvider}</div>
          <div data-testid="probe-include-ctx">
            {String(ctx.chatSession.includeContext)}
          </div>
          <button
            type="button"
            data-testid="probe-save-gemini"
            onClick={() => ctx.saveApiKey('gemini', 'AIza-in-memory-1234')}
          />
          <button
            type="button"
            data-testid="probe-switch-openai"
            onClick={() => ctx.setActiveProvider('openai')}
          />
          <button
            type="button"
            data-testid="probe-disable-ctx"
            onClick={() => ctx.setIncludeContext(false)}
          />
          <button
            type="button"
            data-testid="probe-reset"
            onClick={() => ctx.resetChat()}
          />
        </div>
      );
    }

    render(
      <AiContextProvider>
        <SettingsProbe />
      </AiContextProvider>
    );

    fireEvent.click(screen.getByTestId('probe-save-gemini'));
    expect(screen.getByTestId('probe-gemini-key').textContent).toBe(
      'AIza-in-memory-1234'
    );

    fireEvent.click(screen.getByTestId('probe-switch-openai'));
    expect(screen.getByTestId('probe-active').textContent).toBe('openai');
    // In-memory Gemini key must NOT be wiped out when switching provider!
    expect(screen.getByTestId('probe-gemini-key').textContent).toBe(
      'AIza-in-memory-1234'
    );

    fireEvent.click(screen.getByTestId('probe-disable-ctx'));
    expect(screen.getByTestId('probe-include-ctx').textContent).toBe('false');
    fireEvent.click(screen.getByTestId('probe-reset'));
    expect(screen.getByTestId('probe-include-ctx').textContent).toBe('false');
  });

  it('BUG REPRO 3: aiStorage and AiContextProvider must not crash if window.localStorage getter throws SecurityError', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(
      window,
      'localStorage'
    );
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Access denied', 'SecurityError');
      },
    });

    try {
      expect(() => getAiSettings()).not.toThrow();
      expect(() => getChatSession()).not.toThrow();
      expect(() =>
        render(
          <AiContextProvider>
            <ContextInspectorHarness initialOpen={true} />
          </AiContextProvider>
        )
      ).not.toThrow();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(window, 'localStorage', originalDescriptor);
      }
    }
  });

  it('BUG REPRO 4: rapid double-Enter in AiChatSidebar before re-render must not duplicate the user message', async () => {
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeProvider: 'openai',
        keys: { gemini: '', openai: 'sk-double-submit', anthropic: '' },
        models: {
          gemini: 'gemini-2.5-flash',
          openai: 'gpt-4o-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      })
    );

    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'Antwoord' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );
    globalThis.fetch = fetchMock;

    render(
      <AiContextProvider>
        <ContextInspectorHarness initialOpen={true} />
      </AiContextProvider>
    );

    const input = screen.getByTestId('ai-chat-input');
    fireEvent.change(input, { target: { value: 'Eenmalig bericht' } });
    // Two synchronous Enters inside a single act() before React commits state update
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter', isComposing: false });
      fireEvent.keyDown(input, { key: 'Enter', isComposing: false });
    });

    await waitFor(() => {
      expect(screen.getByText('Antwoord')).toBeTruthy();
    });

    expect(screen.getAllByText('Eenmalig bericht')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('handles retryLastMessage when messages is empty and aborts stale in-flight request on provider switch without aborting on closeChat', async () => {
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeProvider: 'openai',
        keys: {
          gemini: 'AIza-switch-key',
          openai: 'sk-inflight-key',
          anthropic: '',
        },
        models: {
          gemini: 'gemini-2.5-flash',
          openai: 'gpt-4o-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      })
    );

    let capturedSignal: AbortSignal | undefined;
    let resolveOpenAi!: (res: Response) => void;
    const fetchMock = vi.fn<typeof fetch>(
      (_url, init) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise<Response>((resolve) => {
          resolveOpenAi = resolve;
        });
      }
    );
    globalThis.fetch = fetchMock;

    function LifecycleProbe() {
      const ctx = useAiChatContext();
      return (
        <div>
          <div data-testid="lc-loading">{String(ctx.isLoading)}</div>
          <div data-testid="lc-count">{ctx.chatSession.messages.length}</div>
          <button
            type="button"
            data-testid="lc-retry"
            onClick={() => void ctx.retryLastMessage()}
          />
          <button
            type="button"
            data-testid="lc-send"
            onClick={() => void ctx.sendMessage('Eerste vraag')}
          />
          <button
            type="button"
            data-testid="lc-close"
            onClick={() => ctx.closeChat()}
          />
          <button
            type="button"
            data-testid="lc-switch"
            onClick={() => ctx.setActiveProvider('gemini')}
          />
        </div>
      );
    }

    render(
      <AiContextProvider>
        <LifecycleProbe />
      </AiContextProvider>
    );

    // retryLastMessage on empty messages is a safe no-op
    fireEvent.click(screen.getByTestId('lc-retry'));
    expect(screen.getByTestId('lc-loading').textContent).toBe('false');
    expect(fetchMock).not.toHaveBeenCalled();

    // Start in-flight request, then closeChat -> MUST NOT abort
    fireEvent.click(screen.getByTestId('lc-send'));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    fireEvent.click(screen.getByTestId('lc-close'));
    expect(capturedSignal?.aborted).toBe(false);
    expect(screen.getByTestId('lc-loading').textContent).toBe('true');

    // Switch provider -> MUST abort in-flight request & ignore late resolution
    fireEvent.click(screen.getByTestId('lc-switch'));
    expect(capturedSignal?.aborted).toBe(true);
    expect(screen.getByTestId('lc-loading').textContent).toBe('false');

    await act(async () => {
      resolveOpenAi(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: 'STALE_RESPONSE_IGNORED' } }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
    });
    expect(screen.getByTestId('lc-count').textContent).toBe('1');
  });
});
