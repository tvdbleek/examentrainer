'use client';

import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Circle,
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

import { usePublishExamContext } from '@/components/AiContextProvider';
import { MathMarkdown } from '@/components/MathMarkdown';
import { buildPracticeSetContextSnapshot } from '@/lib/aiContextPrompt';
import { BsmDomain, buildFallbackQuestions } from '@/lib/bsmFallback';
import {
  getCompletedQuestionIds,
  toggleQuestionCompleted,
} from '@/lib/progressStorage';
import { IS_STATIC_EXPORT } from '@/lib/staticConfig';
import { cn } from '@/lib/utils';
import { Question, SUBJECT_TOPICS } from '@/types/exam';

const BSM_DOMAINS = SUBJECT_TOPICS['BSM'];

function getAnchorLabel(diff: number): string {
  if (diff <= 2) return 'Instap';
  if (diff <= 4) return 'Basis';
  if (diff <= 6) return 'Gemiddeld examenniveau';
  if (diff <= 8) return 'Uitdagend';
  return 'Topniveau';
}

export interface BsmGeneratorViewProps {
  onProgressUpdated?: () => void;
}

export function BsmGeneratorView({ onProgressUpdated }: BsmGeneratorViewProps) {
  const [domain, setDomain] = useState<string>(BSM_DOMAINS[0]);
  const [difficulty, setDifficulty] = useState<number>(6);
  const [count, setCount] = useState<number>(2);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [sourceTag, setSourceTag] = useState<'gemini' | 'fallback' | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [expandedAnswers, setExpandedAnswers] = useState<Record<string, boolean>>({});
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());

  const bsmContextSnapshot = useMemo(() => {
    if (questions.length === 0) {
      return null;
    }
    const topic = questions[0]?.topic ?? domain;
    return buildPracticeSetContextSnapshot({
      id: `bsm-${domain}-${difficulty}`,
      label: `BSM • ${topic} (${questions.length} vragen)`,
      subject: 'BSM',
      topic,
      questions,
    });
  }, [questions, domain, difficulty]);

  usePublishExamContext('bsm-studio', bsmContextSnapshot);

  useEffect(() => {
    setCompletedIds(getCompletedQuestionIds());
  }, []);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);

    try {
      if (IS_STATIC_EXPORT) {
        const generated = buildFallbackQuestions(
          domain as BsmDomain,
          difficulty,
          count
        );
        setQuestions(generated);
        setSourceTag('fallback');
        setExpandedAnswers({});
        return;
      }

      const response = await fetch('/api/generate-bsm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain, difficulty, count }),
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data?.error ?? `Fout bij genereren (HTTP ${response.status}).`);
      }

      setQuestions(Array.isArray(data.questions) ? data.questions : []);
      setSourceTag(data.source === 'gemini' ? 'gemini' : 'fallback');
      setExpandedAnswers({});
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Kon geen BSM-opgaven genereren.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleToggleComplete = (questionId: string) => {
    toggleQuestionCompleted(questionId);
    setCompletedIds(getCompletedQuestionIds());
    onProgressUpdated?.();
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={handleGenerate}
        className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-[var(--accent-primary)]" />
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                BSM Oefenstudio (VWO Syllabus)
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Genereer realistische BSM-casusvragen over de 4 officiële domeinen met beoordelingsmodel.
              </p>
            </div>
          </div>

          {sourceTag && (
            <span className="rounded-full border border-[var(--border-color)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-primary)]">
              {sourceTag === 'gemini'
                ? 'Gegenereerd met Gemini AI'
                : 'Syllabus-templatebank'}
            </span>
          )}
        </div>

        {/* 4 BSM Domain Buttons */}
        <div>
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
            Kies VWO-BSM Syllabusdomein
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {BSM_DOMAINS.map((dom) => (
              <button
                key={dom}
                type="button"
                onClick={() => setDomain(dom)}
                className={cn(
                  'rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition',
                  domain === dom
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white shadow-sm'
                    : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                )}
              >
                {dom}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div className="sm:col-span-2">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Moeilijkheidsniveau (1–10)
              </span>
              <span className="font-bold text-[var(--accent-primary)]">
                Niveau {difficulty}/10 &mdash; {getAnchorLabel(difficulty)}
              </span>
            </div>
            <input
              type="range"
              aria-label="BSM moeilijkheidsgraad"
              min={1}
              max={10}
              step={1}
              value={difficulty}
              onChange={(e) => setDifficulty(Number(e.target.value))}
              className="w-full accent-[var(--accent-primary)]"
            />
            <div className="flex justify-between text-[10px] text-[var(--text-secondary)]">
              <span>1 (Instap)</span>
              <span>5 (Gemiddeld)</span>
              <span>10 (Topniveau)</span>
            </div>
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1">
              <label
                htmlFor="bsm-count"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
              >
                Aantal vragen
              </label>
              <select
                id="bsm-count"
                value={count}
                onChange={(e) => setCount(Number(e.target.value))}
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 1 ? 'vraag' : 'vragen'}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={loading}
              data-testid="generate-bsm-btn"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Sparkles className="h-4 w-4" />
              )}
              Genereer
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
          >
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </form>

      {/* Generated BSM Questions */}
      {questions.length > 0 && (
        <div className="space-y-4" data-testid="bsm-results">
          {questions.map((q) => {
            const isExpanded = expandedAnswers[q.id] ?? false;
            const isDone = completedIds.has(q.id);

            return (
              <article
                key={q.id}
                className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[var(--accent-primary)] px-2.5 py-0.5 text-xs font-bold text-white">
                      Vraag {q.question_number}
                    </span>
                    <span className="rounded bg-[var(--bg-surface-muted)] px-2.5 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                      {q.max_points}p
                    </span>
                    <span className="rounded bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent-primary)]">
                      {q.topic}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)]">
                      Niveau {q.difficulty_level}/10 ({q.difficulty_category})
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleToggleComplete(q.id)}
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
                        ✓ Voltooid
                      </>
                    ) : (
                      <>
                        <Circle className="h-3.5 w-3.5" />
                        Markeer voltooid
                      </>
                    )}
                  </button>
                </div>

                {q.group_title && (
                  <h3 className="text-sm font-bold text-[var(--text-primary)]">
                    {q.group_title}
                  </h3>
                )}

                {q.intro_text && (
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3.5 text-sm">
                    <MathMarkdown content={q.intro_text} />
                  </div>
                )}

                <div className="text-base text-[var(--text-primary)]">
                  <MathMarkdown content={q.question_text} />
                </div>

                {q.subtopics.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {q.subtopics.map((sub) => (
                      <span
                        key={sub}
                        className="rounded-full border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-0.5 text-[11px] text-[var(--text-secondary)]"
                      >
                        {sub}
                      </span>
                    ))}
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedAnswers((prev) => ({
                        ...prev,
                        [q.id]: !isExpanded,
                      }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)]"
                  >
                    {isExpanded ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        Verberg modelantwoord &amp; rubric
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        Toon modelantwoord &amp; rubric
                      </>
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-3 space-y-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-4">
                      <div>
                        <div className="mb-1 text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                          Modeluitwerking
                        </div>
                        <div className="text-sm">
                          <MathMarkdown content={q.model_answer} />
                        </div>
                      </div>

                      <div>
                        <div className="mb-1.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                          Beoordelingsmodel ({q.max_points} punten)
                        </div>
                        <div className="divide-y divide-[var(--border-color)] rounded border border-[var(--border-color)] bg-[var(--bg-surface)]">
                          {q.rubric.map((crit, idx) => (
                            <div
                              key={idx}
                              className="flex items-start justify-between gap-3 px-3 py-2 text-xs sm:text-sm"
                            >
                              <div className="flex-1">
                                <MathMarkdown content={crit.criterion} inline />
                              </div>
                              <span className="shrink-0 font-bold text-[var(--accent-primary)]">
                                {crit.points}p
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default BsmGeneratorView;
