import {
  AI_PROVIDERS,
  AiProviderId,
  AiSettingsState,
  ChatMessage,
  ChatSessionState,
} from '@/types/aiChat';

export const AI_SETTINGS_STORAGE_KEY = 'vwo_ai_settings_v1';
export const AI_CHAT_SESSION_STORAGE_KEY = 'vwo_ai_chat_session_v1';
export const MAX_CHAT_MESSAGES = 50;

const VALID_PROVIDER_IDS: readonly AiProviderId[] = [
  'gemma_cloud',
  'gemini',
  'openai',
  'anthropic',
  'webllm',
];

function isBrowser(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.localStorage !== 'undefined'
    );
  } catch {
    return false;
  }
}

function safeReadJson<T>(key: string, fallback: T): T {
  if (!isBrowser()) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / private browsing storage errors gracefully
  }
}

function isValidProviderId(value: unknown): value is AiProviderId {
  return (
    typeof value === 'string' &&
    (VALID_PROVIDER_IDS as readonly string[]).includes(value)
  );
}

export function getDefaultAiSettings(): AiSettingsState {
  return {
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
  };
}

const RETIRED_MODEL_MIGRATIONS: Record<string, string> = {
  'gemini-2.5-flash': 'gemini-4-hydrogen',
  'gemini-2.0-flash': 'gemini-4-hydrogen',
  'gemini-1.5-flash': 'gemini-4-hydrogen',
  'gemini-2.5-pro': 'gemini-4-carbon',
  'gemini-1.5-pro': 'gemini-4-carbon',
};

function resolveActiveModel(rawValue: unknown, fallback: string): string {
  if (typeof rawValue !== 'string' || rawValue.trim() === '') {
    return fallback;
  }
  const trimmed = rawValue.trim();
  return RETIRED_MODEL_MIGRATIONS[trimmed] ?? trimmed;
}

export function sanitizeAiSettings(raw: unknown): AiSettingsState {
  const defaults = getDefaultAiSettings();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const record = raw as Record<string, unknown>;
  const activeProvider: AiProviderId = isValidProviderId(record.activeProvider)
    ? record.activeProvider
    : defaults.activeProvider;

  const rawKeys =
    record.keys && typeof record.keys === 'object'
      ? (record.keys as Record<string, unknown>)
      : {};
  const rawModels =
    record.models && typeof record.models === 'object'
      ? (record.models as Record<string, unknown>)
      : {};

  return {
    activeProvider,
    keys: {
      gemma_cloud: '',
      gemini: typeof rawKeys.gemini === 'string' ? rawKeys.gemini.trim() : '',
      openai: typeof rawKeys.openai === 'string' ? rawKeys.openai.trim() : '',
      anthropic:
        typeof rawKeys.anthropic === 'string' ? rawKeys.anthropic.trim() : '',
      webllm: '',
    },
    models: {
      gemma_cloud: resolveActiveModel(
        rawModels.gemma_cloud,
        defaults.models.gemma_cloud
      ),
      gemini: resolveActiveModel(rawModels.gemini, defaults.models.gemini),
      openai: resolveActiveModel(rawModels.openai, defaults.models.openai),
      anthropic: resolveActiveModel(
        rawModels.anthropic,
        defaults.models.anthropic
      ),
      webllm: resolveActiveModel(rawModels.webllm, defaults.models.webllm),
    },
  };
}

export function getAiSettings(): AiSettingsState {
  const raw = safeReadJson<unknown>(AI_SETTINGS_STORAGE_KEY, null);
  return sanitizeAiSettings(raw);
}

export function saveAiSettings(settings: AiSettingsState): AiSettingsState {
  const sanitized = sanitizeAiSettings(settings);
  safeWriteJson(AI_SETTINGS_STORAGE_KEY, sanitized);
  return sanitized;
}

export function setActiveAiProvider(provider: AiProviderId): AiSettingsState {
  const current = getAiSettings();
  return saveAiSettings({
    ...current,
    activeProvider: isValidProviderId(provider)
      ? provider
      : current.activeProvider,
  });
}

export function setProviderApiKey(
  provider: AiProviderId,
  apiKey: string
): AiSettingsState {
  const current = getAiSettings();
  if (!isValidProviderId(provider)) {
    return current;
  }
  return saveAiSettings({
    ...current,
    keys: {
      ...current.keys,
      [provider]: typeof apiKey === 'string' ? apiKey.trim() : '',
    },
  });
}

export function deleteProviderApiKey(provider: AiProviderId): AiSettingsState {
  return setProviderApiKey(provider, '');
}

export function setProviderModel(
  provider: AiProviderId,
  model: string
): AiSettingsState {
  const current = getAiSettings();
  if (!isValidProviderId(provider)) {
    return current;
  }
  const trimmedModel = typeof model === 'string' ? model.trim() : '';
  return saveAiSettings({
    ...current,
    models: {
      ...current.models,
      [provider]: trimmedModel || AI_PROVIDERS[provider].defaultModel,
    },
  });
}

export function maskApiKey(key: string): string {
  const trimmed = typeof key === 'string' ? key.trim() : '';
  if (trimmed.length === 0) {
    return '';
  }
  if (trimmed.length < 8) {
    return '••••';
  }
  if (trimmed.length <= 11) {
    return `${trimmed.slice(0, 2)}••••${trimmed.slice(-2)}`;
  }
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function getDefaultChatSession(): ChatSessionState {
  return {
    messages: [],
    includeContext: true,
  };
}

function sanitizeChatMessage(raw: unknown): ChatMessage | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || obj.id.trim() === '') {
    return null;
  }
  if (obj.role !== 'user' && obj.role !== 'assistant') {
    return null;
  }
  if (typeof obj.content !== 'string') {
    return null;
  }
  if (typeof obj.createdAt !== 'string' || obj.createdAt.trim() === '') {
    return null;
  }

  const sanitized: ChatMessage = {
    id: obj.id,
    role: obj.role,
    content: obj.content,
    createdAt: obj.createdAt,
  };

  if (isValidProviderId(obj.provider)) {
    sanitized.provider = obj.provider;
  }
  if (typeof obj.model === 'string' && obj.model.trim() !== '') {
    sanitized.model = obj.model.trim();
  }
  if (
    typeof obj.includedContextSummary === 'string' ||
    obj.includedContextSummary === null
  ) {
    sanitized.includedContextSummary = obj.includedContextSummary;
  }

  return sanitized;
}

export function sanitizeChatSession(raw: unknown): ChatSessionState {
  const defaults = getDefaultChatSession();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }
  const record = raw as Record<string, unknown>;
  const includeContext =
    typeof record.includeContext === 'boolean'
      ? record.includeContext
      : defaults.includeContext;

  const rawMessages = Array.isArray(record.messages) ? record.messages : [];
  const validMessages: ChatMessage[] = [];
  for (const item of rawMessages) {
    const msg = sanitizeChatMessage(item);
    if (msg) {
      validMessages.push(msg);
    }
  }

  return {
    messages: validMessages.slice(-MAX_CHAT_MESSAGES),
    includeContext,
  };
}

export function getChatSession(): ChatSessionState {
  const raw = safeReadJson<unknown>(AI_CHAT_SESSION_STORAGE_KEY, null);
  return sanitizeChatSession(raw);
}

export function saveChatSession(session: ChatSessionState): ChatSessionState {
  const sanitized = sanitizeChatSession(session);
  safeWriteJson(AI_CHAT_SESSION_STORAGE_KEY, sanitized);
  return sanitized;
}

export function clearChatSession(): ChatSessionState {
  const current = getChatSession();
  const cleared: ChatSessionState = {
    messages: [],
    includeContext: current.includeContext,
  };
  return saveChatSession(cleared);
}
