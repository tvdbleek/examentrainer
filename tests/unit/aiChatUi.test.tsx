import {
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
import { QuestionDetailView } from '@/components/QuestionDetailView';
import { AI_CHAT_SESSION_STORAGE_KEY, AI_SETTINGS_STORAGE_KEY } from '@/lib/aiStorage';
import { EnrichedQuestion } from '@/types/exam';

function makeEnrichedQuestion(
  overrides: Partial<EnrichedQuestion> = {}
): EnrichedQuestion {
  return {
    id: 'vwo-na-2024-1-q02',
    exam_id: 'vwo-natuurkunde-2024-1',
    question_number: 2,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: ['Krachten'],
    group_title: 'Opgave 1: Achtbaan',
    intro_text: 'Een karretje rijdt over een baan.',
    question_text: 'UNIEKE_UI_VRAAGTEKST_98765: Bereken de normaalkracht in punt A.',
    max_points: 4,
    p_value: 62,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    context_id: null,
    images: [],
    worksheet_image: null,
    rubric: [
      { criterion: 'UNIEKE_UI_RUBRIC_11223: F_res = m*v^2/r', points: 2 },
      { criterion: 'Juiste berekening F_N', points: 2 },
    ],
    model_answer: 'UNIEKE_UI_MODELANTWOORD_44556: $F_N = 1{,}2 \\cdot 10^3\\text{ N}$',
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

function ChatHarness({
  initialOpen = true,
  initialShowSettings = false,
  children,
}: {
  initialOpen?: boolean;
  initialShowSettings?: boolean;
  children?: React.ReactNode;
}) {
  const { openChat, isChatOpen } = useAiChatContext();

  React.useEffect(() => {
    if (initialOpen) {
      openChat({ showSettings: initialShowSettings });
    }
  }, [initialOpen, initialShowSettings, openChat]);

  return (
    <div>
      <button
        type="button"
        data-testid="harness-open-chat"
        onClick={() => openChat()}
      >
        Open AI Chatbot ({isChatOpen ? 'open' : 'gesloten'})
      </button>
      {children}
      <AiChatSidebar />
    </div>
  );
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('AI Chatbot UI & Context Integration (M3/M4)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('supports API key CRUD, masking, visibility toggle, provider switching & model selection with localStorage persistence', () => {
    render(
      <AiContextProvider>
        <ChatHarness initialOpen={true} initialShowSettings={true} />
      </AiContextProvider>
    );

    expect(screen.getByTestId('ai-settings-panel')).toBeTruthy();

    // Add keys for Gemini, OpenAI, and Anthropic
    fireEvent.change(screen.getByTestId('ai-key-input-gemini'), {
      target: { value: '  AIzaGeminiSecret1234  ' },
    });
    fireEvent.click(screen.getByTestId('ai-key-save-gemini'));

    fireEvent.change(screen.getByTestId('ai-key-input-openai'), {
      target: { value: 'sk-OpenAISecret5678' },
    });
    fireEvent.click(screen.getByTestId('ai-key-save-openai'));

    fireEvent.change(screen.getByTestId('ai-key-input-anthropic'), {
      target: { value: 'sk-ant-AnthropicSecret9012' },
    });
    fireEvent.click(screen.getByTestId('ai-key-save-anthropic'));

    // Masked badges are displayed
    expect(screen.getByText('Ingesteld (AIza••••1234)')).toBeTruthy();
    expect(screen.getByText('Ingesteld (sk-O••••5678)')).toBeTruthy();
    expect(screen.getByText('Ingesteld (sk-a••••9012)')).toBeTruthy();

    // Visibility toggle flips input type between password and text
    const geminiInput = screen.getByTestId('ai-key-input-gemini') as HTMLInputElement;
    expect(geminiInput.type).toBe('password');
    fireEvent.click(screen.getByTestId('ai-key-toggle-visibility-gemini'));
    expect(geminiInput.type).toBe('text');
    fireEvent.click(screen.getByTestId('ai-key-toggle-visibility-gemini'));
    expect(geminiInput.type).toBe('password');

    // Update OpenAI key & delete Gemini key
    fireEvent.change(screen.getByTestId('ai-key-input-openai'), {
      target: { value: 'sk-OpenAIUpdated9999' },
    });
    fireEvent.click(screen.getByTestId('ai-key-save-openai'));
    expect(screen.getByText('Ingesteld (sk-O••••9999)')).toBeTruthy();

    fireEvent.click(screen.getByTestId('ai-key-delete-gemini'));
    expect(screen.getByText('Niet ingesteld')).toBeTruthy();
    expect(screen.queryByTestId('ai-key-delete-gemini')).toBeNull();

    // Switch active provider via settings option & select model
    fireEvent.click(screen.getByTestId('ai-provider-option-anthropic'));
    expect(
      screen.getByTestId('ai-provider-option-anthropic').getAttribute('aria-pressed')
    ).toBe('true');

    fireEvent.change(screen.getByTestId('ai-model-select-anthropic'), {
      target: { value: 'claude-haiku-5-5' },
    });

    // Also switch active provider via top-bar select
    fireEvent.change(screen.getByTestId('ai-active-provider-select'), {
      target: { value: 'openai' },
    });
    expect(
      (screen.getByTestId('ai-active-provider-select') as HTMLSelectElement).value
    ).toBe('openai');

    // Verify persisted settings in localStorage
    const persisted = JSON.parse(
      window.localStorage.getItem(AI_SETTINGS_STORAGE_KEY) ?? '{}'
    );
    expect(persisted).toEqual({
      activeProvider: 'openai',
      keys: {
        gemma_cloud: '',
        gemini: '',
        openai: 'sk-OpenAIUpdated9999',
        anthropic: 'sk-ant-AnthropicSecret9012',
        webllm: '',
      },
      models: {
        gemma_cloud: 'gemma-4-31b-it',
        gemini: 'gemini-4-hydrogen',
        openai: 'gpt-6-luna',
        anthropic: 'claude-haiku-5-5',
        webllm: 'gemma-4-E2B-it-q4f16_1-MLC',
      },
    });
  });

  it('runs multi-turn general chat directly against vendor fetch (zero /api/* calls) and resets cleanly', async () => {
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeProvider: 'openai',
        keys: { gemini: '', openai: 'sk-openai-mock-1234', anthropic: '' },
        models: {
          gemini: 'gemini-2.5-flash',
          openai: 'gpt-4o-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      })
    );

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [{ message: { content: 'Eerste AI-antwoord over redox.' } }],
        })
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [{ message: { content: 'Tweede AI-antwoord met voorbeeld.' } }],
        })
      );
    globalThis.fetch = fetchMock;

    render(
      <AiContextProvider>
        <ChatHarness initialOpen={true} />
      </AiContextProvider>
    );

    expect(
      screen.getByText('Algemene chat (geen actieve vraag of toets)')
    ).toBeTruthy();

    // Turn 1
    fireEvent.change(screen.getByTestId('ai-chat-input'), {
      target: { value: 'Leg redoxreacties uit.' },
    });
    fireEvent.click(screen.getByTestId('ai-chat-send-btn'));

    await waitFor(() => {
      expect(screen.getByText('Eerste AI-antwoord over redox.')).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://api.openai.com/v1/chat/completions'
    );
    expect(String(fetchMock.mock.calls[0][0])).not.toContain('/api/');

    // Turn 2 (multi-turn follow-up)
    fireEvent.change(screen.getByTestId('ai-chat-input'), {
      target: { value: 'Geef een voorbeeld.' },
    });
    fireEvent.click(screen.getByTestId('ai-chat-send-btn'));

    await waitFor(() => {
      expect(screen.getByText('Tweede AI-antwoord met voorbeeld.')).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const secondPayload = JSON.parse(String(fetchMock.mock.calls[1][1]?.body));
    expect(secondPayload.messages).toHaveLength(4); // system + user + assistant + user
    expect(secondPayload.messages[1]).toEqual({
      role: 'user',
      content: 'Leg redoxreacties uit.',
    });
    expect(secondPayload.messages[2]).toEqual({
      role: 'assistant',
      content: 'Eerste AI-antwoord over redox.',
    });
    expect(secondPayload.messages[3]).toEqual({
      role: 'user',
      content: 'Geef een voorbeeld.',
    });

    // Reset conversation
    fireEvent.click(screen.getByTestId('ai-chat-reset-btn'));
    expect(screen.queryByText('Eerste AI-antwoord over redox.')).toBeNull();
    expect(screen.queryByText('Tweede AI-antwoord met voorbeeld.')).toBeNull();
    expect(screen.getByText('VWO AI-Examentrainer')).toBeTruthy();

    const storedSession = JSON.parse(
      window.localStorage.getItem(AI_CHAT_SESSION_STORAGE_KEY) ?? '{}'
    );
    expect(storedSession.messages).toEqual([]);
  });

  it('shows clear error alerts for missing key, HTTP 401/429/500, and network error, and retries without duplicating user turns', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    globalThis.fetch = fetchMock;

    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({ activeProvider: 'gemini', keys: { gemini: '' } })
    );

    render(
      <AiContextProvider>
        <ChatHarness initialOpen={true} />
      </AiContextProvider>
    );

    // 1. Missing API key -> no fetch call, visible error with settings CTA
    fireEvent.change(screen.getByTestId('ai-chat-input'), {
      target: { value: 'Test zonder sleutel' },
    });
    fireEvent.click(screen.getByTestId('ai-chat-send-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('ai-chat-error')).toBeTruthy();
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.getByTestId('ai-chat-error').getAttribute('role')).toBe('alert');
    expect(screen.getByText('API-sleutels instellen')).toBeTruthy();

    // Clicking "API-sleutels instellen" navigates straight to settings panel
    fireEvent.click(screen.getByText('API-sleutels instellen'));
    expect(screen.getByTestId('ai-settings-panel')).toBeTruthy();

    // Save Gemini key (which clears MISSING_API_KEY error) and return to chat
    fireEvent.change(screen.getByTestId('ai-key-input-gemini'), {
      target: { value: 'AIza-test-retry-key-1234' },
    });
    fireEvent.click(screen.getByTestId('ai-key-save-gemini'));
    fireEvent.click(screen.getByText('Terug naar chat'));

    // 2. Send a turn that hits 401 -> retry through 429 -> 500 -> Network error -> Success
    fetchMock
      .mockResolvedValueOnce(
        makeJsonResponse({ error: { message: 'Unauthorized' } }, 401)
      )
      .mockResolvedValueOnce(
        makeJsonResponse({ error: { message: 'Rate limited' } }, 429)
      )
      .mockResolvedValueOnce(
        makeJsonResponse({ error: { message: 'Server error' } }, 500)
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        makeJsonResponse({
          candidates: [{ content: { parts: [{ text: 'Gelukt na retry!' }] } }],
        })
      );

    // First attempt -> HTTP 401
    fireEvent.change(screen.getByTestId('ai-chat-input'), {
      target: { value: 'Test met sleutel' },
    });
    fireEvent.click(screen.getByTestId('ai-chat-send-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-chat-error').textContent).toContain('401');
    });

    // Retry 1 -> HTTP 429
    fireEvent.click(screen.getByText('Opnieuw proberen'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-chat-error').textContent).toContain('429');
    });

    // Retry 2 -> HTTP 500
    fireEvent.click(screen.getByText('Opnieuw proberen'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-chat-error').textContent).toContain('500');
    });

    // Retry 3 -> Network error
    fireEvent.click(screen.getByText('Opnieuw proberen'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-chat-error').textContent).toContain('Netwerkfout');
    });

    // Retry 4 -> Success
    fireEvent.click(screen.getByText('Opnieuw proberen'));
    await waitFor(() => {
      expect(screen.getByText('Gelukt na retry!')).toBeTruthy();
    });

    expect(screen.queryByTestId('ai-chat-error')).toBeNull();
    // User message must NOT be duplicated across retries
    expect(screen.getAllByText('Test met sleutel')).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('publishes active QuestionDetailView context, includes or omits it based on ai-context-toggle, and blocks copyright-restricted questions', async () => {
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeProvider: 'anthropic',
        keys: { gemini: '', openai: '', anthropic: 'sk-ant-ui-ctx-1234' },
        models: {
          gemini: 'gemini-2.5-flash',
          openai: 'gpt-4o-mini',
          anthropic: 'claude-sonnet-4-20250514',
        },
      })
    );

    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        content: [{ type: 'text', text: 'Antwoord ontvangen.' }],
      })
    );
    globalThis.fetch = fetchMock;

    const safeQuestion = makeEnrichedQuestion();

    const { rerender } = render(
      <AiContextProvider>
        <ChatHarness initialOpen={true}>
          <QuestionDetailView question={safeQuestion} />
        </ChatHarness>
      </AiContextProvider>
    );

    // Context toggle should appear and be checked by default
    const toggle = screen.getByTestId('ai-context-toggle') as HTMLInputElement;
    expect(toggle.checked).toBe(true);
    expect(screen.getByText('Natuurkunde • Vraag 2 (2024 tv1)')).toBeTruthy();

    // Send with context ON
    fireEvent.change(screen.getByTestId('ai-chat-input'), {
      target: { value: 'Geef een hint.' },
    });
    fireEvent.click(screen.getByTestId('ai-chat-send-btn'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
    const bodyWithContext = String(fetchMock.mock.calls[0][1]?.body);
    expect(bodyWithContext).toContain('UNIEKE_UI_VRAAGTEKST_98765');
    expect(bodyWithContext).toContain('UNIEKE_UI_RUBRIC_11223');
    expect(bodyWithContext).toContain('UNIEKE_UI_MODELANTWOORD_44556');

    // Toggle OFF -> context must be completely omitted
    fireEvent.click(toggle);
    expect(toggle.checked).toBe(false);

    fireEvent.change(screen.getByTestId('ai-chat-input'), {
      target: { value: 'Wat is de tweede wet van Newton?' },
    });
    fireEvent.click(screen.getByTestId('ai-chat-send-btn'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
    const bodyWithoutContext = String(fetchMock.mock.calls[1][1]?.body);
    expect(bodyWithoutContext).not.toContain('UNIEKE_UI_VRAAGTEKST_98765');
    expect(bodyWithoutContext).not.toContain('UNIEKE_UI_RUBRIC_11223');
    expect(bodyWithoutContext).not.toContain('UNIEKE_UI_MODELANTWOORD_44556');

    // Re-render with a copyright-restricted question -> activeContext must NOT be published
    const restrictedQuestion = makeEnrichedQuestion({
      id: 'vwo-nl-restricted-q01',
      subject: 'Nederlands',
      copyright_restricted: true,
      question_text: 'GEHEIME_AUTEURSRECHT_VRAAG_000',
    });

    rerender(
      <AiContextProvider>
        <ChatHarness initialOpen={true}>
          <QuestionDetailView question={restrictedQuestion} />
        </ChatHarness>
      </AiContextProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Algemene chat (geen actieve vraag of toets)')
      ).toBeTruthy();
    });
    expect(screen.queryByTestId('ai-context-toggle')).toBeNull();

    // Also verify a question whose ExamContext is copyright_restricted (even with includeContext=true)
    cleanup();
    window.localStorage.setItem(
      AI_CHAT_SESSION_STORAGE_KEY,
      JSON.stringify({ messages: [], includeContext: true })
    );
    const contextRestrictedQuestion = makeEnrichedQuestion({
      id: 'vwo-nl-ctx-restricted-q02',
      subject: 'Nederlands',
      copyright_restricted: false,
      question_text: 'GEHEIME_CTX_AUTEURSRECHT_VRAAG_111',
      context: {
        id: 'ctx-restricted',
        title: 'Beschermde Tekst',
        content: 'GEHEIME_CTX_INHOUD_222',
        images: [],
        copyright_restricted: true,
      },
    });

    render(
      <AiContextProvider>
        <ChatHarness initialOpen={true}>
          <QuestionDetailView question={contextRestrictedQuestion} />
        </ChatHarness>
      </AiContextProvider>
    );

    await waitFor(() => {
      expect(
        screen.getByText('Algemene chat (geen actieve vraag of toets)')
      ).toBeTruthy();
    });
    expect(screen.queryByTestId('ai-context-toggle')).toBeNull();

    fireEvent.change(screen.getByTestId('ai-chat-input'), {
      target: { value: 'Algemene vraag over spelling' },
    });
    fireEvent.click(screen.getByTestId('ai-chat-send-btn'));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(3);
    });
    const restrictedSendBody = String(fetchMock.mock.calls[2][1]?.body);
    expect(restrictedSendBody).not.toContain('GEHEIME_CTX_AUTEURSRECHT_VRAAG_111');
    expect(restrictedSendBody).not.toContain('GEHEIME_CTX_INHOUD_222');
  });

  it('automatically starts a fresh chat when opening a different question to save tokens', async () => {
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeProvider: 'openai',
        keys: { openai: 'sk-openai-reset-test-1234' },
      })
    );

    const fetchMock = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({
        choices: [{ message: { content: 'Antwoord op vraag 1.' } }],
      })
    );
    globalThis.fetch = fetchMock;

    const q1 = makeEnrichedQuestion({ id: 'vwo-na-2024-q1', question_number: 1 });
    const q2 = makeEnrichedQuestion({ id: 'vwo-na-2024-q2', question_number: 2 });

    const { rerender } = render(
      <AiContextProvider>
        <ChatHarness initialOpen={true}>
          <QuestionDetailView question={q1} />
        </ChatHarness>
      </AiContextProvider>
    );

    fireEvent.change(screen.getByTestId('ai-chat-input'), {
      target: { value: 'Bericht over vraag 1' },
    });
    fireEvent.click(screen.getByTestId('ai-chat-send-btn'));

    await waitFor(() => {
      expect(screen.getByText('Antwoord op vraag 1.')).toBeTruthy();
    });

    // Re-rendering the SAME question keeps the chat intact
    rerender(
      <AiContextProvider>
        <ChatHarness initialOpen={true}>
          <QuestionDetailView question={{ ...q1 }} />
        </ChatHarness>
      </AiContextProvider>
    );
    expect(screen.getByText('Antwoord op vraag 1.')).toBeTruthy();

    // Switching to a DIFFERENT question automatically starts a fresh chat
    rerender(
      <AiContextProvider>
        <ChatHarness initialOpen={true}>
          <QuestionDetailView question={q2} />
        </ChatHarness>
      </AiContextProvider>
    );

    await waitFor(() => {
      expect(screen.queryByText('Antwoord op vraag 1.')).toBeNull();
      expect(screen.queryByText('Bericht over vraag 1')).toBeNull();
    });
  });
});
