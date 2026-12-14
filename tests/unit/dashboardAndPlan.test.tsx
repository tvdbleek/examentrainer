import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AiContextProvider } from '@/components/AiContextProvider';
import { DashboardView } from '@/components/DashboardView';
import { ReviewQueueView } from '@/components/ReviewQueueView';
import { StudyPlanView } from '@/components/StudyPlanView';
import { AI_SETTINGS_STORAGE_KEY } from '@/lib/aiStorage';
import { PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import {
  getCeTargetDate,
  getQuestionProgress,
  getStudyPlan,
  saveMockExamAttempt,
  saveQuestionProgress,
  toLocalDateKey,
} from '@/lib/progressStorage';
import { Exam, Question } from '@/types/exam';

function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q-1',
    exam_id: 'ex-1',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: ['Krachten'],
    question_text: 'Bereken de resulterende kracht op het blok.',
    max_points: 4,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    images: [],
    rubric: [{ criterion: 'Juiste formule en uitkomst', points: 4 }],
    model_answer: '$F = 12\\text{ N}$',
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

function buildTestExams(): Exam[] {
  return [
    makeExam('Natuurkunde', [
      makeQuestion({
        id: 'na-q1',
        exam_id: 'ex-Natuurkunde',
        question_number: 1,
        subject: 'Natuurkunde',
        topic: 'Mechanica',
        max_points: 4,
        question_text: 'Vraag over Mechanica.',
      }),
      makeQuestion({
        id: 'na-q2',
        exam_id: 'ex-Natuurkunde',
        question_number: 2,
        subject: 'Natuurkunde',
        topic: 'Astrofysica',
        max_points: 4,
        question_text: 'Vraag over Astrofysica.',
      }),
    ]),
    makeExam('Wiskunde B', [
      makeQuestion({
        id: 'wb-q1',
        exam_id: 'ex-Wiskunde B',
        question_number: 1,
        subject: 'Wiskunde B',
        topic: 'Integraalrekening',
        max_points: 6,
        question_text: 'Bereken de integraal.',
      }),
    ]),
  ];
}

describe('Milestone 1: ReviewQueueView, DashboardView & StudyPlanView', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe('ReviewQueueView', () => {
    it('renders due and upcoming items, filters by subject/due, advances 1->3->7 and resets to 1, and triggers onOpenQuestion', () => {
      const exams = buildTestExams();
      const now = Date.now();
      const pastIso = new Date(now - 2 * 60 * 60 * 1000).toISOString();
      const futureIso = new Date(now + 3 * 24 * 60 * 60 * 1000).toISOString();

      saveQuestionProgress({
        question_id: 'na-q1',
        completed: true,
        self_score: 1,
        completed_at: pastIso,
        difficult: false,
        spaced_repetition: {
          interval_days: 1,
          repetitions: 0,
          next_review_at: pastIso,
          last_reviewed_at: null,
          last_reason: 'low_score',
        },
      });

      saveQuestionProgress({
        question_id: 'wb-q1',
        completed: false,
        self_score: null,
        completed_at: null,
        difficult: true,
        spaced_repetition: {
          interval_days: 3,
          repetitions: 1,
          next_review_at: futureIso,
          last_reviewed_at: new Date(now).toISOString(),
          last_reason: 'difficult_flag',
        },
      });

      const onOpenQuestion = vi.fn();
      const onProgressUpdated = vi.fn();

      render(
        <ReviewQueueView
          exams={exams}
          onOpenQuestion={onOpenQuestion}
          onProgressUpdated={onProgressUpdated}
        />
      );

      expect(screen.getByTestId('review-queue-view')).toBeTruthy();

      const dueSection = screen.getByTestId('review-due-section');
      const upcomingSection = screen.getByTestId('review-upcoming-section');

      expect(within(dueSection).getByTestId('review-item-na-q1')).toBeTruthy();
      expect(within(dueSection).getByTestId('review-reason-na-q1').textContent).toContain('< 50% score');
      expect(within(dueSection).getByTestId('review-interval-na-q1').textContent).toContain('1 dag');

      expect(within(upcomingSection).getByTestId('review-item-wb-q1')).toBeTruthy();
      expect(within(upcomingSection).getByTestId('review-reason-wb-q1').textContent).toContain('Lastig gemarkeerd');
      expect(within(upcomingSection).getByTestId('review-interval-wb-q1').textContent).toContain('3 dagen');

      // Open question action
      fireEvent.click(screen.getByTestId('review-open-btn-na-q1'));
      expect(onOpenQuestion).toHaveBeenCalledTimes(1);
      expect(onOpenQuestion.mock.calls[0][0].id).toBe('na-q1');

      // Filter to due only hides upcoming
      fireEvent.click(screen.getByTestId('review-filter-due-btn'));
      expect(screen.queryByTestId('review-upcoming-section')).toBeNull();
      expect(screen.getByTestId('review-item-na-q1')).toBeTruthy();

      // Switch back to all and filter by subject
      fireEvent.click(screen.getByTestId('review-filter-all-btn'));
      fireEvent.change(screen.getByTestId('review-subject-filter'), {
        target: { value: 'Wiskunde B' },
      });
      expect(screen.queryByTestId('review-item-na-q1')).toBeNull();
      expect(screen.getByTestId('review-item-wb-q1')).toBeTruthy();

      // Reset subject filter to ALL
      fireEvent.change(screen.getByTestId('review-subject-filter'), {
        target: { value: 'ALL' },
      });

      // Advance na-q1: 1 -> 3 -> 7
      fireEvent.click(screen.getByTestId('review-pass-btn-na-q1'));
      expect(onProgressUpdated).toHaveBeenCalledTimes(1);
      expect(getQuestionProgress('na-q1')?.spaced_repetition?.interval_days).toBe(3);
      expect(screen.getByTestId('review-interval-na-q1').textContent).toContain('3 dagen');

      fireEvent.click(screen.getByTestId('review-pass-btn-na-q1'));
      expect(getQuestionProgress('na-q1')?.spaced_repetition?.interval_days).toBe(7);
      expect(screen.getByTestId('review-interval-na-q1').textContent).toContain('7 dagen');

      // Reset na-q1 back to 1 day
      fireEvent.click(screen.getByTestId('review-fail-btn-na-q1'));
      expect(getQuestionProgress('na-q1')?.spaced_repetition?.interval_days).toBe(1);
      expect(screen.getByTestId('review-interval-na-q1').textContent).toContain('1 dag');
    });

    it('refreshes automatically when PROGRESS_SYNC_EVENT is dispatched', () => {
      const exams = buildTestExams();
      render(
        <ReviewQueueView exams={exams} onOpenQuestion={vi.fn()} />
      );

      expect(screen.queryByTestId('review-item-na-q2')).toBeNull();

      // Simulate cloud sync writing new progress directly to localStorage and dispatching PROGRESS_SYNC_EVENT
      window.localStorage.setItem(
        'vwo_question_progress_v1',
        JSON.stringify({
          'na-q2': {
            question_id: 'na-q2',
            completed: false,
            self_score: null,
            completed_at: null,
            difficult: true,
            spaced_repetition: {
              interval_days: 1,
              repetitions: 0,
              next_review_at: new Date(Date.now() - 60_000).toISOString(),
              last_reviewed_at: null,
              last_reason: 'difficult_flag',
            },
          },
        })
      );

      act(() => {
        window.dispatchEvent(new CustomEvent(PROGRESS_SYNC_EVENT));
      });

      expect(screen.getByTestId('review-item-na-q2')).toBeTruthy();
    });
  });

  describe('DashboardView', () => {
    it('displays subject grades, topic strongest/weakest & clickable weak topic, streak, and countdown', () => {
      const exams = buildTestExams();
      const today = new Date();
      const yesterday = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate() - 1
      );

      saveQuestionProgress({
        question_id: 'na-q1',
        completed: true,
        self_score: 0, // 0% -> weak + error book
        completed_at: yesterday.toISOString(),
      });
      saveQuestionProgress({
        question_id: 'na-q2',
        completed: true,
        self_score: 4, // 100% -> strong
        completed_at: today.toISOString(),
      });
      saveMockExamAttempt({
        id: 'mock-wb-1',
        exam_id: 'ex-Wiskunde B',
        exam_title: 'VWO Wiskunde B 2024-I',
        subject: 'Wiskunde B',
        score: 45,
        max_points: 60,
        n_term: 1.0,
        grade: 7.8,
        duration_seconds: 3600,
        completed_at: today.toISOString(),
      });

      const onOpenTopic = vi.fn();
      const onOpenReviewQueue = vi.fn();

      render(
        <DashboardView
          exams={exams}
          onOpenTopic={onOpenTopic}
          onOpenReviewQueue={onOpenReviewQueue}
        />
      );

      expect(screen.getByTestId('dashboard-view')).toBeTruthy();

      // Subject grades & source labels
      const naCard = screen.getByTestId('subject-card-Natuurkunde');
      expect(within(naCard).getByTestId('subject-grade-Natuurkunde').textContent).toBe('5,5');
      expect(naCard.textContent).toContain('Oefenscore-schatting');

      const wbCard = screen.getByTestId('subject-card-Wiskunde B');
      expect(within(wbCard).getByTestId('subject-grade-Wiskunde B').textContent).toBe('7,8');
      expect(wbCard.textContent).toContain('Proefexamens');

      // Study streak (yesterday + today = 2)
      expect(screen.getByTestId('study-streak-count').textContent).toBe('2');
      expect(screen.getByTestId('practiced-today-badge').textContent).toContain('Vandaag geoefend');
      const heatmap = screen.getByTestId('streak-14day-heatmap');
      expect(heatmap.children.length).toBe(14);

      // Strongest & weakest topics
      const strongestCard = screen.getByTestId('strongest-topics-card');
      expect(strongestCard.textContent).toContain('Astrofysica');

      const weakestCard = screen.getByTestId('weakest-topics-card');
      expect(weakestCard.textContent).toContain('Mechanica');

      fireEvent.click(
        screen.getByTestId('practice-weak-topic-Natuurkunde-Mechanica')
      );
      expect(onOpenTopic).toHaveBeenCalledWith('Natuurkunde', 'Mechanica');

      // Error book link
      fireEvent.click(screen.getByTestId('dashboard-open-review-btn'));
      expect(onOpenReviewQueue).toHaveBeenCalledTimes(1);

      // Live countdown & custom date edit
      expect(screen.getByTestId('ce-countdown-values')).toBeTruthy();
      fireEvent.click(screen.getByTestId('ce-edit-date-btn'));
      fireEvent.change(screen.getByTestId('ce-target-date-input'), {
        target: { value: '2028-05-15' },
      });
      fireEvent.click(screen.getByTestId('ce-save-date-btn'));
      expect(getCeTargetDate()).toBe('2028-05-15');
      expect(screen.getByTestId('ce-countdown-card').textContent).toContain('2028-05-15');

      // Sub-tab switch to Weekplanning
      fireEvent.click(screen.getByTestId('dashboard-tab-plan'));
      expect(screen.getByTestId('study-plan-view')).toBeTruthy();
    });

    it('ticks the CE countdown every second and refreshes on PROGRESS_SYNC_EVENT', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date('2026-12-14T12:00:00.000Z'));

      const exams = buildTestExams();
      render(<DashboardView exams={exams} />);

      const initialCountdown = screen.getByTestId('ce-countdown-values').textContent;

      act(() => {
        vi.advanceTimersByTime(1000);
      });

      const tickedCountdown = screen.getByTestId('ce-countdown-values').textContent;
      expect(tickedCountdown).not.toBe(initialCountdown);

      // Sync event updates overall completed count
      expect(screen.getByTestId('overall-completed-count').textContent).toContain('0/3');

      window.localStorage.setItem(
        'vwo_question_progress_v1',
        JSON.stringify({
          'na-q1': {
            question_id: 'na-q1',
            completed: true,
            self_score: 4,
            completed_at: '2026-12-14T12:00:00.000Z',
          },
        })
      );
      window.localStorage.setItem(
        'vwo_study_activity_days_v1',
        JSON.stringify([toLocalDateKey(new Date('2026-12-14T12:00:00.000Z'))])
      );

      act(() => {
        window.dispatchEvent(new CustomEvent(PROGRESS_SYNC_EVENT));
      });

      expect(screen.getByTestId('overall-completed-count').textContent).toContain('1/3');
      expect(screen.getByTestId('study-streak-count').textContent).toBe('1');
    });
  });

  describe('StudyPlanView', () => {
    it('generates and persists a 7-day deterministic study plan from selected subjects and hours', () => {
      const exams = buildTestExams();
      saveQuestionProgress({
        question_id: 'na-q1',
        completed: true,
        self_score: 0,
        completed_at: '2026-12-10T10:00:00.000Z',
      });

      const onSelectTopic = vi.fn();
      render(
        <AiContextProvider>
          <StudyPlanView exams={exams} onSelectTopic={onSelectTopic} />
        </AiContextProvider>
      );

      // Toggle subjects: ensure Natuurkunde & Wiskunde B are selected, uncheck Scheikunde
      const scheikundeCb = screen.getByTestId(
        'study-plan-subject-Scheikunde'
      ) as HTMLInputElement;
      if (scheikundeCb.checked) {
        fireEvent.click(scheikundeCb);
      }

      const wbCb = screen.getByTestId(
        'study-plan-subject-Wiskunde B'
      ) as HTMLInputElement;
      if (!wbCb.checked) {
        fireEvent.click(wbCb);
      }

      // Set weekly hours to 5
      fireEvent.change(screen.getByTestId('study-plan-hours-input'), {
        target: { value: '5' },
      });

      // Without API key, AI enrich button is disabled
      expect(
        (screen.getByTestId('enrich-study-plan-ai-btn') as HTMLButtonElement).disabled
      ).toBe(true);

      // Generate deterministic plan
      fireEvent.click(screen.getByTestId('generate-study-plan-btn'));

      const schedule = screen.getByTestId('study-plan-schedule');
      expect(schedule).toBeTruthy();

      // 7 weekday cards rendered (0..6)
      for (let d = 0; d < 7; d += 1) {
        expect(screen.getByTestId(`study-plan-day-${d}`)).toBeTruthy();
      }

      // Persisted in localStorage
      const storedPlan = getStudyPlan();
      expect(storedPlan).not.toBeNull();
      expect(storedPlan?.config.weeklyHours).toBe(5);
      expect(storedPlan?.config.subjects).toContain('Natuurkunde');
      expect(storedPlan?.config.subjects).toContain('Wiskunde B');
      expect(storedPlan?.blocks.length).toBeGreaterThan(0);

      // Click topic jump button on first block
      const topicBtns = within(schedule).getAllByRole('button', {
        name: /Oefen onderwerp/i,
      });
      fireEvent.click(topicBtns[0]);
      expect(onSelectTopic).toHaveBeenCalledTimes(1);
    });

    it('enriches an existing study plan with AI study tips when API key is configured', async () => {
      const exams = buildTestExams();
      window.localStorage.setItem(
        AI_SETTINGS_STORAGE_KEY,
        JSON.stringify({
          activeProvider: 'openai',
          keys: { gemini: '', openai: 'sk-test-plan-key', anthropic: '' },
          models: {
            gemini: 'gemini-2.5-flash',
            openai: 'gpt-4o-mini',
            anthropic: 'claude-3-5-sonnet-latest',
          },
        })
      );

      globalThis.fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: 'Begin maandag met je Mechanica-foutenboekopgaven.',
                },
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as unknown as typeof fetch;

      render(
        <AiContextProvider>
          <StudyPlanView exams={exams} />
        </AiContextProvider>
      );

      fireEvent.click(screen.getByTestId('generate-study-plan-btn'));

      const aiBtn = screen.getByTestId(
        'enrich-study-plan-ai-btn'
      ) as HTMLButtonElement;
      expect(aiBtn.disabled).toBe(false);

      fireEvent.click(aiBtn);

      await waitFor(() => {
        expect(screen.getByTestId('study-plan-ai-summary').textContent).toContain(
          'Mechanica-foutenboekopgaven'
        );
      });

      expect(getStudyPlan()?.aiSummary).toContain('Mechanica-foutenboekopgaven');
    });
  });
});
