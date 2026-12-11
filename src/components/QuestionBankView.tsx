'use client';

import {
  CheckCircle2,
  Circle,
  Filter,
  RotateCcw,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

import { MathMarkdown } from '@/components/MathMarkdown';
import { QuestionDetailView } from '@/components/QuestionDetailView';
import {
  getCompletedQuestionIds,
  toggleQuestionCompleted,
} from '@/lib/progressStorage';
import { QuestionSortOrder, filterQuestions } from '@/lib/questionBank';
import { cn } from '@/lib/utils';
import {
  EnrichedQuestion,
  Exam,
  SUBJECTS,
  SUBJECT_TOPICS,
  Subject,
} from '@/types/exam';

export interface QuestionBankViewProps {
  exams: Exam[];
  onlyCompleted?: boolean;
  onProgressUpdated?: () => void;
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
}: QuestionBankViewProps) {
  const [selectedSubject, setSelectedSubject] = useState<Subject | 'ALL'>('ALL');
  const [selectedTopic, setSelectedTopic] = useState<string>('ALL');
  const [minDifficulty, setMinDifficulty] = useState<number>(1);
  const [maxDifficulty, setMaxDifficulty] = useState<number>(10);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<QuestionSortOrder>('year_desc');
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [activeQuestionId, setActiveQuestionId] = useState<string | null>(null);

  useEffect(() => {
    setCompletedIds(getCompletedQuestionIds());
  }, [onlyCompleted]);

  // Reset topic when subject changes
  useEffect(() => {
    setSelectedTopic('ALL');
  }, [selectedSubject]);

  const availableTopics = useMemo(() => {
    if (selectedSubject === 'ALL') {
      return [];
    }
    return SUBJECT_TOPICS[selectedSubject];
  }, [selectedSubject]);

  const filteredQuestions = useMemo(() => {
    return filterQuestions(exams, {
      subject: selectedSubject,
      topic: selectedTopic,
      minDifficulty: Math.min(minDifficulty, maxDifficulty),
      maxDifficulty: Math.max(minDifficulty, maxDifficulty),
      searchQuery,
      sortBy,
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
    sortBy,
    onlyCompleted,
    completedIds,
  ]);

  const activeIndex = useMemo(() => {
    if (!activeQuestionId) return -1;
    return filteredQuestions.findIndex((q) => q.id === activeQuestionId);
  }, [activeQuestionId, filteredQuestions]);

  const activeQuestion =
    activeIndex >= 0 ? filteredQuestions[activeIndex] : null;

  const handleToggleComplete = (
    e: React.MouseEvent,
    questionId: string
  ) => {
    e.stopPropagation();
    toggleQuestionCompleted(questionId);
    setCompletedIds(getCompletedQuestionIds());
    onProgressUpdated?.();
  };

  const resetFilters = () => {
    setSelectedSubject('ALL');
    setSelectedTopic('ALL');
    setMinDifficulty(1);
    setMaxDifficulty(10);
    setSearchQuery('');
    setSortBy('year_desc');
  };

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
          setCompletedIds(getCompletedQuestionIds());
          onProgressUpdated?.();
        }}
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
            onClick={() => setSelectedSubject('ALL')}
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
              onClick={() => setSelectedSubject(subj)}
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
              placeholder="Zoek trefwoord, begrip of brontekst..."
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
                  {topic}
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
      </section>

      {/* Question Cards List */}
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
        <div className="grid grid-cols-1 gap-3">
          {filteredQuestions.map((q) => {
            const isDone = completedIds.has(q.id);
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
                      onClick={(e) => handleToggleComplete(e, q.id)}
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
      )}
    </div>
  );
}

export default QuestionBankView;
