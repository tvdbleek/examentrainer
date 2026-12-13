'use client';

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronLeft,
  Eye,
  EyeOff,
  FileText,
  FlaskConical,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

import { useAiChatContext, usePublishExamContext } from '@/components/AiContextProvider';
import { MathMarkdown } from '@/components/MathMarkdown';
import { WorksheetCanvas } from '@/components/WorksheetCanvas';
import { BinasSidebar } from '@/components/sidebars/BinasSidebar';
import { FormulaCardSidebar } from '@/components/sidebars/FormulaCardSidebar';
import { buildQuestionContextSnapshot } from '@/lib/aiContextPrompt';
import {
  getQuestionProgress,
  saveQuestionProgress,
  toggleQuestionCompleted,
} from '@/lib/progressStorage';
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
}

const FORMULA_SUBJECTS: readonly Subject[] = ['Wiskunde B', 'Wiskunde D'];
const BINAS_SUBJECTS: readonly Subject[] = ['Natuurkunde', 'Scheikunde', 'Biologie'];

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
}: QuestionDetailViewProps) {
  const [showAnswer, setShowAnswer] = useState(false);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [checkedCriteria, setCheckedCriteria] = useState<boolean[]>([]);
  const [completed, setCompleted] = useState(false);
  const [selfScore, setSelfScore] = useState<number | null>(null);
  const [showFormulaSidebar, setShowFormulaSidebar] = useState(false);
  const [showBinasSidebar, setShowBinasSidebar] = useState(false);
  const { isChatOpen, closeChat } = useAiChatContext();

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

  useEffect(() => {
    const saved: QuestionProgress | null = getQuestionProgress(question.id);
    setCompleted(saved?.completed ?? false);
    setSelfScore(saved?.self_score ?? null);
    setCheckedCriteria(question.rubric.map(() => false));
    setShowAnswer(false);
    setSelectedOption(null);
  }, [question.id, question.rubric]);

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
    saveQuestionProgress({
      question_id: question.id,
      completed: existing?.completed ?? completed,
      self_score: newScore,
      completed_at: existing?.completed_at ?? null,
      notes: existing?.notes ?? null,
      canvas_annotation_data_url: existing?.canvas_annotation_data_url ?? null,
    });
  };

  const handleToggleCompleted = () => {
    const nextCompleted = !completed;
    const scoreToSave = selfScore !== null ? selfScore : rubricAwardedTotal;
    toggleQuestionCompleted(question.id, nextCompleted, scoreToSave);
    setCompleted(nextCompleted);
    onProgressChange?.(question.id, nextCompleted);
  };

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

      {/* Main Content Layout: 2-pane split-screen for language texts or context-linked questions */}
      {isLanguageSplit || hasContext ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          {renderContextPane()}
          {renderQuestionPane()}
        </div>
      ) : (
        renderQuestionPane()
      )}

      {/* Science Sidebars */}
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
    </div>
  );
}

export default QuestionDetailView;
