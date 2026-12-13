'use client';

import {
  Activity,
  BookOpen,
  Bot,
  CheckCircle2,
  Clock,
  Eye,
  FileSpreadsheet,
  FlaskConical,
  GraduationCap,
  Layers,
  Loader2,
  Moon,
  RefreshCw,
  Sun,
  UserCircle2,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';

import { AiChatSidebar } from '@/components/AiChatSidebar';
import { useAiChatContext } from '@/components/AiContextProvider';
import { useAuth } from '@/components/AuthProvider';
import { BsmGeneratorView } from '@/components/BsmGeneratorView';
import { ExamGeneratorView } from '@/components/ExamGeneratorView';
import { MockExamView } from '@/components/MockExamView';
import { QuestionBankView } from '@/components/QuestionBankView';
import { AppTheme, useTheme } from '@/components/ThemeProvider';
import { BinasSidebar } from '@/components/sidebars/BinasSidebar';
import { FormulaCardSidebar } from '@/components/sidebars/FormulaCardSidebar';
import { PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import { getCompletedQuestionIds } from '@/lib/progressStorage';
import { IS_STATIC_EXPORT, withBasePath } from '@/lib/staticConfig';
import { cn } from '@/lib/utils';
import { AI_PROVIDERS } from '@/types/aiChat';
import { Exam } from '@/types/exam';

type WorkspaceTab =
  | 'vragenbank'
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
  { id: 'voltooid', label: 'Voltooid', icon: CheckCircle2 },
  { id: 'toetsgenerator', label: 'Toetsgenerator', icon: FileSpreadsheet },
  { id: 'oefenexamens', label: 'Oefenexamens', icon: Clock },
  { id: 'bsm', label: 'BSM Studio', icon: Activity },
];

const THEME_OPTIONS: Array<{
  id: AppTheme;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'light', label: 'Licht', icon: Sun },
  { id: 'dark', label: 'Donker', icon: Moon },
  { id: 'dyslexia', label: 'Dyslexie', icon: Eye },
];

export default function HomePage() {
  const { theme, setTheme } = useTheme();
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const [completedCount, setCompletedCount] = useState<number>(0);
  const [showFormulaSidebar, setShowFormulaSidebar] = useState<boolean>(false);
  const [showBinasSidebar, setShowBinasSidebar] = useState<boolean>(false);

  const refreshCompletedCount = useCallback(() => {
    setCompletedCount(getCompletedQuestionIds().size);
    notifyProgressChanged();
  }, [notifyProgressChanged]);

  const fetchExams = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const endpoint = IS_STATIC_EXPORT
        ? withBasePath('/exams-bundle.json')
        : '/api/exams';
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const data = await response.json();
      setExams(Array.isArray(data.exams) ? data.exams : []);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Kon examengegevens niet laden (${err.message}).`
          : 'Kon examengegevens niet laden.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchExams();
    setCompletedCount(getCompletedQuestionIds().size);

    const handleProgressSync = () => {
      setCompletedCount(getCompletedQuestionIds().size);
    };
    window.addEventListener(PROGRESS_SYNC_EVENT, handleProgressSync);
    return () => {
      window.removeEventListener(PROGRESS_SYNC_EVENT, handleProgressSync);
    };
  }, [fetchExams]);

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-page)] text-[var(--text-primary)]">
      {/* Sticky App Header */}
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
                  8 VWO-vakken &bull; CvTE Toetsgenerator &bull; Oefenexamens &amp; BSM Studio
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
                      aiSettings.keys[aiSettings.activeProvider].trim().length > 0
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

              <div
                role="group"
                aria-label="Thema kiezen"
                className="flex items-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-0.5"
              >
                {THEME_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = theme === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTheme(opt.id)}
                      aria-pressed={active}
                      data-testid={`theme-btn-${opt.id}`}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold transition',
                        active
                          ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                          : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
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
                  onClick={() => setActiveTab(tab.id)}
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
              />
            )}
            {activeTab === 'voltooid' && (
              <QuestionBankView
                exams={exams}
                onlyCompleted={true}
                onProgressUpdated={refreshCompletedCount}
              />
            )}
            {activeTab === 'toetsgenerator' && (
              <ExamGeneratorView exams={exams} />
            )}
            {activeTab === 'oefenexamens' && <MockExamView exams={exams} />}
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
