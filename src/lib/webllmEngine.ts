export type WebLlmStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface WebLlmProgressState {
  status: WebLlmStatus;
  modelId: string | null;
  progress: number; // 0..1
  text: string;
}

type ProgressListener = (state: WebLlmProgressState) => void;

interface MinimalMlcEngine {
  chat: {
    completions: {
      create: (params: {
        messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
        temperature?: number;
        max_tokens?: number;
      }) => Promise<{
        choices?: Array<{
          message?: { content?: string | null };
        }>;
      }>;
    };
  };
  unload?: () => Promise<void>;
}

let engineInstance: MinimalMlcEngine | null = null;
let loadedModelId: string | null = null;
let loadingPromise: Promise<MinimalMlcEngine> | null = null;
let currentState: WebLlmProgressState = {
  status: 'idle',
  modelId: null,
  progress: 0,
  text: '',
};

const listeners = new Set<ProgressListener>();

function emitProgress(next: WebLlmProgressState): void {
  currentState = next;
  listeners.forEach((listener) => {
    try {
      listener(next);
    } catch {
      // Ignore listener errors
    }
  });
}

export function getWebLlmState(): WebLlmProgressState {
  return currentState;
}

export function subscribeWebLlmProgress(listener: ProgressListener): () => void {
  listeners.add(listener);
  listener(currentState);
  return () => {
    listeners.delete(listener);
  };
}

export function isWebGpuSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof (navigator as Navigator & { gpu?: unknown }).gpu !== 'undefined'
  );
}

export async function ensureWebLlmEngine(
  modelId: string
): Promise<MinimalMlcEngine> {
  if (typeof window === 'undefined') {
    throw new Error('Browser AI (WebLLM) werkt alleen in de browser.');
  }

  if (!isWebGpuSupported()) {
    const msg =
      'Je browser ondersteunt geen WebGPU (nodig voor lokale Browser AI). Gebruik Chrome 113+, Edge 113+ of Safari 18+ op een laptop/desktop.';
    emitProgress({ status: 'error', modelId, progress: 0, text: msg });
    throw new Error(msg);
  }

  if (engineInstance && loadedModelId === modelId) {
    return engineInstance;
  }

  if (loadingPromise && currentState.modelId === modelId) {
    return loadingPromise;
  }

  // Unload previous model if switching
  if (engineInstance && loadedModelId !== modelId) {
    try {
      await engineInstance.unload?.();
    } catch {
      // Best-effort unload
    }
    engineInstance = null;
    loadedModelId = null;
  }

  emitProgress({
    status: 'loading',
    modelId,
    progress: 0.02,
    text: `Browser AI (${modelId}) voorbereiden...`,
  });

  loadingPromise = (async () => {
    try {
      const webllm = await import('@mlc-ai/web-llm');
      const engine = await webllm.CreateMLCEngine(modelId, {
        initProgressCallback: (report: { progress?: number; text?: string }) => {
          emitProgress({
            status: 'loading',
            modelId,
            progress:
              typeof report.progress === 'number'
                ? Math.min(1, Math.max(0, report.progress))
                : currentState.progress,
            text:
              typeof report.text === 'string' && report.text.trim().length > 0
                ? report.text
                : `Model laden (${modelId})...`,
          });
        },
      });
      engineInstance = engine as unknown as MinimalMlcEngine;
      loadedModelId = modelId;
      emitProgress({
        status: 'ready',
        modelId,
        progress: 1,
        text: `Browser AI gereed (${modelId})`,
      });
      return engineInstance;
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Kon Browser AI (WebLLM) niet laden.';
      emitProgress({
        status: 'error',
        modelId,
        progress: 0,
        text: message,
      });
      throw new Error(message);
    } finally {
      loadingPromise = null;
    }
  })();

  return loadingPromise;
}

export async function runWebLlmChatCompletion(input: {
  model: string;
  systemPrompt: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}): Promise<string> {
  if (input.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const engine = await ensureWebLlmEngine(input.model);

  if (input.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const formattedMessages: Array<{
    role: 'system' | 'user' | 'assistant';
    content: string;
  }> = [
    { role: 'system', content: input.systemPrompt },
    ...input.messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const completion = await engine.chat.completions.create({
    messages: formattedMessages,
    temperature: input.temperature ?? 0.4,
    max_tokens: input.maxTokens ?? 1024,
  });

  const content = completion.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('Browser AI gaf een leeg antwoord terug.');
  }
  return content;
}

export async function unloadWebLlmEngine(): Promise<void> {
  if (engineInstance) {
    try {
      await engineInstance.unload?.();
    } catch {
      // Ignore unload errors
    }
  }
  engineInstance = null;
  loadedModelId = null;
  emitProgress({
    status: 'idle',
    modelId: null,
    progress: 0,
    text: '',
  });
}
