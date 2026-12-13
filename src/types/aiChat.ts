import { RubricCriterion, Subject } from '@/types/exam';

export type AiProviderId = 'gemini' | 'openai' | 'anthropic';

export interface AiProviderMeta {
  id: AiProviderId;
  label: string;
  shortLabel: string;
  defaultModel: string;
  availableModels: readonly string[];
  keyPlaceholder: string;
  docsHint: string;
}

export type AiProviderKeysMap = Record<AiProviderId, string>;
export type AiProviderModelsMap = Record<AiProviderId, string>;

export interface AiSettingsState {
  activeProvider: AiProviderId;
  keys: AiProviderKeysMap;
  models: AiProviderModelsMap;
}

export type ChatRole = 'user' | 'assistant';

export interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: string;
  provider?: AiProviderId;
  model?: string;
  includedContextSummary?: string | null;
}

export interface ChatSessionState {
  messages: ChatMessage[];
  includeContext: boolean;
}

export type ActiveExamContextKind =
  | 'question'
  | 'practice_set'
  | 'generated_exam'
  | 'mock_exam';

export interface ActiveSourceContextSnapshot {
  title: string;
  content: string;
}

export interface ActiveQuestionSnapshot {
  number: number;
  topic: string;
  maxPoints: number;
  difficultyLevel: number;
  groupTitle: string | null;
  introText: string | null;
  questionText: string;
  options: string[];
  modelAnswer: string;
  rubric: RubricCriterion[];
  sourceContext: ActiveSourceContextSnapshot | null;
}

export interface ActiveExamContextData {
  kind: ActiveExamContextKind;
  id: string;
  label: string;
  subject: Subject;
  topic?: string;
  examTitle?: string;
  year?: number;
  period?: 1 | 2 | 3;
  totalPoints?: number;
  nTerm?: number | null;
  questions: ActiveQuestionSnapshot[];
}

export type AiChatErrorCode =
  | 'MISSING_API_KEY'
  | 'AUTH_ERROR'
  | 'RATE_LIMIT'
  | 'SERVER_ERROR'
  | 'BAD_REQUEST'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'ABORTED';

export interface SendChatMessageInput {
  provider: AiProviderId;
  apiKey: string;
  model?: string;
  messages: readonly ChatMessage[];
  activeContext: ActiveExamContextData | null;
  includeContext: boolean;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export interface SendChatMessageResult {
  provider: AiProviderId;
  model: string;
  content: string;
  usedContext: boolean;
}

export const AI_PROVIDERS: Record<AiProviderId, AiProviderMeta> = {
  gemini: {
    id: 'gemini',
    label: 'Gemini (Google)',
    shortLabel: 'Gemini',
    defaultModel: 'gemini-2.5-flash',
    availableModels: [
      'gemini-2.5-flash',
      'gemini-2.5-pro',
      'gemini-2.0-flash',
    ],
    keyPlaceholder: 'AIza...',
    docsHint: 'Maak een gratis of betaalde sleutel aan via Google AI Studio.',
  },
  openai: {
    id: 'openai',
    label: 'ChatGPT (OpenAI)',
    shortLabel: 'ChatGPT',
    defaultModel: 'gpt-4o-mini',
    availableModels: [
      'gpt-4o-mini',
      'gpt-4o',
      'gpt-4.1-mini',
      'gpt-4.1',
    ],
    keyPlaceholder: 'sk-...',
    docsHint: 'Beheer je API-sleutels op platform.openai.com.',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Claude (Anthropic)',
    shortLabel: 'Claude',
    defaultModel: 'claude-sonnet-4-20250514',
    availableModels: [
      'claude-sonnet-4-20250514',
      'claude-3-7-sonnet-latest',
      'claude-3-5-haiku-latest',
    ],
    keyPlaceholder: 'sk-ant-...',
    docsHint: 'Genereer een API-sleutel in de Anthropic Console.',
  },
};

export const AI_PROVIDER_LIST: readonly AiProviderMeta[] = [
  AI_PROVIDERS.gemini,
  AI_PROVIDERS.openai,
  AI_PROVIDERS.anthropic,
];
