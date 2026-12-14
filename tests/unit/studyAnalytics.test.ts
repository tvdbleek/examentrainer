import { describe, expect, it } from 'vitest';

import { MockExamAttempt } from '@/lib/progressStorage';
import {
  collectAllStudyActivityDays,
  computeStudyStreak,
  computeSubjectAnalytics,
  computeTopicAnalytics,
  generateDeterministicStudyPlan,
  getCentralExamCountdown,
} from '@/lib/studyAnalytics';
import { Exam, Question, QuestionProgress } from '@/types/exam';

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q-1',
    exam_id: 'ex-1',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: [],
    question_text: 'Vraag',
    max_points: 4,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    images: [],
    rubric: [],
    model_answer: 'Antwoord',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    ...overrides,
  };
}

function makeExam(
  subject: Exam['subject'],
  questions: Question[],
  id = `ex-${subject}`
): Exam {
  return {
    id,
    subject,
    year: 2024,
    period: 1,
    title: `VWO ${subject} 2024-I`,
    duration_minutes: 180,
    n_term: 1.0,
    max_points: questions.reduce((s, q) => s + q.max_points, 0),
    source_url: 'https://www.examenblad.nl/',
    is_official_cse: true,
    contexts: [],
    questions,
  };
}

describe('studyAnalytics', () => {
  it('computes per-subject mock grades and practice estimated grades (1 + 9 * ratio)', () => {
    const exams: Exam[] = [
      makeExam('Natuurkunde', [
        makeQuestion({ id: 'na-1', subject: 'Natuurkunde', max_points: 4 }),
        makeQuestion({ id: 'na-2', subject: 'Natuurkunde', max_points: 6 }),
      ]),
      makeExam('Scheikunde', [
        makeQuestion({
          id: 'sk-1',
          subject: 'Scheikunde',
          topic: 'Zuren & Basen',
          max_points: 4,
        }),
      ]),
    ];

    const progressMap: Record<string, QuestionProgress> = {
      'na-1': {
        question_id: 'na-1',
        completed: true,
        self_score: 2,
        completed_at: '2026-12-10T10:00:00.000Z',
      },
      'na-2': {
        question_id: 'na-2',
        completed: true,
        self_score: 3,
        completed_at: '2026-12-10T11:00:00.000Z',
      },
      'sk-1': {
        question_id: 'sk-1',
        completed: true,
        self_score: 4,
        completed_at: '2026-12-11T10:00:00.000Z',
      },
    };

    const mockAttempts: MockExamAttempt[] = [
      {
        id: 'mock-1',
        exam_id: 'ex-Scheikunde',
        exam_title: 'VWO Scheikunde 2024-I',
        subject: 'Scheikunde',
        score: 45,
        max_points: 60,
        n_term: 1.0,
        grade: 7.8,
        duration_seconds: 5400,
        completed_at: '2026-12-12T15:00:00.000Z',
      },
    ];

    const summary = computeSubjectAnalytics(exams, progressMap, mockAttempts);
    const na = summary.subjects.find((s) => s.subject === 'Natuurkunde')!;
    const sk = summary.subjects.find((s) => s.subject === 'Scheikunde')!;

    // 5 / 10 = 0.5 -> 1 + 9 * 0.5 = 5.5
    expect(na.practiceEstimatedGrade).toBe(5.5);
    expect(na.averageGrade).toBe(5.5);
    expect(na.gradeSource).toBe('practice');
    expect(na.completedCount).toBe(2);

    // Scheikunde has mock attempt -> mock takes priority for averageGrade
    expect(sk.mockAverageGrade).toBe(7.8);
    expect(sk.averageGrade).toBe(7.8);
    expect(sk.gradeSource).toBe('mock');
    expect(summary.completedCount).toBe(3);
  });

  it('identifies strongest and weakest syllabus topics accurately', () => {
    const exams: Exam[] = [
      makeExam('Natuurkunde', [
        makeQuestion({
          id: 'q-mech',
          subject: 'Natuurkunde',
          topic: 'Mechanica',
          max_points: 4,
        }),
        makeQuestion({
          id: 'q-elec',
          subject: 'Natuurkunde',
          topic: 'Elektriciteit & Magnetisme',
          max_points: 4,
        }),
        makeQuestion({
          id: 'q-astro',
          subject: 'Natuurkunde',
          topic: 'Astrofysica',
          max_points: 4,
        }),
      ]),
    ];

    const progressMap: Record<string, QuestionProgress> = {
      'q-mech': {
        question_id: 'q-mech',
        completed: true,
        self_score: 4,
        completed_at: '2026-12-10T10:00:00.000Z',
      },
      'q-elec': {
        question_id: 'q-elec',
        completed: true,
        self_score: 1,
        completed_at: '2026-12-10T10:00:00.000Z',
      },
      'q-astro': {
        question_id: 'q-astro',
        completed: true,
        self_score: 3,
        completed_at: '2026-12-10T10:00:00.000Z',
      },
    };

    const topicSummary = computeTopicAnalytics(exams, progressMap);
    expect(topicSummary.strongestTopics[0].topic).toBe('Mechanica');
    expect(topicSummary.strongestTopics[0].averageScorePercent).toBe(100);
    expect(topicSummary.weakestTopics[0].topic).toBe(
      'Elektriciteit & Magnetisme'
    );
    expect(topicSummary.weakestTopics[0].averageScorePercent).toBe(25);
    expect(topicSummary.weakestTopics[0].errorBookCount).toBe(1);
  });

  it('collects activity days and computes study streaks with yesterday grace and 14-day heatmap', () => {
    const merged = collectAllStudyActivityDays(
      ['2026-12-11', '2026-12-12'],
      {
        q1: {
          question_id: 'q1',
          completed: true,
          self_score: 3,
          completed_at: '2026-12-13T10:00:00.000Z',
        },
      },
      [
        {
          id: 'm1',
          exam_id: 'e1',
          exam_title: 'Test',
          subject: 'Natuurkunde',
          score: 10,
          max_points: 20,
          n_term: 1,
          grade: 5.5,
          duration_seconds: 600,
          completed_at: '2026-12-08T10:00:00.000Z',
        },
      ]
    );

    expect(merged).toContain('2026-12-11');
    expect(merged).toContain('2026-12-12');
    expect(merged).toContain('2026-12-13');
    expect(merged).toContain('2026-12-08');

    // Before today's first question (2026-12-14), streak ending yesterday (11,12,13) is still 3
    const streakBeforeToday = computeStudyStreak(
      merged,
      new Date(2026, 11, 14, 10, 0, 0)
    );
    expect(streakBeforeToday.currentStreak).toBe(3);
    expect(streakBeforeToday.longestStreak).toBe(3);
    expect(streakBeforeToday.practicedToday).toBe(false);
    expect(streakBeforeToday.last14Days).toHaveLength(14);

    // Practicing today extends streak to 4
    const streakWithToday = computeStudyStreak(
      [...merged, '2026-12-14'],
      new Date(2026, 11, 14, 10, 0, 0)
    );
    expect(streakWithToday.currentStreak).toBe(4);
    expect(streakWithToday.practicedToday).toBe(true);
    expect(streakWithToday.last14Days[13]).toEqual({
      date: '2026-12-14',
      active: true,
    });
  });

  it('computes Central Exam countdown in Europe/Amsterdam and supports rollover & custom date', () => {
    const beforeCe = new Date('2026-12-14T12:00:00.000Z');
    const countdown = getCentralExamCountdown(beforeCe);
    expect(countdown.targetDateIso).toBe('2027-05-12');
    expect(countdown.inProgress).toBe(false);
    expect(countdown.days).toBeGreaterThan(140);

    // During Tijdvak 1 in 2027 -> inProgress = true
    const duringCe = new Date('2027-05-13T10:00:00.000Z');
    const active = getCentralExamCountdown(duringCe);
    expect(active.inProgress).toBe(true);
    expect(active.days).toBe(0);

    // After Tijdvak 1 window -> rolls over to 2028
    const afterCe = new Date('2027-06-01T10:00:00.000Z');
    const rolled = getCentralExamCountdown(afterCe);
    expect(rolled.targetDateIso).toBe('2028-05-10');
    expect(rolled.inProgress).toBe(false);

    // Custom date override
    const custom = getCentralExamCountdown(beforeCe, '2027-03-01');
    expect(custom.isCustomDate).toBe(true);
    expect(custom.targetDateIso).toBe('2027-03-01');
  });

  it('generates deterministic weekly study plan prioritized by weak topics in 30-60m blocks', () => {
    const exams: Exam[] = [
      makeExam('Natuurkunde', [
        makeQuestion({
          id: 'na-weak',
          subject: 'Natuurkunde',
          topic: 'Mechanica',
          max_points: 4,
        }),
        makeQuestion({
          id: 'na-strong',
          subject: 'Natuurkunde',
          topic: 'Astrofysica',
          max_points: 4,
        }),
      ]),
      makeExam('Wiskunde B', [
        makeQuestion({
          id: 'wb-1',
          subject: 'Wiskunde B',
          topic: 'Integraalrekening',
          max_points: 5,
        }),
      ]),
    ];

    const progressMap: Record<string, QuestionProgress> = {
      'na-weak': {
        question_id: 'na-weak',
        completed: true,
        self_score: 0,
        completed_at: '2026-12-10T10:00:00.000Z',
      },
      'na-strong': {
        question_id: 'na-strong',
        completed: true,
        self_score: 4,
        completed_at: '2026-12-10T10:00:00.000Z',
      },
    };

    const plan = generateDeterministicStudyPlan(exams, progressMap, {
      subjects: ['Natuurkunde', 'Wiskunde B'],
      weeklyHours: 6,
    });

    expect(plan.blocks.length).toBeGreaterThan(0);
    const totalMinutes = plan.blocks.reduce((s, b) => s + b.durationMinutes, 0);
    expect(totalMinutes).toBe(360);
    for (const block of plan.blocks) {
      expect(block.durationMinutes).toBeGreaterThanOrEqual(30);
      expect(block.durationMinutes).toBeLessThanOrEqual(60);
      expect(block.dayIndex).toBeGreaterThanOrEqual(0);
      expect(block.dayIndex).toBeLessThanOrEqual(6);
    }
    // Weak Mechanica with error book item is prioritized first
    expect(
      plan.blocks.some(
        (b) => b.topic === 'Mechanica' && b.focusReason === 'foutenboek'
      )
    ).toBe(true);
  });

  it('represents all selected subjects when topic weights tie across multiple subjects', () => {
    const exams: Exam[] = [
      makeExam('Natuurkunde', [
        makeQuestion({ id: 'na-u1', subject: 'Natuurkunde', topic: 'Mechanica' }),
        makeQuestion({ id: 'na-u2', subject: 'Natuurkunde', topic: 'Astrofysica' }),
      ]),
      makeExam('Scheikunde', [
        makeQuestion({ id: 'sk-u1', subject: 'Scheikunde', topic: 'Zuren & Basen' }),
        makeQuestion({ id: 'sk-u2', subject: 'Scheikunde', topic: 'Koolstofchemie' }),
      ]),
      makeExam('Wiskunde B', [
        makeQuestion({ id: 'wb-u1', subject: 'Wiskunde B', topic: 'Integraalrekening' }),
        makeQuestion({ id: 'wb-u2', subject: 'Wiskunde B', topic: 'Goniometrie' }),
      ]),
    ];

    const plan = generateDeterministicStudyPlan(exams, {}, {
      subjects: ['Natuurkunde', 'Scheikunde', 'Wiskunde B'],
      weeklyHours: 6,
    });

    const representedSubjects = new Set(plan.blocks.map((b) => b.subject));
    expect(representedSubjects.has('Natuurkunde')).toBe(true);
    expect(representedSubjects.has('Scheikunde')).toBe(true);
    expect(representedSubjects.has('Wiskunde B')).toBe(true);
  });
});
