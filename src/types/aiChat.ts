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

export interface AiImageAttachment {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64Data: string; // raw base64 without data: prefix
}

export interface SendChatMessageInput {
  provider: AiProviderId;
  apiKey: string;
  model?: string;
  messages: readonly ChatMessage[];
  activeContext: ActiveExamContextData | null;
  includeContext: boolean;
  attachments?: readonly AiImageAttachment[];
  systemPromptOverride?: string;
  temperature?: number;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export interface SendChatMessageResult {
  provider: AiProviderId;
  model: string;
  content: string;
  usedContext: boolean;
}

export interface AiGradeRubricItem {
  criterion: string;
  maxPoints: number;
  awardedPoints: number;
  met: boolean;
  feedback: string;
}

export interface AiGradeResult {
  suggestedScore: number;
  maxPoints: number;
  overallFeedback: string;
  rubricBreakdown: AiGradeRubricItem[];
  rawResponse: string;
  provider: AiProviderId;
  model: string;
}

export interface StepwiseHintResult {
  level: 1 | 2 | 3;
  content: string;
  provider: AiProviderId;
  model: string;
}

export const AI_PROVIDERS: Record<AiProviderId, AiProviderMeta> = {
  gemini: {
    id: 'gemini',
    label: 'Gemini (Google)',
    shortLabel: 'Gemini',
    defaultModel: 'gemini-4-hydrogen',
    availableModels: [
      'gemini-4-hydrogen',
      'gemini-4-neon',
      'gemini-4-carbon',
      'gemini-3.8-flash',
      'gemini-3.5-flash-lite',
      'gemini-3.1-pro-preview',
    ],
    keyPlaceholder: 'AIza...',
    docsHint: 'Maak een gratis of betaalde sleutel aan via Google AI Studio.',
  },
  openai: {
    id: 'openai',
    label: 'ChatGPT (OpenAI)',
    shortLabel: 'ChatGPT',
    defaultModel: 'gpt-6-luna',
    availableModels: [
      'gpt-6-luna',
      'gpt-6.1-terra',
      'gpt-6.2-sol',
      'gpt-6.3-astra',
      'gpt-4.1-mini',
      'gpt-4o-mini',
    ],
    keyPlaceholder: 'sk-...',
    docsHint: 'Beheer je API-sleutels op platform.openai.com.',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Claude (Anthropic)',
    shortLabel: 'Claude',
    defaultModel: 'claude-sonnet-5-5',
    availableModels: [
      'claude-sonnet-5-5',
      'claude-haiku-5-5',
      'claude-opus-5-5',
      'claude-sonnet-4-6',
      'claude-haiku-4-5',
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
