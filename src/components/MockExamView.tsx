'use client';

import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Download,
  FileCheck,
  FlaskConical,
  Pause,
  Play,
  RotateCcw,
  Save,
} from 'lucide-react';
import React, { useEffect, useMemo, useState } from 'react';

import { useAiChatContext, usePublishExamContext } from '@/components/AiContextProvider';
import { useAuth } from '@/components/AuthProvider';
import { MathMarkdown } from '@/components/MathMarkdown';
import { WorksheetCanvas } from '@/components/WorksheetCanvas';
import { BinasSidebar } from '@/components/sidebars/BinasSidebar';
import { FormulaCardSidebar } from '@/components/sidebars/FormulaCardSidebar';
import { buildMockExamContextSnapshot } from '@/lib/aiContextPrompt';
import { calculateCvteGrade, formatDutchGrade } from '@/lib/cvte';
import {
  getAnswersPdfFilename,
  getTestPdfFilename,
} from '@/lib/examPdfHelpers';
import {
  MockExamAttempt,
  getMockExamAttempts,
  saveMockExamAttempt,
} from '@/lib/progressStorage';
import { compareExamsCanonical, isQuestionExcluded } from '@/lib/questionBank';
import { IS_STATIC_EXPORT, withBasePath } from '@/lib/staticConfig';
import { cn } from '@/lib/utils';
import { Exam, Question, Subject } from '@/types/exam';

export interface MockExamViewProps {
  exams: Exam[];
  onProgressUpdated?: () => void;
}

const FORMULA_SUBJECTS: readonly Subject[] = ['Wiskunde B', 'Wiskunde D'];
const BINAS_SUBJECTS: readonly Subject[] = ['Natuurkunde', 'Scheikunde', 'Biologie'];

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(clamped / 3600);
  const minutes = Math.floor((clamped % 3600) / 60);
  const seconds = clamped % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
}

export function MockExamView({ exams, onProgressUpdated }: MockExamViewProps) {
  const playableExams = useMemo(() => {
    return exams
      .filter((ex) => ex.questions.some((q) => !isQuestionExcluded(q, ex)))
      .sort(compareExamsCanonical);
  }, [exams]);

  const [selectedExamId, setSelectedExamId] = useState<string>(
    () => playableExams[0]?.id ?? ''
  );
  const [secondsLeft, setSecondsLeft] = useState<number>(0);
  const [timerRunning, setTimerRunning] = useState<boolean>(false);
  const [nTerm, setNTerm] = useState<number>(1.0);
  const [rubricChecks, setRubricChecks] = useState<Record<string, boolean[]>>({});
  const [manualScores, setManualScores] = useState<Record<string, number>>({});
  const [showAnswersFor, setShowAnswersFor] = useState<Record<string, boolean>>({});
  const [attempts, setAttempts] = useState<MockExamAttempt[]>([]);
  const [savedNotice, setSavedNotice] = useState<boolean>(false);
  const [downloadingKind, setDownloadingKind] = useState<'test' | 'answers' | null>(null);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [showFormulaSidebar, setShowFormulaSidebar] = useState(false);
  const [showBinasSidebar, setShowBinasSidebar] = useState(false);
  const { isChatOpen, closeChat } = useAiChatContext();
  const { notifyProgressChanged } = useAuth();

  useEffect(() => {
    setAttempts(getMockExamAttempts());
  }, []);

  useEffect(() => {
    if (
      playableExams.length > 0 &&
      !playableExams.some((e) => e.id === selectedExamId)
    ) {
      setSelectedExamId(playableExams[0].id);
    } else if (playableExams.length === 0 && selectedExamId !== '') {
      setSelectedExamId('');
    }
  }, [playableExams, selectedExamId]);

  const selectedExam = useMemo(
    () => playableExams.find((e) => e.id === selectedExamId) ?? null,
    [playableExams, selectedExamId]
  );

  // Filter out any copyright-restricted items and compute safe contexts
  const safeQuestions = useMemo(() => {
    if (!selectedExam) return [];
    return selectedExam.questions.filter((q) => !isQuestionExcluded(q, selectedExam));
  }, [selectedExam]);

  const displayedMaxPoints = useMemo(
    () => safeQuestions.reduce((acc, q) => acc + q.max_points, 0),
    [safeQuestions]
  );

  const isPartialExam = useMemo(() => {
    if (!selectedExam) return false;
    return (
      displayedMaxPoints < selectedExam.max_points ||
      safeQuestions.length < selectedExam.questions.length
    );
  }, [selectedExam, displayedMaxPoints, safeQuestions.length]);

  const mockExamContextSnapshot = useMemo(() => {
    if (!selectedExam || safeQuestions.length === 0) {
      return null;
    }
    return buildMockExamContextSnapshot(
      selectedExam,
      safeQuestions,
      displayedMaxPoints,
      nTerm
    );
  }, [selectedExam, safeQuestions, displayedMaxPoints, nTerm]);

  usePublishExamContext('mock-exam', mockExamContextSnapshot);

  useEffect(() => {
    if (isChatOpen) {
      setShowFormulaSidebar(false);
      setShowBinasSidebar(false);
    }
  }, [isChatOpen]);

  // Reset state when switching exam
  useEffect(() => {
    if (!selectedExam) return;
    setSecondsLeft(selectedExam.duration_minutes * 60);
    setTimerRunning(false);
    setNTerm(selectedExam.n_term ?? 1.0);
    setRubricChecks({});
    setManualScores({});
    setShowAnswersFor({});
    setSavedNotice(false);
    setPdfError(null);
  }, [selectedExam]);

  // Countdown tick
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const getQuestionScore = (q: Question): number => {
    if (manualScores[q.id] !== undefined) {
      return Math.min(q.max_points, Math.max(0, manualScores[q.id]));
    }
    const checks = rubricChecks[q.id];
    if (!checks) return 0;
    return q.rubric.reduce(
      (sum, crit, idx) => sum + (checks[idx] ? crit.points : 0),
      0
    );
  };

  const totalScore = useMemo(
    () => safeQuestions.reduce((acc, q) => acc + getQuestionScore(q), 0),
    [safeQuestions, manualScores, rubricChecks]
  );

  const computedGrade = useMemo(() => {
    if (displayedMaxPoints <= 0) return 1.0;
    return calculateCvteGrade(totalScore, displayedMaxPoints, nTerm);
  }, [totalScore, displayedMaxPoints, nTerm]);

  const handleToggleCriterion = (q: Question, idx: number) => {
    const current = rubricChecks[q.id] ?? q.rubric.map(() => false);
    const next = [...current];
    next[idx] = !next[idx];
    setRubricChecks((prev) => ({ ...prev, [q.id]: next }));

    const nextScore = q.rubric.reduce(
      (sum, crit, i) => sum + (next[i] ? crit.points : 0),
      0
    );
    setManualScores((prev) => ({ ...prev, [q.id]: nextScore }));
  };

  const handleSaveAttempt = () => {
    if (!selectedExam || displayedMaxPoints <= 0) return;
    const elapsedSeconds = Math.max(
      0,
      selectedExam.duration_minutes * 60 - secondsLeft
    );
    const attempt: MockExamAttempt = {
      id: `attempt-${Date.now()}`,
      exam_id: selectedExam.id,
      exam_title: selectedExam.title,
      subject: selectedExam.subject,
      score: totalScore,
      max_points: displayedMaxPoints,
      n_term: nTerm,
      grade: computedGrade,
      duration_seconds: elapsedSeconds,
      completed_at: new Date().toISOString(),
    };
    const next = saveMockExamAttempt(attempt);
    setAttempts(next);
    notifyProgressChanged();
    onProgressUpdated?.();
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleDownloadPdf = async (kind: 'test' | 'answers') => {
    if (!selectedExam) return;
    setDownloadingKind(kind);
    setPdfError(null);

    const sanitizedExam: Exam = {
      ...selectedExam,
      contexts: selectedExam.contexts.filter((c) => !c.copyright_restricted),
      questions: safeQuestions,
      max_points: displayedMaxPoints > 0 ? displayedMaxPoints : selectedExam.max_points,
    };

    const filename =
      kind === 'test'
        ? getTestPdfFilename(selectedExam.subject, selectedExam.id)
        : getAnswersPdfFilename(selectedExam.subject, selectedExam.id);

    try {
      if (IS_STATIC_EXPORT) {
        const printUrl = withBasePath(
          `/print/${kind}?id=${encodeURIComponent(selectedExam.id)}&autoprint=1`
        );
        window.open(printUrl, '_blank', 'noopener,noreferrer');
        return;
      }

      const response = await fetch('/api/export-pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind, exam: sanitizedExam }),
      });
      if (!response.ok) {
        const errBody = await response.json().catch(() => null);
        throw new Error(
          errBody?.error ?? `PDF-export mislukt (HTTP ${response.status}).`
        );
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setPdfError(
        err instanceof Error
          ? `${err.message} Probeer het opnieuw of open de toets via de Toetsgenerator.`
          : 'PDF-generatie mislukt.'
      );
    } finally {
      setDownloadingKind(null);
    }
  };

  if (playableExams.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-10 text-center">
        <Clock className="mx-auto h-10 w-10 text-[var(--text-secondary)] opacity-60" />
        <h2 className="mt-3 text-base font-bold text-[var(--text-primary)]">
          Geen oefenexamens beschikbaar
        </h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Zodra /data/exams/*.json gevuld is met officiële examens, kun je ze hier integraal met timer en CvTE-normering maken.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header / Exam Selector & Timer Bar */}
      <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-[240px] flex-1">
            <label
              htmlFor="mock-exam-select"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]"
            >
              Kies officieel of syllabus-examen
            </label>
            <select
              id="mock-exam-select"
              value={selectedExamId}
              onChange={(e) => setSelectedExamId(e.target.value)}
              className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-sm font-medium text-[var(--text-primary)]"
            >
              {playableExams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.subject} &bull; {ex.title} ({ex.duration_minutes} min)
                </option>
              ))}
            </select>
          </div>

          {/* Countdown Timer */}
          {selectedExam && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface-muted)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <Clock className="h-5 w-5 text-[var(--accent-primary)]" />
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                    Resterende tijd ({selectedExam.duration_minutes} min)
                  </div>
                  <div
                    className="font-mono text-xl font-bold text-[var(--text-primary)]"
                    data-testid="mock-exam-timer"
                  >
                    {formatCountdown(secondsLeft)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setTimerRunning((prev) => !prev)}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                >
                  {timerRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pauze
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Start
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setSecondsLeft(selectedExam.duration_minutes * 60);
                  }}
                  aria-label="Reset timer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-page)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Tools & PDF actions */}
        {selectedExam && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
            <div className="flex flex-wrap items-center gap-2">
              {FORMULA_SUBJECTS.includes(selectedExam.subject) && (
                <button
                  type="button"
                  onClick={() => {
                    closeChat();
                    setShowBinasSidebar(false);
                    setShowFormulaSidebar((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)]"
                >
                  <BookOpen className="h-4 w-4" />
                  Formulekaart
                </button>
              )}
              {BINAS_SUBJECTS.includes(selectedExam.subject) && (
                <button
                  type="button"
                  onClick={() => {
                    closeChat();
                    setShowFormulaSidebar(false);
                    setShowBinasSidebar((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--accent-soft)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary)]"
                >
                  <FlaskConical className="h-4 w-4" />
                  Binas
                </button>
              )}
              <span className="text-xs text-[var(--text-secondary)]">
                {safeQuestions.length} opgaven &bull; Totaal {displayedMaxPoints} punten
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadPdf('test')}
                disabled={downloadingKind !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
              >
                <Download className="h-3.5 w-3.5" />
                Toets PDF
              </button>
              <button
                type="button"
                onClick={() => handleDownloadPdf('answers')}
                disabled={downloadingKind !== null}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-1.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
              >
                <FileCheck className="h-3.5 w-3.5" />
                Antwoorden PDF
              </button>
            </div>
          </div>
        )}

        {pdfError && (
          <div
            role="alert"
            className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            {pdfError}
          </div>
        )}

        {isPartialExam && selectedExam && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
          >
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              <strong>Gedeeltelijk examen wegens auteursrechten:</strong> sommige teksten of vragen zijn op last van Examenblad.nl afgeschermd. De cijferberekening gebruikt daarom het beschikbare puntentotaal <strong>L = {displayedMaxPoints}</strong> (in plaats van {selectedExam.max_points}).
            </span>
          </div>
        )}
      </section>

      {/* Main Mock Exam Workspace + N-Term Grade Calculator */}
      {selectedExam && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Questions list */}
          <div className="lg:col-span-8 space-y-4">
            {safeQuestions.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
                Dit examen bevat uitsluitend auteursrechtelijk beschermde opgaven en kan niet worden weergegeven.
              </div>
            ) : (
              safeQuestions.map((q) => {
                const ctx = q.context_id
                  ? selectedExam.contexts.find(
                      (c) => c.id === q.context_id && !c.copyright_restricted
                    ) ?? null
                  : null;
                const currentScore = getQuestionScore(q);
                const answerVisible = showAnswersFor[q.id] ?? false;

                return (
                  <article
                    key={q.id}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 sm:p-5 shadow-sm space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded bg-[var(--accent-primary)] px-2 py-0.5 text-xs font-bold text-white">
                          Vraag {q.question_number}
                        </span>
                        <span className="rounded bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs font-semibold text-[var(--text-primary)]">
                          {q.max_points}p
                        </span>
                        <span className="text-xs text-[var(--text-secondary)]">
                          {q.topic}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <label
                          htmlFor={`score-${q.id}`}
                          className="font-medium text-[var(--text-secondary)]"
                        >
                          Score:
                        </label>
                        <input
                          id={`score-${q.id}`}
                          type="number"
                          min={0}
                          max={q.max_points}
                          value={currentScore}
                          onChange={(e) => {
                            const val = Math.min(
                              q.max_points,
                              Math.max(0, Math.round(Number(e.target.value) || 0))
                            );
                            setManualScores((prev) => ({ ...prev, [q.id]: val }));
                          }}
                          className="w-16 rounded border border-[var(--border-color)] bg-[var(--bg-page)] px-2 py-1 text-center font-semibold text-[var(--text-primary)]"
                        />
                        <span className="text-[var(--text-secondary)]">/ {q.max_points}</span>
                      </div>
                    </div>

                    {ctx && (
                      <details className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                        <summary className="cursor-pointer text-xs font-bold text-[var(--accent-primary)]">
                          Brontekst: {ctx.title}
                        </summary>
                        <div className="mt-2 max-h-64 overflow-y-auto text-sm text-[var(--text-primary)] space-y-2 border-t border-[var(--border-color)] pt-2">
                          <MathMarkdown content={ctx.content} />
                        </div>
                      </details>
                    )}

                    {q.group_title && (
                      <h3 className="text-sm font-bold text-[var(--text-primary)]">
                        {q.group_title}
                      </h3>
                    )}

                    {q.intro_text && (
                      <div className="rounded-lg bg-[var(--bg-surface-muted)] p-3 text-sm">
                        <MathMarkdown content={q.intro_text} />
                      </div>
                    )}

                    {q.images.length > 0 && (
                      <div className="grid grid-cols-1 gap-2">
                        {q.images.map((src, idx) => (
                          <img
                            key={src}
                            src={src}
                            alt={`Figuur ${idx + 1} vraag ${q.question_number}`}
                            className="mx-auto max-h-72 rounded border border-[var(--border-color)] bg-white p-1"
                          />
                        ))}
                      </div>
                    )}

                    <div className="text-sm sm:text-base text-[var(--text-primary)]">
                      <MathMarkdown content={q.question_text} />
                    </div>

                    {q.is_multiple_choice && q.options.length > 0 && (
                      <ul className="space-y-1 pl-1 text-sm text-[var(--text-primary)]">
                        {q.options.map((opt, idx) => (
                          <li key={idx} className="rounded bg-[var(--bg-page)] px-2.5 py-1.5">
                            <MathMarkdown content={opt} inline />
                          </li>
                        ))}
                      </ul>
                    )}

                    {q.worksheet_image && (
                      <WorksheetCanvas
                        questionId={q.id}
                        worksheetImage={q.worksheet_image}
                        title={`Uitwerkbijlage vraag ${q.question_number}`}
                      />
                    )}

                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          setShowAnswersFor((prev) => ({
                            ...prev,
                            [q.id]: !answerVisible,
                          }))
                        }
                        className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
                      >
                        {answerVisible
                          ? 'Verberg correctievoorschrift'
                          : 'Toon correctievoorschrift & deelscores'}
                      </button>

                      {answerVisible && (
                        <div className="mt-3 space-y-3 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                          <div className="text-sm">
                            <MathMarkdown content={q.model_answer} />
                          </div>
                          <div className="divide-y divide-[var(--border-color)] rounded border border-[var(--border-color)] bg-[var(--bg-surface)]">
                            {q.rubric.map((crit, idx) => {
                              const checked = rubricChecks[q.id]?.[idx] ?? false;
                              return (
                                <label
                                  key={idx}
                                  className="flex cursor-pointer items-start gap-2.5 px-3 py-2 text-xs sm:text-sm"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => handleToggleCriterion(q, idx)}
                                    className="mt-1 h-4 w-4 accent-[var(--accent-primary)]"
                                  />
                                  <span className="flex-1">
                                    <MathMarkdown content={crit.criterion} inline />
                                  </span>
                                  <span className="font-bold text-[var(--accent-primary)]">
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
              })
            )}
          </div>

          {/* CvTE N-Term Grade Calculator Sticky Panel */}
          <aside className="lg:col-span-4 space-y-4 lg:sticky lg:top-4">
            <div
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm space-y-4"
              data-testid="cvte-grade-panel"
            >
              <div className="flex items-center gap-2 border-b border-[var(--border-color)] pb-3">
                <Award className="h-5 w-5 text-[var(--accent-primary)]" />
                <div>
                  <h3 className="text-base font-bold text-[var(--text-primary)]">
                    CvTE Cijferberekening
                  </h3>
                  <p className="text-xs text-[var(--text-secondary)]">
                    Officiële normering volgens Regeling VO
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-[var(--accent-soft)] p-4 text-center">
                <div className="text-xs font-semibold uppercase tracking-wide text-[var(--accent-primary)]">
                  Behaald cijfer
                </div>
                <div
                  className={cn(
                    'mt-1 text-4xl font-extrabold',
                    computedGrade >= 5.5
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-rose-700 dark:text-rose-300'
                  )}
                  data-testid="mock-exam-grade"
                >
                  {formatDutchGrade(computedGrade)}
                </div>
                <div className="mt-1 text-xs text-[var(--text-secondary)]">
                  Score: <strong>{totalScore}</strong> / {displayedMaxPoints} punten
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Normeringsterm (N-term)
                  </span>
                  <span className="font-mono font-bold text-[var(--accent-primary)]">
                    {nTerm.toFixed(1).replace('.', ',')}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="N-term schuifregelaar"
                  min={0}
                  max={3.0}
                  step={0.1}
                  value={nTerm}
                  onChange={(e) => setNTerm(Number(e.target.value))}
                  className="w-full accent-[var(--accent-primary)]"
                />
                <div className="flex justify-between text-[10px] text-[var(--text-secondary)]">
                  <span>0,0 (streng)</span>
                  <span>1,0 (standaard)</span>
                  <span>3,0 (soepel)</span>
                </div>
                {selectedExam.n_term !== null && (
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    Officiële N-term Examenblad:{' '}
                    <strong>{selectedExam.n_term.toFixed(1).replace('.', ',')}</strong>
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleSaveAttempt}
                disabled={displayedMaxPoints <= 0}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-bold text-white hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {savedNotice ? (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    Resultaat opgeslagen
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Sla resultaat op
                  </>
                )}
              </button>
            </div>

            {/* Attempt History */}
            {attempts.length > 0 && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
                <h4 className="mb-2 text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                  Opgeslagen oefenexamens
                </h4>
                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {attempts.slice(0, 8).map((att) => (
                    <div
                      key={att.id}
                      className="flex items-center justify-between rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2 text-xs"
                    >
                      <div>
                        <div className="font-semibold text-[var(--text-primary)]">
                          {att.subject} &bull; {att.exam_title}
                        </div>
                        <div className="text-[var(--text-secondary)]">
                          {att.score}/{att.max_points}p (N={att.n_term.toFixed(1).replace('.', ',')})
                        </div>
                      </div>
                      <span
                        className={cn(
                          'rounded px-2 py-0.5 text-sm font-bold',
                          att.grade >= 5.5
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                        )}
                      >
                        {formatDutchGrade(att.grade)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </aside>
        </div>
      )}

      {selectedExam && (
        <>
          <FormulaCardSidebar
            isOpen={showFormulaSidebar}
            onClose={() => setShowFormulaSidebar(false)}
            subject={selectedExam.subject}
          />
          <BinasSidebar
            isOpen={showBinasSidebar}
            onClose={() => setShowBinasSidebar(false)}
            subject={selectedExam.subject}
          />
        </>
      )}
    </div>
  );
}

export default MockExamView;
