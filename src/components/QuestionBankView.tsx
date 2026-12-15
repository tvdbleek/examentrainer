'use client';

import {
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  FileText,
  Filter,
  Flag,
  FlaskConical,
  Layers,
  PenTool,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  StickyNote,
  Tag,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAiChatContext, usePublishExamContext } from '@/components/AiContextProvider';
import { useAuth } from '@/components/AuthProvider';
import {
  BETA_SUBJECTS,
  CalculatorScratchpadOverlay,
} from '@/components/CalculatorScratchpadOverlay';
import { MathMarkdown } from '@/components/MathMarkdown';
import { QuestionDetailView } from '@/components/QuestionDetailView';
import { WorksheetCanvas } from '@/components/WorksheetCanvas';
import { BinasSidebar } from '@/components/sidebars/BinasSidebar';
import { FormulaCardSidebar } from '@/components/sidebars/FormulaCardSidebar';
import { buildPracticeSetContextSnapshot } from '@/lib/aiContextPrompt';
import { ANNOTATIONS_SYNC_EVENT, PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import {
  getAllProgress,
  getBookmarkedQuestionIds,
  getCompletedQuestionIds,
  saveQuestionProgress,
  toggleQuestionBookmark,
  toggleQuestionCompleted,
} from '@/lib/progressStorage';
import {
  ACTION_QUICK_TAGS,
  QuestionSortOrder,
  filterQuestions,
  formatTopicOptionLabel,
  getTagCounts,
  getTopicStatsForSubject,
} from '@/lib/questionBank';
import {
  isQuestionInErrorBook,
  reconcileSpacedRepetitionForProgress,
} from '@/lib/spacedRepetition';
import { cn } from '@/lib/utils';
import {
  EnrichedQuestion,
  Exam,
  QuestionProgress,
  SUBJECTS,
  SUBJECT_TOPICS,
  Subject,
} from '@/types/exam';

const FORMULA_SUBJECTS: readonly Subject[] = ['Wiskunde B', 'Wiskunde D'];
const BINAS_SUBJECTS: readonly Subject[] = ['Natuurkunde', 'Scheikunde', 'Biologie'];
const PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

function buildPaginationItems(
  currentPage: number,
  totalPages: number
): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const items: Array<number | 'ellipsis'> = [1];
  const windowStart = Math.max(2, Math.min(currentPage - 1, totalPages - 4));
  const windowEnd = Math.min(totalPages - 1, Math.max(currentPage + 1, 5));

  if (windowStart > 2) {
    items.push('ellipsis');
  }
  for (let p = windowStart; p <= windowEnd; p += 1) {
    items.push(p);
  }
  if (windowEnd < totalPages - 1) {
    items.push('ellipsis');
  }
  items.push(totalPages);
  return items;
}

export interface QuestionNavigationRequest {
  subject?: Subject;
  topic?: string;
  questionId?: string;
  nonce: number;
}

export interface QuestionBankViewProps {
  exams: Exam[];
  onlyCompleted?: boolean;
  onProgressUpdated?: () => void;
  isFocusMode?: boolean;
  onToggleFocusMode?: () => void;
  navigationRequest?: QuestionNavigationRequest | null;
  onNavigationHandled?: (nonce: number) => void;
  onSubjectChange?: (subject: Subject | 'ALL') => void;
}

function difficultyBadgeStyle(category: EnrichedQuestion['difficulty_category']): string {
  switch (category) {
    case 'makkelijk':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'gemiddeld':
      return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'moeilijk':
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
  }
}

export function QuestionBankView({
  exams,
  onlyCompleted = false,
  onProgressUpdated,
  isFocusMode = false,
  onToggleFocusMode,
  navigationRequest = null,
  onNavigationHandled,
  onSubjectChange,
}: QuestionBankViewProps) {
  const [selectedSubject, setSelectedSubject] = useState<Subject | 'ALL'>('ALL');
  const [selectedTopic, setSelectedTopic] = useState<string>('ALL');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [onlyWithNotes, setOnlyWithNotes] = useState<boolean>(false);
  const [onlyBookmarks, setOnlyBookmarks] = useState<boolean>(false);
  const [minDifficulty, setMinDifficulty] = useState<number>(1);
  const [maxDifficulty, setMaxDifficulty] = useState<number>(10);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<QuestionSortOrder>('year_desc');
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [bookmarkedIds, setBookmarkedIds] = useState<Set<string>>(new Set());
  const [progressByQuestion, setProgressByQuestion] = useState<Record<string, QuestionProgress>>({});
  const [notesByQuestion, setNotesByQuestion] = useState<Record<string, string>>({});
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);
  const [topicPracticeMode, setTopicPracticeMode] = useState<boolean>(false);
  const [practiceSortOrder, setPracticeSortOrder] = useState<'year_desc' | 'year_asc'>('year_desc');
  const [openAnswers, setOpenAnswers] = useState<Record<string, boolean>>({});
  const [openCanvases, setOpenCanvases] = useState<Record<string, boolean>>({});
  const [selectedMcOptions, setSelectedMcOptions] = useState<Record<string, string>>({});
  const [rubricChecksByQuestion, setRubricChecksByQuestion] = useState<Record<string, boolean[]>>({});
  const [selfScoresByQuestion, setSelfScoresByQuestion] = useState<Record<string, number | null>>({});
  const [showFormulaSidebar, setShowFormulaSidebar] = useState(false);
  const [showBinasSidebar, setShowBinasSidebar] = useState(false);
  const [showCalcOverlay, setShowCalcOverlay] = useState(false);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(25);
  const listTopRef = useRef<HTMLDivElement | null>(null);
  const lastHandledNavNonceRef = useRef<number | null>(null);
  const { isChatOpen, closeChat } = useAiChatContext();
  const { notifyProgressChanged, notifyAnnotationsChanged } = useAuth();

  const refreshLocalState = useCallback(() => {
    setCompletedIds(getCompletedQuestionIds());
    setBookmarkedIds(getBookmarkedQuestionIds());
    const allProgress = getAllProgress();
    setProgressByQuestion(allProgress);
    const initialScores: Record<string, number | null> = {};
    const initialNotes: Record<string, string> = {};
    for (const [qId, entry] of Object.entries(allProgress)) {
      initialScores[qId] = entry.self_score ?? null;
      if (entry.notes && entry.notes.trim().length > 0) {
        initialNotes[qId] = entry.notes.trim();
      }
    }
    setSelfScoresByQuestion(initialScores);
    setNotesByQuestion(initialNotes);
  }, []);

  useEffect(() => {
    onSubjectChange?.(selectedSubject);
  }, [selectedSubject, onSubjectChange]);

  useEffect(() => {
    refreshLocalState();
  }, [onlyCompleted, activeQuestionId, refreshLocalState]);

  useEffect(() => {
    window.addEventListener(PROGRESS_SYNC_EVENT, refreshLocalState);
    window.addEventListener(ANNOTATIONS_SYNC_EVENT, refreshLocalState);
    return () => {
      window.removeEventListener(PROGRESS_SYNC_EVENT, refreshLocalState);
      window.removeEventListener(ANNOTATIONS_SYNC_EVENT, refreshLocalState);
    };
  }, [refreshLocalState]);

  useEffect(() => {
    if (!navigationRequest) return;
    if (lastHandledNavNonceRef.current === navigationRequest.nonce) return;
    lastHandledNavNonceRef.current = navigationRequest.nonce;

    setSelectedTag('ALL');
    setOnlyWithNotes(false);
    setOnlyBookmarks(false);
    setMinDifficulty(1);
    setMaxDifficulty(10);
    setSearchQuery('');
    setTopicPracticeMode(false);
    setSelectedSubject(navigationRequest.subject ?? 'ALL');
    setSelectedTopic(navigationRequest.topic ?? 'ALL');
    setActiveQuestionId(navigationRequest.questionId ?? null);
    onNavigationHandled?.(navigationRequest.nonce);
  }, [navigationRequest, onNavigationHandled]);

  const handleSelectSubject = (nextSubject: Subject | 'ALL') => {
    setSelectedSubject(nextSubject);
    setSelectedTopic('ALL');
    setTopicPracticeMode(false);
  };

  useEffect(() => {
    if (selectedSubject === 'ALL' || selectedTopic === 'ALL') {
      setTopicPracticeMode(false);
    }
  }, [selectedSubject, selectedTopic]);

  const availableTopics = useMemo(() => {
    if (selectedSubject === 'ALL') {
      return [];
    }
    return SUBJECT_TOPICS[selectedSubject];
  }, [selectedSubject]);

  const topicStats = useMemo(() => {
    if (selectedSubject === 'ALL') {
      return new Map();
    }
    return getTopicStatsForSubject(exams, selectedSubject);
  }, [exams, selectedSubject]);

  const filteredQuestions = useMemo(() => {
    const base = filterQuestions(exams, {
      subject: selectedSubject,
      topic: selectedTopic,
      tag: selectedTag,
      minDifficulty: Math.min(minDifficulty, maxDifficulty),
      maxDifficulty: Math.max(minDifficulty, maxDifficulty),
      searchQuery,
      sortBy,
      onlyCompleted,
      completedIds,
    });
    if (!onlyWithNotes && !onlyBookmarks) return base;
    return base.filter((q) => {
      if (onlyWithNotes && !notesByQuestion[q.id]) return false;
      if (onlyBookmarks && !bookmarkedIds.has(q.id)) return false;
      return true;
    });
  }, [
    exams,
    selectedSubject,
    selectedTopic,
    selectedTag,
    onlyWithNotes,
    onlyBookmarks,
    notesByQuestion,
    bookmarkedIds,
    minDifficulty,
    maxDifficulty,
    searchQuery,
    sortBy,
    onlyCompleted,
    completedIds,
  ]);

  useEffect(() => {
    setCurrentPage(1);
  }, [
    selectedSubject,
    selectedTopic,
    selectedTag,
    onlyWithNotes,
    onlyBookmarks,
    minDifficulty,
    maxDifficulty,
    searchQuery,
    sortBy,
    onlyCompleted,
    pageSize,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredQuestions.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pageStartIndex = (safePage - 1) * pageSize;
  const paginatedQuestions = useMemo(
    () => filteredQuestions.slice(pageStartIndex, pageStartIndex + pageSize),
    [filteredQuestions, pageStartIndex, pageSize]
  );

  const handlePageChange = useCallback(
    (nextPage: number) => {
      const clamped = Math.max(1, Math.min(totalPages, nextPage));
      setCurrentPage(clamped);
      if (listTopRef.current && typeof listTopRef.current.scrollIntoView === 'function') {
        listTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    },
    [totalPages]
  );

  const tagCounts = useMemo(() => {
    return getTagCounts(exams, {
      subject: selectedSubject,
      topic: selectedTopic,
      minDifficulty: Math.min(minDifficulty, maxDifficulty),
      maxDifficulty: Math.max(minDifficulty, maxDifficulty),
      searchQuery,
      onlyCompleted,
      completedIds,
    });
  }, [
    exams,
    selectedSubject,
    selectedTopic,
    minDifficulty,
    maxDifficulty,
    searchQuery,
    onlyCompleted,
    completedIds,
  ]);

  const practiceQuestions = useMemo(() => {
    const items = [...filteredQuestions];
    items.sort((a, b) =>
      practiceSortOrder === 'year_asc'
        ? a.year - b.year || a.period - b.period || a.question_number - b.question_number
        : b.year - a.year || a.period - b.period || a.question_number - b.question_number
    );
    return items;
  }, [filteredQuestions, practiceSortOrder]);

  const practiceContextSnapshot = useMemo(() => {
    if (
      !topicPracticeMode ||
      selectedSubject === 'ALL' ||
      selectedTopic === 'ALL' ||
      practiceQuestions.length === 0
    ) {
      return null;
    }
    return buildPracticeSetContextSnapshot({
      id: `topic-practice-${selectedSubject}-${selectedTopic}`,
      label: `${selectedSubject} • ${selectedTopic} (${practiceQuestions.length} vragen)`,
      subject: selectedSubject,
      topic: selectedTopic,
      questions: practiceQuestions,
    });
  }, [topicPracticeMode, selectedSubject, selectedTopic, practiceQuestions]);

  usePublishExamContext('topic-practice', practiceContextSnapshot);

  useEffect(() => {
    if (isChatOpen) {
      setShowFormulaSidebar(false);
      setShowBinasSidebar(false);
    }
  }, [isChatOpen]);

  const activeIndex = useMemo(() => {
    if (!activeQuestionId) return -1;
    return filteredQuestions.findIndex((q) => q.id === activeQuestionId);
  }, [activeQuestionId, filteredQuestions]);

  const activeQuestion =
    activeIndex >= 0 ? filteredQuestions[activeIndex] : null;

  const handleToggleComplete = (
    e: React.MouseEvent,
    questionId: string,
    selfScore?: number | null,
    maxPoints?: number
  ) => {
    e.stopPropagation();
    toggleQuestionCompleted(questionId, undefined, selfScore, maxPoints);
    setCompletedIds(getCompletedQuestionIds());
    setProgressByQuestion(getAllProgress());
    notifyProgressChanged();
    onProgressUpdated?.();
  };

  const handleToggleBookmarkCard = (
    e: React.MouseEvent,
    questionId: string
  ) => {
    e.stopPropagation();
    toggleQuestionBookmark(questionId);
    setBookmarkedIds(getBookmarkedQuestionIds());
    notifyAnnotationsChanged();
  };

  const handleTogglePracticeCriterion = (q: EnrichedQuestion, idx: number) => {
    const current = rubricChecksByQuestion[q.id] ?? q.rubric.map(() => false);
    const next = [...current];
    next[idx] = !next[idx];
    setRubricChecksByQuestion((prev) => ({ ...prev, [q.id]: next }));

    const newScore = q.rubric.reduce(
      (sum, crit, i) => sum + (next[i] ? crit.points : 0),
      0
    );
    setSelfScoresByQuestion((prev) => ({ ...prev, [q.id]: newScore }));

    const allProgress = getAllProgress();
    const existing = allProgress[q.id];
    const nextCompleted = existing?.completed ?? completedIds.has(q.id);
    const nextDifficult = Boolean(existing?.difficult);
    const nextSr = reconcileSpacedRepetitionForProgress(
      existing?.spaced_repetition,
      newScore,
      q.max_points,
      nextDifficult,
      nextCompleted
    );

    saveQuestionProgress({
      question_id: q.id,
      completed: nextCompleted,
      self_score: newScore,
      completed_at: existing?.completed_at ?? null,
      notes: existing?.notes ?? null,
      canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
      difficult: nextDifficult,
      spaced_repetition: nextSr,
    });
    setProgressByQuestion(getAllProgress());
    notifyProgressChanged();
    onProgressUpdated?.();
  };

  const resetFilters = () => {
    setSelectedSubject('ALL');
    setSelectedTopic('ALL');
    setSelectedTag('ALL');
    setOnlyWithNotes(false);
    setOnlyBookmarks(false);
    setMinDifficulty(1);
    setMaxDifficulty(10);
    setSearchQuery('');
    setSortBy('year_desc');
    setTopicPracticeMode(false);
  };

  const enterTopicPracticeMode = () => {
    setPracticeSortOrder(sortBy === 'year_asc' ? 'year_asc' : 'year_desc');
    setOpenAnswers({});
    setOpenCanvases({});
    setTopicPracticeMode(true);
  };

  if (topicPracticeMode && selectedSubject !== 'ALL' && selectedTopic !== 'ALL') {
    const showFormulaButton = FORMULA_SUBJECTS.includes(selectedSubject);
    const showBinasButton = BINAS_SUBJECTS.includes(selectedSubject);
    const practiceYears = practiceQuestions.map((q) => q.year);
    const minYr = practiceYears.length > 0 ? Math.min(...practiceYears) : null;
    const maxYr = practiceYears.length > 0 ? Math.max(...practiceYears) : null;
    const yearSpanLabel =
      minYr !== null && maxYr !== null
        ? minYr === maxYr
          ? `${minYr}`
          : `${minYr}–${maxYr}`
        : '';

    return (
      <div className="space-y-4" data-testid="topic-practice-session">
        {/* Top Toolbar */}
        <div className="sticky top-[5.5rem] z-20 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)]/95 backdrop-blur px-4 py-3 shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setTopicPracticeMode(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              <ChevronLeft className="h-4 w-4" />
              Terug naar overzicht
            </button>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                {selectedSubject} &bull; {selectedTopic}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Alle {practiceQuestions.length} vragen
                {yearSpanLabel ? ` (${yearSpanLabel})` : ''} &bull;{' '}
                {practiceSortOrder === 'year_desc'
                  ? 'Nieuwste jaar eerst'
                  : 'Oudste jaar eerst'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="topic-practice-sort-toggle"
              onClick={() =>
                setPracticeSortOrder((prev) =>
                  prev === 'year_desc' ? 'year_asc' : 'year_desc'
                )
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              {practiceSortOrder === 'year_desc'
                ? 'Sortering: Nieuwste jaar eerst'
                : 'Sortering: Oudste jaar eerst'}
            </button>

            {showFormulaButton && (
              <button
                type="button"
                onClick={() => {
                  closeChat();
                  setShowBinasSidebar(false);
                  setShowFormulaSidebar((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)] hover:opacity-90"
              >
                <BookOpen className="h-4 w-4" />
                Formulekaart
              </button>
            )}

            {showBinasButton && (
              <button
                type="button"
                onClick={() => {
                  closeChat();
                  setShowFormulaSidebar(false);
                  setShowBinasSidebar((prev) => !prev);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)] hover:opacity-90"
              >
                <FlaskConical className="h-4 w-4" />
                Binas
              </button>
            )}

            <button
              type="button"
              data-testid="calc-scratchpad-toggle-btn"
              aria-pressed={showCalcOverlay}
              onClick={() => setShowCalcOverlay((prev) => !prev)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
                showCalcOverlay
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                  : BETA_SUBJECTS.includes(selectedSubject)
                    ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)] hover:opacity-90'
                    : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              )}
            >
              <Calculator className="h-4 w-4" />
              <span>Rekenmachine &amp; Klad</span>
            </button>
          </div>
        </div>

        {/* Continuous All-Questions List */}
        <div className="space-y-4">
          {practiceQuestions.map((q, index) => {
            const isDone = completedIds.has(q.id);
            const answerVisible = openAnswers[q.id] ?? false;
            const canvasOpen = openCanvases[q.id] ?? false;
            const checkedCriteria =
              rubricChecksByQuestion[q.id] ?? q.rubric.map(() => false);
            const rubricAwardedTotal = q.rubric.reduce(
              (sum, crit, i) => sum + (checkedCriteria[i] ? crit.points : 0),
              0
            );
            const hasChecked = checkedCriteria.some(Boolean);
            const storedScore = selfScoresByQuestion[q.id] ?? null;
            const currentSelfScore = storedScore ?? rubricAwardedTotal;
            const scoreToSave =
              storedScore !== null ? storedScore : hasChecked ? rubricAwardedTotal : null;
            const selectedOption = selectedMcOptions[q.id] ?? null;

            return (
              <article
                key={q.id}
                data-testid={`topic-practice-item-${q.id}`}
                data-year={q.year}
                className={cn(
                  'rounded-xl border bg-[var(--bg-surface)] p-4 sm:p-6 shadow-sm space-y-4',
                  isDone
                    ? 'border-emerald-400/70 dark:border-emerald-700/70'
                    : 'border-[var(--border-color)]'
                )}
              >
                {/* Question Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-bold text-white">
                      #{index + 1} &bull; {q.year} tv{q.period}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {q.exam_title} &bull; Vraag {q.question_number}
                    </span>
                    <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      {q.max_points}p
                    </span>
                    <span
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-xs font-semibold',
                        difficultyBadgeStyle(q.difficulty_category)
                      )}
                    >
                      Niveau {q.difficulty_level}/10
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleToggleComplete(e, q.id, scoreToSave, q.max_points)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
                      isDone
                        ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700'
                        : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                    )}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {isDone ? '✓ Voltooid' : 'Markeer voltooid'}
                  </button>
                </div>

                {/* Expandable Context Pane */}
                {q.context && (
                  <details className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                    <summary className="cursor-pointer inline-flex items-center gap-1.5 text-xs font-bold text-[var(--accent-primary)]">
                      <FileText className="h-3.5 w-3.5" />
                      Brontekst: {q.context.title}
                    </summary>
                    <div className="mt-3 max-h-80 overflow-y-auto space-y-3 border-t border-[var(--border-color)] pt-3">
                      {q.context.paragraphs && q.context.paragraphs.length > 0 ? (
                        q.context.paragraphs.map((para, pIdx) => (
                          <div
                            key={`${q.context!.id}-p-${para.number}-${pIdx}`}
                            className="grid grid-cols-[2.75rem_1fr] gap-2.5 items-start"
                          >
                            <div className="select-none pt-0.5 text-right font-mono text-xs text-[var(--text-secondary)]">
                              <span className="inline-block rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-semibold">
                                [{para.number}]
                              </span>
                            </div>
                            <div className="text-sm leading-relaxed text-[var(--text-primary)]">
                              <MathMarkdown content={para.text} />
                            </div>
                          </div>
                        ))
                      ) : (
                        <div className="text-sm leading-relaxed text-[var(--text-primary)]">
                          <MathMarkdown content={q.context.content} />
                        </div>
                      )}
                      {q.context.images.length > 0 && (
                        <div className="space-y-2 pt-2 border-t border-[var(--border-color)]">
                          {q.context.images.map((src) => (
                            <img
                              key={src}
                              src={src}
                              alt={`Bijlage bij ${q.context!.title}`}
                              className="max-w-full rounded border border-[var(--border-color)] bg-white"
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </details>
                )}

                {q.group_title && (
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    {q.group_title}
                  </h3>
                )}

                {q.intro_text && (
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3 text-sm text-[var(--text-primary)]">
                    <MathMarkdown content={q.intro_text} />
                  </div>
                )}

                {q.images.length > 0 && (
                  <div className="grid grid-cols-1 gap-2">
                    {q.images.map((src, imgIdx) => (
                      <figure
                        key={src}
                        className="overflow-hidden rounded-lg border border-[var(--border-color)] bg-white p-2"
                      >
                        <img
                          src={src}
                          alt={`Figuur ${imgIdx + 1} bij vraag ${q.question_number}`}
                          className="mx-auto max-h-80 w-auto object-contain"
                        />
                      </figure>
                    ))}
                  </div>
                )}

                <div className="text-sm sm:text-base text-[var(--text-primary)]">
                  <MathMarkdown content={q.question_text} />
                </div>

                {q.is_multiple_choice && q.options.length > 0 && (
                  <div className="space-y-2">
                    {q.options.map((option, optIdx) => {
                      const isSelected = selectedOption === option;
                      return (
                        <button
                          key={`${optIdx}-${option}`}
                          type="button"
                          onClick={() =>
                            setSelectedMcOptions((prev) => ({
                              ...prev,
                              [q.id]: option,
                            }))
                          }
                          className={cn(
                            'flex w-full items-start gap-3 rounded-lg border px-3.5 py-2 text-left text-sm transition',
                            isSelected
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)] ring-1 ring-[var(--accent-primary)]'
                              : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                          )}
                        >
                          <MathMarkdown content={option} inline />
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Lazy On-Demand WorksheetCanvas */}
                {q.worksheet_image && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      data-testid={`toggle-canvas-${q.id}`}
                      onClick={() =>
                        setOpenCanvases((prev) => ({
                          ...prev,
                          [q.id]: !canvasOpen,
                        }))
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      <PenTool className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                      {canvasOpen
                        ? 'Sluit tekenveld (uitwerkbijlage)'
                        : 'Open tekenveld (uitwerkbijlage)'}
                    </button>
                    {canvasOpen && (
                      <WorksheetCanvas
                        questionId={q.id}
                        worksheetImage={q.worksheet_image}
                        title={`Uitwerkbijlage vraag ${q.question_number} (${q.year})`}
                      />
                    )}
                  </div>
                )}

                {/* Self-scoring rubric & model answer */}
                <div className="border-t border-[var(--border-color)] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-[var(--text-secondary)]">
                      Zelfscore: <strong className="text-[var(--text-primary)]">{currentSelfScore}</strong> / {q.max_points} pt
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenAnswers((prev) => ({
                          ...prev,
                          [q.id]: !answerVisible,
                        }))
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                    >
                      {answerVisible ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Verberg uitwerking
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Toon uitwerking
                        </>
                      )}
                    </button>
                  </div>

                  {answerVisible && (
                    <div className="mt-3 space-y-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5">
                      <div>
                        <div className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                          Modelantwoord
                        </div>
                        <div className="text-sm">
                          <MathMarkdown content={q.model_answer} />
                        </div>
                      </div>
                      <div className="divide-y divide-[var(--border-color)] rounded border border-[var(--border-color)] bg-[var(--bg-surface)]">
                        {q.rubric.map((crit, cIdx) => {
                          const checked = checkedCriteria[cIdx] ?? false;
                          return (
                            <label
                              key={cIdx}
                              className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-xs sm:text-sm"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => handleTogglePracticeCriterion(q, cIdx)}
                                className="mt-1 h-4 w-4 accent-[var(--accent-primary)]"
                              />
                              <span className="flex-1">
                                <MathMarkdown content={crit.criterion} inline />
                              </span>
                              <span
                                className={cn(
                                  'shrink-0 rounded px-2 py-0.5 text-xs font-bold',
                                  checked
                                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                    : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]'
                                )}
                              >
                                {checked && <Check className="mr-0.5 inline h-3 w-3" />}
                                {crit.points}p
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <FormulaCardSidebar
          isOpen={showFormulaSidebar}
          onClose={() => setShowFormulaSidebar(false)}
          subject={selectedSubject}
        />
        <BinasSidebar
          isOpen={showBinasSidebar}
          onClose={() => setShowBinasSidebar(false)}
          subject={selectedSubject}
        />
        <CalculatorScratchpadOverlay
          isOpen={showCalcOverlay}
          onClose={() => setShowCalcOverlay(false)}
          subject={selectedSubject}
        />
      </div>
    );
  }

  if (activeQuestion) {
    return (
      <QuestionDetailView
        question={activeQuestion}
        onBack={() => setActiveQuestionId(null)}
        hasPrev={activeIndex > 0}
        hasNext={activeIndex < filteredQuestions.length - 1}
        onPrev={() => {
          if (activeIndex > 0) {
            setActiveQuestionId(filteredQuestions[activeIndex - 1].id);
          }
        }}
        onNext={() => {
          if (activeIndex < filteredQuestions.length - 1) {
            setActiveQuestionId(filteredQuestions[activeIndex + 1].id);
          }
        }}
        onProgressChange={() => {
          refreshLocalState();
          onProgressUpdated?.();
        }}
        isFocusMode={isFocusMode}
        onToggleFocusMode={onToggleFocusMode}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Filter Controls Card */}
      <section
        aria-label="Vragenbank filters"
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-[var(--accent-primary)]" />
            <h2 className="text-base font-bold text-[var(--text-primary)]">
              {onlyCompleted ? 'Voltooide vragen' : 'Vragenbank (VWO Examenblad)'}
            </h2>
            <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-semibold text-[var(--accent-primary)]">
              {filteredQuestions.length}{' '}
              {filteredQuestions.length === 1 ? 'vraag' : 'vragen'}
            </span>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset filters
          </button>
        </div>

        {/* Subject Pills */}
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Vakkeuze">
          <button
            type="button"
            onClick={() => handleSelectSubject('ALL')}
            className={cn(
              'rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
              selectedSubject === 'ALL'
                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
            )}
          >
            Alle vakken
          </button>
          {SUBJECTS.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => handleSelectSubject(subj)}
              className={cn(
                'rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
                selectedSubject === subj
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                  : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              )}
            >
              {subj}
            </button>
          ))}
        </div>

        {/* Search, Topic, Difficulty & Sort */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[var(--text-secondary)]" />
            <input
              type="search"
              aria-label="Zoek in vragen en bronteksten"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Zoek op context, wat je moet doen (bijv. lijnen tekenen, grafiek, bewijzen)..."
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] py-2 pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]"
            />
          </div>

          <div>
            <label className="sr-only" htmlFor="bank-topic-select">
              Domein / onderwerp
            </label>
            <select
              id="bank-topic-select"
              value={selectedTopic}
              onChange={(e) => setSelectedTopic(e.target.value)}
              disabled={selectedSubject === 'ALL'}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)] disabled:opacity-50"
            >
              <option value="ALL">
                {selectedSubject === 'ALL'
                  ? 'Kies eerst een vak voor domeinen'
                  : 'Alle syllabusdomeinen'}
              </option>
              {availableTopics.map((topic) => (
                <option key={topic} value={topic}>
                  {formatTopicOptionLabel(topic, topicStats.get(topic))}
                </option>
              ))}
            </select>
          </div>

          {/* Difficulty range 1..10 */}
          <div className="flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5">
            <SlidersHorizontal className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
            <span className="text-xs font-medium text-[var(--text-secondary)]">
              Niveau:
            </span>
            <select
              aria-label="Minimale moeilijkheid"
              value={minDifficulty}
              onChange={(e) => {
                const next = Number(e.target.value);
                setMinDifficulty(next);
                if (next > maxDifficulty) setMaxDifficulty(next);
              }}
              className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs text-[var(--text-primary)]"
            >
              {Array.from({ length: 10 }, (_, idx) => idx + 1).map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
            <span className="text-xs text-[var(--text-secondary)]">t/m</span>
            <select
              aria-label="Maximale moeilijkheid"
              value={maxDifficulty}
              onChange={(e) => {
                const next = Number(e.target.value);
                setMaxDifficulty(next);
                if (next < minDifficulty) setMinDifficulty(next);
              }}
              className="rounded border border-[var(--border-color)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs text-[var(--text-primary)]"
            >
              {Array.from({ length: 10 }, (_, idx) => idx + 1).map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          {/* Sort */}
          <div>
            <label className="sr-only" htmlFor="bank-sort-select">
              Sortering
            </label>
            <select
              id="bank-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as QuestionSortOrder)}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              <option value="year_desc">Nieuwste examen eerst</option>
              <option value="year_asc">Oudste examen eerst</option>
              <option value="difficulty_asc">Moeilijkheid: 1 &rarr; 10</option>
              <option value="difficulty_desc">Moeilijkheid: 10 &rarr; 1</option>
            </select>
          </div>
        </div>

        {/* Action & Skill Tag Quick-Filters */}
        <div className="space-y-1.5" role="group" aria-label="Filter op taak of vaardigheid">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
            <Tag className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>Wat moet je doen? (Tags):</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTag('ALL')}
              className={cn(
                'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                selectedTag === 'ALL'
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                  : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              Alle tags
            </button>
            {ACTION_QUICK_TAGS.filter((t) => (tagCounts.get(t) ?? 0) > 0 || selectedTag === t).map(
              (tag) => {
                const count = tagCounts.get(tag) ?? 0;
                const active = selectedTag === tag;
                return (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => setSelectedTag(active ? 'ALL' : tag)}
                    className={cn(
                      'rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                        : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                    )}
                  >
                    {tag}{' '}
                    <span className={cn('opacity-75', active ? 'text-white' : 'text-[var(--text-secondary)]')}>
                      ({count})
                    </span>
                  </button>
                );
              }
            )}
            {selectedTag !== 'ALL' && !ACTION_QUICK_TAGS.includes(selectedTag) && (
              <button
                type="button"
                onClick={() => setSelectedTag('ALL')}
                className="rounded-full border border-[var(--accent-primary)] bg-[var(--accent-primary)] px-2.5 py-1 text-[11px] font-semibold text-white"
              >
                {selectedTag} &times;
              </button>
            )}
            <button
              type="button"
              onClick={() => setOnlyWithNotes((prev) => !prev)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                onlyWithNotes
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              )}
            >
              <StickyNote className="h-3 w-3" />
              Met mijn notities ({Object.keys(notesByQuestion).length})
            </button>
            <button
              type="button"
              data-testid="filter-bookmarks-btn"
              aria-pressed={onlyBookmarks}
              onClick={() => setOnlyBookmarks((prev) => !prev)}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition',
                onlyBookmarks
                  ? 'border-amber-500 bg-amber-500 text-white'
                  : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              )}
            >
              <Star className={cn('h-3 w-3', onlyBookmarks && 'fill-white')} />
              Bladwijzers ({bookmarkedIds.size})
            </button>
          </div>
        </div>

        {selectedSubject !== 'ALL' &&
          selectedTopic !== 'ALL' &&
          filteredQuestions.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)] px-4 py-2.5">
              <div className="text-xs text-[var(--text-primary)]">
                <strong>{selectedTopic}</strong>: {filteredQuestions.length}{' '}
                {filteredQuestions.length === 1 ? 'vraag' : 'vragen'} beschikbaar over alle jaren.
              </div>
              <button
                type="button"
                data-testid="topic-practice-all-btn"
                onClick={enterTopicPracticeMode}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-bold text-white shadow-sm hover:bg-[var(--accent-hover)] transition"
              >
                <Layers className="h-3.5 w-3.5" />
                Alle {filteredQuestions.length} vragen van &apos;{selectedTopic}&apos; in één keer oefenen
              </button>
            </div>
          )}
      </section>

      {/* Question Cards List */}
      <div ref={listTopRef} />
      {filteredQuestions.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-10 text-center">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {onlyCompleted
              ? 'Je hebt nog geen voltooide vragen die aan deze filters voldoen.'
              : exams.length === 0
                ? 'Er zijn nog geen examens geladen in /data/exams/.'
                : 'Geen examenvragen gevonden voor de geselecteerde filters.'}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Pas het vak, domein, moeilijkheidsniveau of de zoekterm aan.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span data-testid="question-bank-page-summary">
              Toont <strong className="text-[var(--text-primary)]">{pageStartIndex + 1}–{Math.min(pageStartIndex + pageSize, filteredQuestions.length)}</strong> van{' '}
              <strong className="text-[var(--text-primary)]">{filteredQuestions.length}</strong> vragen
              {totalPages > 1 ? ` (pagina ${safePage} van ${totalPages})` : ''}
            </span>
            <label className="inline-flex items-center gap-1.5">
              <span>Per pagina:</span>
              <select
                data-testid="question-bank-page-size-select"
                aria-label="Aantal vragen per pagina"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-xs font-semibold text-[var(--text-primary)]"
              >
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3">
          {paginatedQuestions.map((q) => {
            const isDone = completedIds.has(q.id);
            const isBookmarked = bookmarkedIds.has(q.id);
            const qProgress = progressByQuestion[q.id];
            const isInErrorBook = isQuestionInErrorBook(qProgress, q);
            return (
              <article
                key={q.id}
                onClick={() => setActiveQuestionId(q.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveQuestionId(q.id);
                  }
                }}
                data-testid={`question-card-${q.id}`}
                data-year={q.year}
                className={cn(
                  'group cursor-pointer rounded-xl border bg-[var(--bg-surface)] p-4 shadow-sm transition hover:border-[var(--accent-primary)] hover:shadow-md',
                  isDone
                    ? 'border-emerald-400/70 dark:border-emerald-700/70'
                    : 'border-[var(--border-color)]'
                )}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-bold text-[var(--accent-primary)]">
                      {q.subject}
                    </span>
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {q.exam_title} &bull; Vraag {q.question_number}
                    </span>
                    <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      {q.max_points}p
                    </span>
                    <span className="rounded-md bg-[var(--bg-page)] px-2 py-0.5 text-xs text-[var(--text-secondary)] border border-[var(--border-color)]">
                      {q.topic}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {isInErrorBook && (
                      <span
                        data-testid={`difficult-badge-${q.id}`}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-100 px-2 py-0.5 text-xs font-bold text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
                      >
                        <Flag className="h-3 w-3" />
                        Lastig
                      </span>
                    )}

                    <span
                      className={cn(
                        'rounded-md border px-2 py-0.5 text-xs font-semibold',
                        difficultyBadgeStyle(q.difficulty_category)
                      )}
                    >
                      Niveau {q.difficulty_level}/10 &middot; {q.difficulty_category}
                      {q.p_value !== null && q.p_value !== undefined
                        ? ` (p=${q.p_value})`
                        : ''}
                    </span>

                    <button
                      type="button"
                      data-testid="bookmark-toggle-btn"
                      aria-pressed={isBookmarked}
                      aria-label={
                        isBookmarked
                          ? `Verwijder bladwijzer voor vraag ${q.question_number}`
                          : `Voeg bladwijzer toe voor vraag ${q.question_number}`
                      }
                      onClick={(e) => handleToggleBookmarkCard(e, q.id)}
                      className={cn(
                        'inline-flex items-center justify-center rounded-lg border p-1.5 transition',
                        isBookmarked
                          ? 'border-amber-400 bg-amber-100 text-amber-700 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-amber-600'
                      )}
                    >
                      <Star
                        className={cn(
                          'h-3.5 w-3.5',
                          isBookmarked && 'fill-amber-500 text-amber-500'
                        )}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={(e) =>
                        handleToggleComplete(e, q.id, undefined, q.max_points)
                      }
                      aria-label={
                        isDone
                          ? `Markeer vraag ${q.question_number} als niet voltooid`
                          : `Markeer vraag ${q.question_number} als voltooid`
                      }
                      className={cn(
                        'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold transition',
                        isDone
                          ? 'border-emerald-500 bg-emerald-600 text-white'
                          : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                      )}
                    >
                      {isDone ? (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          ✓
                        </>
                      ) : (
                        <>
                          <Circle className="h-3.5 w-3.5" />
                          Voltooid
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {q.group_title && (
                  <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    {q.group_title}
                  </div>
                )}

                <div className="mt-2 line-clamp-3 text-sm text-[var(--text-primary)]">
                  <MathMarkdown content={q.question_text} />
                </div>

                {q.subtopics.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {q.subtopics.slice(0, 6).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedTag((prev) => (prev === tag ? 'ALL' : tag));
                        }}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition',
                          selectedTag === tag
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                            : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]'
                        )}
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}

                {notesByQuestion[q.id] && (
                  <div className="mt-2 flex items-start gap-1.5 rounded-lg border border-amber-300/70 bg-amber-50/70 px-2.5 py-1.5 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                    <StickyNote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                    <span className="line-clamp-2">{notesByQuestion[q.id]}</span>
                  </div>
                )}

                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                  {q.context && <span>Met brontekst ({q.context.title})</span>}
                  {q.images.length > 0 && <span>{q.images.length} figuur/figuren</span>}
                  {q.worksheet_image && <span>Inclusief uitwerkbijlage</span>}
                  <span className="ml-auto font-semibold text-[var(--accent-primary)] group-hover:underline">
                    Open opgave &rarr;
                  </span>
                </div>
              </article>
            );
          })}
          </div>

          {totalPages > 1 && (
            <nav
              aria-label="Paginering examenvragen"
              data-testid="question-bank-pagination"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 shadow-sm"
            >
              <button
                type="button"
                data-testid="pagination-prev-btn"
                disabled={safePage <= 1}
                onClick={() => handlePageChange(safePage - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-40 disabled:pointer-events-none transition"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Vorige
              </button>

              <div className="flex flex-wrap items-center justify-center gap-1">
                {buildPaginationItems(safePage, totalPages).map((item, idx) =>
                  item === 'ellipsis' ? (
                    <span
                      key={`ellipsis-${idx}`}
                      className="px-2 py-1 text-xs font-semibold text-[var(--text-secondary)] select-none"
                    >
                      &hellip;
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      data-testid={`pagination-page-${item}`}
                      aria-current={item === safePage ? 'page' : undefined}
                      onClick={() => handlePageChange(item)}
                      className={cn(
                        'min-w-[2rem] rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                        item === safePage
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white shadow-sm'
                          : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]'
                      )}
                    >
                      {item}
                    </button>
                  )
                )}
              </div>

              <button
                type="button"
                data-testid="pagination-next-btn"
                disabled={safePage >= totalPages}
                onClick={() => handlePageChange(safePage + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-40 disabled:pointer-events-none transition"
              >
                Volgende
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </nav>
          )}
        </div>
      )}
    </div>
  );
}

export default QuestionBankView;
