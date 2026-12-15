'use client';

import {
  Activity,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FlaskConical,
  GraduationCap,
  Layers,
  LayoutDashboard,
  Loader2,
  RefreshCw,
  RotateCcw,
  Settings,
  UserCircle2,
} from 'lucide-react';
import React, { useCallback, useEffect, useRef, useState } from 'react';

import { AiChatSidebar } from '@/components/AiChatSidebar';
import { useAiChatContext } from '@/components/AiContextProvider';
import { useAuth } from '@/components/AuthProvider';
import { BsmGeneratorView } from '@/components/BsmGeneratorView';
import { DashboardView } from '@/components/DashboardView';
import { ExamGeneratorView } from '@/components/ExamGeneratorView';
import { FocusPomodoroBar } from '@/components/FocusPomodoroBar';
import { MockExamView } from '@/components/MockExamView';
import {
  QuestionBankView,
  QuestionNavigationRequest,
} from '@/components/QuestionBankView';
import { ReviewQueueView } from '@/components/ReviewQueueView';
import { useTheme } from '@/components/ThemeProvider';
import { BinasSidebar } from '@/components/sidebars/BinasSidebar';
import { FormulaCardSidebar } from '@/components/sidebars/FormulaCardSidebar';
import { PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import {
  getAllProgress,
  getCompletedQuestionIds,
} from '@/lib/progressStorage';
import { getReviewQueueItems } from '@/lib/spacedRepetition';
import { IS_STATIC_EXPORT, withBasePath } from '@/lib/staticConfig';
import { cn } from '@/lib/utils';
import { AI_PROVIDERS } from '@/types/aiChat';
import { EnrichedQuestion, Exam, SUBJECTS, Subject, subjectToSlug } from '@/types/exam';

interface SubjectBundleEntry {
  subject: Subject;
  slug: string;
  examCount: number;
  questionCount: number;
  path: string;
}

type WorkspaceTab =
  | 'vragenbank'
  | 'herhalen'
  | 'dashboard'
  | 'voltooid'
  | 'toetsgenerator'
  | 'oefenexamens'
  | 'bsm';

const TABS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'vragenbank', label: 'Vragenbank', icon: Layers },
  { id: 'herhalen', label: 'Herhalen', icon: RotateCcw },
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'voltooid', label: 'Voltooid', icon: CheckCircle2 },
  { id: 'toetsgenerator', label: 'Toetsgenerator', icon: FileSpreadsheet },
  { id: 'oefenexamens', label: 'Oefenexamens', icon: Clock },
  { id: 'bsm', label: 'BSM Studio', icon: Activity },
];

export default function HomePage() {
  const { openSettings } = useTheme();
  const {
    settings: aiSettings,
    isChatOpen,
    toggleChat,
    closeChat,
  } = useAiChatContext();
  const { user, openAccountModal, notifyProgressChanged } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('vragenbank');
  const [exams, setExams] = useState<Exam[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [backgroundLoadingCount, setBackgroundLoadingCount] = useState<number>(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const loadedSubjectsRef = useRef<Set<string>>(new Set());
  const inFlightSubjectsRef = useRef<Map<string, Promise<void>>>(new Map());
  const manifestRef = useRef<SubjectBundleEntry[]>([]);
  const [completedCount, setCompletedCount] = useState<number>(0);
  const [dueCount, setDueCount] = useState<number>(0);
  const [isFocusMode, setIsFocusMode] = useState<boolean>(false);
  const [navigationRequest, setNavigationRequest] =
    useState<QuestionNavigationRequest | null>(null);
  const navNonceRef = useRef<number>(0);
  const examsRef = useRef<Exam[]>([]);
  examsRef.current = exams;
  const [showFormulaSidebar, setShowFormulaSidebar] = useState<boolean>(false);
  const [showBinasSidebar, setShowBinasSidebar] = useState<boolean>(false);

  const syncLocalProgressMetrics = useCallback((examList?: Exam[]) => {
    const list = examList ?? examsRef.current;
    setCompletedCount(getCompletedQuestionIds().size);
    const due = getReviewQueueItems(list, getAllProgress()).filter(
      (item) => item.isDue
    ).length;
    setDueCount(due);
  }, []);

  const refreshCompletedCount = useCallback(() => {
    syncLocalProgressMetrics();
    notifyProgressChanged();
  }, [syncLocalProgressMetrics, notifyProgressChanged]);

  const handleToggleFocusMode = useCallback(() => {
    setIsFocusMode((prev) => !prev);
  }, []);

  const handleOpenTopic = useCallback((subject: Subject, topic: string) => {
    navNonceRef.current += 1;
    setNavigationRequest({
      subject,
      topic,
      nonce: navNonceRef.current,
    });
    setActiveTab('vragenbank');
  }, []);

  const handleOpenQuestion = useCallback((q: EnrichedQuestion) => {
    navNonceRef.current += 1;
    setNavigationRequest({
      subject: q.subject,
      questionId: q.id,
      nonce: navNonceRef.current,
    });
    setActiveTab('vragenbank');
  }, []);

  const handleOpenReviewQueue = useCallback(() => {
    setNavigationRequest(null);
    setActiveTab('herhalen');
  }, []);

  const handleNavigationHandled = useCallback((nonce: number) => {
    setNavigationRequest((prev) => (prev?.nonce === nonce ? null : prev));
  }, []);

  const mergeLoadedSubjectExams = useCallback(
    (incoming: Exam[]) => {
      if (incoming.length === 0) return;
      setExams((prev) => {
        const byId = new Map<string, Exam>();
        for (const ex of prev) byId.set(ex.id, ex);
        for (const ex of incoming) byId.set(ex.id, ex);
        const merged = Array.from(byId.values()).sort(
          (a, b) =>
            b.year - a.year ||
            a.period - b.period ||
            a.subject.localeCompare(b.subject, 'nl')
        );
        syncLocalProgressMetrics(merged);
        return merged;
      });
    },
    [syncLocalProgressMetrics]
  );

  const loadSubjectBundle = useCallback(
    async (slug: string, bundlePath?: string): Promise<void> => {
      if (loadedSubjectsRef.current.has(slug)) return;
      const existingPromise = inFlightSubjectsRef.current.get(slug);
      if (existingPromise) return existingPromise;

      const url = withBasePath(bundlePath ?? `/exam-bundles/${slug}.json`);
      const promise = (async () => {
        try {
          const res = await fetch(url);
          if (!res.ok) return;
          const payload = (await res.json()) as { exams?: Exam[] };
          const list = Array.isArray(payload.exams) ? payload.exams : [];
          loadedSubjectsRef.current.add(slug);
          mergeLoadedSubjectExams(list);
        } catch {
          // Ignore transient per-subject fetch failures; user can retry
        } finally {
          inFlightSubjectsRef.current.delete(slug);
        }
      })();

      inFlightSubjectsRef.current.set(slug, promise);
      return promise;
    },
    [mergeLoadedSubjectExams]
  );

  const ensureSubjectLoaded = useCallback(
    (subject: Subject | 'ALL') => {
      if (!IS_STATIC_EXPORT) return;
      if (subject === 'ALL') {
        const remaining = manifestRef.current.filter(
          (entry) => !loadedSubjectsRef.current.has(entry.slug)
        );
        for (const entry of remaining) {
          void loadSubjectBundle(entry.slug, entry.path);
        }
        return;
      }
      const slug = subjectToSlug(subject);
      const entry = manifestRef.current.find((m) => m.slug === slug);
      void loadSubjectBundle(slug, entry?.path);
    },
    [loadSubjectBundle]
  );

  const fetchExams = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    loadedSubjectsRef.current.clear();
    inFlightSubjectsRef.current.clear();

    try {
      if (!IS_STATIC_EXPORT) {
        const response = await fetch('/api/exams', { cache: 'no-store' });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = await response.json();
        const loadedExams: Exam[] = Array.isArray(data.exams) ? data.exams : [];
        setExams(loadedExams);
        syncLocalProgressMetrics(loadedExams);
        return;
      }

      // Static GitHub Pages mode: load tiny index.json first, then initial subject immediately,
      // and hydrate remaining subjects progressively in background batches of 3.
      const indexRes = await fetch(withBasePath('/exam-bundles/index.json'), {
        cache: 'no-store',
      });
      if (!indexRes.ok) {
        throw new Error(`HTTP ${indexRes.status}`);
      }
      const indexData = (await indexRes.json()) as {
        subjects?: SubjectBundleEntry[];
      };
      const subjectsList = Array.isArray(indexData.subjects)
        ? indexData.subjects
        : [];
      manifestRef.current = subjectsList;

      if (subjectsList.length === 0) {
        setExams([]);
        return;
      }

      // Load initial subject immediately for instant First Interactive paint
      const initialEntry =
        subjectsList.find((s) => s.slug === 'natuurkunde') ?? subjectsList[0];
      await loadSubjectBundle(initialEntry.slug, initialEntry.path);
      setLoading(false);

      // Hydrate remaining subjects in gentle parallel batches of 3 in background
      const rest = subjectsList.filter((s) => s.slug !== initialEntry.slug);
      setBackgroundLoadingCount(rest.length);
      for (let i = 0; i < rest.length; i += 3) {
        const batch = rest.slice(i, i + 3);
        await Promise.all(
          batch.map((entry) => loadSubjectBundle(entry.slug, entry.path))
        );
        setBackgroundLoadingCount(Math.max(0, rest.length - (i + batch.length)));
      }
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Kon examengegevens niet laden (${err.message}).`
          : 'Kon examengegevens niet laden.'
      );
    } finally {
      setLoading(false);
      setBackgroundLoadingCount(0);
    }
  }, [loadSubjectBundle, syncLocalProgressMetrics]);

  useEffect(() => {
    fetchExams();
  }, [fetchExams]);

  useEffect(() => {
    syncLocalProgressMetrics();

    const handleProgressSync = () => {
      syncLocalProgressMetrics();
    };
    window.addEventListener(PROGRESS_SYNC_EVENT, handleProgressSync);
    return () => {
      window.removeEventListener(PROGRESS_SYNC_EVENT, handleProgressSync);
    };
  }, [syncLocalProgressMetrics]);

  const showFocusPomodoroBar =
    isFocusMode ||
    activeTab === 'vragenbank' ||
    activeTab === 'voltooid' ||
    activeTab === 'herhalen';

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Sticky App Header (hidden in Focus Mode) */}
      {!isFocusMode && (
        <header className="sticky top-0 z-30 border-b border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur">
          <div className="mx-auto max-w-7xl px-3 sm:px-6 py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Brand */}
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent-primary)] text-white shadow-sm">
                  <GraduationCap className="h-6 w-6" />
                </div>
                <div>
                  <h1 className="text-base sm:text-lg font-extrabold tracking-tight text-[var(--text-primary)]">
                    VWO Examenblad Oefenplatform
                  </h1>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {SUBJECTS.length} VWO-vakken &bull; CvTE Toetsgenerator &bull; Oefenexamens &amp; BSM Studio
                    {backgroundLoadingCount > 0 && (
                      <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-primary)]">
                        <Loader2 className="h-2.5 w-2.5 animate-spin" />
                        +{backgroundLoadingCount} vakken laden...
                      </span>
                    )}
                  </p>
                </div>
              </div>

              {/* Reference Tools + AI Chatbot + Theme Switcher */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    closeChat();
                    setShowBinasSidebar(false);
                    setShowFormulaSidebar((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  <BookOpen className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span className="hidden sm:inline">Formulekaart</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    closeChat();
                    setShowFormulaSidebar(false);
                    setShowBinasSidebar((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span className="hidden sm:inline">Binas</span>
                </button>

                <button
                  type="button"
                  data-testid="ai-chat-open-btn"
                  aria-pressed={isChatOpen}
                  onClick={() => {
                    setShowFormulaSidebar(false);
                    setShowBinasSidebar(false);
                    toggleChat();
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                    isChatOpen
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white shadow-sm'
                      : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                  )}
                >
                  <Bot
                    className={cn(
                      'h-3.5 w-3.5',
                      isChatOpen ? 'text-white' : 'text-[var(--accent-primary)]'
                    )}
                  />
                  <span>AI Tutor</span>
                  <span
                    className={cn(
                      'hidden md:inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold',
                      isChatOpen
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        'inline-block h-1.5 w-1.5 rounded-full',
                      AI_PROVIDERS[aiSettings.activeProvider].requiresApiKey ===
                        false ||
                        aiSettings.keys[aiSettings.activeProvider].trim()
                          .length > 0
                          ? 'bg-emerald-500'
                          : 'bg-amber-400'
                      )}
                    />
                    {AI_PROVIDERS[aiSettings.activeProvider].shortLabel}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="account-open-btn"
                  onClick={openAccountModal}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                    user
                      ? 'border-emerald-500/50 bg-emerald-500/10 text-[var(--text-primary)] hover:bg-emerald-500/20'
                      : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                  )}
                >
                  <UserCircle2
                    className={cn(
                      'h-3.5 w-3.5',
                      user ? 'text-emerald-600' : 'text-[var(--accent-primary)]'
                    )}
                  />
                  <span className="hidden sm:inline max-w-[120px] truncate">
                    {user ? (user.email?.split('@')[0] ?? 'Account') : 'Inloggen'}
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="settings-open-btn"
                  aria-label="Instellingen"
                  title="Instellingen & Thema"
                  onClick={openSettings}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)] transition hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                >
                  <Settings className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Navigation Tabs */}
            <nav
              aria-label="Hoofdnavigatie"
              className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-0.5"
            >
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      if (tab.id !== 'vragenbank') {
                        setNavigationRequest(null);
                      }
                      setActiveTab(tab.id);
                    }}
                    data-testid={`nav-tab-${tab.id}`}
                    className={cn(
                      'inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs sm:text-sm font-semibold transition',
                      isActive
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white shadow-sm'
                        : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{tab.label}</span>
                    {tab.id === 'herhalen' && (
                      <span
                        data-testid="nav-tab-herhalen-badge"
                        className={cn(
                          'ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                          isActive
                            ? 'bg-white/20 text-white'
                            : dueCount > 0
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                              : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        )}
                      >
                        {dueCount}
                      </span>
                    )}
                    {tab.id === 'voltooid' && (
                      <span
                        className={cn(
                          'ml-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold',
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                        )}
                      >
                        {completedCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>
        </header>
      )}

      {/* Focus / Pomodoro Bar (always rendered outside hidden header chrome so user can exit Focus Mode) */}
      {showFocusPomodoroBar && (
        <FocusPomodoroBar
          isFocusMode={isFocusMode}
          onToggleFocusMode={handleToggleFocusMode}
        />
      )}

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-3 sm:px-6 py-5">
        {loading && activeTab !== 'bsm' ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] py-16">
            <Loader2 className="h-8 w-8 animate-spin text-[var(--accent-primary)]" />
            <p className="mt-3 text-sm font-medium text-[var(--text-secondary)]">
              VWO-examendatabase laden...
            </p>
          </div>
        ) : loadError && activeTab !== 'bsm' ? (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-6 text-center dark:border-rose-800 dark:bg-rose-950/40">
            <p className="text-sm font-semibold text-rose-800 dark:text-rose-200">
              {loadError}
            </p>
            <button
              type="button"
              onClick={fetchExams}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Opnieuw proberen
            </button>
          </div>
        ) : (
          <>
            {activeTab === 'vragenbank' && (
              <QuestionBankView
                exams={exams}
                onlyCompleted={false}
                onProgressUpdated={refreshCompletedCount}
                isFocusMode={isFocusMode}
                onToggleFocusMode={handleToggleFocusMode}
                navigationRequest={navigationRequest}
                onNavigationHandled={handleNavigationHandled}
                onSubjectChange={ensureSubjectLoaded}
              />
            )}
            {activeTab === 'herhalen' && (
              <ReviewQueueView
                exams={exams}
                onOpenQuestion={handleOpenQuestion}
                onProgressUpdated={refreshCompletedCount}
              />
            )}
            {activeTab === 'dashboard' && (
              <DashboardView
                exams={exams}
                onOpenTopic={handleOpenTopic}
                onOpenReviewQueue={handleOpenReviewQueue}
              />
            )}
            {activeTab === 'voltooid' && (
              <QuestionBankView
                exams={exams}
                onlyCompleted={true}
                onProgressUpdated={refreshCompletedCount}
                isFocusMode={isFocusMode}
                onToggleFocusMode={handleToggleFocusMode}
              />
            )}
            {activeTab === 'toetsgenerator' && (
              <ExamGeneratorView exams={exams} />
            )}
            {activeTab === 'oefenexamens' && (
              <MockExamView
                exams={exams}
                onProgressUpdated={refreshCompletedCount}
              />
            )}
            {activeTab === 'bsm' && (
              <BsmGeneratorView onProgressUpdated={refreshCompletedCount} />
            )}
          </>
        )}
      </main>

      {/* Global Science Reference & AI Chat Sidebars */}
      <FormulaCardSidebar
        isOpen={showFormulaSidebar}
        onClose={() => setShowFormulaSidebar(false)}
      />
      <BinasSidebar
        isOpen={showBinasSidebar}
        onClose={() => setShowBinasSidebar(false)}
      />
      <AiChatSidebar />
    </div>
  );
}
