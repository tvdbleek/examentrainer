import { buildSystemPrompt } from '@/lib/aiContextPrompt';
import { recordStudyActivityDay } from '@/lib/progressStorage';
import { runWebLlmChatCompletion } from '@/lib/webllmEngine';
import {
  AI_PROVIDERS,
  AiChatErrorCode,
  AiGradeResult,
  AiGradeRubricItem,
  AiImageAttachment,
  AiProviderId,
  ChatMessage,
  ChatRole,
  DEFAULT_GEMMA_CLOUD_PROXY_URL,
  SendChatMessageInput,
  SendChatMessageResult,
  StepwiseHintResult,
} from '@/types/aiChat';
import { EnrichedQuestion, StudyPlan } from '@/types/exam';

export class AiChatError extends Error {
  readonly code: AiChatErrorCode;
  readonly provider: AiProviderId;
  readonly status?: number;

  constructor(
    code: AiChatErrorCode,
    provider: AiProviderId,
    message: string,
    status?: number
  ) {
    super(message);
    this.name = 'AiChatError';
    this.code = code;
    this.provider = provider;
    this.status = status;
    Object.setPrototypeOf(this, AiChatError.prototype);
  }
}

export function normalizeProviderMessages(
  provider: AiProviderId,
  messages: readonly ChatMessage[]
): Array<{ role: ChatRole; content: string }> {
  const cleaned: Array<{ role: ChatRole; content: string }> = [];

  for (const msg of messages) {
    if (!msg || typeof msg.content !== 'string') {
      continue;
    }
    if (msg.role !== 'user' && msg.role !== 'assistant') {
      continue;
    }
    const trimmed = msg.content.trim();
    if (trimmed.length === 0) {
      continue;
    }
    cleaned.push({ role: msg.role, content: trimmed });
  }

  let normalized: Array<{ role: ChatRole; content: string }>;

  if (
    provider === 'gemini' ||
    provider === 'gemma_cloud' ||
    provider === 'anthropic'
  ) {
    let firstUserIndex = 0;
    while (
      firstUserIndex < cleaned.length &&
      cleaned[firstUserIndex].role !== 'user'
    ) {
      firstUserIndex += 1;
    }

    const fromFirstUser = cleaned.slice(firstUserIndex);
    normalized = [];

    for (const msg of fromFirstUser) {
      const previous = normalized[normalized.length - 1];
      if (previous && previous.role === msg.role) {
        previous.content = `${previous.content}\n\n${msg.content}`;
      } else {
        normalized.push({ role: msg.role, content: msg.content });
      }
    }
  } else {
    normalized = cleaned;
  }

  if (!normalized.some((msg) => msg.role === 'user')) {
    throw new AiChatError('BAD_REQUEST', provider, 'Voer eerst een bericht in.');
  }

  return normalized;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isAbortError(err: unknown): boolean {
  if (err instanceof Error && err.name === 'AbortError') {
    return true;
  }
  return isRecord(err) && err.name === 'AbortError';
}

function redactApiKey(text: string, trimmedApiKey: string): string {
  if (!trimmedApiKey) {
    return text;
  }
  let sanitized = text;
  const encodedKey = encodeURIComponent(trimmedApiKey);
  if (encodedKey && encodedKey !== trimmedApiKey) {
    sanitized = sanitized.split(encodedKey).join('[REDACTED]');
  }
  return sanitized.split(trimmedApiKey).join('[REDACTED]');
}

interface ProviderRequestSpec {
  url: string;
  headers: Record<string, string>;
  payload: unknown;
}

function buildProviderRequest(params: {
  provider: AiProviderId;
  trimmedApiKey: string;
  model: string;
  systemPrompt: string;
  messages: Array<{ role: ChatRole; content: string }>;
  attachments?: readonly AiImageAttachment[];
  temperature?: number;
}): ProviderRequestSpec {
  const {
    provider,
    trimmedApiKey,
    model,
    systemPrompt,
    messages,
    attachments = [],
    temperature = 0.4,
  } = params;

  const hasAttachments = attachments.length > 0;
  let lastUserIdx = -1;
  if (hasAttachments) {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        lastUserIdx = i;
        break;
      }
    }
  }

  switch (provider) {
    case 'gemma_cloud': {
      const proxyBase = (
        process.env.NEXT_PUBLIC_GEMMA_PROXY_URL?.trim() ||
        DEFAULT_GEMMA_CLOUD_PROXY_URL
      ).replace(/\/+$/, '');
      const firstUserIdx = messages.findIndex((msg) => msg.role === 'user');
      const contents = messages.map((msg, idx) => {
        const text =
          idx === firstUserIdx && systemPrompt
            ? `${systemPrompt}\n\n${msg.content}`
            : msg.content;
        return {
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts:
            hasAttachments && idx === lastUserIdx
              ? [
                  { text },
                  ...attachments.map((a) => ({
                    inlineData: {
                      mimeType: a.mimeType,
                      data: a.base64Data,
                    },
                  })),
                ]
              : [{ text }],
        };
      });

      return {
        url: `${proxyBase}/chat`,
        headers: {
          'Content-Type': 'application/json',
        },
        payload: {
          model,
          contents,
          generationConfig: {
            temperature,
          },
        },
      };
    }

    case 'gemini': {
      const isGemmaModel = model.toLowerCase().startsWith('gemma-');
      const firstUserIdx = messages.findIndex((msg) => msg.role === 'user');
      const contents = messages.map((msg, idx) => {
        const text =
          isGemmaModel && idx === firstUserIdx && systemPrompt
            ? `${systemPrompt}\n\n${msg.content}`
            : msg.content;
        return {
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts:
            hasAttachments && idx === lastUserIdx
              ? [
                  { text },
                  ...attachments.map((a) => ({
                    inlineData: {
                      mimeType: a.mimeType,
                      data: a.base64Data,
                    },
                  })),
                ]
              : [{ text }],
        };
      });

      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': trimmedApiKey,
        },
        payload: {
          ...(isGemmaModel
            ? {}
            : {
                systemInstruction: {
                  parts: [{ text: systemPrompt }],
                },
              }),
          contents,
          generationConfig: {
            temperature,
          },
        },
      };
    }

    case 'openai':
      return {
        url: 'https://api.openai.com/v1/chat/completions',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${trimmedApiKey}`,
        },
        payload: {
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            ...messages.map((msg, idx) => ({
              role: msg.role,
              content:
                hasAttachments && idx === lastUserIdx
                  ? [
                      { type: 'text', text: msg.content },
                      ...attachments.map((a) => ({
                        type: 'image_url',
                        image_url: {
                          url: `data:${a.mimeType};base64,${a.base64Data}`,
                        },
                      })),
                    ]
                  : msg.content,
            })),
          ],
          temperature,
        },
      };

    case 'anthropic':
      return {
        url: 'https://api.anthropic.com/v1/messages',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': trimmedApiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        payload: {
          model,
          max_tokens: 2048,
          system: systemPrompt,
          messages: messages.map((msg, idx) => ({
            role: msg.role,
            content:
              hasAttachments && idx === lastUserIdx
                ? [
                    { type: 'text', text: msg.content },
                    ...attachments.map((a) => ({
                      type: 'image',
                      source: {
                        type: 'base64',
                        media_type: a.mimeType,
                        data: a.base64Data,
                      },
                    })),
                  ]
                : msg.content,
          })),
          temperature,
        },
      };
    case 'webllm':
      throw new AiChatError(
        'BAD_REQUEST',
        'webllm',
        'Browser AI gebruikt de lokale WebLLM-engine en geen HTTP-request.'
      );
  }
}

function extractGeminiText(
  data: unknown,
  providerLabel: string,
  errorProvider: AiProviderId = 'gemini'
): string {
  if (!isRecord(data)) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      errorProvider,
      `Onverwacht of leeg antwoord ontvangen van ${providerLabel}.`
    );
  }

  if (
    isRecord(data.promptFeedback) &&
    typeof data.promptFeedback.blockReason === 'string' &&
    data.promptFeedback.blockReason.trim() !== ''
  ) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      errorProvider,
      `Onverwacht of leeg antwoord ontvangen van ${providerLabel}.`
    );
  }

  const candidates = data.candidates;
  const firstCandidate = Array.isArray(candidates) ? candidates[0] : undefined;
  const content = isRecord(firstCandidate) ? firstCandidate.content : undefined;
  const parts = isRecord(content) ? content.parts : undefined;

  if (!Array.isArray(parts)) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      errorProvider,
      `Onverwacht of leeg antwoord ontvangen van ${providerLabel}.`
    );
  }

  const text = parts
    .filter(
      (part): part is { text: string } =>
        isRecord(part) && typeof part.text === 'string'
    )
    .map((part) => part.text)
    .join('')
    .trim();

  if (!text) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      errorProvider,
      `Onverwacht of leeg antwoord ontvangen van ${providerLabel}.`
    );
  }

  return text;
}

function extractOpenAiText(data: unknown, providerLabel: string): string {
  if (!isRecord(data)) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      'openai',
      `Onverwacht of leeg antwoord ontvangen van ${providerLabel}.`
    );
  }

  const choices = data.choices;
  const firstChoice = Array.isArray(choices) ? choices[0] : undefined;
  const message = isRecord(firstChoice) ? firstChoice.message : undefined;
  const rawContent = isRecord(message) ? message.content : undefined;

  let text = '';
  if (typeof rawContent === 'string') {
    text = rawContent.trim();
  } else if (Array.isArray(rawContent)) {
    text = rawContent
      .map((part) => {
        if (typeof part === 'string') {
          return part;
        }
        if (isRecord(part) && typeof part.text === 'string') {
          if (
            part.type === undefined ||
            part.type === 'text' ||
            part.type === 'output_text'
          ) {
            return part.text;
          }
        }
        return '';
      })
      .join('')
      .trim();
  }

  if (!text) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      'openai',
      `Onverwacht of leeg antwoord ontvangen van ${providerLabel}.`
    );
  }

  return text;
}

function extractAnthropicText(data: unknown, providerLabel: string): string {
  if (!isRecord(data) || !Array.isArray(data.content)) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      'anthropic',
      `Onverwacht of leeg antwoord ontvangen van ${providerLabel}.`
    );
  }

  const text = data.content
    .filter(
      (block): block is { type: 'text'; text: string } =>
        isRecord(block) &&
        block.type === 'text' &&
        typeof block.text === 'string'
    )
    .map((block) => block.text)
    .join('')
    .trim();

  if (!text) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      'anthropic',
      `Onverwacht of leeg antwoord ontvangen van ${providerLabel}.`
    );
  }

  return text;
}

function parseProviderResponse(
  provider: AiProviderId,
  data: unknown,
  providerLabel: string
): string {
  switch (provider) {
    case 'gemma_cloud':
      return extractGeminiText(data, providerLabel, 'gemma_cloud');
    case 'gemini':
      return extractGeminiText(data, providerLabel, 'gemini');
    case 'openai':
      return extractOpenAiText(data, providerLabel);
    case 'anthropic':
      return extractAnthropicText(data, providerLabel);
    case 'webllm':
      throw new AiChatError(
        'BAD_REQUEST',
        'webllm',
        'Browser AI gebruikt de lokale WebLLM-engine.'
      );
  }
}

async function buildHttpError(params: {
  response: Response;
  provider: AiProviderId;
  providerLabel: string;
  trimmedApiKey: string;
  signal?: AbortSignal;
}): Promise<AiChatError> {
  const { response, provider, providerLabel, trimmedApiKey, signal } = params;
  const status = response.status;

  if (status === 401 || status === 403) {
    return new AiChatError(
      'AUTH_ERROR',
      provider,
      `API-sleutel voor ${providerLabel} is ongeldig of geweigerd (HTTP ${status}). Controleer je sleutel.`,
      status
    );
  }

  if (status === 429) {
    return new AiChatError(
      'RATE_LIMIT',
      provider,
      `Gebruikslimiet bereikt bij ${providerLabel} (HTTP 429). Probeer het over een moment opnieuw.`,
      status
    );
  }

  if (status >= 500 && status <= 599) {
    return new AiChatError(
      'SERVER_ERROR',
      provider,
      `De server van ${providerLabel} gaf een fout (HTTP ${status}). Probeer het later opnieuw.`,
      status
    );
  }

  const fallbackMessage = `Aanvraag geweigerd door ${providerLabel} (HTTP ${status}).`;
  let errorDetail = '';

  try {
    const errorPayload: unknown = await response.json();
    if (isRecord(errorPayload)) {
      if (
        isRecord(errorPayload.error) &&
        typeof errorPayload.error.message === 'string'
      ) {
        errorDetail = errorPayload.error.message.trim();
      } else if (typeof errorPayload.message === 'string') {
        errorDetail = errorPayload.message.trim();
      }
    }
  } catch (err) {
    if (isAbortError(err) || signal?.aborted) {
      return new AiChatError(
        'ABORTED',
        provider,
        'Het verzoek is geannuleerd.'
      );
    }
  }

  const safeMessage = errorDetail
    ? redactApiKey(errorDetail, trimmedApiKey).trim()
    : '';

  return new AiChatError(
    'BAD_REQUEST',
    provider,
    safeMessage || fallbackMessage,
    status
  );
}

export async function sendChatMessage(
  input: SendChatMessageInput
): Promise<SendChatMessageResult> {
  const meta = AI_PROVIDERS[input.provider];
  const trimmedApiKey =
    typeof input.apiKey === 'string' ? input.apiKey.trim() : '';

  const requiresApiKey = meta.requiresApiKey !== false;

  if (requiresApiKey && trimmedApiKey === '') {
    throw new AiChatError(
      'MISSING_API_KEY',
      input.provider,
      `Geen API-sleutel ingesteld voor ${meta.label}. Voeg eerst een sleutel toe in de instellingen.`
    );
  }

  const trimmedModel =
    typeof input.model === 'string' ? input.model.trim() : '';
  const model = trimmedModel.length > 0 ? trimmedModel : meta.defaultModel;

  const normalizedMessages = normalizeProviderMessages(
    input.provider,
    input.messages
  );

  const builtPrompt = buildSystemPrompt(
    input.activeContext,
    input.includeContext
  );
  const hasOverride =
    typeof input.systemPromptOverride === 'string' &&
    input.systemPromptOverride.trim().length > 0;
  const systemPrompt = hasOverride
    ? input.systemPromptOverride!.trim()
    : builtPrompt.systemPrompt;
  const usedContext = hasOverride ? false : builtPrompt.usedContext;

  const attachments = Array.isArray(input.attachments)
    ? input.attachments.filter(
        (a) => a && typeof a.base64Data === 'string' && a.base64Data.trim().length > 0
      )
    : [];

  const temperature =
    typeof input.temperature === 'number' && Number.isFinite(input.temperature)
      ? input.temperature
      : 0.4;

  if (input.signal?.aborted) {
    throw new AiChatError(
      'ABORTED',
      input.provider,
      'Het verzoek is geannuleerd.'
    );
  }

  // Browser-local WebLLM (WebGPU) — zero API key required
  if (input.provider === 'webllm') {
    if (attachments.length > 0) {
      throw new AiChatError(
        'BAD_REQUEST',
        'webllm',
        'Browser AI (WebLLM) ondersteunt alleen tekst (geen foto-upload). Typ je uitwerking of kies Gemini, ChatGPT of Claude voor foto-nakijkhulp.'
      );
    }
    try {
      const content = await runWebLlmChatCompletion({
        model,
        systemPrompt,
        messages: normalizedMessages,
        temperature,
        signal: input.signal,
      });
      return {
        provider: 'webllm',
        model,
        content,
        usedContext,
      };
    } catch (err) {
      if (isAbortError(err) || input.signal?.aborted) {
        throw new AiChatError(
          'ABORTED',
          'webllm',
          'Het verzoek is geannuleerd.'
        );
      }
      throw new AiChatError(
        'NETWORK_ERROR',
        'webllm',
        err instanceof Error
          ? err.message
          : 'Kon geen antwoord genereren met Browser AI (WebLLM).'
      );
    }
  }

  const fetchFn = input.fetchImpl ?? globalThis.fetch;
  if (typeof fetchFn !== 'function') {
    throw new AiChatError(
      'NETWORK_ERROR',
      input.provider,
      `Netwerkfout bij het verbinden met ${meta.label}. Controleer je internetverbinding.`
    );
  }

  const { url, headers, payload } = buildProviderRequest({
    provider: input.provider,
    trimmedApiKey,
    model,
    systemPrompt,
    messages: normalizedMessages,
    attachments,
    temperature,
  });

  let response: Response;
  try {
    response = await fetchFn(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      ...(input.signal !== undefined ? { signal: input.signal } : {}),
    });
  } catch (err) {
    if (isAbortError(err) || input.signal?.aborted) {
      throw new AiChatError(
        'ABORTED',
        input.provider,
        'Het verzoek is geannuleerd.'
      );
    }
    throw new AiChatError(
      'NETWORK_ERROR',
      input.provider,
      `Netwerkfout bij het verbinden met ${meta.label}. Controleer je internetverbinding.`
    );
  }

  if (!response.ok) {
    throw await buildHttpError({
      response,
      provider: input.provider,
      providerLabel: meta.label,
      trimmedApiKey,
      signal: input.signal,
    });
  }

  let responseData: unknown;
  try {
    responseData = await response.json();
  } catch (err) {
    if (isAbortError(err) || input.signal?.aborted) {
      throw new AiChatError(
        'ABORTED',
        input.provider,
        'Het verzoek is geannuleerd.'
      );
    }
    throw new AiChatError(
      'INVALID_RESPONSE',
      input.provider,
      `Onverwacht of leeg antwoord ontvangen van ${meta.label}.`
    );
  }

  const content = parseProviderResponse(
    input.provider,
    responseData,
    meta.label
  );

  return {
    provider: input.provider,
    model,
    content,
    usedContext,
  };
}

function assertQuestionNotCopyrightRestricted(
  question: EnrichedQuestion,
  provider: AiProviderId
): void {
  if (question.copyright_restricted || question.context?.copyright_restricted) {
    throw new AiChatError(
      'BAD_REQUEST',
      provider,
      'Deze opgave is auteursrechtelijk beschermd en mag niet naar een AI-provider worden gestuurd.'
    );
  }
}

function clampScore(score: number, maxPoints: number): number {
  if (!Number.isFinite(score)) return 0;
  const clamped = Math.min(maxPoints, Math.max(0, score));
  return Math.round(clamped * 10) / 10;
}

function isGradingJsonObject(obj: Record<string, unknown>): boolean {
  return (
    'suggestedScore' in obj ||
    'rubricBreakdown' in obj ||
    'overallFeedback' in obj
  );
}

function scanBalancedJsonCandidates(text: string): string[] {
  const results: string[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];

    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      if (depth > 0) {
        inString = true;
      }
      continue;
    }

    if (ch === '{') {
      if (depth === 0) {
        start = i;
      }
      depth += 1;
    } else if (ch === '}') {
      if (depth > 0) {
        depth -= 1;
        if (depth === 0 && start !== -1) {
          results.push(text.slice(start, i + 1));
          start = -1;
        }
      }
    }
  }

  return results;
}

function extractJsonCandidate(rawText: string): unknown | null {
  const trimmed = rawText.trim();
  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidates: string[] = [];
  if (fenceMatch?.[1]) {
    candidates.push(fenceMatch[1].trim());
  }
  candidates.push(trimmed);
  for (const balanced of scanBalancedJsonCandidates(trimmed)) {
    candidates.push(balanced);
  }

  let firstRecord: Record<string, unknown> | null = null;
  for (const candidate of candidates) {
    try {
      const parsed: unknown = JSON.parse(candidate);
      if (isRecord(parsed)) {
        if (isGradingJsonObject(parsed)) {
          return parsed;
        }
        if (!firstRecord) {
          firstRecord = parsed;
        }
      }
    } catch {
      // Try next candidate
    }
  }
  return firstRecord;
}

function parseGradeResponse(
  rawText: string,
  question: EnrichedQuestion
): {
  suggestedScore: number;
  overallFeedback: string;
  rubricBreakdown: AiGradeRubricItem[];
} {
  const parsed = extractJsonCandidate(rawText);

  if (isRecord(parsed)) {
    const rawItems = Array.isArray(parsed.rubricBreakdown)
      ? parsed.rubricBreakdown
      : [];

    const rubricBreakdown: AiGradeRubricItem[] = rawItems
      .filter((item): item is Record<string, unknown> => isRecord(item))
      .map((item, idx) => {
        const fallbackCriterion = question.rubric[idx];
        const maxPoints =
          typeof item.maxPoints === 'number' && Number.isFinite(item.maxPoints)
            ? Math.max(0, item.maxPoints)
            : (fallbackCriterion?.points ?? 1);
        const rawAwarded =
          typeof item.awardedPoints === 'number' &&
          Number.isFinite(item.awardedPoints)
            ? item.awardedPoints
            : item.met === true
              ? maxPoints
              : 0;
        const awardedPoints = clampScore(rawAwarded, maxPoints);
        const met =
          typeof item.met === 'boolean'
            ? item.met
            : awardedPoints >= maxPoints && maxPoints > 0;
        return {
          criterion:
            typeof item.criterion === 'string' && item.criterion.trim()
              ? item.criterion.trim()
              : (fallbackCriterion?.criterion ?? `Criterium ${idx + 1}`),
          maxPoints,
          awardedPoints,
          met,
          feedback:
            typeof item.feedback === 'string' ? item.feedback.trim() : '',
        };
      });

    if (rubricBreakdown.length === 0 && question.rubric.length > 0) {
      for (const crit of question.rubric) {
        rubricBreakdown.push({
          criterion: crit.criterion,
          maxPoints: crit.points,
          awardedPoints: 0,
          met: false,
          feedback: '',
        });
      }
    }

    const breakdownSum = rubricBreakdown.reduce(
      (sum, item) => sum + item.awardedPoints,
      0
    );
    const rawSuggested =
      typeof parsed.suggestedScore === 'number' &&
      Number.isFinite(parsed.suggestedScore)
        ? parsed.suggestedScore
        : breakdownSum;

    const suggestedScore = clampScore(rawSuggested, question.max_points);
    const overallFeedback =
      typeof parsed.overallFeedback === 'string' &&
      parsed.overallFeedback.trim().length > 0
        ? parsed.overallFeedback.trim()
        : rawText.trim();

    return {
      suggestedScore,
      overallFeedback,
      rubricBreakdown,
    };
  }

  // Prose fallback parser
  const ratioMatch = /(\d+(?:[.,]\d+)?)\s*(?:\/|van de|uit)\s*(\d+(?:[.,]\d+)?)/i.exec(
    rawText
  );
  const scoreMatch = /(?:score|punten)\s*[:=]\s*(\d+(?:[.,]\d+)?)/i.exec(
    rawText
  );
  let parsedNumericScore = 0;
  if (ratioMatch?.[1]) {
    parsedNumericScore = Number(ratioMatch[1].replace(',', '.'));
  } else if (scoreMatch?.[1]) {
    parsedNumericScore = Number(scoreMatch[1].replace(',', '.'));
  }

  const suggestedScore = clampScore(parsedNumericScore, question.max_points);
  const rubricBreakdown: AiGradeRubricItem[] = question.rubric.map((crit) => ({
    criterion: crit.criterion,
    maxPoints: crit.points,
    awardedPoints: 0,
    met: false,
    feedback: 'Zie algemene toelichting hierboven.',
  }));

  return {
    suggestedScore,
    overallFeedback: rawText.trim(),
    rubricBreakdown,
  };
}

export interface GradeStudentAnswerInput {
  provider: AiProviderId;
  apiKey: string;
  model?: string;
  question: EnrichedQuestion;
  studentAnswerText: string;
  imageAttachment?: AiImageAttachment | null;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export async function gradeStudentAnswer(
  input: GradeStudentAnswerInput
): Promise<AiGradeResult> {
  assertQuestionNotCopyrightRestricted(input.question, input.provider);

  const trimmedAnswer = (input.studentAnswerText ?? '').trim();
  const attachment =
    input.imageAttachment && input.imageAttachment.base64Data.trim().length > 0
      ? input.imageAttachment
      : null;

  if (!trimmedAnswer && !attachment) {
    throw new AiChatError(
      'BAD_REQUEST',
      input.provider,
      'Vul eerst je antwoord in of voeg een foto van je uitwerking toe.'
    );
  }

  const q = input.question;
  const rubricLines =
    q.rubric.length > 0
      ? q.rubric
          .map(
            (r, idx) =>
              `${idx + 1}. [${r.points} pt] ${r.criterion}${r.notes ? ` (${r.notes})` : ''}`
          )
          .join('\n')
      : `Geen losse deelcriteria; totaal ${q.max_points} pt.`;

  const sourceBlock =
    q.context && !q.context.copyright_restricted
      ? `\nBrontekst (${q.context.title}):\n${q.context.content.slice(0, 4000)}`
      : '';

  const systemPrompt = [
    'Je bent een strenge maar eerlijke VWO-corrector die leerlingantwoorden nakijkt volgens het officiële CvTE-correctievoorschrift.',
    `Vak: ${q.subject} | Onderwerp: ${q.topic} | Maximaal te behalen punten: ${q.max_points}`,
    q.intro_text ? `Inleiding:\n${q.intro_text}` : '',
    sourceBlock,
    `Vraagstelling:\n${q.question_text}`,
    q.model_answer ? `Modelantwoord:\n${q.model_answer}` : '',
    `CvTE-scorebolletjes (rubric):\n${rubricLines}`,
    'Beoordeel het antwoord van de leerling punt voor punt langs de CvTE-scorebolletjes.',
    'Antwoord UITSLUITEND met geldig JSON (zonder extra tekst buiten het JSON-object) met exact deze structuur:',
    '{"suggestedScore": number, "overallFeedback": "string in helder Nederlands", "rubricBreakdown": [{"criterion": "string", "maxPoints": number, "awardedPoints": number, "met": boolean, "feedback": "string"}]}',
  ]
    .filter(Boolean)
    .join('\n\n');

  const userContent = trimmedAnswer
    ? attachment
      ? `Hier is mijn uitwerking (zie ook de bijgevoegde foto):\n\n${trimmedAnswer}`
      : `Hier is mijn uitwerking:\n\n${trimmedAnswer}`
    : 'Beoordeel mijn handgeschreven uitwerking op de bijgevoegde foto langs de CvTE-scorebolletjes.';

  const res = await sendChatMessage({
    provider: input.provider,
    apiKey: input.apiKey,
    model: input.model,
    messages: [
      {
        id: `grade-${Date.now()}`,
        role: 'user',
        content: userContent,
        createdAt: new Date().toISOString(),
      },
    ],
    activeContext: null,
    includeContext: false,
    attachments: attachment ? [attachment] : undefined,
    systemPromptOverride: systemPrompt,
    temperature: 0.2,
    signal: input.signal,
    fetchImpl: input.fetchImpl,
  });

  const parsed = parseGradeResponse(res.content, q);
  recordStudyActivityDay();

  return {
    suggestedScore: parsed.suggestedScore,
    maxPoints: q.max_points,
    overallFeedback: parsed.overallFeedback,
    rubricBreakdown: parsed.rubricBreakdown,
    rawResponse: res.content,
    provider: res.provider,
    model: res.model,
  };
}

export interface RequestStepwiseHintInput {
  provider: AiProviderId;
  apiKey: string;
  model?: string;
  question: EnrichedQuestion;
  hintLevel: 1 | 2 | 3;
  previousHints?: readonly string[];
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

const HINT_LEVEL_INSTRUCTIONS: Record<1 | 2 | 3, string> = {
  1: 'Geef HINT 1: alleen de allereerste denkstap, begripsverheldering of relevante Binas-tabel / formulekaart-regel. Geef GEEN tussenberekeningen of uitkomsten.',
  2: 'Geef HINT 2: de volgende tussenstap of hoe je de gegevens uit de opgave en eerdere denkstap met elkaar combineert. Geef GEEN eindantwoord.',
  3: 'Geef HINT 3: een concrete oplossingsrichting op hoofdlijnen waarmee de leerling de opgave zelf kan afmaken. Geef NOOIT het volledige modelantwoord, het volledige correctievoorschrift of het numerieke eindgetal.',
};

export async function requestStepwiseHint(
  input: RequestStepwiseHintInput
): Promise<StepwiseHintResult> {
  assertQuestionNotCopyrightRestricted(input.question, input.provider);

  const q = input.question;
  const previousHints = (input.previousHints ?? [])
    .map((h) => h.trim())
    .filter((h) => h.length > 0);

  const sourceBlock =
    q.context && !q.context.copyright_restricted
      ? `Brontekst (${q.context.title}):\n${q.context.content.slice(0, 4000)}`
      : '';

  const systemPrompt = [
    'Je bent een VWO-docent die stapsgewijze hints geeft in helder Nederlands met KaTeX ($...$ / \\ce{...}).',
    'KRITIEKE REGEL: Geef NOOIT het volledige modelantwoord, het volledige correctievoorschrift of het definitieve eindantwoord/eindgetal prijs.',
    HINT_LEVEL_INSTRUCTIONS[input.hintLevel],
    `Vak: ${q.subject} | Onderwerp: ${q.topic} | ${q.max_points} pt`,
    q.intro_text ? `Inleiding:\n${q.intro_text}` : '',
    sourceBlock,
    `Vraagstelling:\n${q.question_text}`,
    q.model_answer
      ? `(Alleen ter oriëntatie voor jou om niet te verklappen — NOOIT letterlijk noemen: ${q.model_answer})`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');

  const prevBlock =
    previousHints.length > 0
      ? `Eerder gegeven hints:\n${previousHints.map((h, i) => `- Hint ${i + 1}: ${h}`).join('\n')}\n\n`
      : '';

  const res = await sendChatMessage({
    provider: input.provider,
    apiKey: input.apiKey,
    model: input.model,
    messages: [
      {
        id: `hint-${input.hintLevel}-${Date.now()}`,
        role: 'user',
        content: `${prevBlock}Geef nu hint ${input.hintLevel} voor deze opgave zonder het antwoord te verklappen.`,
        createdAt: new Date().toISOString(),
      },
    ],
    activeContext: null,
    includeContext: false,
    systemPromptOverride: systemPrompt,
    temperature: 0.3,
    signal: input.signal,
    fetchImpl: input.fetchImpl,
  });

  return {
    level: input.hintLevel,
    content: res.content,
    provider: res.provider,
    model: res.model,
  };
}

export interface GenerateAiStudyPlanInput {
  provider: AiProviderId;
  apiKey: string;
  model?: string;
  plan: StudyPlan;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

export async function generateAiStudyPlan(
  input: GenerateAiStudyPlanInput
): Promise<StudyPlan> {
  const { plan } = input;
  const blockSummary = plan.blocks
    .map(
      (b) =>
        `- ${b.dayLabel}: ${b.subject} — ${b.topic} (${b.durationMinutes} min, focus: ${b.focusReason})`
    )
    .join('\n');

  const systemPrompt = [
    'Je bent een VWO-studiecoach. Geef een beknopt, concreet en motiverend Nederlands studieadvies (max 4 korte aandachtspunten) op basis van het weekschema.',
    'Geef praktische examenvoorbereidingstips (bijv. hoe je foutenboek-opgaven aanpakt en wanneer je Binas/formulekaart gebruikt).',
  ].join('\n');

  const res = await sendChatMessage({
    provider: input.provider,
    apiKey: input.apiKey,
    model: input.model,
    messages: [
      {
        id: `studyplan-${Date.now()}`,
        role: 'user',
        content: `Vakken: ${plan.config.subjects.join(', ')} (${plan.config.weeklyHours} uur/week).\nWeekplanning:\n${blockSummary}`,
        createdAt: new Date().toISOString(),
      },
    ],
    activeContext: null,
    includeContext: false,
    systemPromptOverride: systemPrompt,
    temperature: 0.4,
    signal: input.signal,
    fetchImpl: input.fetchImpl,
  });

  return {
    ...plan,
    aiSummary: res.content,
  };
}

/**
 * Fetches live available chat models directly from the provider API (Gemini / OpenAI)
 * so users always see the exact models supported by their API key.
 */
export async function fetchAvailableProviderModels(
  provider: AiProviderId,
  apiKey: string,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<string[]> {
  if (provider === 'webllm') {
    return [...AI_PROVIDERS.webllm.availableModels];
  }
  if (provider === 'gemma_cloud') {
    return [...AI_PROVIDERS.gemma_cloud.availableModels];
  }

  const trimmedKey = apiKey.trim();
  if (!trimmedKey) {
    throw new Error('Vul eerst een API-sleutel in om modellen op te halen.');
  }

  if (provider === 'gemini') {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(trimmedKey)}`,
      { method: 'GET' }
    );
    if (!res.ok) {
      throw new Error(`Kon Gemini-modellen niet ophalen (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as {
      models?: Array<{
        name?: string;
        supportedGenerationMethods?: string[];
      }>;
    };
    const models = (data.models ?? [])
      .filter(
        (m) =>
          typeof m.name === 'string' &&
          Array.isArray(m.supportedGenerationMethods) &&
          m.supportedGenerationMethods.includes('generateContent')
      )
      .map((m) => (m.name ?? '').replace(/^models\//, ''))
      .filter(
        (name) => name.startsWith('gemini-') || name.startsWith('gemma-')
      )
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

    return Array.from(new Set(models));
  }

  if (provider === 'openai') {
    const res = await fetchImpl('https://api.openai.com/v1/models', {
      method: 'GET',
      headers: { Authorization: `Bearer ${trimmedKey}` },
    });
    if (!res.ok) {
      throw new Error(`Kon OpenAI-modellen niet ophalen (HTTP ${res.status}).`);
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const models = (data.data ?? [])
      .map((m) => m.id ?? '')
      .filter((id) => /^(gpt-|o[1-9])/.test(id))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
    return Array.from(new Set(models));
  }

  return [...AI_PROVIDERS.anthropic.availableModels];
}
