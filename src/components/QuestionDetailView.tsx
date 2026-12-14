'use client';

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calculator,
  Check,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  FileText,
  Flag,
  FlaskConical,
  Highlighter,
  Keyboard,
  Star,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useAiChatContext, usePublishExamContext } from '@/components/AiContextProvider';
import { AiQuestionTools } from '@/components/AiQuestionTools';
import { useAuth } from '@/components/AuthProvider';
import {
  BETA_SUBJECTS,
  CalculatorScratchpadOverlay,
} from '@/components/CalculatorScratchpadOverlay';
import { MathMarkdown } from '@/components/MathMarkdown';
import { useTheme } from '@/components/ThemeProvider';
import { WorksheetCanvas } from '@/components/WorksheetCanvas';
import { BinasSidebar } from '@/components/sidebars/BinasSidebar';
import { FormulaCardSidebar } from '@/components/sidebars/FormulaCardSidebar';
import { buildQuestionContextSnapshot } from '@/lib/aiContextPrompt';
import { ANNOTATIONS_SYNC_EVENT, PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import {
  HIGHLIGHT_COLOR_STYLES,
  applyDomHighlights,
  unwrapDomHighlights,
} from '@/lib/domHighlighter';
import {
  HighlightColor,
  TextHighlight,
  addQuestionHighlight,
  clearQuestionHighlights,
  getQuestionHighlights,
  getQuestionProgress,
  isQuestionBookmarked,
  removeQuestionHighlight,
  saveQuestionNotes,
  saveQuestionProgress,
  toggleQuestionBookmark,
  toggleQuestionCompleted,
  toggleQuestionDifficult,
} from '@/lib/progressStorage';
import { reconcileSpacedRepetitionForProgress } from '@/lib/spacedRepetition';
import { cn } from '@/lib/utils';
import { EnrichedQuestion, QuestionProgress, Subject } from '@/types/exam';

export interface QuestionDetailViewProps {
  question: EnrichedQuestion;
  onBack?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  onProgressChange?: (questionId: string, completed: boolean) => void;
  isFocusMode?: boolean;
  onToggleFocusMode?: () => void;
}

export function isEditableEventTarget(event: KeyboardEvent): boolean {
  if (event.defaultPrevented) return true;
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  if (typeof document !== 'undefined' && document.querySelector('[role="dialog"]')) {
    return true;
  }

  const target = event.target as HTMLElement | null;
  if (!target) return false;
  const tagName = target.tagName?.toUpperCase();
  if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') {
    return true;
  }
  if (target.isContentEditable) {
    return true;
  }
  if (
    typeof target.closest === 'function' &&
    target.closest('[contenteditable="true"], [contenteditable=""]')
  ) {
    return true;
  }
  return false;
}

const FORMULA_SUBJECTS: readonly Subject[] = ['Wiskunde B', 'Wiskunde D'];
const BINAS_SUBJECTS: readonly Subject[] = ['Natuurkunde', 'Scheikunde', 'Biologie'];
const HIGHLIGHT_COLORS: readonly HighlightColor[] = ['yellow', 'green', 'blue', 'pink'];
const NOTE_QUICK_TEMPLATES: readonly string[] = [
  'Let op eenheid & significante cijfers: ',
  'Vergeet deze formule / Binas-tabel niet: ',
  'Leesfout om volgende keer te voorkomen: ',
  'Belangrijke stap in de uitwerking: ',
];

function getDifficultyBadgeClass(category: EnrichedQuestion['difficulty_category']): string {
  switch (category) {
    case 'makkelijk':
      return 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
    case 'gemiddeld':
      return 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'moeilijk':
      return 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';
  }
}

export function QuestionDetailView({
  question,
  onBack,
  onPrev,
  onNext,
  hasPrev = false,
  hasNext = false,
  onProgressChange,
  isFocusMode = false,
  onToggleFocusMode,
}: QuestionDetailViewProps) {
  const [showAnswer, setShowAnswer] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [checkedCriteria, setCheckedCriteria] = useState<boolean[]>([]);
  const [completed, setCompleted] = useState(false);
  const [selfScore, setSelfScore] = useState<number | null>(null);
  const [difficult, setDifficult] = useState(false);
  const [bookmarked, setBookmarked] = useState(false);
  const [showFormulaSidebar, setShowFormulaSidebar] = useState(false);
  const [showBinasSidebar, setShowBinasSidebar] = useState(false);
  const [showCalcOverlay, setShowCalcOverlay] = useState(false);
  const [showShortcutLegend, setShowShortcutLegend] = useState(true);
  const [notes, setNotes] = useState<string>('');
  const [notesSavedNotice, setNotesSavedNotice] = useState<boolean>(false);
  const [highlighterEnabled, setHighlighterEnabled] = useState<boolean>(false);
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('yellow');
  const [highlights, setHighlights] = useState<TextHighlight[]>([]);
  const highlightScopeRef = useRef<HTMLDivElement | null>(null);
  const noteSaveTimerRef = useRef<number | null>(null);
  const { isChatOpen, closeChat } = useAiChatContext();
  const { notifyProgressChanged, notifyAnnotationsChanged } = useAuth();
  const { theme } = useTheme();

  const questionContextSnapshot = useMemo(() => {
    if (question.copyright_restricted || question.context?.copyright_restricted) {
      return null;
    }
    return buildQuestionContextSnapshot(question);
  }, [question]);

  usePublishExamContext('question-detail', questionContextSnapshot);

  useEffect(() => {
    if (isChatOpen) {
      setShowFormulaSidebar(false);
      setShowBinasSidebar(false);
    }
  }, [isChatOpen]);

  const isLanguageSplit =
    (question.subject === 'Nederlands' || question.subject === 'Engels') &&
    question.context !== null;

  const hasContext = question.context !== null;
  const showFormulaButton = FORMULA_SUBJECTS.includes(question.subject);
  const showBinasButton = BINAS_SUBJECTS.includes(question.subject);
  const isBetaSubject = BETA_SUBJECTS.includes(question.subject);

  useEffect(() => {
    const saved: QuestionProgress | null = getQuestionProgress(question.id);
    setCompleted(saved?.completed ?? false);
    setSelfScore(saved?.self_score ?? null);
    setDifficult(Boolean(saved?.difficult));
    setBookmarked(isQuestionBookmarked(question.id));
    setNotes(saved?.notes ?? '');
    setNotesSavedNotice(false);
    setHighlights(getQuestionHighlights(question.id));
    setCheckedCriteria(question.rubric.map(() => false));
    setShowAnswer(false);
    setSelectedOption(null);
  }, [question.id, question.rubric]);

  useEffect(() => {
    const syncFromStorage = () => {
      const saved: QuestionProgress | null = getQuestionProgress(question.id);
      setCompleted(saved?.completed ?? false);
      setSelfScore(saved?.self_score ?? null);
      setDifficult(Boolean(saved?.difficult));
      setNotes(saved?.notes ?? '');
      setHighlights(getQuestionHighlights(question.id));
      setBookmarked(isQuestionBookmarked(question.id));
    };

    window.addEventListener(PROGRESS_SYNC_EVENT, syncFromStorage);
    window.addEventListener(ANNOTATIONS_SYNC_EVENT, syncFromStorage);
    return () => {
      window.removeEventListener(PROGRESS_SYNC_EVENT, syncFromStorage);
      window.removeEventListener(ANNOTATIONS_SYNC_EVENT, syncFromStorage);
    };
  }, [question.id]);

  const handleRemoveHighlight = useCallback(
    (highlightId: string) => {
      const next = removeQuestionHighlight(question.id, highlightId);
      setHighlights(next);
      notifyAnnotationsChanged();
    },
    [question.id, notifyAnnotationsChanged]
  );

  // Re-apply DOM highlights synchronously before paint so highlights in all colors
  // never flicker or disappear when switching marker color, toggling answer, or typing notes.
  useLayoutEffect(() => {
    const container = highlightScopeRef.current;
    if (!container) return;
    applyDomHighlights(container, highlights, handleRemoveHighlight);
  }, [
    highlights,
    question.id,
    showAnswer,
    theme,
    highlightColor,
    highlighterEnabled,
    handleRemoveHighlight,
  ]);

  useEffect(() => {
    const container = highlightScopeRef.current;
    return () => {
      if (container) {
        unwrapDomHighlights(container);
      }
    };
  }, [question.id]);

  // Cleanup debounce timer on unmount
  useEffect(() => {
    return () => {
      if (noteSaveTimerRef.current !== null) {
        window.clearTimeout(noteSaveTimerRef.current);
      }
    };
  }, []);

  const persistNotes = useCallback(
    (value: string) => {
      saveQuestionNotes(question.id, value);
      notifyProgressChanged();
      setNotesSavedNotice(true);
      window.setTimeout(() => setNotesSavedNotice(false), 1800);
    },
    [question.id, notifyProgressChanged]
  );

  const handleNotesChange = (value: string) => {
    setNotes(value);
    if (noteSaveTimerRef.current !== null) {
      window.clearTimeout(noteSaveTimerRef.current);
    }
    noteSaveTimerRef.current = window.setTimeout(() => {
      persistNotes(value);
    }, 650);
  };

  const handleInsertNoteTemplate = (template: string) => {
    const prefix = notes.trim().length > 0 ? `${notes.trimEnd()}\n• ` : '• ';
    const next = `${prefix}${template}`;
    setNotes(next);
    persistNotes(next);
  };

  const handleSelectionHighlight = () => {
    if (!highlighterEnabled) return;
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    const selectedText = selection.toString().trim();
    if (selectedText.length < 2) return;

    const container = highlightScopeRef.current;
    if (
      container &&
      selection.anchorNode &&
      !container.contains(selection.anchorNode)
    ) {
      return;
    }

    const next = addQuestionHighlight(question.id, selectedText, highlightColor);
    setHighlights(next);
    notifyAnnotationsChanged();
    selection.removeAllRanges();
  };

  const handleClearHighlights = () => {
    setHighlights(clearQuestionHighlights(question.id));
    notifyAnnotationsChanged();
  };

  const rubricAwardedTotal = useMemo(() => {
    return question.rubric.reduce(
      (sum, crit, idx) => sum + (checkedCriteria[idx] ? crit.points : 0),
      0
    );
  }, [question.rubric, checkedCriteria]);

  const handleToggleCriterion = (index: number) => {
    const next = [...checkedCriteria];
    next[index] = !next[index];
    setCheckedCriteria(next);

    const newScore = question.rubric.reduce(
      (sum, crit, idx) => sum + (next[idx] ? crit.points : 0),
      0
    );
    setSelfScore(newScore);

    const existing = getQuestionProgress(question.id);
    const nextCompleted = existing?.completed ?? completed;
    const nextDifficult = existing?.difficult ?? difficult;
    const nextSr = reconcileSpacedRepetitionForProgress(
      existing?.spaced_repetition,
      newScore,
      question.max_points,
      nextDifficult,
      nextCompleted
    );
    saveQuestionProgress({
      question_id: question.id,
      completed: nextCompleted,
      self_score: newScore,
      completed_at: existing?.completed_at ?? null,
      notes: existing?.notes ?? null,
      canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
      difficult: nextDifficult,
      spaced_repetition: nextSr,
    });
    notifyProgressChanged();
    onProgressChange?.(question.id, nextCompleted);
  };

  const handleApplyAiScore = useCallback(
    (suggestedScore: number, checkedRubric: boolean[]) => {
      const normalizedChecks = question.rubric.map(
        (_crit, idx) => Boolean(checkedRubric[idx])
      );
      setCheckedCriteria(normalizedChecks);
      setSelfScore(suggestedScore);

      const existing = getQuestionProgress(question.id);
      const nextCompleted = true;
      const nextDifficult = Boolean(existing?.difficult ?? difficult);
      const nextSr = reconcileSpacedRepetitionForProgress(
        existing?.spaced_repetition,
        suggestedScore,
        question.max_points,
        nextDifficult,
        nextCompleted
      );

      saveQuestionProgress({
        question_id: question.id,
        completed: nextCompleted,
        self_score: suggestedScore,
        completed_at: existing?.completed_at ?? new Date().toISOString(),
        notes: existing?.notes ?? null,
        canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
        difficult: nextDifficult,
        spaced_repetition: nextSr,
      });

      setCompleted(nextCompleted);
      notifyProgressChanged();
      onProgressChange?.(question.id, nextCompleted);
    },
    [
      question.id,
      question.max_points,
      question.rubric,
      difficult,
      notifyProgressChanged,
      onProgressChange,
    ]
  );

  const handleToggleCompleted = useCallback(() => {
    const nextCompleted = !completed;
    const hasChecked = checkedCriteria.some(Boolean);
    const scoreToSave =
      selfScore !== null
        ? selfScore
        : hasChecked
          ? rubricAwardedTotal
          : null;
    toggleQuestionCompleted(
      question.id,
      nextCompleted,
      scoreToSave,
      question.max_points
    );
    setCompleted(nextCompleted);
    notifyProgressChanged();
    onProgressChange?.(question.id, nextCompleted);
  }, [
    completed,
    checkedCriteria,
    selfScore,
    rubricAwardedTotal,
    question.id,
    question.max_points,
    notifyProgressChanged,
    onProgressChange,
  ]);

  const handleToggleDifficult = () => {
    const nextDifficult = !difficult;
    toggleQuestionDifficult(question.id, nextDifficult, question.max_points);
    setDifficult(nextDifficult);
    notifyProgressChanged();
    onProgressChange?.(question.id, completed);
  };

  const handleToggleBookmark = () => {
    const nextMap = toggleQuestionBookmark(question.id);
    setBookmarked(Boolean(nextMap[question.id]));
    notifyAnnotationsChanged();
  };

  const shortcutStateRef = useRef({
    hasPrev,
    hasNext,
    onPrev,
    onNext,
    handleToggleCompleted,
  });
  shortcutStateRef.current = {
    hasPrev,
    hasNext,
    onPrev,
    onNext,
    handleToggleCompleted,
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableEventTarget(event)) return;

      const current = shortcutStateRef.current;
      if (event.key === 'ArrowLeft') {
        if (current.hasPrev && current.onPrev) {
          event.preventDefault();
          current.onPrev();
        }
        return;
      }
      if (event.key === 'ArrowRight') {
        if (current.hasNext && current.onNext) {
          event.preventDefault();
          current.onNext();
        }
        return;
      }

      const lower = event.key.toLowerCase();
      if (lower === 'a') {
        event.preventDefault();
        setShowAnswer((prev) => !prev);
      } else if (lower === 'm') {
        event.preventDefault();
        setHighlighterEnabled((prev) => !prev);
      } else if (lower === 'v') {
        event.preventDefault();
        current.handleToggleCompleted();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const renderContextPane = () => {
    const ctx = question.context;
    if (!ctx) return null;

    return (
      <section
        aria-label="Brontekst"
        data-testid="language-context-pane"
        className="flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] shadow-sm lg:max-h-[calc(100vh-12rem)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-4 py-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--accent-primary)]" />
            <h3 className="text-sm font-bold text-[var(--text-primary)]">{ctx.title}</h3>
          </div>
          {ctx.source_attribution && (
            <span className="text-xs text-[var(--text-secondary)]">
              {ctx.source_attribution}
            </span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {ctx.paragraphs && ctx.paragraphs.length > 0 ? (
            <div className="space-y-4">
              {ctx.paragraphs.map((para, idx) => (
                <div
                  key={`${ctx.id}-p-${para.number}-${idx}`}
                  className="grid grid-cols-[3rem_1fr] gap-3 items-start"
                >
                  <div className="select-none pt-0.5 text-right font-mono text-xs text-[var(--text-secondary)]">
                    <span className="inline-block rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-semibold">
                      [{para.number}]
                    </span>
                    {para.start_line !== null && para.start_line !== undefined && (
                      <div className="mt-0.5 text-[10px]">r. {para.start_line}</div>
                    )}
                  </div>
                  <div className="text-sm sm:text-base leading-relaxed text-[var(--text-primary)]">
                    <MathMarkdown content={para.text} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2 text-sm sm:text-base leading-relaxed text-[var(--text-primary)]">
              {ctx.content.split('\n').map((line, idx) => (
                <div key={idx} className="grid grid-cols-[2.5rem_1fr] gap-2 items-start">
                  <span className="select-none text-right font-mono text-xs text-[var(--text-secondary)] pt-1">
                    {idx + 1}
                  </span>
                  <MathMarkdown content={line} />
                </div>
              ))}
            </div>
          )}

          {ctx.images.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-[var(--border-color)]">
              {ctx.images.map((src) => (
                <img
                  key={src}
                  src={src}
                  alt={`Bijlage bij ${ctx.title}`}
                  className="max-w-full rounded-lg border border-[var(--border-color)] bg-white"
                />
              ))}
            </div>
          )}
        </div>
      </section>
    );
  };

  const renderQuestionPane = () => (
    <section
      aria-label="Opgave en correctievoorschrift"
      className={cn(
        'flex flex-col space-y-5',
        isLanguageSplit && 'lg:max-h-[calc(100vh-12rem)] lg:overflow-y-auto lg:pr-1'
      )}
    >
      {/* Question Card */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-6 shadow-sm">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-bold text-white">
              Vraag {question.question_number}
            </span>
            <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)]">
              {question.max_points}p
            </span>
            <span className="rounded-md bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-medium text-[var(--accent-primary)]">
              {question.topic}
            </span>
            <span
              className={cn(
                'rounded-md border px-2 py-0.5 text-xs font-semibold',
                getDifficultyBadgeClass(question.difficulty_category)
              )}
            >
              Niveau {question.difficulty_level}/10 ({question.difficulty_category})
            </span>
            {question.p_value !== null && question.p_value !== undefined && (
              <span className="text-xs text-[var(--text-secondary)]">
                p = {question.p_value}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleToggleBookmark}
              data-testid="bookmark-toggle-btn"
              aria-pressed={bookmarked}
              title={bookmarked ? 'Verwijder bladwijzer' : 'Voeg toe aan bladwijzers'}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                bookmarked
                  ? 'border-amber-400 bg-amber-100 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <Star className={cn('h-3.5 w-3.5', bookmarked && 'fill-amber-500 text-amber-500')} />
              <span>{bookmarked ? 'Opgeslagen' : 'Bladwijzer'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleDifficult}
              data-testid="difficult-toggle-btn"
              aria-pressed={difficult}
              title="Markeer als lastig om later te herhalen"
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                difficult
                  ? 'border-rose-500 bg-rose-600 text-white hover:bg-rose-700'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              )}
            >
              <Flag className="h-3.5 w-3.5" />
              <span>{difficult ? 'Lastig ✓' : 'Lastig / Herhalen'}</span>
            </button>

            <button
              type="button"
              onClick={handleToggleCompleted}
              data-testid="toggle-completed-btn"
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition',
                completed
                  ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700'
                  : 'border-[var(--border-color)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              )}
            >
              <CheckCircle2 className="h-4 w-4" />
              {completed ? '✓ Voltooid' : 'Markeer voltooid'}
            </button>
          </div>
        </div>

        {question.group_title && (
          <h2 className="mb-2 text-base font-bold text-[var(--text-primary)]">
            {question.group_title}
          </h2>
        )}

        {question.intro_text && (
          <div className="mb-4 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3.5 text-sm text-[var(--text-primary)]">
            <MathMarkdown content={question.intro_text} />
          </div>
        )}

        {/* Cropped science figures */}
        {question.images.length > 0 && (
          <div className="mb-4 grid grid-cols-1 gap-3">
            {question.images.map((src, idx) => (
              <figure
                key={src}
                className="overflow-hidden rounded-lg border border-[var(--border-color)] bg-white p-2"
              >
                <img
                  src={src}
                  alt={`Figuur ${idx + 1} bij vraag ${question.question_number}`}
                  className="mx-auto max-h-96 w-auto object-contain"
                />
              </figure>
            ))}
          </div>
        )}

        <div className="text-base text-[var(--text-primary)]">
          <MathMarkdown content={question.question_text} />
        </div>

        {/* Multiple choice options */}
        {question.is_multiple_choice && question.options.length > 0 && (
          <div className="mt-4 space-y-2">
            {question.options.map((option, idx) => {
              const isSelected = selectedOption === option;
              return (
                <button
                  key={`${idx}-${option}`}
                  type="button"
                  onClick={() => setSelectedOption(option)}
                  className={cn(
                    'flex w-full items-start gap-3 rounded-lg border px-3.5 py-2.5 text-left text-sm transition',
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
      </div>

      {/* Interactive Uitwerkbijlage Canvas */}
      {question.worksheet_image && (
        <WorksheetCanvas
          questionId={question.id}
          worksheetImage={question.worksheet_image}
          title={`Uitwerkbijlage bij vraag ${question.question_number}`}
        />
      )}

      {/* AI Grading & Progressive Hints */}
      <AiQuestionTools
        question={question}
        onApplyScore={handleApplyAiScore}
      />

      {/* Correctievoorschrift & Self-Scoring Rubric */}
      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[var(--text-primary)]">
              Correctievoorschrift &amp; Zelfscore
            </h3>
            <p className="text-xs text-[var(--text-secondary)]">
              Controleer je uitwerking en vink behaalde deelscores aan ({selfScore ?? rubricAwardedTotal}/{question.max_points} pt).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAnswer((prev) => !prev)}
            data-testid="toggle-answer-btn"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
          >
            {showAnswer ? (
              <>
                <EyeOff className="h-4 w-4" />
                Verberg uitwerking
              </>
            ) : (
              <>
                <Eye className="h-4 w-4" />
                Toon uitwerking
              </>
            )}
          </button>
        </div>

        {showAnswer && (
          <div className="mt-4 space-y-4 border-t border-[var(--border-color)] pt-4">
            <div>
              <div className="mb-1.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                Modelantwoord
              </div>
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5 text-sm">
                <MathMarkdown content={question.model_answer} />
              </div>
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                  Beoordelingsmodel (Rubric)
                </span>
                <span className="text-xs font-semibold text-[var(--text-primary)]">
                  Zelfscore: {rubricAwardedTotal} / {question.max_points} pt
                </span>
              </div>
              <div className="divide-y divide-[var(--border-color)] rounded-lg border border-[var(--border-color)] overflow-hidden">
                {question.rubric.map((crit, idx) => {
                  const checked = checkedCriteria[idx] ?? false;
                  return (
                    <label
                      key={idx}
                      className="flex cursor-pointer items-start gap-3 bg-[var(--bg-surface)] px-3.5 py-2.5 hover:bg-[var(--bg-surface-muted)]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => handleToggleCriterion(idx)}
                        className="mt-1 h-4 w-4 rounded border-[var(--border-color)] accent-[var(--accent-primary)]"
                      />
                      <div className="flex-1 text-sm text-[var(--text-primary)]">
                        <MathMarkdown content={crit.criterion} inline />
                        {crit.notes && (
                          <div className="mt-1 text-xs text-[var(--text-secondary)]">
                            <em>Opmerking:</em> <MathMarkdown content={crit.notes} inline />
                          </div>
                        )}
                      </div>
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
          </div>
        )}
      </div>

      {/* Personal Study Notes Card */}
      <div
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-sm space-y-3"
        data-testid="question-notes-card"
        data-no-highlight="true"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <StickyNote className="h-4 w-4 text-amber-500" />
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)]">
                Mijn notities &amp; leerpunten
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                Schrijf op waar je volgende keer op moet letten (wordt automatisch bewaard &amp; gesynchroniseerd met je account).
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {notesSavedNotice && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                <Check className="h-3 w-3" />
                Opgeslagen
              </span>
            )}
            <button
              type="button"
              onClick={() => persistNotes(notes)}
              data-testid="save-notes-btn"
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              Opslaan
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {NOTE_QUICK_TEMPLATES.map((tpl) => (
            <button
              key={tpl}
              type="button"
              onClick={() => handleInsertNoteTemplate(tpl)}
              className="rounded-full border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)]"
            >
              + {tpl.replace(/: $/, '')}
            </button>
          ))}
        </div>

        <textarea
          aria-label="Notities en leerpunten voor deze opdracht"
          data-testid="question-notes-textarea"
          rows={3}
          value={notes}
          onChange={(e) => handleNotesChange(e.target.value)}
          onBlur={() => persistNotes(notes)}
          placeholder="Bijv. Vergeet niet om eerst naar m/s om te rekenen, teken de raaklijn zo lang mogelijk langs het hele raster..."
          className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
      </div>
    </section>
  );

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-3 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              <ChevronLeft className="h-4 w-4" />
              Terug naar overzicht
            </button>
          )}
          <div className="text-xs sm:text-sm text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">
              {question.subject}
            </span>{' '}
            &bull; {question.exam_title}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Digital Highlighter Controls */}
          <div
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2 py-1"
            role="group"
            aria-label="Digitale markeerstift"
          >
            <button
              type="button"
              data-testid="highlighter-toggle-btn"
              aria-pressed={highlighterEnabled}
              onClick={() => setHighlighterEnabled((prev) => !prev)}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold transition',
                highlighterEnabled
                  ? 'bg-yellow-300 text-slate-950 shadow-xs'
                  : 'text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
              )}
            >
              <Highlighter className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {highlighterEnabled ? 'Markeren: AAN' : 'Markeerstift'}
              </span>
            </button>
            <div className="flex items-center gap-1">
              {HIGHLIGHT_COLORS.map((color) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Markeerkleur ${HIGHLIGHT_COLOR_STYLES[color].label}`}
                  title={`Markeerkleur ${HIGHLIGHT_COLOR_STYLES[color].label}`}
                  onClick={() => {
                    setHighlightColor(color);
                    setHighlighterEnabled(true);
                  }}
                  className={cn(
                    'h-4 w-4 rounded-full border transition',
                    HIGHLIGHT_COLOR_STYLES[color].swatchClass,
                    highlighterEnabled && highlightColor === color
                      ? 'ring-2 ring-[var(--accent-primary)] ring-offset-1 scale-110'
                      : 'opacity-80 hover:opacity-100'
                  )}
                />
              ))}
            </div>
            {highlights.length > 0 && (
              <button
                type="button"
                onClick={handleClearHighlights}
                title="Alle markeringen wissen"
                aria-label="Alle markeringen wissen"
                className="ml-0.5 inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-red-100 hover:text-red-700 dark:hover:bg-red-950/60 dark:hover:text-red-300"
              >
                <Trash2 className="h-3 w-3" />
                <span>{highlights.length}</span>
              </button>
            )}
          </div>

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
                : isBetaSubject
                  ? 'border-[var(--accent-primary)]/40 bg-[var(--accent-soft)] text-[var(--accent-primary)] hover:opacity-90'
                  : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
            )}
          >
            <Calculator className="h-4 w-4" />
            <span>Rekenmachine &amp; Klad</span>
          </button>

          <button
            type="button"
            data-testid="shortcuts-legend-toggle"
            aria-expanded={showShortcutLegend}
            onClick={() => setShowShortcutLegend((prev) => !prev)}
            title="Toon of verberg sneltoetsen"
            className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span className="hidden md:inline">Sneltoetsen</span>
          </button>

          {onToggleFocusMode && (
            <button
              type="button"
              onClick={onToggleFocusMode}
              className={cn(
                'inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition',
                isFocusMode
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              {isFocusMode ? 'Focus AAN' : 'Focus'}
            </button>
          )}

          {(onPrev || onNext) && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onPrev}
                disabled={!hasPrev}
                aria-label="Vorige vraag"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Vorige
              </button>
              <button
                type="button"
                onClick={onNext}
                disabled={!hasNext}
                aria-label="Volgende vraag"
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] disabled:opacity-40"
              >
                Volgende
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Keyboard Shortcuts Legend Pill */}
      {showShortcutLegend && (
        <div
          data-testid="shortcuts-legend-pill"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
        >
          <span className="inline-flex items-center gap-1.5">
            <Keyboard className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>
              &larr;/&rarr; Navigatie &bull; A Antwoord &bull; M Markeerstift &bull; V Voltooid
            </span>
          </span>
          <button
            type="button"
            onClick={() => setShowShortcutLegend(false)}
            aria-label="Verberg sneltoetsen"
            className="rounded p-0.5 hover:bg-[var(--bg-surface-muted)]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Highlighter Active Hint & Saved Highlight Chips */}
      {(highlighterEnabled || highlights.length > 0) && (
        <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs space-y-2">
          {highlighterEnabled && (
            <p className="text-[var(--text-secondary)]">
              <strong className="text-[var(--text-primary)]">Markeerstift actief ({HIGHLIGHT_COLOR_STYLES[highlightColor].label}):</strong>{' '}
              selecteer tekst in de brontekst, inleiding of opdracht om te markeren. Klik op een gemarkeerd stukje tekst om het weer te verwijderen.
            </p>
          )}
          {highlights.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                Gemarkeerd ({highlights.length}):
              </span>
              {highlights.map((hl) => (
                <span
                  key={hl.id}
                  style={{
                    backgroundColor: HIGHLIGHT_COLOR_STYLES[hl.color].hexBg,
                    color: HIGHLIGHT_COLOR_STYLES[hl.color].hexText,
                  }}
                  className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium max-w-[240px]"
                >
                  <span className="truncate">&ldquo;{hl.text}&rdquo;</span>
                  <button
                    type="button"
                    aria-label={`Verwijder markering ${hl.text}`}
                    onClick={() => handleRemoveHighlight(hl.id)}
                    className="rounded-full p-0.5 hover:bg-black/10"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Content Layout: 2-pane split-screen for language texts or context-linked questions */}
      <div
        ref={highlightScopeRef}
        data-highlighter-color={highlighterEnabled ? highlightColor : undefined}
        onMouseUp={handleSelectionHighlight}
        onTouchEnd={handleSelectionHighlight}
        className={cn(highlighterEnabled && 'cursor-text')}
      >
        {isLanguageSplit || hasContext ? (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
            {renderContextPane()}
            {renderQuestionPane()}
          </div>
        ) : (
          renderQuestionPane()
        )}
      </div>

      {/* Science Sidebars & Calculator/Scratchpad Overlay */}
      <FormulaCardSidebar
        isOpen={showFormulaSidebar}
        onClose={() => setShowFormulaSidebar(false)}
        subject={question.subject}
      />
      <BinasSidebar
        isOpen={showBinasSidebar}
        onClose={() => setShowBinasSidebar(false)}
        subject={question.subject}
      />
      <CalculatorScratchpadOverlay
        isOpen={showCalcOverlay}
        onClose={() => setShowCalcOverlay(false)}
        subject={question.subject}
        questionId={question.id}
      />
    </div>
  );
}

export default QuestionDetailView;
