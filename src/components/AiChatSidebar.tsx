'use client';

import {
  AlertCircle,
  BookOpenCheck,
  Bot,
  KeyRound,
  Loader2,
  MessageSquarePlus,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { useAiChatContext } from '@/components/AiContextProvider';
import { AiSettingsPanel } from '@/components/AiSettingsPanel';
import { MathMarkdown } from '@/components/MathMarkdown';
import { AiChatError } from '@/lib/aiProviders';
import {
  WebLlmProgressState,
  getWebLlmState,
  subscribeWebLlmProgress,
} from '@/lib/webllmEngine';
import { cn } from '@/lib/utils';
import {
  AI_PROVIDERS,
  AI_PROVIDER_LIST,
  AiProviderId,
} from '@/types/aiChat';

const GENERAL_STARTERS = [
  'Leg stap voor stap uit hoe je een redoxreactie opstelt.',
  'Wat is het verschil tussen $f\'(x) = 0$ en een buigpunt?',
  'Geef een korte samenvatting van de regels voor N-term en cijferberekening.',
];

const CONTEXT_STARTERS = [
  'Geef me een hint om aan deze opgave te beginnen zonder het antwoord te verklappen.',
  'Leg stap voor stap uit hoe je tot het modelantwoord komt.',
  'Waar letten correctoren vooral op in het beoordelingsmodel?',
];

export function AiChatSidebar() {
  const {
    activeContext,
    settings,
    setActiveProvider,
    chatSession,
    setIncludeContext,
    isLoading,
    error,
    sendMessage,
    retryLastMessage,
    resetChat,
    isChatOpen,
    closeChat,
    showSettings,
    setShowSettings,
  } = useAiChatContext();

  const [inputValue, setInputValue] = useState('');
  const [webllmState, setWebllmState] = useState<WebLlmProgressState>(() =>
    getWebLlmState()
  );
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    return subscribeWebLlmProgress(setWebllmState);
  }, []);

  useEffect(() => {
    if (!isChatOpen || showSettings) return;
    const el = messagesEndRef.current;
    if (el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [chatSession.messages.length, isLoading, isChatOpen, showSettings]);

  if (!isChatOpen) {
    return null;
  }

  const activeProviderMeta = AI_PROVIDERS[settings.activeProvider];
  const hasActiveKey =
    activeProviderMeta.requiresApiKey === false ||
    settings.keys[settings.activeProvider].trim().length > 0;

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }
    const text = inputValue.trim();
    if (!text || isLoading || isSubmittingRef.current) {
      return;
    }
    isSubmittingRef.current = true;
    setInputValue('');
    try {
      await sendMessage(text);
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleStarterClick = async (promptText: string) => {
    if (isLoading || isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    try {
      await sendMessage(promptText);
    } finally {
      isSubmittingRef.current = false;
    }
  };

  const errorMessage =
    error instanceof AiChatError
      ? error.message
      : typeof error === 'string'
        ? error
        : null;

  const showSettingsCta =
    error instanceof AiChatError &&
    (error.code === 'MISSING_API_KEY' || error.code === 'AUTH_ERROR');

  const starters =
    activeContext && chatSession.includeContext
      ? CONTEXT_STARTERS
      : GENERAL_STARTERS;

  return (
    <aside
      aria-label="AI Chatbot"
      data-testid="ai-chat-sidebar"
      className="fixed inset-y-0 right-0 z-40 flex w-full max-w-md flex-col border-l border-[var(--border-color)] bg-[var(--bg-surface)] shadow-2xl no-print"
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-3.5 py-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-white">
            <Bot className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-[var(--text-primary)]">
              AI Chatbot
            </h3>
            <p className="truncate text-[11px] text-[var(--text-secondary)]">
              {activeProviderMeta.shortLabel} &bull;{' '}
              {activeProviderMeta.requiresApiKey === false
                ? 'Gratis actief'
                : hasActiveKey
                  ? 'Sleutel actief'
                  : 'Geen sleutel'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <label className="sr-only" htmlFor="ai-active-provider-select">
            Actieve AI-provider
          </label>
          <select
            id="ai-active-provider-select"
            data-testid="ai-active-provider-select"
            aria-label="Actieve AI-provider"
            value={settings.activeProvider}
            onChange={(e) => setActiveProvider(e.target.value as AiProviderId)}
            className="max-w-[6.75rem] rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)]"
          >
            {AI_PROVIDER_LIST.map((p) => (
              <option key={p.id} value={p.id}>
                {p.shortLabel}
              </option>
            ))}
          </select>

          <button
            type="button"
            data-testid="ai-settings-toggle-btn"
            onClick={() => setShowSettings(!showSettings)}
            aria-pressed={showSettings}
            aria-label={
              showSettings ? 'Terug naar chat' : 'AI-instellingen en API-sleutels'
            }
            title={
              showSettings ? 'Terug naar chat' : 'Instellingen & API-sleutels'
            }
            className={cn(
              'rounded-lg border p-1.5 transition',
              showSettings
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            )}
          >
            <Settings className="h-4 w-4" />
          </button>

          <button
            type="button"
            data-testid="ai-chat-reset-btn"
            onClick={() => {
              resetChat();
              setShowSettings(false);
            }}
            aria-label="Nieuwe chat starten"
            title="Nieuwe chat"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] transition"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>Nieuwe chat</span>
          </button>

          <button
            type="button"
            data-testid="ai-chat-close-btn"
            onClick={closeChat}
            aria-label="Sluit AI Chatbot"
            className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Body: Settings OR Chat */}
      {showSettings ? (
        <div className="flex-1 overflow-y-auto p-3.5">
          <AiSettingsPanel onBackToChat={() => setShowSettings(false)} />
        </div>
      ) : (
        <>
          {/* Context Banner */}
          <div className="border-b border-[var(--border-color)] bg-[var(--bg-page)] px-3.5 py-2.5">
            {activeContext ? (
              <div className="space-y-1.5">
                <label className="flex cursor-pointer items-start gap-2.5 text-xs">
                  <input
                    type="checkbox"
                    data-testid="ai-context-toggle"
                    checked={chatSession.includeContext}
                    onChange={(e) => setIncludeContext(e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--border-color)] accent-[var(--accent-primary)]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[var(--text-primary)]">
                        Context meesturen
                      </span>
                      <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
                        {activeContext.questions.length}{' '}
                        {activeContext.questions.length === 1
                          ? 'vraag'
                          : 'vragen'}
                      </span>
                    </div>
                    <p className="truncate text-[11px] text-[var(--text-secondary)]">
                      {activeContext.label}
                    </p>
                  </div>
                </label>

                <details className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-[11px] text-[var(--text-secondary)]">
                  <summary className="cursor-pointer font-semibold text-[var(--accent-primary)]">
                    Bekijk contextsamenvatting
                  </summary>
                  <div className="mt-1.5 space-y-1 border-t border-[var(--border-color)] pt-1.5">
                    <div>
                      <strong className="text-[var(--text-primary)]">Vak:</strong>{' '}
                      {activeContext.subject}
                      {activeContext.totalPoints !== undefined && (
                        <> &bull; {activeContext.totalPoints} pt</>
                      )}
                    </div>
                    {activeContext.topic && (
                      <div>
                        <strong className="text-[var(--text-primary)]">
                          Onderwerp:
                        </strong>{' '}
                        {activeContext.topic}
                      </div>
                    )}
                    <div>
                      <strong className="text-[var(--text-primary)]">
                        Opgaven:
                      </strong>{' '}
                      {activeContext.questions
                        .map((q) => `Vraag ${q.number} (${q.maxPoints}p)`)
                        .join(', ')}
                    </div>
                  </div>
                </details>
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-[var(--text-secondary)]">
                <BookOpenCheck className="h-4 w-4 shrink-0 opacity-75" />
                <span>Algemene chat (geen actieve vraag of toets)</span>
              </div>
            )}
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {!hasActiveKey && chatSession.messages.length === 0 && !errorMessage && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <p className="font-bold">
                      Nog geen API-sleutel voor {activeProviderMeta.label}
                    </p>
                    <p>
                      Voeg je eigen sleutel voor Gemini, ChatGPT of Claude toe om te chatten.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowSettings(true)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    Instellen
                  </button>
                </div>
              </div>
            )}

            {chatSession.messages.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-center space-y-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-primary)]">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div className="space-y-1 px-2">
                  <h4 className="text-sm font-bold text-[var(--text-primary)]">
                    VWO AI-Examentrainer
                  </h4>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {activeContext && chatSession.includeContext
                      ? `Stel een vraag over ${activeContext.label} of kies een voorstel:`
                      : 'Stel een algemene studievraag over elk VWO-vak of kies een voorstel:'}
                  </p>
                </div>

                <div className="w-full space-y-2 text-left">
                  {starters.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => handleStarterClick(prompt)}
                      disabled={isLoading}
                      className="flex w-full items-start gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-left text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft)] transition disabled:opacity-50"
                    >
                      <MessageSquarePlus className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                      <span>{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              chatSession.messages.map((msg) => {
                const isUser = msg.role === 'user';
                const msgProviderLabel = msg.provider
                  ? AI_PROVIDERS[msg.provider].shortLabel
                  : null;

                return (
                  <div
                    key={msg.id}
                    className={cn(
                      'flex flex-col gap-1',
                      isUser ? 'items-end' : 'items-start'
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                      {isUser ? (
                        <>
                          <span>Jij</span>
                          <User className="h-3 w-3" />
                        </>
                      ) : (
                        <>
                          <Bot className="h-3 w-3 text-[var(--accent-primary)]" />
                          <span>
                            {msgProviderLabel ?? activeProviderMeta.shortLabel}
                            {msg.model ? ` (${msg.model})` : ''}
                          </span>
                          {msg.includedContextSummary && (
                            <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[9px] text-[var(--accent-primary)]">
                              met context
                            </span>
                          )}
                        </>
                      )}
                    </div>

                    <div
                      className={cn(
                        'max-w-[92%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm break-words',
                        isUser
                          ? 'bg-[var(--accent-primary)] text-white rounded-tr-sm'
                          : 'border border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] rounded-tl-sm'
                      )}
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap">{msg.content}</p>
                      ) : (
                        <MathMarkdown content={msg.content} className="text-xs sm:text-sm" />
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isLoading && (
              <div
                className="flex items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2.5 text-xs text-[var(--text-secondary)]"
                aria-live="polite"
              >
                <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
                <span>
                  {activeProviderMeta.shortLabel} denkt na...
                </span>
              </div>
            )}

            {settings.activeProvider === 'webllm' &&
              webllmState.status === 'loading' && (
                <div
                  data-testid="webllm-loading-bar"
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--accent-soft)] p-3 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-[var(--text-primary)]">
                    <span>Browser AI wordt geladen (eenmalige cache)...</span>
                    <span>{Math.round(webllmState.progress * 100)}%</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                      style={{
                        width: `${Math.max(4, Math.round(webllmState.progress * 100))}%`,
                      }}
                    />
                  </div>
                  <p className="truncate text-[11px] text-[var(--text-secondary)]">
                    {webllmState.text}
                  </p>
                </div>
              )}

            {errorMessage && (
              <div
                role="alert"
                data-testid="ai-chat-error"
                className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200 space-y-2"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1 break-words font-medium">
                    {errorMessage}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  {showSettingsCta && (
                    <button
                      type="button"
                      onClick={() => setShowSettings(true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--accent-hover)]"
                    >
                      <KeyRound className="h-3 w-3" />
                      API-sleutels instellen
                    </button>
                  )}
                  {chatSession.messages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void retryLastMessage()}
                      disabled={isLoading}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white/80 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-white dark:border-rose-700 dark:bg-rose-950 dark:text-rose-200 disabled:opacity-50"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Opnieuw proberen
                    </button>
                  )}
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSubmit}
            className="border-t border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3"
          >
            <div className="flex items-end gap-2">
              <textarea
                data-testid="ai-chat-input"
                rows={2}
                value={inputValue}
                onChange={(e) => setInputValue(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={
                  activeContext && chatSession.includeContext
                    ? 'Stel een vraag over de actieve opgave...'
                    : 'Typ een bericht aan je AI-tutor...'
                }
                aria-label="Bericht aan AI Chatbot"
                className="min-w-0 flex-1 resize-none rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 text-xs sm:text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="submit"
                data-testid="ai-chat-send-btn"
                disabled={isLoading || inputValue.trim().length === 0}
                aria-label="Verstuur bericht"
                className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-primary)] px-3.5 text-xs font-bold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 transition"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Stuur</span>
              </button>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-[var(--text-secondary)]">
              <span>Enter om te versturen &bull; Shift+Enter voor nieuwe regel</span>
              {chatSession.messages.length > 0 && (
                <button
                  type="button"
                  data-testid="ai-chat-new-chat-inline-btn"
                  onClick={() => resetChat()}
                  className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  <MessageSquarePlus className="h-3 w-3" />
                  Nieuwe chat
                </button>
              )}
            </div>
          </form>
        </>
      )}
    </aside>
  );
}

export default AiChatSidebar;
