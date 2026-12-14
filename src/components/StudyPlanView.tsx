'use client';

import {
  ArrowRight,
  Bot,
  CalendarDays,
  CheckSquare,
  Clock,
  Loader2,
  Sparkles,
  Square,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { useAiChatContext } from '@/components/AiContextProvider';
import { MathMarkdown } from '@/components/MathMarkdown';
import { AiChatError, generateAiStudyPlan } from '@/lib/aiProviders';
import { PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import {
  getAllProgress,
  getCeTargetDate,
  getStudyPlan,
  saveStudyPlan,
} from '@/lib/progressStorage';
import { generateDeterministicStudyPlan } from '@/lib/studyAnalytics';
import { cn } from '@/lib/utils';
import { AI_PROVIDERS } from '@/types/aiChat';
import {
  Exam,
  QuestionProgress,
  SUBJECTS,
  StudyPlan,
  StudyPlanBlock,
  Subject,
} from '@/types/exam';

export interface StudyPlanViewProps {
  exams: Exam[];
  onSelectTopic?: (subject: Subject, topic: string) => void;
}

const WEEKDAYS: ReadonlyArray<{ dayIndex: number; label: string }> = [
  { dayIndex: 0, label: 'Maandag' },
  { dayIndex: 1, label: 'Dinsdag' },
  { dayIndex: 2, label: 'Woensdag' },
  { dayIndex: 3, label: 'Donderdag' },
  { dayIndex: 4, label: 'Vrijdag' },
  { dayIndex: 5, label: 'Zaterdag' },
  { dayIndex: 6, label: 'Zondag' },
];

const DEFAULT_SUBJECTS: Subject[] = ['Natuurkunde', 'Scheikunde', 'Wiskunde B'];

function focusReasonBadge(reason: StudyPlanBlock['focusReason']): {
  label: string;
  className: string;
} {
  switch (reason) {
    case 'foutenboek':
      return {
        label: 'Foutenboek',
        className:
          'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
      };
    case 'zwak_onderwerp':
      return {
        label: 'Zwak onderwerp',
        className:
          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
      };
    default:
      return {
        label: 'Oefening',
        className:
          'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
      };
  }
}

export function StudyPlanView({ exams, onSelectTopic }: StudyPlanViewProps) {
  const { settings: aiSettings, openChat } = useAiChatContext();
  const [selectedSubjects, setSelectedSubjects] =
    useState<Subject[]>(DEFAULT_SUBJECTS);
  const [weeklyHours, setWeeklyHours] = useState<number>(6);
  const [targetDate, setTargetDate] = useState<string>('');
  const [plan, setPlan] = useState<StudyPlan | null>(null);
  const [progressMap, setProgressMap] = useState<Record<string, QuestionProgress>>(
    {}
  );
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const hydrateFromStorage = useCallback(() => {
    setProgressMap(getAllProgress());
    const saved = getStudyPlan();
    if (saved) {
      setPlan(saved);
      if (saved.config.subjects.length > 0) {
        setSelectedSubjects(saved.config.subjects);
      }
      if (typeof saved.config.weeklyHours === 'number') {
        setWeeklyHours(saved.config.weeklyHours);
      }
      if (saved.config.examTargetDate) {
        setTargetDate(saved.config.examTargetDate);
      }
    } else {
      const ceDate = getCeTargetDate();
      if (ceDate) {
        setTargetDate(ceDate);
      }
    }
  }, []);

  useEffect(() => {
    hydrateFromStorage();
  }, [hydrateFromStorage]);

  useEffect(() => {
    const handleSync = () => {
      setProgressMap(getAllProgress());
    };
    window.addEventListener(PROGRESS_SYNC_EVENT, handleSync);
    return () => {
      window.removeEventListener(PROGRESS_SYNC_EVENT, handleSync);
    };
  }, []);

  const activeProvider = aiSettings.activeProvider;
  const activeApiKey = aiSettings.keys[activeProvider]?.trim() ?? '';
  const hasApiKey =
    AI_PROVIDERS[activeProvider].requiresApiKey === false ||
    activeApiKey.length > 0;

  const toggleSubject = (subject: Subject) => {
    setSelectedSubjects((prev) =>
      prev.includes(subject)
        ? prev.filter((s) => s !== subject)
        : [...prev, subject]
    );
  };

  const handleHoursChange = (rawValue: number) => {
    if (!Number.isFinite(rawValue)) return;
    setWeeklyHours(Math.min(40, Math.max(1, Math.round(rawValue))));
  };

  const handleGeneratePlan = () => {
    if (selectedSubjects.length === 0) return;
    setAiError(null);
    const currentProgress = getAllProgress();
    setProgressMap(currentProgress);

    const generated = generateDeterministicStudyPlan(exams, currentProgress, {
      subjects: selectedSubjects,
      weeklyHours,
      examTargetDate: targetDate.trim() || null,
    });
    const saved = saveStudyPlan(generated);
    setPlan(saved);
  };

  const handleEnrichWithAi = async () => {
    if (!plan || !hasApiKey || aiLoading) return;
    setAiLoading(true);
    setAiError(null);
    try {
      const enriched = await generateAiStudyPlan({
        provider: activeProvider,
        apiKey: activeApiKey,
        model: aiSettings.models[activeProvider],
        plan,
      });
      const saved = saveStudyPlan(enriched);
      setPlan(saved);
    } catch (err) {
      if (err instanceof AiChatError) {
        setAiError(err.message);
      } else if (err instanceof Error) {
        setAiError(err.message);
      } else {
        setAiError('Kon geen AI-studietips ophalen.');
      }
    } finally {
      setAiLoading(false);
    }
  };

  const blocksByDay = useMemo(() => {
    const map = new Map<number, StudyPlanBlock[]>();
    for (const day of WEEKDAYS) {
      map.set(day.dayIndex, []);
    }
    if (!plan) return map;
    for (const block of plan.blocks) {
      const list = map.get(block.dayIndex) ?? [];
      list.push(block);
      map.set(block.dayIndex, list);
    }
    return map;
  }, [plan]);

  const totalPlannedMinutes = useMemo(() => {
    if (!plan) return 0;
    return plan.blocks.reduce((sum, b) => sum + b.durationMinutes, 0);
  }, [plan]);

  return (
    <div data-testid="study-plan-view" className="space-y-6">
      {/* Configuration Card */}
      <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
              <CalendarDays className="h-5 w-5 text-[var(--accent-primary)]" />
              Automatisch Leerplan &amp; Weekplanning
            </h3>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Kies je examenvakken en beschikbare uren per week. De planner zet
              automatisch je zwakste onderwerpen en foutenboek-opgaven bovenaan.
            </p>
          </div>
          {Object.keys(progressMap).length > 0 && (
            <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-primary)]">
              Gebaseerd op {Object.keys(progressMap).length} voortgangsitems
            </span>
          )}
        </div>

        {/* Subjects Multi-select */}
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wide text-[var(--text-secondary)]">
              Examenvakken ({selectedSubjects.length} geselecteerd)
            </span>
            <button
              type="button"
              onClick={() =>
                setSelectedSubjects(
                  selectedSubjects.length === SUBJECTS.length ? [] : [...SUBJECTS]
                )
              }
              className="text-xs font-semibold text-[var(--accent-primary)] hover:underline"
            >
              {selectedSubjects.length === SUBJECTS.length
                ? 'Alles deselecteren'
                : 'Alle vakken selecteren'}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {SUBJECTS.map((subject) => {
              const checked = selectedSubjects.includes(subject);
              return (
                <label
                  key={subject}
                  className={cn(
                    'flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition',
                    checked
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]'
                  )}
                >
                  <input
                    type="checkbox"
                    data-testid={`study-plan-subject-${subject}`}
                    checked={checked}
                    onChange={() => toggleSubject(subject)}
                    className="sr-only"
                  />
                  {checked ? (
                    <CheckSquare className="h-4 w-4 shrink-0" />
                  ) : (
                    <Square className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                  )}
                  <span className="truncate">{subject}</span>
                </label>
              );
            })}
          </div>
          {selectedSubjects.length === 0 && (
            <p className="mt-2 text-xs font-medium text-rose-600 dark:text-rose-400">
              Selecteer minimaal één examenvak om een weekplanning te maken.
            </p>
          )}
        </div>

        {/* Hours & Target Date */}
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
            <div className="flex items-center justify-between">
              <label
                htmlFor="study-plan-hours-input"
                className="text-xs font-bold text-[var(--text-primary)]"
              >
                Studie-uren per week (1–40 uur)
              </label>
              <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-bold text-[var(--accent-primary)]">
                {weeklyHours} uur ({weeklyHours * 60} min)
              </span>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <input
                type="range"
                aria-label="Studie-uren schuifregelaar"
                min={1}
                max={40}
                value={weeklyHours}
                onChange={(e) => handleHoursChange(Number(e.target.value))}
                className="h-2 flex-1 accent-[var(--accent-primary)]"
              />
              <input
                id="study-plan-hours-input"
                data-testid="study-plan-hours-input"
                type="number"
                min={1}
                max={40}
                value={weeklyHours}
                onChange={(e) => handleHoursChange(Number(e.target.value))}
                className="w-16 rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-2 py-1 text-center text-sm font-bold text-[var(--text-primary)]"
              />
            </div>
          </div>

          <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
            <label
              htmlFor="study-plan-target-date"
              className="block text-xs font-bold text-[var(--text-primary)]"
            >
              Streefdatum examen (optioneel)
            </label>
            <input
              id="study-plan-target-date"
              data-testid="study-plan-target-date"
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="mt-2 w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            data-testid="generate-study-plan-btn"
            disabled={selectedSubjects.length === 0}
            onClick={handleGeneratePlan}
            className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            Maak mijn weekplanning
          </button>

          <button
            type="button"
            data-testid="enrich-study-plan-ai-btn"
            disabled={!plan || !hasApiKey || aiLoading}
            onClick={() => void handleEnrichWithAi()}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-4 py-2 text-xs font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface-muted)] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {aiLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
            ) : (
              <Bot className="h-4 w-4 text-[var(--accent-primary)]" />
            )}
            Verrijk met AI-studietips
          </button>

          {!hasApiKey && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
              <span>
                Geen API-sleutel voor {AI_PROVIDERS[activeProvider].label}.
              </span>
              <button
                type="button"
                onClick={() => openChat({ showSettings: true })}
                className="font-semibold text-[var(--accent-primary)] hover:underline"
              >
                AI-instellingen openen
              </button>
            </div>
          )}
        </div>

        {aiError && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200"
          >
            {aiError}
          </div>
        )}
      </section>

      {/* AI Summary Card */}
      {plan?.aiSummary && (
        <section
          data-testid="study-plan-ai-summary"
          className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-4 dark:border-indigo-800 dark:bg-indigo-950/30"
        >
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-indigo-800 dark:text-indigo-200">
            <Bot className="h-4 w-4" />
            Persoonlijke AI-Studietips
          </div>
          <div className="text-sm text-[var(--text-primary)]">
            <MathMarkdown content={plan.aiSummary} />
          </div>
        </section>
      )}

      {/* 7-Day Schedule Grid */}
      {plan ? (
        <section data-testid="study-plan-schedule" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-[var(--text-primary)]">
              Jouw weekschema ({plan.blocks.length} studieblokken &bull;{' '}
              {Math.round((totalPlannedMinutes / 60) * 10) / 10} uur totaal)
            </h4>
            {plan.config.examTargetDate && (
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Streefdatum: {plan.config.examTargetDate}
              </span>
            )}
          </div>

          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
            {WEEKDAYS.map((day) => {
              const dayBlocks = blocksByDay.get(day.dayIndex) ?? [];
              const dayMinutes = dayBlocks.reduce(
                (s, b) => s + b.durationMinutes,
                0
              );

              return (
                <div
                  key={day.dayIndex}
                  data-testid={`study-plan-day-${day.dayIndex}`}
                  className="flex flex-col rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-3.5 shadow-sm"
                >
                  <div className="mb-2.5 flex items-center justify-between border-b border-[var(--border-color)] pb-2">
                    <span className="text-sm font-bold text-[var(--text-primary)]">
                      {day.label}
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      {dayMinutes > 0 ? `${dayMinutes} min` : 'Vrij'}
                    </span>
                  </div>

                  {dayBlocks.length === 0 ? (
                    <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
                      Rustdag of vrije herhaling
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {dayBlocks.map((block) => {
                        const badge = focusReasonBadge(block.focusReason);
                        return (
                          <div
                            key={block.id}
                            data-testid={`study-plan-block-${block.id}`}
                            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-2.5"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-bold text-[var(--accent-primary)]">
                                {block.subject}
                              </span>
                              <span
                                className={cn(
                                  'rounded-full border px-2 py-0.5 text-[10px] font-bold',
                                  badge.className
                                )}
                              >
                                {badge.label}
                              </span>
                            </div>

                            <div className="mt-1 text-xs font-bold text-[var(--text-primary)]">
                              {block.topic}
                            </div>

                            <div className="mt-1 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="h-3 w-3" />
                                {block.durationMinutes} min
                              </span>
                              <span>&bull;</span>
                              <span>~{block.recommendedQuestionCount} opgaven</span>
                            </div>

                            {block.notes && (
                              <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
                                {block.notes}
                              </p>
                            )}

                            {onSelectTopic && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectTopic(block.subject, block.topic)
                                }
                                className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--accent-primary)] hover:underline"
                              >
                                Oefen onderwerp
                                <ArrowRight className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-surface)] p-6 text-center">
          <p className="text-sm font-medium text-[var(--text-secondary)]">
            Kies hierboven je examenvakken en uren per week en klik op{' '}
            <strong>&lsquo;Maak mijn weekplanning&rsquo;</strong> om direct je
            persoonlijke weekschema op te stellen.
          </p>
        </section>
      )}
    </div>
  );
}
