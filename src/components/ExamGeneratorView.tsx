'use client';

import {
  AlertCircle,
  Download,
  ExternalLink,
  FileCheck,
  FileText,
  Loader2,
  Sparkles,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

import { usePublishExamContext } from '@/components/AiContextProvider';
import { MathMarkdown } from '@/components/MathMarkdown';
import { buildGeneratedExamContextSnapshot } from '@/lib/aiContextPrompt';
import {
  getAnswersPdfFilename,
  getTestPdfFilename,
} from '@/lib/examPdfHelpers';
import {
  getCompletedQuestionIds,
  getRecentGeneratedExams,
  saveGeneratedExam,
} from '@/lib/progressStorage';
import {
  InsufficientQuestionsError,
  formatTopicOptionLabel,
  generateExam,
  getTopicStatsForSubject,
} from '@/lib/questionBank';
import { IS_STATIC_EXPORT, withBasePath } from '@/lib/staticConfig';
import { cn } from '@/lib/utils';
import {
  Exam,
  ExamGeneratorConfig,
  GeneratedExam,
  QuestionSortOrder,
  SUBJECTS,
  SUBJECT_TOPICS,
  Subject,
} from '@/types/exam';

export interface ExamGeneratorViewProps {
  exams: Exam[];
}

export function ExamGeneratorView({ exams }: ExamGeneratorViewProps) {
  const [subject, setSubject] = useState<Subject>('Natuurkunde');
  const [mode, setMode] = useState<'balanced' | 'custom' | 'topic_practice'>('balanced');
  const [sortOrder, setSortOrder] = useState<'year_desc' | 'year_asc'>('year_desc');
  const [selectedTopics, setSelectedTopics] = useState<string[]>([
    ...SUBJECT_TOPICS['Natuurkunde'],
  ]);
  const [minDiff, setMinDiff] = useState<number>(1);
  const [maxDiff, setMaxDiff] = useState<number>(10);
  const [targetCount, setTargetCount] = useState<number>(10);
  const [targetPointsInput, setTargetPointsInput] = useState<string>('');
  const [excludeCompleted, setExcludeCompleted] = useState<boolean>(false);

  const [generatedExam, setGeneratedExam] = useState<GeneratedExam | null>(null);
  const [recentExams, setRecentExams] = useState<GeneratedExam[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [downloadingKind, setDownloadingKind] = useState<'test' | 'answers' | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    setRecentExams(getRecentGeneratedExams());
  }, []);

  useEffect(() => {
    const topics = SUBJECT_TOPICS[subject];
    setSelectedTopics(
      mode === 'topic_practice' ? (topics.length > 0 ? [topics[0]] : []) : [...topics]
    );
    setErrorMsg(null);
  }, [subject, mode]);

  const subjectTopics = useMemo(() => SUBJECT_TOPICS[subject], [subject]);
  const topicStats = useMemo(
    () => getTopicStatsForSubject(exams, subject),
    [exams, subject]
  );

  const generatedExamContextSnapshot = useMemo(() => {
    if (!generatedExam) {
      return null;
    }
    return buildGeneratedExamContextSnapshot(generatedExam);
  }, [generatedExam]);

  usePublishExamContext('generated-exam', generatedExamContextSnapshot);

  const toggleTopic = (topic: string) => {
    setSelectedTopics((prev) =>
      prev.includes(topic) ? prev.filter((t) => t !== topic) : [...prev, topic]
    );
  };

  const handleGenerate = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setPdfError(null);

    if ((mode === 'custom' || mode === 'topic_practice') && selectedTopics.length === 0) {
      setErrorMsg('Selecteer minimaal één domein voor deze toets.');
      return;
    }

    const parsedTargetPoints =
      mode !== 'topic_practice' && targetPointsInput.trim() !== ''
        ? Number(targetPointsInput)
        : null;

    if (
      parsedTargetPoints !== null &&
      (!Number.isFinite(parsedTargetPoints) || parsedTargetPoints <= 0)
    ) {
      setErrorMsg('Doelpuntenaantal moet een positief getal zijn.');
      return;
    }

    const config: ExamGeneratorConfig = {
      subject,
      mode,
      topics: mode === 'balanced' ? [...subjectTopics] : selectedTopics,
      difficulty_range: [Math.min(minDiff, maxDiff), Math.max(minDiff, maxDiff)],
      target_question_count:
        mode === 'topic_practice'
          ? null
          : Math.min(40, Math.max(1, Math.round(targetCount || 10))),
      target_points:
        parsedTargetPoints !== null ? Math.round(parsedTargetPoints) : null,
      exclude_completed: excludeCompleted,
      ...(mode === 'topic_practice'
        ? { sort_order: sortOrder as QuestionSortOrder }
        : {}),
    };

    try {
      const completedIds = getCompletedQuestionIds();
      const result = generateExam(exams, config, completedIds);
      saveGeneratedExam(result);
      setGeneratedExam(result);
      setRecentExams(getRecentGeneratedExams());
    } catch (err) {
      if (err instanceof InsufficientQuestionsError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Kon geen oefentoets samenstellen met deze instellingen.');
      }
    }
  };

  const handleDownloadPdf = async (kind: 'test' | 'answers') => {
    if (!generatedExam) return;
    setDownloadingKind(kind);
    setPdfError(null);

    const filename =
      kind === 'test'
        ? getTestPdfFilename(generatedExam.subject, generatedExam.id)
        : getAnswersPdfFilename(generatedExam.subject, generatedExam.id);

    try {
      if (IS_STATIC_EXPORT) {
        saveGeneratedExam(generatedExam);
        const printUrl = withBasePath(
          `/print/${kind}?id=${encodeURIComponent(generatedExam.id)}&autoprint=1`
        );
        window.open(printUrl, '_blank', 'noopener,noreferrer');
        return;
      }

      const response = await fetch('/api/export-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, exam: generatedExam }),
      });

      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(
          errBody?.error ?? `PDF-export mislukt (HTTP ${response.status}).`
        );
      }

      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? `${err.message} Gebruik eventueel de printweergave als alternatief.`
          : 'PDF-generatie mislukt. Gebruik de printweergave als alternatief.'
      );
    } finally {
      setDownloadingKind(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Config Form */}
        <form
          onSubmit={handleGenerate}
          className="lg:col-span-5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
            <Sparkles className="h-5 w-5 text-[var(--accent-primary)]" />
            <div>
              <h2 className="text-base font-bold text-[var(--text-primary)]">
                CvTE Toetsgenerator
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Stel een unieke oefentoets samen met twee A4 PDF-exports.
              </p>
            </div>
          </div>

          <div>
            <label
              htmlFor="gen-subject"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
            >
              Vak
            </label>
            <select
              id="gen-subject"
              value={subject}
              onChange={(e) => setSubject(e.target.value as Subject)}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
            >
              {SUBJECTS.map((subj) => (
                <option key={subj} value={subj}>
                  {subj}
                </option>
              ))}
            </select>
          </div>

          {/* Mode selector */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Samenstellingsmodus
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setMode('balanced')}
                className={cn(
                  'rounded-lg border px-3 py-2 text-xs font-semibold transition',
                  mode === 'balanced'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                    : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)]'
                )}
              >
                Gebalanceerd (alle domeinen)
              </button>
              <button
                type="button"
                onClick={() => setMode('custom')}
                className={cn(
                  'rounded-lg border px-3 py-2 text-xs font-semibold transition',
                  mode === 'custom'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                    : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)]'
                )}
              >
                Zelf domeinen kiezen
              </button>
              <button
                type="button"
                data-testid="mode-topic-practice-btn"
                onClick={() => setMode('topic_practice')}
                className={cn(
                  'rounded-lg border px-3 py-2 text-xs font-semibold transition',
                  mode === 'topic_practice'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                    : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)]'
                )}
              >
                Alle onderwerpvragen (op jaar)
              </button>
            </div>
          </div>

          {(mode === 'custom' || mode === 'topic_practice') && (
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                  Syllabusdomeinen
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedTopics(
                      selectedTopics.length === subjectTopics.length
                        ? []
                        : [...subjectTopics]
                    )
                  }
                  className="text-xs font-medium text-[var(--accent-primary)] hover:underline"
                >
                  {selectedTopics.length === subjectTopics.length
                    ? 'Deselecteer alles'
                    : 'Selecteer alles'}
                </button>
              </div>
              <div className="space-y-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                {subjectTopics.map((topic) => (
                  <label
                    key={topic}
                    className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-primary)]"
                  >
                    <input
                      type="checkbox"
                      checked={selectedTopics.includes(topic)}
                      onChange={() => toggleTopic(topic)}
                      className="h-4 w-4 accent-[var(--accent-primary)]"
                    />
                    <span>{formatTopicOptionLabel(topic, topicStats.get(topic))}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          {/* Difficulty Range */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="gen-min-diff"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
              >
                Min. niveau (1–10)
              </label>
              <input
                id="gen-min-diff"
                type="number"
                min={1}
                max={10}
                value={minDiff}
                onChange={(e) => setMinDiff(Number(e.target.value))}
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
            <div>
              <label
                htmlFor="gen-max-diff"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
              >
                Max. niveau (1–10)
              </label>
              <input
                id="gen-max-diff"
                type="number"
                min={1}
                max={10}
                value={maxDiff}
                onChange={(e) => setMaxDiff(Number(e.target.value))}
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
              />
            </div>
          </div>

          {/* Question count & optional target points OR uncapped topic_practice sort */}
          {mode === 'topic_practice' ? (
            <div className="space-y-3">
              <div
                data-testid="uncapped-limit-notice"
                className="rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-soft)] px-3 py-2.5 text-xs font-semibold text-[var(--accent-primary)]"
              >
                Alle beschikbare vragen (geen limiet) — gesorteerd op examenjaar.
              </div>
              <div>
                <label
                  htmlFor="gen-sort-order"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                >
                  Jaarsortering
                </label>
                <select
                  id="gen-sort-order"
                  value={sortOrder}
                  onChange={(e) =>
                    setSortOrder(e.target.value as 'year_desc' | 'year_asc')
                  }
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
                >
                  <option value="year_desc">Nieuwste jaar eerst</option>
                  <option value="year_asc">Oudste jaar eerst</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="gen-count"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                >
                  Aantal vragen (max 40)
                </label>
                <input
                  id="gen-count"
                  type="number"
                  min={1}
                  max={40}
                  value={targetCount}
                  onChange={(e) => setTargetCount(Number(e.target.value))}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
              <div>
                <label
                  htmlFor="gen-points"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
                >
                  Max. punten (optioneel)
                </label>
                <input
                  id="gen-points"
                  type="number"
                  min={1}
                  placeholder="Bijv. 45"
                  value={targetPointsInput}
                  onChange={(e) => setTargetPointsInput(e.target.value)}
                  className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2.5 text-sm text-[var(--text-primary)]">
            <input
              type="checkbox"
              checked={excludeCompleted}
              onChange={(e) => setExcludeCompleted(e.target.checked)}
              className="h-4 w-4 accent-[var(--accent-primary)]"
            />
            <span>Alleen nog niet voltooide vragen opnemen</span>
          </label>

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="submit"
            data-testid="generate-exam-btn"
            className="w-full rounded-lg bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-[var(--accent-hover)] transition"
          >
            Genereer oefentoets
          </button>

          {recentExams.length > 0 && (
            <div className="border-t border-[var(--border-color)] pt-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Recent gegenereerd
              </div>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {recentExams.slice(0, 5).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setGeneratedExam(item)}
                    className="flex w-full items-center justify-between rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-left text-xs hover:border-[var(--accent-primary)]"
                  >
                    <span className="font-semibold text-[var(--text-primary)]">
                      {item.subject} &bull; {item.id}
                    </span>
                    <span className="text-[var(--text-secondary)]">
                      {item.questions.length} vragen / {item.total_points}p
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </form>

        {/* Generated Exam Summary & PDF Actions */}
        <div className="lg:col-span-7 space-y-4">
          {!generatedExam ? (
            <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-10 text-center">
              <FileText className="mx-auto h-10 w-10 text-[var(--text-secondary)] opacity-60" />
              <h3 className="mt-3 text-base font-bold text-[var(--text-primary)]">
                Nog geen toets gegenereerd
              </h3>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                Kies links een vak en instellingen om een oefentoets met CvTE-normering en twee A4 PDF&apos;s te maken.
              </p>
            </div>
          ) : (
            <div
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm space-y-5"
              data-testid="generated-exam-summary"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border-color)] pb-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                    Oefentoets ID: {generatedExam.id}
                  </div>
                  <h3 className="text-xl font-bold text-[var(--text-primary)]">
                    VWO {generatedExam.subject} — Samengestelde Oefentoets
                  </h3>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleDownloadPdf('test')}
                    disabled={downloadingKind !== null}
                    data-testid="download-test-pdf-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--accent-hover)] disabled:opacity-60"
                  >
                    {downloadingKind === 'test' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4" />
                    )}
                    Download Toets PDF
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDownloadPdf('answers')}
                    disabled={downloadingKind !== null}
                    data-testid="download-answers-pdf-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary)] hover:opacity-90 disabled:opacity-60"
                  >
                    {downloadingKind === 'answers' ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FileCheck className="h-4 w-4" />
                    )}
                    Download Antwoorden PDF
                  </button>
                </div>
              </div>

              {pdfError && (
                <div
                  role="alert"
                  className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                >
                  {pdfError}
                </div>
              )}

              {/* Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                  <div className="text-xs text-[var(--text-secondary)]">Vragen</div>
                  <div className="text-lg font-bold text-[var(--text-primary)]">
                    {generatedExam.questions.length}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                  <div className="text-xs text-[var(--text-secondary)]">Totaal punten</div>
                  <div className="text-lg font-bold text-[var(--text-primary)]">
                    {generatedExam.total_points}p
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                  <div className="text-xs text-[var(--text-secondary)]">Gem. niveau</div>
                  <div className="text-lg font-bold text-[var(--text-primary)]">
                    {generatedExam.average_difficulty} / 10
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                  <div className="text-xs text-[var(--text-secondary)]">Tijdsduur</div>
                  <div className="text-lg font-bold text-[var(--text-primary)]">
                    {generatedExam.recommended_duration_minutes} min
                  </div>
                </div>
              </div>

              {/* Passing scores for 5,5 */}
              <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface-muted)] p-3.5">
                <div className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
                  Cesuur voor cijfer 5,5 (CvTE N-term)
                </div>
                <div className="grid grid-cols-3 gap-3 text-center text-sm">
                  <div className="rounded-md bg-[var(--bg-surface)] p-2 border border-[var(--border-color)]">
                    <div className="text-xs text-[var(--text-secondary)]">N = 0,5</div>
                    <div className="font-bold text-[var(--text-primary)]">
                      {generatedExam.passing_scores.n_0_5} / {generatedExam.total_points} pt
                    </div>
                  </div>
                  <div className="rounded-md bg-[var(--bg-surface)] p-2 border border-[var(--border-color)]">
                    <div className="text-xs text-[var(--text-secondary)]">N = 1,0</div>
                    <div className="font-bold text-[var(--text-primary)]">
                      {generatedExam.passing_scores.n_1_0} / {generatedExam.total_points} pt
                    </div>
                  </div>
                  <div className="rounded-md bg-[var(--bg-surface)] p-2 border border-[var(--border-color)]">
                    <div className="text-xs text-[var(--text-secondary)]">N = 1,5</div>
                    <div className="font-bold text-[var(--text-primary)]">
                      {generatedExam.passing_scores.n_1_5} / {generatedExam.total_points} pt
                    </div>
                  </div>
                </div>
              </div>

              {/* Fallback Print Links */}
              <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
                <span>Alternatieve printweergave:</span>
                <a
                  href={
                    IS_STATIC_EXPORT
                      ? withBasePath(
                          `/print/test?id=${encodeURIComponent(generatedExam.id)}`
                        )
                      : `/print/test/${encodeURIComponent(generatedExam.id)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                >
                  Toets openen <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href={
                    IS_STATIC_EXPORT
                      ? withBasePath(
                          `/print/answers?id=${encodeURIComponent(generatedExam.id)}`
                        )
                      : `/print/answers/${encodeURIComponent(generatedExam.id)}`
                  }
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-[var(--accent-primary)] hover:underline"
                >
                  Correctievoorschrift openen <ExternalLink className="h-3 w-3" />
                </a>
              </div>

              {/* Sequential Question Preview */}
              <div className="space-y-3 border-t border-[var(--border-color)] pt-4">
                <h4 className="text-sm font-bold text-[var(--text-primary)]">
                  Opgaven in deze toets ({generatedExam.questions.length})
                </h4>
                {generatedExam.questions.map((q) => (
                  <div
                    key={q.id}
                    className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5"
                  >
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[var(--accent-primary)]">
                        Vraag {q.display_number} ({q.max_points}p) &bull; {q.topic}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {q.year} tv{q.period} &bull; Bron: {q.exam_title} (orig. vraag {q.question_number}) &bull; Niveau {q.difficulty_level}/10
                      </span>
                    </div>
                    <div className="text-sm text-[var(--text-primary)]">
                      <MathMarkdown content={q.question_text} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ExamGeneratorView;
