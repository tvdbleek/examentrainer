import { buildSystemPrompt } from '@/lib/aiContextPrompt';
import {
  AI_PROVIDERS,
  AiChatErrorCode,
  AiProviderId,
  ChatMessage,
  ChatRole,
  SendChatMessageInput,
  SendChatMessageResult,
} from '@/types/aiChat';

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

  if (provider === 'gemini' || provider === 'anthropic') {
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
}): ProviderRequestSpec {
  const { provider, trimmedApiKey, model, systemPrompt, messages } = params;

  switch (provider) {
    case 'gemini':
      return {
        url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': trimmedApiKey,
        },
        payload: {
          systemInstruction: {
            parts: [{ text: systemPrompt }],
          },
          contents: messages.map((msg) => ({
            role: msg.role === 'assistant' ? 'model' : 'user',
            parts: [{ text: msg.content }],
          })),
          generationConfig: {
            temperature: 0.4,
          },
        },
      };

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
            ...messages.map((msg) => ({
              role: msg.role,
              content: msg.content,
            })),
          ],
          temperature: 0.4,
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
          messages: messages.map((msg) => ({
            role: msg.role,
            content: msg.content,
          })),
          temperature: 0.4,
        },
      };
  }
}

function extractGeminiText(data: unknown, providerLabel: string): string {
  if (!isRecord(data)) {
    throw new AiChatError(
      'INVALID_RESPONSE',
      'gemini',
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
      'gemini',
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
      'gemini',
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
      'gemini',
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
    case 'gemini':
      return extractGeminiText(data, providerLabel);
    case 'openai':
      return extractOpenAiText(data, providerLabel);
    case 'anthropic':
      return extractAnthropicText(data, providerLabel);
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

  if (trimmedApiKey === '') {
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

  const { systemPrompt, usedContext } = buildSystemPrompt(
    input.activeContext,
    input.includeContext
  );

  if (input.signal?.aborted) {
    throw new AiChatError(
      'ABORTED',
      input.provider,
      'Het verzoek is geannuleerd.'
    );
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

/**
 * Fetches live available chat models directly from the provider API (Gemini / OpenAI)
 * so users always see the exact models supported by their API key.
 */
export async function fetchAvailableProviderModels(
  provider: AiProviderId,
  apiKey: string,
  fetchImpl: typeof fetch = globalThis.fetch
): Promise<string[]> {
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
      .filter((name) => name.startsWith('gemini-'))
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
