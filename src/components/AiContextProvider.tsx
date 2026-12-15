'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useAuth } from '@/components/AuthProvider';
import { AiChatError, sendChatMessage } from '@/lib/aiProviders';
import {
  getAiSettings,
  getChatSession,
  getDefaultAiSettings,
  getDefaultChatSession,
  saveAiSettings,
  saveChatSession,
} from '@/lib/aiStorage';
import { AI_SETTINGS_SYNC_EVENT } from '@/lib/cloudSync';
import {
  ActiveExamContextData,
  AiProviderId,
  AiSettingsState,
  ChatMessage,
  ChatSessionState,
} from '@/types/aiChat';

export interface OpenChatOptions {
  showSettings?: boolean;
}

export interface AiChatContextValue {
  activeContext: ActiveExamContextData | null;
  publishContext: (sourceKey: string, data: ActiveExamContextData | null) => void;
  clearContext: (sourceKey: string) => void;

  settings: AiSettingsState;
  setActiveProvider: (provider: AiProviderId) => void;
  saveApiKey: (provider: AiProviderId, key: string) => void;
  deleteApiKey: (provider: AiProviderId) => void;
  setModel: (provider: AiProviderId, model: string) => void;

  chatSession: ChatSessionState;
  setIncludeContext: (include: boolean) => void;
  isLoading: boolean;
  error: AiChatError | string | null;
  sendMessage: (content: string) => Promise<void>;
  retryLastMessage: () => Promise<void>;
  resetChat: () => void;

  isChatOpen: boolean;
  openChat: (opts?: OpenChatOptions) => void;
  closeChat: () => void;
  toggleChat: () => void;
  showSettings: boolean;
  setShowSettings: (show: boolean) => void;
}

const NOOP = () => {};
const ASYNC_NOOP = async () => {};

const FALLBACK_CONTEXT_VALUE: AiChatContextValue = {
  activeContext: null,
  publishContext: NOOP,
  clearContext: NOOP,
  settings: getDefaultAiSettings(),
  setActiveProvider: NOOP,
  saveApiKey: NOOP,
  deleteApiKey: NOOP,
  setModel: NOOP,
  chatSession: getDefaultChatSession(),
  setIncludeContext: NOOP,
  isLoading: false,
  error: null,
  sendMessage: ASYNC_NOOP,
  retryLastMessage: ASYNC_NOOP,
  resetChat: NOOP,
  isChatOpen: false,
  openChat: NOOP,
  closeChat: NOOP,
  toggleChat: NOOP,
  showSettings: false,
  setShowSettings: NOOP,
};

const AiChatContext = createContext<AiChatContextValue>(FALLBACK_CONTEXT_VALUE);

function createMessageId(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return crypto.randomUUID();
  }
  return `msg-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function AiContextProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const { notifySettingsChanged } = useAuth();
  const [activeContext, setActiveContext] =
    useState<ActiveExamContextData | null>(null);
  const [settings, setSettings] = useState<AiSettingsState>(() =>
    getDefaultAiSettings()
  );
  const [chatSession, setChatSession] = useState<ChatSessionState>(() =>
    getDefaultChatSession()
  );
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<AiChatError | string | null>(null);
  const [isChatOpen, setIsChatOpen] = useState<boolean>(false);
  const [showSettings, setShowSettings] = useState<boolean>(false);

  const activeSourceKeyRef = useRef<string | null>(null);
  const activeContextRef = useRef<ActiveExamContextData | null>(null);
  const lastPublishedContextKeyRef = useRef<string | null>(null);
  const settingsRef = useRef<AiSettingsState>(settings);
  const chatSessionRef = useRef<ChatSessionState>(chatSession);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestGenRef = useRef<number>(0);

  // Hydrate persisted settings and session after mount to keep SSR output deterministic
  useEffect(() => {
    try {
      const loadedSettings = getAiSettings();
      settingsRef.current = loadedSettings;
      setSettings(loadedSettings);
    } catch {
      // Keep safe defaults if storage is inaccessible
    }

    try {
      const loadedSession = getChatSession();
      chatSessionRef.current = loadedSession;
      setChatSession(loadedSession);
    } catch {
      // Keep safe defaults if storage is inaccessible
    }

    const handleCloudSettingsSync = (event: Event) => {
      const detail = (event as CustomEvent<AiSettingsState>).detail;
      const synced = detail ?? getAiSettings();
      settingsRef.current = synced;
      setSettings(synced);
    };

    window.addEventListener(AI_SETTINGS_SYNC_EVENT, handleCloudSettingsSync);
    return () => {
      window.removeEventListener(AI_SETTINGS_SYNC_EVENT, handleCloudSettingsSync);
    };
  }, []);

  // Abort any in-flight request when provider unmounts
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      requestGenRef.current += 1;
    };
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    requestGenRef.current += 1;
    setIsLoading(false);
  }, []);

  const publishContext = useCallback(
    (sourceKey: string, data: ActiveExamContextData | null) => {
      if (data === null) {
        if (activeSourceKeyRef.current !== sourceKey) {
          return;
        }
        activeSourceKeyRef.current = null;
        activeContextRef.current = null;
        setActiveContext(null);
        return;
      }

      const nextContextKey = `${data.kind}:${data.id}`;
      const prevContextKey = lastPublishedContextKeyRef.current;
      const switchedToDifferentContext =
        prevContextKey !== nextContextKey &&
        (prevContextKey !== null || chatSessionRef.current.messages.length > 0);

      if (switchedToDifferentContext) {
        abortInFlight();
        setError(null);
        if (chatSessionRef.current.messages.length > 0) {
          const cleared = saveChatSession({
            messages: [],
            includeContext: chatSessionRef.current.includeContext,
          });
          chatSessionRef.current = cleared;
          setChatSession(cleared);
        }
      }

      lastPublishedContextKeyRef.current = nextContextKey;
      activeSourceKeyRef.current = sourceKey;
      activeContextRef.current = data;
      setActiveContext(data);
    },
    [abortInFlight]
  );

  const clearContext = useCallback((sourceKey: string) => {
    if (activeSourceKeyRef.current !== sourceKey) {
      return;
    }
    activeSourceKeyRef.current = null;
    activeContextRef.current = null;
    setActiveContext(null);
  }, []);

  const setActiveProvider = useCallback(
    (provider: AiProviderId) => {
      abortInFlight();
      setError(null);
      const current = settingsRef.current;
      const next = saveAiSettings({
        ...current,
        activeProvider: provider,
      });
      settingsRef.current = next;
      setSettings(next);
      notifySettingsChanged(next);
    },
    [abortInFlight, notifySettingsChanged]
  );

  const saveApiKey = useCallback(
    (provider: AiProviderId, key: string) => {
      const current = settingsRef.current;
      const next = saveAiSettings({
        ...current,
        keys: {
          ...current.keys,
          [provider]: typeof key === 'string' ? key.trim() : '',
        },
      });
      settingsRef.current = next;
      setSettings(next);
      notifySettingsChanged(next);
      setError((prev) => {
        if (
          prev instanceof AiChatError &&
          prev.provider === provider &&
          (prev.code === 'MISSING_API_KEY' || prev.code === 'AUTH_ERROR')
        ) {
          return null;
        }
        return prev;
      });
    },
    [notifySettingsChanged]
  );

  const deleteApiKey = useCallback(
    (provider: AiProviderId) => {
      const current = settingsRef.current;
      const next = saveAiSettings({
        ...current,
        keys: {
          ...current.keys,
          [provider]: '',
        },
      });
      settingsRef.current = next;
      setSettings(next);
      notifySettingsChanged(next);
    },
    [notifySettingsChanged]
  );

  const setModel = useCallback(
    (provider: AiProviderId, model: string) => {
      if (settingsRef.current.activeProvider === provider) {
        abortInFlight();
      }
      const current = settingsRef.current;
      const next = saveAiSettings({
        ...current,
        models: {
          ...current.models,
          [provider]: typeof model === 'string' ? model.trim() : '',
        },
      });
      settingsRef.current = next;
      setSettings(next);
      notifySettingsChanged(next);
    },
    [abortInFlight, notifySettingsChanged]
  );

  const setIncludeContext = useCallback((include: boolean) => {
    const next = saveChatSession({
      ...chatSessionRef.current,
      includeContext: include,
    });
    chatSessionRef.current = next;
    setChatSession(next);
  }, []);

  const executeChatRequest = useCallback(
    async (sessionSnapshot: ChatSessionState, requestGen: number) => {
      const controller = new AbortController();
      abortControllerRef.current = controller;

      const currentSettings = settingsRef.current;
      const provider = currentSettings.activeProvider;
      const apiKey = currentSettings.keys[provider];
      const model = currentSettings.models[provider];
      const currentContext = activeContextRef.current;
      const includeContext = sessionSnapshot.includeContext;

      try {
        const result = await sendChatMessage({
          provider,
          apiKey,
          model,
          messages: sessionSnapshot.messages,
          activeContext: currentContext,
          includeContext,
          signal: controller.signal,
        });

        if (requestGenRef.current !== requestGen) {
          return;
        }

        const assistantMessage: ChatMessage = {
          id: createMessageId(),
          role: 'assistant',
          content: result.content,
          createdAt: new Date().toISOString(),
          provider: result.provider,
          model: result.model,
          includedContextSummary:
            result.usedContext && currentContext ? currentContext.label : null,
        };

        const latestSession = chatSessionRef.current;
        const saved = saveChatSession({
          ...latestSession,
          messages: [...latestSession.messages, assistantMessage],
        });
        chatSessionRef.current = saved;
        setChatSession(saved);
        setError(null);
      } catch (err) {
        if (requestGenRef.current !== requestGen) {
          return;
        }
        if (err instanceof AiChatError && err.code === 'ABORTED') {
          return;
        }
        if (err instanceof AiChatError) {
          setError(err);
        } else if (err instanceof Error) {
          setError(err.message);
        } else {
          setError('Er is een onbekende fout opgetreden bij het versturen.');
        }
      } finally {
        if (requestGenRef.current === requestGen) {
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
          setIsLoading(false);
        }
      }
    },
    []
  );

  const sendMessage = useCallback(
    async (content: string) => {
      const trimmed = content.trim();
      if (!trimmed) {
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
        abortControllerRef.current = null;
      }
      requestGenRef.current += 1;
      const myGen = requestGenRef.current;

      const userMessage: ChatMessage = {
        id: createMessageId(),
        role: 'user',
        content: trimmed,
        createdAt: new Date().toISOString(),
      };

      const nextSession = saveChatSession({
        ...chatSessionRef.current,
        messages: [...chatSessionRef.current.messages, userMessage],
      });
      chatSessionRef.current = nextSession;
      setChatSession(nextSession);
      setError(null);
      setIsLoading(true);

      await executeChatRequest(nextSession, myGen);
    },
    [executeChatRequest]
  );

  const retryLastMessage = useCallback(async () => {
    const currentSession = chatSessionRef.current;
    if (currentSession.messages.length === 0) {
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    requestGenRef.current += 1;
    const myGen = requestGenRef.current;

    setError(null);
    setIsLoading(true);

    await executeChatRequest(currentSession, myGen);
  }, [executeChatRequest]);

  const resetChat = useCallback(() => {
    abortInFlight();
    setError(null);
    const cleared = saveChatSession({
      messages: [],
      includeContext: chatSessionRef.current.includeContext,
    });
    chatSessionRef.current = cleared;
    setChatSession(cleared);
  }, [abortInFlight]);

  const openChat = useCallback((opts?: OpenChatOptions) => {
    if (opts?.showSettings !== undefined) {
      setShowSettings(opts.showSettings);
    }
    setIsChatOpen(true);
  }, []);

  // Closing the drawer MUST NOT abort an in-flight request
  const closeChat = useCallback(() => {
    setIsChatOpen(false);
  }, []);

  const toggleChat = useCallback(() => {
    setIsChatOpen((prev) => !prev);
  }, []);

  const value = useMemo<AiChatContextValue>(
    () => ({
      activeContext,
      publishContext,
      clearContext,
      settings,
      setActiveProvider,
      saveApiKey,
      deleteApiKey,
      setModel,
      chatSession,
      setIncludeContext,
      isLoading,
      error,
      sendMessage,
      retryLastMessage,
      resetChat,
      isChatOpen,
      openChat,
      closeChat,
      toggleChat,
      showSettings,
      setShowSettings,
    }),
    [
      activeContext,
      publishContext,
      clearContext,
      settings,
      setActiveProvider,
      saveApiKey,
      deleteApiKey,
      setModel,
      chatSession,
      setIncludeContext,
      isLoading,
      error,
      sendMessage,
      retryLastMessage,
      resetChat,
      isChatOpen,
      openChat,
      closeChat,
      toggleChat,
      showSettings,
    ]
  );

  return (
    <AiChatContext.Provider value={value}>{children}</AiChatContext.Provider>
  );
}

export function useAiChatContext(): AiChatContextValue {
  return useContext(AiChatContext);
}

export function usePublishExamContext(
  sourceKey: string,
  data: ActiveExamContextData | null
): void {
  const { publishContext, clearContext } = useAiChatContext();

  useEffect(() => {
    publishContext(sourceKey, data);
  }, [sourceKey, data, publishContext]);

  useEffect(() => {
    return () => {
      clearContext(sourceKey);
    };
  }, [sourceKey, clearContext]);
}
