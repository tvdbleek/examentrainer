'use client';

import {
  AlertCircle,
  ArrowRight,
  Award,
  BarChart3,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Flame,
  GraduationCap,
  LayoutDashboard,
  Pencil,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { StudyPlanView } from '@/components/StudyPlanView';
import { PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import { formatDutchGrade } from '@/lib/cvte';
import {
  MockExamAttempt,
  getAllProgress,
  getCeTargetDate,
  getMockExamAttempts,
  getStudyActivityDays,
  saveCeTargetDate,
} from '@/lib/progressStorage';
import {
  TopicAnalytics,
  collectAllStudyActivityDays,
  computeStudyStreak,
  computeSubjectAnalytics,
  computeTopicAnalytics,
  getCentralExamCountdown,
} from '@/lib/studyAnalytics';
import { cn } from '@/lib/utils';
import { Exam, QuestionProgress, SUBJECTS, Subject } from '@/types/exam';

export interface DashboardViewProps {
  exams: Exam[];
  onOpenTopic?: (subject: Subject, topic: string) => void;
  onOpenReviewQueue?: () => void;
}

type DashboardSubTab = 'overview' | 'plan';

function padTwo(value: number): string {
  return String(Math.max(0, Math.floor(value))).padStart(2, '0');
}

function getTopicTone(topic: TopicAnalytics): {
  barColor: string;
  badgeClass: string;
  label: string;
} {
  if (topic.averageScorePercent !== null) {
    if (topic.averageScorePercent >= 75) {
      return {
        barColor: 'bg-emerald-500',
        badgeClass:
          'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200',
        label: `${topic.averageScorePercent}% score`,
      };
    }
    if (topic.averageScorePercent >= 50) {
      return {
        barColor: 'bg-amber-500',
        badgeClass:
          'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200',
        label: `${topic.averageScorePercent}% score`,
      };
    }
    return {
      barColor: 'bg-rose-500',
      badgeClass:
        'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-200',
      label: `${topic.averageScorePercent}% score`,
    };
  }

  if (topic.completedCount > 0) {
    return {
      barColor: 'bg-indigo-500',
      badgeClass:
        'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200',
      label: `${topic.completionPercent}% voltooid`,
    };
  }

  return {
    barColor: 'bg-slate-300 dark:bg-slate-700',
    badgeClass:
      'border-[var(--border-color)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]',
    label: 'Nog niet geoefend',
  };
}

export function DashboardView({
  exams,
  onOpenTopic,
  onOpenReviewQueue,
}: DashboardViewProps) {
  const [subTab, setSubTab] = useState<DashboardSubTab>('overview');
  const [progressMap, setProgressMap] = useState<Record<string, QuestionProgress>>(
    {}
  );
  const [mockAttempts, setMockAttempts] = useState<MockExamAttempt[]>([]);
  const [storedActivityDays, setStoredActivityDays] = useState<string[]>([]);
  const [customCeDate, setCustomCeDate] = useState<string | null>(null);
  const [editingDate, setEditingDate] = useState<boolean>(false);
  const [draftCeDate, setDraftCeDate] = useState<string>('');
  const [now, setNow] = useState<Date>(() => new Date());
  const [selectedHeatmapSubject, setSelectedHeatmapSubject] = useState<
    Subject | 'ALL'
  >('ALL');

  const refreshData = useCallback(() => {
    setProgressMap(getAllProgress());
    setMockAttempts(getMockExamAttempts());
    setStoredActivityDays(getStudyActivityDays());
    const savedCe = getCeTargetDate();
    setCustomCeDate(savedCe);
    if (savedCe) {
      setDraftCeDate(savedCe);
    }
  }, []);

  useEffect(() => {
    refreshData();
  }, [refreshData, exams]);

  useEffect(() => {
    const handleSync = () => {
      refreshData();
    };
    window.addEventListener(PROGRESS_SYNC_EVENT, handleSync);
    return () => {
      window.removeEventListener(PROGRESS_SYNC_EVENT, handleSync);
    };
  }, [refreshData]);

  // Live 1-second tick for Central Exam Countdown
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);

  const subjectAnalytics = useMemo(
    () => computeSubjectAnalytics(exams, progressMap, mockAttempts),
    [exams, progressMap, mockAttempts]
  );

  const topicAnalytics = useMemo(
    () => computeTopicAnalytics(exams, progressMap),
    [exams, progressMap]
  );

  const mergedActivityDays = useMemo(
    () =>
      collectAllStudyActivityDays(storedActivityDays, progressMap, mockAttempts),
    [storedActivityDays, progressMap, mockAttempts]
  );

  const streak = useMemo(
    () => computeStudyStreak(mergedActivityDays, now),
    [mergedActivityDays, now]
  );

  const countdown = useMemo(
    () => getCentralExamCountdown(now, customCeDate),
    [now, customCeDate]
  );

  const handleSaveCeDate = () => {
    const saved = saveCeTargetDate(draftCeDate || null);
    setCustomCeDate(saved);
    setEditingDate(false);
  };

  const handleResetCeDate = () => {
    saveCeTargetDate(null);
    setCustomCeDate(null);
    setDraftCeDate('');
    setEditingDate(false);
  };

  const subjectsWithData = useMemo(() => {
    const active = subjectAnalytics.subjects.filter(
      (s) => s.totalQuestions > 0 || s.mockAttemptsCount > 0
    );
    return active.length > 0 ? active : subjectAnalytics.subjects;
  }, [subjectAnalytics]);

  const heatmapTopics = useMemo(() => {
    const withQuestions = topicAnalytics.topics.filter((t) => t.totalQuestions > 0);
    const pool =
      withQuestions.length > 0 ? withQuestions : topicAnalytics.topics;
    if (selectedHeatmapSubject === 'ALL') {
      return pool.filter((t) =>
        withQuestions.length > 0
          ? true
          : subjectsWithData.some((s) => s.subject === t.subject)
      );
    }
    return pool.filter((t) => t.subject === selectedHeatmapSubject);
  }, [topicAnalytics, selectedHeatmapSubject, subjectsWithData]);

  return (
    <div data-testid="dashboard-view" className="space-y-6">
      {/* Header & Sub-tab Toggle */}
      <section className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-[var(--text-primary)]">
              <LayoutDashboard className="h-5 w-5 text-[var(--accent-primary)]" />
              Studiedashboard &amp; Voortgang
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Gemiddelde cijfers per vak, sterke &amp; zwakke onderwerpen,
              studie-streak en jouw persoonlijke weekplanning.
            </p>
          </div>

          <div
            className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-1"
            role="tablist"
            aria-label="Dashboard weergave"
          >
            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'overview'}
              data-testid="dashboard-tab-overview"
              onClick={() => setSubTab('overview')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition',
                subTab === 'overview'
                  ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <BarChart3 className="h-3.5 w-3.5" />
              Overzicht &amp; Grafieken
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={subTab === 'plan'}
              data-testid="dashboard-tab-plan"
              onClick={() => setSubTab('plan')}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold transition',
                subTab === 'plan'
                  ? 'bg-[var(--accent-primary)] text-white shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              )}
            >
              <CalendarDays className="h-3.5 w-3.5" />
              Weekplanning
            </button>
          </div>
        </div>
      </section>

      {subTab === 'plan' ? (
        <StudyPlanView exams={exams} onSelectTopic={onOpenTopic} />
      ) : (
        <div className="space-y-6">
          {/* Top KPI Row: CE Countdown, Study Streak, Overall Summary */}
          <div className="grid gap-4 lg:grid-cols-3">
            {/* Central Exam Countdown Card */}
            <section
              data-testid="ce-countdown-card"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                    <Clock className="h-3.5 w-3.5" />
                    Aftelklok Centraal Examen
                  </span>
                  <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                    {countdown.label}
                  </p>
                </div>

                <button
                  type="button"
                  data-testid="ce-edit-date-btn"
                  onClick={() => {
                    setDraftCeDate(customCeDate ?? countdown.targetDateIso);
                    setEditingDate((prev) => !prev);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-page)] px-2 py-1 text-[11px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  <Pencil className="h-3 w-3" />
                  Datum
                </button>
              </div>

              {countdown.inProgress ? (
                <div className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-center text-sm font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
                  Het Centraal Examen is begonnen! Veel succes!
                </div>
              ) : (
                <div
                  data-testid="ce-countdown-values"
                  className="mt-4 grid grid-cols-4 gap-2 text-center"
                >
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-2">
                    <div className="font-mono text-xl font-extrabold text-[var(--text-primary)]">
                      {countdown.days}
                    </div>
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      Dagen
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-2">
                    <div className="font-mono text-xl font-extrabold text-[var(--text-primary)]">
                      {padTwo(countdown.hours)}
                    </div>
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      Uur
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-2">
                    <div className="font-mono text-xl font-extrabold text-[var(--text-primary)]">
                      {padTwo(countdown.minutes)}
                    </div>
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      Min
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-2">
                    <div className="font-mono text-xl font-extrabold text-[var(--accent-primary)]">
                      {padTwo(countdown.seconds)}
                    </div>
                    <div className="text-[10px] font-semibold uppercase text-[var(--text-secondary)]">
                      Sec
                    </div>
                  </div>
                </div>
              )}

              {editingDate && (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--border-color)] pt-3">
                  <input
                    type="date"
                    data-testid="ce-target-date-input"
                    aria-label="Aangepaste examendatum"
                    value={draftCeDate}
                    onChange={(e) => setDraftCeDate(e.target.value)}
                    className="flex-1 rounded-md border border-[var(--border-color)] bg-[var(--bg-page)] px-2 py-1 text-xs text-[var(--text-primary)]"
                  />
                  <button
                    type="button"
                    data-testid="ce-save-date-btn"
                    onClick={handleSaveCeDate}
                    className="rounded-md bg-[var(--accent-primary)] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[var(--accent-hover)]"
                  >
                    Opslaan
                  </button>
                  {customCeDate && (
                    <button
                      type="button"
                      data-testid="ce-reset-date-btn"
                      onClick={handleResetCeDate}
                      className="rounded-md border border-[var(--border-color)] px-2 py-1 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Standaard
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Study Streak Card */}
            <section
              data-testid="study-streak-card"
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-600 dark:text-amber-400">
                    <Flame className="h-3.5 w-3.5" />
                    Studie-streak
                  </span>
                  <div className="mt-1 flex items-baseline gap-2">
                    <span
                      data-testid="study-streak-count"
                      className="text-3xl font-extrabold text-[var(--text-primary)]"
                    >
                      {streak.currentStreak}
                    </span>
                    <span className="text-xs font-semibold text-[var(--text-secondary)]">
                      {streak.currentStreak === 1 ? 'dag op rij' : 'dagen op rij'}
                    </span>
                  </div>
                </div>

                <span
                  data-testid="practiced-today-badge"
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold',
                    streak.practicedToday
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200'
                      : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                  )}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  {streak.practicedToday
                    ? 'Vandaag geoefend'
                    : 'Nog niet geoefend vandaag'}
                </span>
              </div>

              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Langste reeks: <strong>{streak.longestStreak}</strong> dagen &bull;
                Totaal actief: <strong>{streak.totalActiveDays}</strong> dagen
              </p>

              {/* 14-day mini activity heatmap */}
              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold text-[var(--text-secondary)]">
                  <span>Afgelopen 14 dagen</span>
                  <span>Vandaag</span>
                </div>
                <div
                  data-testid="streak-14day-heatmap"
                  className="grid grid-cols-14 gap-1"
                  style={{ gridTemplateColumns: 'repeat(14, minmax(0, 1fr))' }}
                >
                  {streak.last14Days.map((day) => (
                    <div
                      key={day.date}
                      title={`${day.date}: ${day.active ? 'Geoefend' : 'Geen activiteit'}`}
                      data-active={day.active ? 'true' : 'false'}
                      className={cn(
                        'h-5 rounded-sm border transition',
                        day.active
                          ? 'border-emerald-500 bg-emerald-500/85'
                          : 'border-[var(--border-color)] bg-[var(--bg-surface-muted)]'
                      )}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* Overall Progress & Error Book Link */}
            <section
              data-testid="overall-summary-card"
              className="flex flex-col justify-between rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm"
            >
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                  <GraduationCap className="h-3.5 w-3.5" />
                  Totaaloverzicht
                </span>

                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Gemiddeld cijfer
                    </div>
                    <div
                      data-testid="overall-average-grade"
                      className="mt-0.5 text-2xl font-extrabold text-[var(--text-primary)]"
                    >
                      {subjectAnalytics.overallAverageGrade !== null
                        ? formatDutchGrade(subjectAnalytics.overallAverageGrade)
                        : '—'}
                    </div>
                  </div>

                  <div className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
                    <div className="text-[11px] font-semibold text-[var(--text-secondary)]">
                      Voltooide opgaven
                    </div>
                    <div
                      data-testid="overall-completed-count"
                      className="mt-0.5 text-2xl font-extrabold text-[var(--text-primary)]"
                    >
                      {subjectAnalytics.completedCount}
                      <span className="text-sm font-medium text-[var(--text-secondary)]">
                        /{subjectAnalytics.totalQuestions}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-3 py-2.5">
                <div className="flex items-center gap-2 text-xs">
                  <RefreshCw className="h-4 w-4 text-amber-500" />
                  <span>
                    <strong className="text-[var(--text-primary)]">
                      {subjectAnalytics.totalErrorBookCount}
                    </strong>{' '}
                    <span className="text-[var(--text-secondary)]">
                      in foutenboek
                    </span>
                  </span>
                </div>
                {onOpenReviewQueue && (
                  <button
                    type="button"
                    data-testid="dashboard-open-review-btn"
                    onClick={onOpenReviewQueue}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent-primary)] hover:underline"
                  >
                    Naar Herhalen
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </section>
          </div>

          {/* Average Grade per Subject */}
          <section
            data-testid="subject-grades-section"
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm"
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-2 text-base font-bold text-[var(--text-primary)]">
                  <Award className="h-4 w-4 text-[var(--accent-primary)]" />
                  Gemiddeld cijfer &amp; Voortgang per vak
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Gebaseerd op gemaakte proefexamens of een schatting op basis van
                  je geoefende deelscores.
                </p>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {subjectsWithData.map((s) => {
                const sourceLabel =
                  s.gradeSource === 'mock'
                    ? 'Proefexamens'
                    : s.gradeSource === 'practice'
                      ? 'Oefenscore-schatting'
                      : 'Nog geen cijfer';

                return (
                  <div
                    key={s.subject}
                    data-testid={`subject-card-${s.subject}`}
                    className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--text-primary)]">
                        {s.subject}
                      </span>
                      <span
                        data-testid={`subject-grade-${s.subject}`}
                        className={cn(
                          'rounded-md px-2 py-0.5 font-mono text-sm font-extrabold',
                          s.averageGrade === null
                            ? 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]'
                            : s.averageGrade >= 5.5
                              ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200'
                              : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200'
                        )}
                      >
                        {s.averageGrade !== null
                          ? formatDutchGrade(s.averageGrade)
                          : '—'}
                      </span>
                    </div>

                    <div className="mt-1 flex items-center justify-between text-[11px]">
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 font-semibold',
                          s.gradeSource === 'mock'
                            ? 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200'
                            : s.gradeSource === 'practice'
                              ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
                              : 'bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]'
                        )}
                      >
                        {sourceLabel}
                      </span>
                      <span className="text-[var(--text-secondary)]">
                        {s.completedCount}/{s.totalQuestions} ({s.completionRate}%)
                      </span>
                    </div>

                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                      <div
                        className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
                        style={{ width: `${Math.min(100, s.completionRate)}%` }}
                      />
                    </div>

                    {s.errorBookCount > 0 && (
                      <div className="mt-2 flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                        <AlertCircle className="h-3 w-3" />
                        {s.errorBookCount} in foutenboek
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* Strongest & Weakest Topics + Syllabus Heatmap */}
          <section
            data-testid="topic-analytics-section"
            className="space-y-4 rounded-xl border border-[var(--border-color)] bg-[var(--bg-surface)] p-5 shadow-sm"
          >
            <div className="grid gap-4 md:grid-cols-2">
              {/* Top 3 Strongest */}
              <div
                data-testid="strongest-topics-card"
                className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/20"
              >
                <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-800 dark:text-emerald-200">
                  <TrendingUp className="h-4 w-4" />
                  Sterkste syllabus-onderwerpen
                </h3>

                {topicAnalytics.strongestTopics.length === 0 ? (
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    Oefen en scoor eerst enkele opgaven om je sterkste onderwerpen te
                    zien.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {topicAnalytics.strongestTopics.map((item) => (
                      <div
                        key={`${item.subject}-${item.topic}`}
                        className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-[var(--bg-surface)] px-3 py-2 dark:border-emerald-900/50"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {item.topic}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {item.subject} &bull; {item.completedCount}/
                            {item.totalQuestions} voltooid
                          </div>
                        </div>
                        <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-extrabold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                          {item.averageScorePercent ?? item.completionPercent}%
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top 3 Weakest */}
              <div
                data-testid="weakest-topics-card"
                className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 dark:border-rose-900/60 dark:bg-rose-950/20"
              >
                <h3 className="flex items-center gap-2 text-sm font-bold text-rose-800 dark:text-rose-200">
                  <TrendingDown className="h-4 w-4" />
                  Zwakste syllabus-onderwerpen
                </h3>

                {topicAnalytics.weakestTopics.length === 0 ? (
                  <p className="mt-2 text-xs text-[var(--text-secondary)]">
                    Geen zwakke onderwerpen gedetecteerd. Ga zo door!
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {topicAnalytics.weakestTopics.map((item) => (
                      <div
                        key={`${item.subject}-${item.topic}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-[var(--bg-surface)] px-3 py-2 dark:border-rose-900/50"
                      >
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {item.topic}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {item.subject} &bull;{' '}
                            {item.averageScorePercent !== null
                              ? `${item.averageScorePercent}% score`
                              : 'Laag gescoord'}{' '}
                            {item.errorBookCount > 0 &&
                              `• ${item.errorBookCount} in foutenboek`}
                          </div>
                        </div>

                        {onOpenTopic && (
                          <button
                            type="button"
                            data-testid={`practice-weak-topic-${item.subject}-${item.topic}`}
                            onClick={() => onOpenTopic(item.subject, item.topic)}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-rose-700"
                          >
                            Oefen zwak onderwerp
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Syllabus Topic Heatmap / Bar Chart */}
            <div className="border-t border-[var(--border-color)] pt-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
                  <Calendar className="h-4 w-4 text-[var(--accent-primary)]" />
                  Syllabus-onderwerpen Heatmap &amp; Scoreverdeling
                </h4>

                <select
                  aria-label="Filter onderwerpen per vak"
                  data-testid="heatmap-subject-filter"
                  value={selectedHeatmapSubject}
                  onChange={(e) =>
                    setSelectedHeatmapSubject(e.target.value as Subject | 'ALL')
                  }
                  className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)]"
                >
                  <option value="ALL">Alle actieve vakken</option>
                  {SUBJECTS.map((subj) => (
                    <option key={subj} value={subj}>
                      {subj}
                    </option>
                  ))}
                </select>
              </div>

              <div
                data-testid="topic-heatmap-grid"
                className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3"
              >
                {heatmapTopics.map((topic) => {
                  const tone = getTopicTone(topic);
                  const barWidth =
                    topic.averageScorePercent !== null
                      ? topic.averageScorePercent
                      : topic.completionPercent;

                  return (
                    <div
                      key={`${topic.subject}::${topic.topic}`}
                      className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wide text-[var(--accent-primary)]">
                            {topic.subject}
                          </div>
                          <div className="truncate text-xs font-bold text-[var(--text-primary)]">
                            {topic.topic}
                          </div>
                        </div>
                        <span
                          className={cn(
                            'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold',
                            tone.badgeClass
                          )}
                        >
                          {tone.label}
                        </span>
                      </div>

                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-surface-muted)]">
                        <div
                          className={cn('h-full rounded-full transition-all', tone.barColor)}
                          style={{ width: `${Math.max(4, Math.min(100, barWidth))}%` }}
                        />
                      </div>

                      <div className="mt-2 flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                        <span>
                          {topic.completedCount}/{topic.totalQuestions} opgaven
                        </span>
                        {onOpenTopic && topic.totalQuestions > 0 && (
                          <button
                            type="button"
                            onClick={() => onOpenTopic(topic.subject, topic.topic)}
                            className="font-semibold text-[var(--accent-primary)] hover:underline"
                          >
                            Oefenen
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
