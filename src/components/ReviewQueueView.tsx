'use client';

import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock,
  Filter,
  Play,
  RefreshCw,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { useAuth } from '@/components/AuthProvider';
import { MathMarkdown } from '@/components/MathMarkdown';
import { PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import { getAllProgress } from '@/lib/progressStorage';
import {
  ReviewQueueItem,
  getReviewQueueItems,
  recordSpacedRepetitionReview,
} from '@/lib/spacedRepetition';
import { cn } from '@/lib/utils';
import { EnrichedQuestion, Exam, QuestionProgress, SUBJECTS, Subject } from '@/types/exam';

export interface ReviewQueueViewProps {
  exams: Exam[];
  onOpenQuestion: (q: EnrichedQuestion) => void;
  onProgressUpdated?: () => void;
}

type ReviewFilterMode = 'all' | 'due';

function formatIntervalLabel(days: 1 | 3 | 7): string {
  return days === 1 ? '1 dag' : `${days} dagen`;
}

function formatReviewDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Onbekend';
  return new Date(ms).toLocaleDateString('nl-NL', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function ReviewQueueView({
  exams,
  onOpenQuestion,
  onProgressUpdated,
}: ReviewQueueViewProps) {
  const { notifyProgressChanged } = useAuth();
  const [progressMap, setProgressMap] = useState<Record<string, QuestionProgress>>({});
  const [selectedSubject, setSelectedSubject] = useState<Subject | 'ALL'>('ALL');
  const [filterMode, setFilterMode] = useState<ReviewFilterMode>('all');

  const refreshProgress = useCallback(() => {
    setProgressMap(getAllProgress());
  }, []);

  useEffect(() => {
    refreshProgress();
  }, [refreshProgress, exams]);

  useEffect(() => {
    const handleProgressSync = () => {
      refreshProgress();
    };
    window.addEventListener(PROGRESS_SYNC_EVENT, handleProgressSync);
    return () => {
      window.removeEventListener(PROGRESS_SYNC_EVENT, handleProgressSync);
    };
  }, [refreshProgress]);

  const allItems = useMemo(
    () => getReviewQueueItems(exams, progressMap, new Date()),
    [exams, progressMap]
  );

  const filteredItems = useMemo(() => {
    return allItems.filter((item) => {
      if (selectedSubject !== 'ALL' && item.question.subject !== selectedSubject) {
        return false;
      }
      if (filterMode === 'due' && !item.isDue) {
        return false;
      }
      return true;
    });
  }, [allItems, selectedSubject, filterMode]);

  const dueItems = useMemo(
    () => filteredItems.filter((item) => item.isDue),
    [filteredItems]
  );
  const upcomingItems = useMemo(
    () => filteredItems.filter((item) => !item.isDue),
    [filteredItems]
  );

  const totalDueCount = useMemo(
    () => allItems.filter((item) => item.isDue).length,
    [allItems]
  );

  const handleReviewOutcome = (item: ReviewQueueItem, passed: boolean) => {
    recordSpacedRepetitionReview(item.question.id, {
      passed,
      maxPoints: item.question.max_points,
    });
    refreshProgress();
    notifyProgressChanged();
    onProgressUpdated?.();
  };

  const renderCard = (item: ReviewQueueItem) => {
    const { question, progress, state, isDue, reason, dueInDays } = item;
    const scoreText =
      progress.self_score !== null
        ? `${progress.self_score} / ${question.max_points} pt`
        : `0 / ${question.max_points} pt (niet gescoord)`;

    return (
      <article
        key={question.id}
        data-testid={`review-item-${question.id}`}
        className={cn(
          'rounded-xl border bg-[var(--bg-surface)] p-4 shadow-sm transition',
          isDue
            ? 'border-amber-300 dark:border-amber-700/70'
            : 'border-[var(--border-color)]'
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-bold text-[var(--accent-primary)]">
              {question.subject}
            </span>
            <span className="text-xs font-semibold text-[var(--text-secondary)]">
              {question.exam_title} &bull; Vraag {question.question_number}
            </span>
            <span className="rounded-md border border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
              {question.topic}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span
              data-testid={`review-reason-${question.id}`}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                reason === 'low_score'
                  ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200'
                  : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
              )}
            >
              <AlertTriangle className="h-3 w-3" />
              {reason === 'low_score' ? '< 50% score' : 'Lastig gemarkeerd'}
            </span>

            <span
              data-testid={`review-interval-${question.id}`}
              className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200"
            >
              <Clock className="h-3 w-3" />
              Interval: {formatIntervalLabel(state.interval_days)}
            </span>
          </div>
        </div>

        <div className="mt-3 line-clamp-3 text-sm text-[var(--text-primary)]">
          <MathMarkdown content={question.question_text} />
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3 text-xs text-[var(--text-secondary)]">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              Laatste score:{' '}
              <strong className="text-[var(--text-primary)]">{scoreText}</strong>
            </span>
            <span className="inline-flex items-center gap-1">
              <CalendarClock className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              {isDue ? (
                <strong className="text-amber-700 dark:text-amber-300">
                  Vandaag te herhalen ({formatReviewDate(state.next_review_at)})
                </strong>
              ) : (
                <span>
                  Gepland op {formatReviewDate(state.next_review_at)} (over{' '}
                  {dueInDays} {dueInDays === 1 ? 'dag' : 'dagen'})
                </span>
              )}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid={`review-open-btn-${question.id}`}
              onClick={() => onOpenQuestion(question)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-[var(--accent-hover)]"
            >
              <Play className="h-3.5 w-3.5" />
              Oefen nu
            </button>

            <button
              type="button"
              data-testid={`review-pass-btn-${question.id}`}
              onClick={() => handleReviewOutcome(item, true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200 dark:hover:bg-emerald-900/60"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              {state.interval_days === 7
                ? 'Goed gekend (afronden)'
                : 'Goed gekend (volgend interval)'}
            </button>

            <button
              type="button"
              data-testid={`review-fail-btn-${question.id}`}
              onClick={() => handleReviewOutcome(item, false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)]"
            >
              <RotateCcw className="h-3.5 w-3.5 text-rose-500" />
              Opnieuw over 1 dag
            </button>
          </div>
        </div>
      </article>
    );
  };

  return (
    <div data-testid="review-queue-view" className="space-y-6">
      {/* Header & Summary */}
      <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-[var(--accent-primary)]" />
              <h2 className="text-lg font-bold text-[var(--text-primary)]">
                Foutenboek &amp; Herhalen (Spaced Repetition)
              </h2>
            </div>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Vragen met minder dan 50% score of gemarkeerd als &lsquo;Lastig&rsquo; komen
              automatisch terug na 1, 3 en 7 dagen.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              Vandaag te herhalen: {totalDueCount}
            </div>
            <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)]">
              Totaal in foutenboek: {allItems.length}
            </div>
          </div>
        </div>

        {/* Filters */}
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-[var(--border-color)] pt-4">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-[var(--text-secondary)]" />
            <label
              htmlFor="review-subject-filter"
              className="text-xs font-semibold text-[var(--text-secondary)]"
            >
              Vak:
            </label>
            <select
              id="review-subject-filter"
              data-testid="review-subject-filter"
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value as Subject | 'ALL')}
              className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              <option value="ALL">Alle vakken</option>
              {SUBJECTS.map((subject) => (
                <option key={subject} value={subject}>
                  {subject}
                </option>
              ))}
            </select>
          </div>

          <div
            className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-0.5"
            role="group"
            aria-label="Herhaalfilter"
          >
            <button
              type="button"
              data-testid="review-filter-due-btn"
              onClick={() => setFilterMode('due')}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-semibold transition',
                filterMode === 'due'
                  ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              Alleen nu te herhalen ({totalDueCount})
            </button>
            <button
              type="button"
              data-testid="review-filter-all-btn"
              onClick={() => setFilterMode('all')}
              className={cn(
                'rounded-md px-3 py-1 text-xs font-semibold transition',
                filterMode === 'all'
                  ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              Alles in foutenboek ({allItems.length})
            </button>
          </div>
        </div>
      </section>

      {/* Queue Content */}
      {allItems.length === 0 ? (
        <section className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center">
          <Sparkles className="mx-auto h-8 w-8 text-emerald-500" />
          <h3 className="mt-3 text-base font-bold text-[var(--text-primary)]">
            Je foutenboek is helemaal leeg!
          </h3>
          <p className="mx-auto mt-1 max-w-md text-sm text-[var(--text-secondary)]">
            Zodra je een opgave maakt met minder dan 50% van de punten of op
            &lsquo;Lastig / Herhalen&rsquo; klikt, verschijnt die hier met automatische
            herhaalmomenten (1, 3 en 7 dagen).
          </p>
        </section>
      ) : filteredItems.length === 0 ? (
        <section className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-sm font-medium text-[var(--text-secondary)]">
            Geen herhaalvragen gevonden voor de gekozen filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedSubject('ALL');
              setFilterMode('all');
            }}
            className="mt-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
          >
            Filters herstellen
          </button>
        </section>
      ) : (
        <div className="space-y-6">
          {/* Due Now Section */}
          <section data-testid="review-due-section" className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                <Clock className="h-4 w-4" />
                Vandaag te herhalen ({dueItems.length})
              </h3>
            </div>
            {dueItems.length === 0 ? (
              <p className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--text-secondary)]">
                Je hebt vandaag alle geplande herhaalopgaven bijgewerkt. Goed bezig!
              </p>
            ) : (
              <div className="space-y-3">{dueItems.map(renderCard)}</div>
            )}
          </section>

          {/* Upcoming Section */}
          {filterMode === 'all' && upcomingItems.length > 0 && (
            <section data-testid="review-upcoming-section" className="space-y-3">
              <h3 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                <CalendarClock className="h-4 w-4 text-[var(--accent-primary)]" />
                Gepland (komend) ({upcomingItems.length})
              </h3>
              <div className="space-y-3">{upcomingItems.map(renderCard)}</div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
