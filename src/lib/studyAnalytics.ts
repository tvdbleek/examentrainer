import { toLocalDateKey } from '@/lib/progressStorage';
import { isQuestionExcluded } from '@/lib/questionBank';
import { isQuestionInErrorBook } from '@/lib/spacedRepetition';
import {
  Exam,
  QuestionProgress,
  SUBJECTS,
  SUBJECT_TOPICS,
  StudyPlan,
  StudyPlanBlock,
  StudyPlanConfig,
  Subject,
} from '@/types/exam';
import type { MockExamAttempt } from '@/lib/progressStorage';

const DUTCH_WEEKDAYS = [
  'Maandag',
  'Dinsdag',
  'Woensdag',
  'Donderdag',
  'Vrijdag',
  'Zaterdag',
  'Zondag',
] as const;

const DEFAULT_CE_START_DATES: Record<number, string> = {
  2026: '2026-05-11',
  2027: '2027-05-12',
  2028: '2028-05-10',
  2029: '2029-05-14',
  2030: '2030-05-13',
};

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export interface SubjectAnalytics {
  subject: Subject;
  totalQuestions: number;
  completedCount: number;
  completionRate: number;
  mockAttemptsCount: number;
  mockAverageGrade: number | null;
  practiceEstimatedGrade: number | null;
  averageGrade: number | null;
  gradeSource: 'mock' | 'practice' | 'none';
  scoredQuestionsCount: number;
  sumSelfScore: number;
  sumMaxPoints: number;
  errorBookCount: number;
}

export interface OverallSubjectAnalytics {
  subjects: SubjectAnalytics[];
  totalQuestions: number;
  completedCount: number;
  overallAverageGrade: number | null;
  totalErrorBookCount: number;
}

export interface TopicAnalytics {
  subject: Subject;
  topic: string;
  totalQuestions: number;
  completedCount: number;
  completionPercent: number;
  scoredCount: number;
  averageScorePercent: number | null;
  errorBookCount: number;
}

export interface TopicAnalyticsSummary {
  topics: TopicAnalytics[];
  strongestTopics: TopicAnalytics[];
  weakestTopics: TopicAnalytics[];
}

export interface StudyStreakDay {
  date: string;
  active: boolean;
}

export interface StudyStreakResult {
  currentStreak: number;
  longestStreak: number;
  practicedToday: boolean;
  totalActiveDays: number;
  last14Days: StudyStreakDay[];
}

export interface CentralExamCountdown {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  targetDateIso: string;
  label: string;
  inProgress: boolean;
  isCustomDate: boolean;
}

function roundToOneDecimal(value: number): number {
  return Math.round(Number((value * 10).toFixed(6))) / 10;
}

export function computeSubjectAnalytics(
  exams: readonly Exam[],
  progressMap: Record<string, QuestionProgress>,
  mockAttempts: readonly MockExamAttempt[]
): OverallSubjectAnalytics {
  const acc = new Map<
    Subject,
    {
      totalQuestions: number;
      completedCount: number;
      scoredQuestionsCount: number;
      sumSelfScore: number;
      sumMaxPoints: number;
      errorBookCount: number;
      mockGrades: number[];
    }
  >();

  for (const subject of SUBJECTS) {
    acc.set(subject, {
      totalQuestions: 0,
      completedCount: 0,
      scoredQuestionsCount: 0,
      sumSelfScore: 0,
      sumMaxPoints: 0,
      errorBookCount: 0,
      mockGrades: [],
    });
  }

  for (const exam of exams) {
    for (const q of exam.questions) {
      if (isQuestionExcluded(q, exam)) continue;
      const bucket = acc.get(q.subject);
      if (!bucket) continue;

      bucket.totalQuestions += 1;
      const progress = progressMap[q.id];
      if (progress?.completed) {
        bucket.completedCount += 1;
      }
      if (
        progress &&
        progress.completed &&
        progress.self_score !== null &&
        q.max_points > 0
      ) {
        bucket.scoredQuestionsCount += 1;
        bucket.sumSelfScore += Math.min(q.max_points, Math.max(0, progress.self_score));
        bucket.sumMaxPoints += q.max_points;
      }
      if (isQuestionInErrorBook(progress, q)) {
        bucket.errorBookCount += 1;
      }
    }
  }

  for (const attempt of mockAttempts) {
    if (
      attempt &&
      typeof attempt.grade === 'number' &&
      Number.isFinite(attempt.grade)
    ) {
      const bucket = acc.get(attempt.subject);
      if (bucket) {
        bucket.mockGrades.push(attempt.grade);
      }
    }
  }

  const subjects: SubjectAnalytics[] = SUBJECTS.map((subject) => {
    const b = acc.get(subject)!;
    const completionRate =
      b.totalQuestions > 0
        ? Math.round((b.completedCount / b.totalQuestions) * 100)
        : 0;
    const mockAverageGrade =
      b.mockGrades.length > 0
        ? roundToOneDecimal(
            b.mockGrades.reduce((sum, g) => sum + g, 0) / b.mockGrades.length
          )
        : null;
    const practiceEstimatedGrade =
      b.sumMaxPoints > 0
        ? roundToOneDecimal(
            Math.min(
              10,
              Math.max(1, 1 + 9 * (b.sumSelfScore / b.sumMaxPoints))
            )
          )
        : null;

    const averageGrade = mockAverageGrade ?? practiceEstimatedGrade;
    const gradeSource: SubjectAnalytics['gradeSource'] =
      mockAverageGrade !== null
        ? 'mock'
        : practiceEstimatedGrade !== null
          ? 'practice'
          : 'none';

    return {
      subject,
      totalQuestions: b.totalQuestions,
      completedCount: b.completedCount,
      completionRate,
      mockAttemptsCount: b.mockGrades.length,
      mockAverageGrade,
      practiceEstimatedGrade,
      averageGrade,
      gradeSource,
      scoredQuestionsCount: b.scoredQuestionsCount,
      sumSelfScore: b.sumSelfScore,
      sumMaxPoints: b.sumMaxPoints,
      errorBookCount: b.errorBookCount,
    };
  });

  const totalQuestions = subjects.reduce((s, x) => s + x.totalQuestions, 0);
  const completedCount = subjects.reduce((s, x) => s + x.completedCount, 0);
  const totalErrorBookCount = subjects.reduce((s, x) => s + x.errorBookCount, 0);
  const gradedSubjects = subjects.filter((s) => s.averageGrade !== null);
  const overallAverageGrade =
    gradedSubjects.length > 0
      ? roundToOneDecimal(
          gradedSubjects.reduce((s, x) => s + (x.averageGrade ?? 0), 0) /
            gradedSubjects.length
        )
      : null;

  return {
    subjects,
    totalQuestions,
    completedCount,
    overallAverageGrade,
    totalErrorBookCount,
  };
}

export function computeTopicAnalytics(
  exams: readonly Exam[],
  progressMap: Record<string, QuestionProgress>
): TopicAnalyticsSummary {
  const bucketMap = new Map<
    string,
    {
      subject: Subject;
      topic: string;
      totalQuestions: number;
      completedCount: number;
      scoredCount: number;
      sumSelfScore: number;
      sumMaxPoints: number;
      errorBookCount: number;
    }
  >();

  const ensureBucket = (subject: Subject, topic: string) => {
    const key = `${subject}::${topic}`;
    let existing = bucketMap.get(key);
    if (!existing) {
      existing = {
        subject,
        topic,
        totalQuestions: 0,
        completedCount: 0,
        scoredCount: 0,
        sumSelfScore: 0,
        sumMaxPoints: 0,
        errorBookCount: 0,
      };
      bucketMap.set(key, existing);
    }
    return existing;
  };

  for (const subject of SUBJECTS) {
    for (const topic of SUBJECT_TOPICS[subject]) {
      ensureBucket(subject, topic);
    }
  }

  for (const exam of exams) {
    for (const q of exam.questions) {
      if (isQuestionExcluded(q, exam)) continue;
      const bucket = ensureBucket(q.subject, q.topic);
      bucket.totalQuestions += 1;

      const progress = progressMap[q.id];
      if (progress?.completed) {
        bucket.completedCount += 1;
      }
      if (
        progress &&
        progress.completed &&
        progress.self_score !== null &&
        q.max_points > 0
      ) {
        bucket.scoredCount += 1;
        bucket.sumSelfScore += Math.min(q.max_points, Math.max(0, progress.self_score));
        bucket.sumMaxPoints += q.max_points;
      }
      if (isQuestionInErrorBook(progress, q)) {
        bucket.errorBookCount += 1;
      }
    }
  }

  const topics: TopicAnalytics[] = Array.from(bucketMap.values()).map((b) => ({
    subject: b.subject,
    topic: b.topic,
    totalQuestions: b.totalQuestions,
    completedCount: b.completedCount,
    completionPercent:
      b.totalQuestions > 0
        ? Math.round((b.completedCount / b.totalQuestions) * 100)
        : 0,
    scoredCount: b.scoredCount,
    averageScorePercent:
      b.sumMaxPoints > 0
        ? Math.round(
            Math.min(100, Math.max(0, (b.sumSelfScore / b.sumMaxPoints) * 100))
          )
        : null,
    errorBookCount: b.errorBookCount,
  }));

  const practiced = topics.filter(
    (t) =>
      t.totalQuestions > 0 &&
      (t.scoredCount > 0 || t.errorBookCount > 0 || t.completedCount > 0)
  );

  const strongestTopics = [...practiced]
    .filter((t) => (t.averageScorePercent ?? t.completionPercent) >= 50)
    .sort((a, b) => {
      const scoreDiff =
        (b.averageScorePercent ?? b.completionPercent) -
        (a.averageScorePercent ?? a.completionPercent);
      if (scoreDiff !== 0) return scoreDiff;
      if (b.completedCount !== a.completedCount) {
        return b.completedCount - a.completedCount;
      }
      return a.errorBookCount - b.errorBookCount;
    })
    .slice(0, 3);

  const weakestTopics = [...practiced]
    .filter(
      (t) =>
        (t.averageScorePercent !== null && t.averageScorePercent < 75) ||
        t.errorBookCount > 0
    )
    .sort((a, b) => {
      const aScore = a.averageScorePercent ?? 0;
      const bScore = b.averageScorePercent ?? 0;
      if (aScore !== bScore) return aScore - bScore;
      if (b.errorBookCount !== a.errorBookCount) {
        return b.errorBookCount - a.errorBookCount;
      }
      return a.completionPercent - b.completionPercent;
    })
    .slice(0, 3);

  return {
    topics,
    strongestTopics,
    weakestTopics,
  };
}

function toLocalDateFromTimestamp(ts: string | null | undefined): string | null {
  if (!ts || typeof ts !== 'string') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(ts.trim())) {
    return ts.trim();
  }
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) return null;
  return toLocalDateKey(new Date(ms));
}

export function collectAllStudyActivityDays(
  activityDays: readonly string[],
  progressMap: Record<string, QuestionProgress>,
  mockAttempts: readonly MockExamAttempt[]
): string[] {
  const days = new Set<string>();

  for (const day of activityDays) {
    if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)) {
      days.add(day);
    }
  }

  for (const p of Object.values(progressMap)) {
    if (!p) continue;
    const completedDay = toLocalDateFromTimestamp(p.completed_at);
    if (completedDay) days.add(completedDay);
    const reviewedDay = toLocalDateFromTimestamp(
      p.spaced_repetition?.last_reviewed_at
    );
    if (reviewedDay) days.add(reviewedDay);
  }

  for (const attempt of mockAttempts) {
    const attemptDay = toLocalDateFromTimestamp(attempt?.completed_at);
    if (attemptDay) days.add(attemptDay);
  }

  return Array.from(days).sort();
}

function parseLocalDateKey(dateKey: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(year, month - 1, day);
  if (
    dt.getFullYear() !== year ||
    dt.getMonth() !== month - 1 ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

export function computeStudyStreak(
  mergedActivityDays: readonly string[],
  today: Date = new Date()
): StudyStreakResult {
  const validDays = Array.from(
    new Set(
      mergedActivityDays.filter(
        (d) => typeof d === 'string' && parseLocalDateKey(d) !== null
      )
    )
  ).sort();

  const daySet = new Set(validDays);
  const todayLocal = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );
  const todayKey = toLocalDateKey(todayLocal);
  const yesterdayLocal = new Date(
    todayLocal.getFullYear(),
    todayLocal.getMonth(),
    todayLocal.getDate() - 1
  );
  const yesterdayKey = toLocalDateKey(yesterdayLocal);

  const practicedToday = daySet.has(todayKey);

  let currentStreak = 0;
  let cursor: Date | null = practicedToday
    ? todayLocal
    : daySet.has(yesterdayKey)
      ? yesterdayLocal
      : null;

  while (cursor) {
    const key = toLocalDateKey(cursor);
    if (!daySet.has(key)) break;
    currentStreak += 1;
    cursor = new Date(
      cursor.getFullYear(),
      cursor.getMonth(),
      cursor.getDate() - 1
    );
  }

  let longestStreak = 0;
  let running = 0;
  let prevDate: Date | null = null;

  for (const key of validDays) {
    const parsed = parseLocalDateKey(key);
    if (!parsed) continue;
    if (prevDate) {
      const nextAfterPrev = new Date(
        prevDate.getFullYear(),
        prevDate.getMonth(),
        prevDate.getDate() + 1
      );
      if (toLocalDateKey(nextAfterPrev) === key) {
        running += 1;
      } else {
        running = 1;
      }
    } else {
      running = 1;
    }
    if (running > longestStreak) {
      longestStreak = running;
    }
    prevDate = parsed;
  }

  const last14Days: StudyStreakDay[] = [];
  for (let offset = 13; offset >= 0; offset -= 1) {
    const d = new Date(
      todayLocal.getFullYear(),
      todayLocal.getMonth(),
      todayLocal.getDate() - offset
    );
    const key = toLocalDateKey(d);
    last14Days.push({
      date: key,
      active: daySet.has(key),
    });
  }

  return {
    currentStreak,
    longestStreak,
    practicedToday,
    totalActiveDays: validDays.length,
    last14Days,
  };
}

function getAmsterdamParts(date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Amsterdam',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = formatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = Number(part.value);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

function amsterdamWallClockToUtcMs(
  year: number,
  month: number,
  day: number,
  hour = 9,
  minute = 0,
  second = 0
): number {
  const desiredUtcEquivalent = Date.UTC(year, month - 1, day, hour, minute, second);
  let guess = desiredUtcEquivalent;
  for (let i = 0; i < 3; i += 1) {
    const p = getAmsterdamParts(new Date(guess));
    const observedUtcEquivalent = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second
    );
    const diff = desiredUtcEquivalent - observedUtcEquivalent;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

function getDefaultCeDateForYear(year: number): string {
  return DEFAULT_CE_START_DATES[year] ?? `${year}-05-12`;
}

export function getCentralExamCountdown(
  now: Date = new Date(),
  customDateIso?: string | null
): CentralExamCountdown {
  const nowMs = now.getTime();
  const hasCustomDate = Boolean(
    customDateIso && /^\d{4}-\d{2}-\d{2}$/.test(customDateIso.trim())
  );

  let targetDateIso: string;
  let targetStartMs: number;
  let windowMs: number;

  if (hasCustomDate) {
    targetDateIso = customDateIso!.trim();
    const [y, m, d] = targetDateIso.split('-').map(Number);
    targetStartMs = amsterdamWallClockToUtcMs(y, m, d, 9, 0, 0);
    windowMs = ONE_DAY_MS;
  } else {
    const amsNow = getAmsterdamParts(now);
    let candidateYear = amsNow.year;
    let candidateIso = getDefaultCeDateForYear(candidateYear);
    let [y, m, d] = candidateIso.split('-').map(Number);
    let candidateStartMs = amsterdamWallClockToUtcMs(y, m, d, 9, 0, 0);
    const ceWindowMs = 14 * ONE_DAY_MS;

    if (nowMs >= candidateStartMs + ceWindowMs) {
      candidateYear += 1;
      candidateIso = getDefaultCeDateForYear(candidateYear);
      [y, m, d] = candidateIso.split('-').map(Number);
      candidateStartMs = amsterdamWallClockToUtcMs(y, m, d, 9, 0, 0);
    }

    targetDateIso = candidateIso;
    targetStartMs = candidateStartMs;
    windowMs = ceWindowMs;
  }

  const targetYear = targetDateIso.slice(0, 4);
  const label = hasCustomDate
    ? `Eigen streefdatum (${targetDateIso})`
    : `VWO Centraal Examen ${targetYear} (Tijdvak 1)`;

  if (nowMs >= targetStartMs && nowMs < targetStartMs + windowMs) {
    return {
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      targetDateIso,
      label,
      inProgress: true,
      isCustomDate: hasCustomDate,
    };
  }

  const diffMs = Math.max(0, targetStartMs - nowMs);
  const totalSeconds = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    days,
    hours,
    minutes,
    seconds,
    targetDateIso,
    label,
    inProgress: false,
    isCustomDate: hasCustomDate,
  };
}

export function generateDeterministicStudyPlan(
  exams: readonly Exam[],
  progressMap: Record<string, QuestionProgress>,
  config: StudyPlanConfig
): StudyPlan {
  const selectedSubjects = Array.from(new Set(config.subjects));
  const clampedHours = Math.min(
    40,
    Math.max(1, Number.isFinite(config.weeklyHours) ? config.weeklyHours : 4)
  );
  const normalizedConfig: StudyPlanConfig = {
    subjects: selectedSubjects,
    weeklyHours: clampedHours,
    examTargetDate: config.examTargetDate ?? null,
  };

  if (selectedSubjects.length === 0) {
    return {
      id: `plan-${Date.now()}`,
      created_at: new Date().toISOString(),
      config: normalizedConfig,
      blocks: [],
      aiSummary: null,
    };
  }

  const topicSummary = computeTopicAnalytics(exams, progressMap);
  const topicEntries = topicSummary.topics.filter((t) =>
    selectedSubjects.includes(t.subject)
  );

  // Build weighted candidates per subject
  interface WeightedTopic {
    subject: Subject;
    topic: string;
    weight: number;
    focusReason: StudyPlanBlock['focusReason'];
    errorBookCount: number;
    averageScorePercent: number | null;
  }

  const perSubjectLists: WeightedTopic[][] = [];

  for (const subject of selectedSubjects) {
    const subjectTopics = topicEntries.filter((t) => t.subject === subject);
    const availableTopics = subjectTopics.filter((t) => t.totalQuestions > 0);
    const pool =
      availableTopics.length > 0
        ? availableTopics
        : SUBJECT_TOPICS[subject].map((topic) => ({
            subject,
            topic,
            totalQuestions: 0,
            completedCount: 0,
            completionPercent: 0,
            scoredCount: 0,
            averageScorePercent: null,
            errorBookCount: 0,
          }));

    const subjectItems: WeightedTopic[] = [];
    for (const t of pool) {
      const accuracy =
        t.averageScorePercent !== null ? t.averageScorePercent / 100 : 0.45;
      const unpracticedPenalty = t.completedCount === 0 ? 0.35 : 0;
      const errorBookBoost = Math.min(1.5, t.errorBookCount * 0.35);
      const weight = Math.max(
        0.2,
        1 - accuracy + unpracticedPenalty + errorBookBoost
      );
      const focusReason: StudyPlanBlock['focusReason'] =
        t.errorBookCount > 0
          ? 'foutenboek'
          : t.averageScorePercent !== null && t.averageScorePercent < 65
            ? 'zwak_onderwerp'
            : 'oefening';

      subjectItems.push({
        subject,
        topic: t.topic,
        weight,
        focusReason,
        errorBookCount: t.errorBookCount,
        averageScorePercent: t.averageScorePercent,
      });
    }

    subjectItems.sort((a, b) => b.weight - a.weight);
    perSubjectLists.push(subjectItems);
  }

  // Interleave across selected subjects round-robin before sorting by quantized weight tier,
  // so tied/similar weights alternate subjects cleanly instead of starving later subjects.
  const weightedCandidates: WeightedTopic[] = [];
  const maxLen = perSubjectLists.reduce(
    (max, list) => Math.max(max, list.length),
    0
  );
  for (let rank = 0; rank < maxLen; rank += 1) {
    for (const list of perSubjectLists) {
      if (rank < list.length) {
        weightedCandidates.push(list[rank]);
      }
    }
  }

  weightedCandidates.sort((a, b) => {
    const aTier = Math.round(a.weight * 10);
    const bTier = Math.round(b.weight * 10);
    return bTier - aTier;
  });

  // Allocate total minutes into 30..60 minute blocks
  const totalMinutes = Math.round(clampedHours * 60);
  const blockDurations: number[] = [];
  let remaining = totalMinutes;

  while (remaining > 0) {
    if (remaining >= 90) {
      blockDurations.push(45);
      remaining -= 45;
    } else if (remaining >= 60) {
      if (remaining === 60) {
        blockDurations.push(60);
        remaining = 0;
      } else {
        // Split 61..89 cleanly into 30..60 blocks when possible
        const first = Math.min(60, Math.max(30, remaining - 30));
        blockDurations.push(first);
        remaining -= first;
      }
    } else if (remaining >= 30) {
      blockDurations.push(remaining);
      remaining = 0;
    } else {
      // < 30 min remainder: merge into last block if <= 60, else 30 min minimum
      if (
        blockDurations.length > 0 &&
        blockDurations[blockDurations.length - 1] + remaining <= 60
      ) {
        blockDurations[blockDurations.length - 1] += remaining;
      } else if (blockDurations.length === 0) {
        blockDurations.push(30);
      }
      remaining = 0;
    }
  }

  // Ensure each selected subject gets represented proportionally while prioritizing weakest topics
  const blocks: StudyPlanBlock[] = [];
  const candidateCount = weightedCandidates.length;

  for (let i = 0; i < blockDurations.length; i += 1) {
    const durationMinutes = blockDurations[i];
    const candidate = weightedCandidates[i % candidateCount];
    const dayIndex = i % 7;
    const recommendedQuestionCount = Math.max(
      2,
      Math.round(durationMinutes / 10)
    );

    const reasonText =
      candidate.focusReason === 'foutenboek'
        ? `${candidate.errorBookCount} foutenboek-item(s) herhalen`
        : candidate.focusReason === 'zwak_onderwerp'
          ? `Score verbeteren (${candidate.averageScorePercent ?? 0}% gemiddeld)`
          : 'Gerichte examenopgaven oefenen';

    blocks.push({
      id: `plan-block-${i + 1}`,
      dayIndex,
      dayLabel: DUTCH_WEEKDAYS[dayIndex],
      subject: candidate.subject,
      topic: candidate.topic,
      durationMinutes,
      focusReason: candidate.focusReason,
      recommendedQuestionCount,
      notes: reasonText,
    });
  }

  // Sort blocks chronologically by dayIndex (Monday..Sunday)
  blocks.sort((a, b) => a.dayIndex - b.dayIndex);

  return {
    id: `plan-${Date.now()}`,
    created_at: new Date().toISOString(),
    config: normalizedConfig,
    blocks,
    aiSummary: null,
  };
}
