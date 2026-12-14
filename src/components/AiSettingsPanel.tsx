'use client';

import {
  Check,
  Cloud,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Plug,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';

import { useAiChatContext } from '@/components/AiContextProvider';
import { useAuth } from '@/components/AuthProvider';
import { fetchAvailableProviderModels } from '@/lib/aiProviders';
import { maskApiKey } from '@/lib/aiStorage';
import {
  WebLlmProgressState,
  ensureWebLlmEngine,
  getWebLlmState,
  isWebGpuSupported,
  subscribeWebLlmProgress,
} from '@/lib/webllmEngine';
import { cn } from '@/lib/utils';
import {
  AI_PROVIDER_LIST,
  AiProviderId,
  AiProviderKeysMap,
} from '@/types/aiChat';

export interface AiSettingsPanelProps {
  onBackToChat?: () => void;
}

export function AiSettingsPanel({ onBackToChat }: AiSettingsPanelProps) {
  const {
    settings,
    setActiveProvider,
    saveApiKey,
    deleteApiKey,
    setModel,
  } = useAiChatContext();
  const { user, syncStatus, openAccountModal } = useAuth();

  const [draftKeys, setDraftKeys] = useState<AiProviderKeysMap>(settings.keys);
  const prevPersistedKeysRef = useRef<AiProviderKeysMap>(settings.keys);
  const [visibleKeys, setVisibleKeys] = useState<Record<AiProviderId, boolean>>({
    gemma_cloud: false,
    gemini: false,
    openai: false,
    anthropic: false,
    webllm: false,
  });
  const [webllmState, setWebllmState] = useState<WebLlmProgressState>(() =>
    getWebLlmState()
  );

  useEffect(() => {
    return subscribeWebLlmProgress(setWebllmState);
  }, []);
  const [savedNoticeId, setSavedNoticeId] = useState<AiProviderId | null>(null);
  const [mcpCopied, setMcpCopied] = useState<boolean>(false);
  const [liveModels, setLiveModels] = useState<Partial<Record<AiProviderId, string[]>>>({});
  const [loadingModelsFor, setLoadingModelsFor] = useState<AiProviderId | null>(null);
  const [modelsError, setModelsError] = useState<Partial<Record<AiProviderId, string>>>({});

  const handleRefreshModels = async (provider: AiProviderId) => {
    const key = (draftKeys[provider] || settings.keys[provider] || '').trim();
    if (!key) {
      setModelsError((prev) => ({
        ...prev,
        [provider]: 'Sla eerst een API-sleutel op om beschikbare modellen op te halen.',
      }));
      return;
    }
    setLoadingModelsFor(provider);
    setModelsError((prev) => ({ ...prev, [provider]: undefined }));
    try {
      const fetched = await fetchAvailableProviderModels(provider, key);
      if (fetched.length > 0) {
        setLiveModels((prev) => ({ ...prev, [provider]: fetched }));
        if (!fetched.includes(settings.models[provider])) {
          setModel(provider, fetched[0]);
        }
      }
    } catch (err) {
      setModelsError((prev) => ({
        ...prev,
        [provider]:
          err instanceof Error ? err.message : 'Kon modellen niet ophalen.',
      }));
    } finally {
      setLoadingModelsFor(null);
    }
  };

  const mcpConfigSnippet = JSON.stringify(
    {
      mcpServers: {
        'vwo-examentrainer': {
          command: 'npx',
          args: ['tsx', 'mcp/server.ts'],
          env: {
            EXAMENTRAINER_EMAIL: user?.email ?? 'jouw@email.nl',
            EXAMENTRAINER_PASSWORD: '<jouw-wachtwoord>',
          },
        },
      },
    },
    null,
    2
  );

  const handleCopyMcpConfig = async () => {
    try {
      await navigator.clipboard.writeText(mcpConfigSnippet);
      setMcpCopied(true);
      window.setTimeout(() => setMcpCopied(false), 2000);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  useEffect(() => {
    const prev = prevPersistedKeysRef.current;
    const changedProviders: AiProviderId[] = [];
    for (const provider of AI_PROVIDER_LIST) {
      if (prev[provider.id] !== settings.keys[provider.id]) {
        changedProviders.push(provider.id);
      }
    }
    prevPersistedKeysRef.current = settings.keys;
    if (changedProviders.length === 0) {
      return;
    }
    setDraftKeys((current) => {
      const next = { ...current };
      for (const id of changedProviders) {
        next[id] = settings.keys[id];
      }
      return next;
    });
  }, [settings.keys]);

  const handleSaveKey = (provider: AiProviderId) => {
    saveApiKey(provider, draftKeys[provider] ?? '');
    setSavedNoticeId(provider);
    window.setTimeout(() => {
      setSavedNoticeId((current) => (current === provider ? null : current));
    }, 2000);
  };

  const handleDeleteKey = (provider: AiProviderId) => {
    deleteApiKey(provider);
    setDraftKeys((prev) => ({ ...prev, [provider]: '' }));
    setVisibleKeys((prev) => ({ ...prev, [provider]: false }));
    setSavedNoticeId(null);
  };

  const toggleVisibility = (provider: AiProviderId) => {
    setVisibleKeys((prev) => ({ ...prev, [provider]: !prev[provider] }));
  };

  return (
    <div className="space-y-4" data-testid="ai-settings-panel">
      {/* Cloud Account Sync Banner */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Cloud className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <div className="min-w-0">
              {user ? (
                <>
                  <p className="font-semibold text-[var(--text-primary)] truncate">
                    Gesynchroniseerd met {user.email ?? 'je account'}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {syncStatus === 'syncing'
                      ? 'API-sleutels worden opgeslagen...'
                      : 'Sleutels worden automatisch bewaard op al je apparaten.'}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-semibold text-[var(--text-primary)]">
                    API-sleutels bewaren in een account
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Log in zodat je sleutels niet steeds opnieuw hoeft in te voeren.
                  </p>
                </>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={openAccountModal}
            className="shrink-0 rounded-lg bg-[var(--accent-primary)] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:opacity-95"
          >
            {user ? 'Beheer' : 'Inloggen'}
          </button>
        </div>
      </div>

      {/* Privacy & Browser-Direct Notice */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--text-primary)]">
        <div className="flex items-start gap-2">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          <div className="min-w-0 space-y-1">
            <p className="font-semibold">
              Sleutels blijven lokaal in je browser
            </p>
            <p className="text-[var(--text-secondary)]">
              Je API-sleutels worden uitsluitend opgeslagen in{' '}
              <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[11px]">
                localStorage
              </code>{' '}
              (<code className="rounded bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[11px]">vwo_ai_settings_v1</code>) en
              verzoeken gaan rechtstreeks vanuit je browser naar de gekozen AI-aanbieder, zonder tussenkomst van{' '}
              <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[11px]">/api/*</code>.
            </p>
          </div>
        </div>
      </div>

      {/* Active Provider Selector */}
      <section aria-label="Actieve AI-provider" className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
          Actieve AI-provider
        </h4>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {AI_PROVIDER_LIST.map((provider) => {
            const isActive = settings.activeProvider === provider.id;
            const requiresKey = provider.requiresApiKey !== false;
            const hasKey = !requiresKey || settings.keys[provider.id].trim().length > 0;
            return (
              <button
                key={provider.id}
                type="button"
                aria-pressed={isActive}
                data-testid={`ai-provider-option-${provider.id}`}
                onClick={() => setActiveProvider(provider.id)}
                className={cn(
                  'flex flex-col items-start gap-1 rounded-xl border px-3 py-2.5 text-left transition',
                  isActive
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white shadow-sm'
                    : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                )}
              >
                <span className="text-xs font-bold leading-tight">
                  {provider.label}
                </span>
                <span
                  className={cn(
                    'text-[10px] font-medium',
                    isActive
                      ? 'text-white/90'
                      : hasKey
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-[var(--text-secondary)]'
                  )}
                >
                  {!requiresKey
                    ? 'Geen sleutel nodig (Gratis)'
                    : hasKey
                      ? 'Sleutel ingesteld'
                      : 'Geen sleutel'}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Per-Provider Configuration Cards */}
      <section aria-label="API-sleutels en modellen" className="space-y-3">
        <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
          API-sleutels &amp; Modelkeuze
        </h4>

        {AI_PROVIDER_LIST.map((provider) => {
          const requiresKey = provider.requiresApiKey !== false;
          const storedKey = settings.keys[provider.id];
          const hasStoredKey = storedKey.trim().length > 0;
          const masked = maskApiKey(storedKey);
          const isVisible = visibleKeys[provider.id];
          const isActive = settings.activeProvider === provider.id;
          const isJustSaved = savedNoticeId === provider.id;

          return (
            <div
              key={provider.id}
              className={cn(
                'rounded-xl border bg-[var(--bg-page)] p-3.5 space-y-3',
                isActive
                  ? 'border-[var(--accent-primary)]'
                  : 'border-[var(--border-color)]'
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <KeyRound className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  <span className="text-sm font-bold text-[var(--text-primary)]">
                    {provider.label}
                  </span>
                </div>

                {!requiresKey ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    {provider.id === 'webllm' && webllmState.status === 'ready'
                      ? 'Geladen & gereed'
                      : provider.id === 'gemma_cloud'
                        ? 'Direct klaar • Gratis'
                        : 'Geen sleutel nodig'}
                  </span>
                ) : hasStoredKey ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                    Ingesteld ({masked})
                  </span>
                ) : (
                  <span className="inline-flex items-center rounded-full border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                    Niet ingesteld
                  </span>
                )}
              </div>

              {!requiresKey && provider.id === 'gemma_cloud' ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {provider.docsHint}
                  </p>
                  <button
                    type="button"
                    data-testid="gemma-cloud-activate-btn"
                    onClick={() => setActiveProvider('gemma_cloud')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] transition"
                  >
                    {isActive
                      ? 'Actief als standaard AI ✓'
                      : 'Gebruik Gemma 4 (Gratis • Cloud)'}
                  </button>
                </div>
              ) : !requiresKey ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {provider.docsHint}
                  </p>
                  {webllmState.status === 'loading' && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-[var(--text-primary)]">
                        <span>Model laden...</span>
                        <span>{Math.round(webllmState.progress * 100)}%</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
                        <div
                          className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                          style={{
                            width: `${Math.max(4, Math.round(webllmState.progress * 100))}%`,
                          }}
                        />
                      </div>
                      <p className="truncate text-[10px] text-[var(--text-secondary)]">
                        {webllmState.text}
                      </p>
                    </div>
                  )}
                  {webllmState.status === 'error' && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">
                      {webllmState.text}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-testid="webllm-preload-btn"
                      disabled={webllmState.status === 'loading'}
                      onClick={() => {
                        setActiveProvider('webllm');
                        void ensureWebLlmEngine(settings.models.webllm).catch(() => {});
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50 transition"
                    >
                      {webllmState.status === 'loading'
                        ? 'Bezig met laden...'
                        : webllmState.status === 'ready'
                          ? 'Model is gereed ✓'
                          : 'Activeer & laad model in browser'}
                    </button>
                    {!isWebGpuSupported() && (
                      <span className="text-[11px] text-amber-700 dark:text-amber-300">
                        WebGPU niet gedetecteerd in deze browser
                      </span>
                    )}
                  </div>
                </div>
              ) : (
              /* API Key Input + Toggle + Save/Delete */
              <div className="space-y-2">
                <label
                  htmlFor={`ai-key-input-${provider.id}`}
                  className="block text-[11px] font-semibold text-[var(--text-secondary)]"
                >
                  API-sleutel
                </label>
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <input
                      id={`ai-key-input-${provider.id}`}
                      data-testid={`ai-key-input-${provider.id}`}
                      type={isVisible ? 'text' : 'password'}
                      value={draftKeys[provider.id] ?? ''}
                      onChange={(e) =>
                        setDraftKeys((prev) => ({
                          ...prev,
                          [provider.id]: e.target.value,
                        }))
                      }
                      placeholder={provider.keyPlaceholder}
                      autoComplete="off"
                      spellCheck={false}
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] py-1.5 pl-3 pr-9 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
                    />
                    <button
                      type="button"
                      data-testid={`ai-key-toggle-visibility-${provider.id}`}
                      onClick={() => toggleVisibility(provider.id)}
                      aria-label={
                        isVisible
                          ? `Verberg API-sleutel voor ${provider.label}`
                          : `Toon API-sleutel voor ${provider.label}`
                      }
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {isVisible ? (
                        <EyeOff className="h-3.5 w-3.5" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    data-testid={`ai-key-save-${provider.id}`}
                    onClick={() => handleSaveKey(provider.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] transition"
                  >
                    {isJustSaved ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        Opgeslagen
                      </>
                    ) : hasStoredKey ? (
                      'Bijwerken'
                    ) : (
                      'Opslaan'
                    )}
                  </button>

                  {hasStoredKey && (
                    <button
                      type="button"
                      data-testid={`ai-key-delete-${provider.id}`}
                      onClick={() => handleDeleteKey(provider.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Verwijderen
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-[var(--text-secondary)]">
                  {provider.docsHint}
                </p>
              </div>
              )}

              {/* Model Select + Live Refresh + Custom Model */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={`ai-model-select-${provider.id}`}
                    className="block text-[11px] font-semibold text-[var(--text-secondary)]"
                  >
                    Model
                  </label>
                  {(provider.id === 'gemini' || provider.id === 'openai') && (
                    <button
                      type="button"
                      onClick={() => void handleRefreshModels(provider.id)}
                      disabled={loadingModelsFor === provider.id}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--accent-primary)] hover:underline disabled:opacity-50"
                    >
                      <RefreshCw
                        className={cn(
                          'h-3 w-3',
                          loadingModelsFor === provider.id && 'animate-spin'
                        )}
                      />
                      Modellen ophalen
                    </button>
                  )}
                </div>
                {(() => {
                  const baseList = liveModels[provider.id] ?? [...provider.availableModels];
                  const currentModel = settings.models[provider.id];
                  const options = baseList.includes(currentModel)
                    ? baseList
                    : [currentModel, ...baseList];
                  return (
                    <select
                      id={`ai-model-select-${provider.id}`}
                      data-testid={`ai-model-select-${provider.id}`}
                      value={currentModel}
                      onChange={(e) => setModel(provider.id, e.target.value)}
                      className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                    >
                      {options.map((modelId) => (
                        <option key={modelId} value={modelId}>
                          {modelId}
                        </option>
                      ))}
                    </select>
                  );
                })()}
                <input
                  type="text"
                  aria-label={`Aangepast model-ID voor ${provider.label}`}
                  value={settings.models[provider.id]}
                  onChange={(e) => setModel(provider.id, e.target.value)}
                  placeholder="Of typ handmatig een model-ID..."
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1 text-[11px] font-mono text-[var(--text-secondary)] focus:text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                {modelsError[provider.id] && (
                  <p className="text-[11px] text-red-600 dark:text-red-400">
                    {modelsError[provider.id]}
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* MCP Server Guide (No API Key Required) */}
      <section
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5 space-y-2.5"
        data-testid="ai-mcp-guide"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-start gap-2">
            <Plug className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
            <div>
              <h3 className="text-xs font-bold text-[var(--text-primary)]">
                Liever zonder API-sleutel? Gebruik MCP
              </h3>
              <p className="text-[11px] text-[var(--text-secondary)]">
                Koppel Claude Desktop, Gemini CLI, Cursor of ChatGPT direct aan
                alle 134 VWO-examens via{' '}
                <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[10px]">
                  npm run mcp:start
                </code>{' '}
                (stdio) of{' '}
                <code className="rounded bg-[var(--bg-surface)] px-1 py-0.5 font-mono text-[10px]">
                  npm run mcp:http
                </code>{' '}
                (Streamable HTTP).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyMcpConfig()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
          >
            {mcpCopied ? (
              <>
                <Check className="h-3 w-3 text-emerald-600" />
                Gekopieerd
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                Kopieer JSON
              </>
            )}
          </button>
        </div>

        <pre className="overflow-x-auto rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] p-2.5 font-mono text-[10px] leading-relaxed text-[var(--text-primary)]">
          {mcpConfigSnippet}
        </pre>
      </section>

      {onBackToChat && (
        <div className="pt-1">
          <button
            type="button"
            onClick={onBackToChat}
            className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
          >
            Terug naar chat
          </button>
        </div>
      )}
    </div>
  );
}

export default AiSettingsPanel;
