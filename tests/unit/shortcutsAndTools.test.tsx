import fs from 'node:fs';
import path from 'node:path';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AiContextProvider, useAiChatContext } from '@/components/AiContextProvider';
import { AiQuestionTools } from '@/components/AiQuestionTools';
import {
  CalculatorScratchpadOverlay,
  evaluateMathExpression,
} from '@/components/CalculatorScratchpadOverlay';
import { FocusPomodoroBar } from '@/components/FocusPomodoroBar';
import { MockExamView } from '@/components/MockExamView';
import { QuestionBankView } from '@/components/QuestionBankView';
import { QuestionDetailView } from '@/components/QuestionDetailView';
import { AI_SETTINGS_STORAGE_KEY } from '@/lib/aiStorage';
import { ANNOTATIONS_SYNC_EVENT, PROGRESS_SYNC_EVENT } from '@/lib/cloudSync';
import {
  getQuestionProgress,
  getScratchpadNote,
  isQuestionBookmarked,
  saveQuestionProgress,
  toggleQuestionBookmark,
  toggleQuestionDifficult,
} from '@/lib/progressStorage';
import { isQuestionInErrorBook } from '@/lib/spacedRepetition';
import { EnrichedQuestion, Exam } from '@/types/exam';

function makeEnrichedQuestion(
  overrides: Partial<EnrichedQuestion> = {}
): EnrichedQuestion {
  return {
    id: 'vwo-na-2024-1-q01',
    exam_id: 'vwo-natuurkunde-2024-1',
    question_number: 1,
    subject: 'Natuurkunde',
    topic: 'Mechanica',
    subtopics: ['Krachten', 'Berekenen'],
    group_title: 'Opgave 1: Lift',
    intro_text: 'Een lift versnelt omhoog.',
    question_text: 'Bereken de spankracht in de kabel.',
    max_points: 4,
    p_value: 64,
    difficulty_level: 5,
    difficulty_category: 'gemiddeld',
    context_id: null,
    images: [],
    worksheet_image: null,
    rubric: [
      { criterion: 'Juiste formule F_res = m*a', points: 2 },
      { criterion: 'Juiste uitkomst F_span', points: 2 },
    ],
    model_answer: '$F_{span} = 8{,}4 \\cdot 10^3\\text{ N}$',
    is_multiple_choice: false,
    options: [],
    copyright_restricted: false,
    exam_title: 'VWO Natuurkunde 2024-I',
    year: 2024,
    period: 1,
    is_official_cse: true,
    exam_n_term: 1.0,
    context: null,
    ...overrides,
  };
}

function makeExam(): Exam {
  return {
    id: 'vwo-natuurkunde-2024-1',
    subject: 'Natuurkunde',
    year: 2024,
    period: 1,
    title: 'VWO Natuurkunde 2024-I',
    duration_minutes: 180,
    n_term: 1.0,
    max_points: 7,
    source_url: 'https://www.examenblad.nl/',
    is_official_cse: true,
    contexts: [],
    questions: [
      {
        id: 'vwo-na-2024-1-q01',
        exam_id: 'vwo-natuurkunde-2024-1',
        question_number: 1,
        subject: 'Natuurkunde',
        topic: 'Mechanica',
        subtopics: ['Krachten'],
        group_title: 'Opgave 1',
        intro_text: null,
        question_text: 'Bereken de versnelling van de lift.',
        max_points: 4,
        p_value: 62,
        difficulty_level: 5,
        difficulty_category: 'gemiddeld',
        context_id: null,
        images: [],
        worksheet_image: null,
        rubric: [
          { criterion: 'Stap 1', points: 2 },
          { criterion: 'Stap 2', points: 2 },
        ],
        model_answer: 'a = 2,0 m/s^2',
        is_multiple_choice: false,
        options: [],
        copyright_restricted: false,
      },
      {
        id: 'vwo-na-2024-1-q02',
        exam_id: 'vwo-natuurkunde-2024-1',
        question_number: 2,
        subject: 'Natuurkunde',
        topic: 'Astrofysica',
        subtopics: ['Straling'],
        group_title: 'Opgave 2',
        intro_text: null,
        question_text: 'Bepaal de oppervlaktetemperatuur met de wet van Wien.',
        max_points: 3,
        p_value: 55,
        difficulty_level: 6,
        difficulty_category: 'gemiddeld',
        context_id: null,
        images: [],
        worksheet_image: null,
        rubric: [{ criterion: 'Wet van Wien', points: 3 }],
        model_answer: 'T = 5800 K',
        is_multiple_choice: false,
        options: [],
        copyright_restricted: false,
      },
    ],
  };
}

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Milestone 2: QuestionDetailView shortcuts, R1.1 self_score guard, bookmarks & sync', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('handles ArrowLeft/ArrowRight, A, M, V shortcuts and ignores editable targets, modifiers & open dialogs', () => {
    const onPrev = vi.fn();
    const onNext = vi.fn();
    const q = makeEnrichedQuestion();

    render(
      <AiContextProvider>
        <QuestionDetailView
          question={q}
          hasPrev={true}
          hasNext={true}
          onPrev={onPrev}
          onNext={onNext}
        />
        <select aria-label="Test select">
          <option value="1">1</option>
        </select>
        <div contentEditable={true} data-testid="editable-div" suppressContentEditableWarning>
          bewerkbaar
        </div>
      </AiContextProvider>
    );

    // Legend pill visible & toggleable
    expect(screen.getByTestId('shortcuts-legend-pill').textContent).toContain(
      'Navigatie'
    );
    fireEvent.click(screen.getByTestId('shortcuts-legend-toggle'));
    expect(screen.queryByTestId('shortcuts-legend-pill')).toBeNull();
    fireEvent.click(screen.getByTestId('shortcuts-legend-toggle'));
    expect(screen.getByTestId('shortcuts-legend-pill')).toBeTruthy();

    // Arrow navigation
    fireEvent.keyDown(window, { key: 'ArrowLeft' });
    fireEvent.keyDown(window, { key: 'ArrowRight' });
    expect(onPrev).toHaveBeenCalledTimes(1);
    expect(onNext).toHaveBeenCalledTimes(1);

    // A toggles model answer
    expect(screen.queryByText('Modelantwoord')).toBeNull();
    fireEvent.keyDown(window, { key: 'a' });
    expect(screen.getByText('Modelantwoord')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'A' });
    expect(screen.queryByText('Modelantwoord')).toBeNull();

    // M toggles highlighter
    const hlBtn = screen.getByTestId('highlighter-toggle-btn');
    expect(hlBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.keyDown(window, { key: 'm' });
    expect(hlBtn.getAttribute('aria-pressed')).toBe('true');

    // V toggles completion and preserves self_score: null when ungraded
    fireEvent.keyDown(window, { key: 'v' });
    expect(screen.getByTestId('toggle-completed-btn').textContent).toContain(
      'Voltooid'
    );
    const saved = getQuestionProgress(q.id);
    expect(saved?.completed).toBe(true);
    expect(saved?.self_score).toBeNull();
    expect(saved?.spaced_repetition ?? null).toBeNull();
    expect(isQuestionInErrorBook(saved, q)).toBe(false);

    // Guard: ignore inside textarea, input, select, contenteditable
    const notesTextarea = screen.getByTestId('question-notes-textarea');
    fireEvent.keyDown(notesTextarea, { key: 'a' });
    expect(screen.queryByText('Modelantwoord')).toBeNull();

    const aiInput = screen.getByTestId('ai-grade-answer-input');
    fireEvent.keyDown(aiInput, { key: 'v' });
    expect(getQuestionProgress(q.id)?.completed).toBe(true);

    const selectEl = screen.getByLabelText('Test select');
    fireEvent.keyDown(selectEl, { key: 'a' });
    expect(screen.queryByText('Modelantwoord')).toBeNull();

    const editableDiv = screen.getByTestId('editable-div');
    fireEvent.keyDown(editableDiv, { key: 'a' });
    expect(screen.queryByText('Modelantwoord')).toBeNull();

    // Guard: ignore with ctrlKey / metaKey / altKey
    fireEvent.keyDown(window, { key: 'a', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'a', metaKey: true });
    fireEvent.keyDown(window, { key: 'a', altKey: true });
    expect(screen.queryByText('Modelantwoord')).toBeNull();

    // Guard: ignore when [role="dialog"] is open (CalculatorScratchpadOverlay)
    fireEvent.click(screen.getByTestId('calc-scratchpad-toggle-btn'));
    expect(screen.getByTestId('calc-scratchpad-overlay')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'a' });
    expect(screen.queryByText('Modelantwoord')).toBeNull();
  });

  it('toggles difficult flag & bookmark, reconciles spaced repetition on rubric change, and reacts to sync events', () => {
    const q = makeEnrichedQuestion();
    render(
      <AiContextProvider>
        <QuestionDetailView question={q} />
      </AiContextProvider>
    );

    // Bookmark toggle
    const bookmarkBtn = screen.getByTestId('bookmark-toggle-btn');
    expect(bookmarkBtn.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(bookmarkBtn);
    expect(bookmarkBtn.getAttribute('aria-pressed')).toBe('true');
    expect(isQuestionBookmarked(q.id)).toBe(true);

    // Difficult toggle -> initializes spaced repetition
    const difficultBtn = screen.getByTestId('difficult-toggle-btn');
    fireEvent.click(difficultBtn);
    expect(difficultBtn.getAttribute('aria-pressed')).toBe('true');
    let saved = getQuestionProgress(q.id);
    expect(saved?.difficult).toBe(true);
    expect(saved?.spaced_repetition?.last_reason).toBe('difficult_flag');
    expect(saved?.spaced_repetition?.interval_days).toBe(1);

    // Toggle difficult off -> clears spaced_repetition since not low_score
    fireEvent.click(difficultBtn);
    saved = getQuestionProgress(q.id);
    expect(saved?.difficult).toBe(false);
    expect(saved?.spaced_repetition).toBeNull();

    // External cloud sync updates state immediately on PROGRESS_SYNC_EVENT & ANNOTATIONS_SYNC_EVENT
    saveQuestionProgress({
      question_id: q.id,
      completed: true,
      self_score: 1,
      completed_at: '2026-12-14T10:00:00.000Z',
      difficult: true,
    });
    toggleQuestionBookmark(q.id, false);

    act(() => {
      window.dispatchEvent(new CustomEvent(PROGRESS_SYNC_EVENT));
      window.dispatchEvent(new CustomEvent(ANNOTATIONS_SYNC_EVENT));
    });

    expect(screen.getByTestId('toggle-completed-btn').textContent).toContain(
      'Voltooid'
    );
    expect(screen.getByTestId('difficult-toggle-btn').getAttribute('aria-pressed')).toBe(
      'true'
    );
    expect(screen.getByTestId('bookmark-toggle-btn').getAttribute('aria-pressed')).toBe(
      'false'
    );
  });
});

describe('Milestone 2: QuestionBankView & MockExamView integrations', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('supports bookmark filter & toggle, Lastig badge, navigationRequest filter reset, practice criterion sync, and MockExamView callback', () => {
    const exam = makeExam();
    toggleQuestionDifficult('vwo-na-2024-1-q02', true, 3);
    toggleQuestionBookmark('vwo-na-2024-1-q01', true);
    const onProgressUpdated = vi.fn();

    const { rerender } = render(
      <AiContextProvider>
        <QuestionBankView
          exams={[exam]}
          onProgressUpdated={onProgressUpdated}
          navigationRequest={null}
        />
      </AiContextProvider>
    );

    // Lastig badge shown on difficult question card
    expect(
      screen.getByTestId('difficult-badge-vwo-na-2024-1-q02')
    ).toBeTruthy();

    // Filter by Bladwijzers -> only q01 shown
    fireEvent.click(screen.getByTestId('filter-bookmarks-btn'));
    expect(screen.getByTestId('question-card-vwo-na-2024-1-q01')).toBeTruthy();
    expect(screen.queryByTestId('question-card-vwo-na-2024-1-q02')).toBeNull();

    // Send navigationRequest targeting Astrofysica q02 -> resets conflicting Bladwijzers filter and opens q02
    const onNavigationHandled = vi.fn();
    rerender(
      <AiContextProvider>
        <QuestionBankView
          exams={[exam]}
          onProgressUpdated={onProgressUpdated}
          navigationRequest={{
            subject: 'Natuurkunde',
            topic: 'Astrofysica',
            questionId: 'vwo-na-2024-1-q02',
            nonce: 1,
          }}
          onNavigationHandled={onNavigationHandled}
        />
      </AiContextProvider>
    );

    expect(onNavigationHandled).toHaveBeenCalledWith(1);
    expect(
      screen.getByText('Bepaal de oppervlaktetemperatuur met de wet van Wien.')
    ).toBeTruthy();

    // Return to overview -> reset filters & enter Topic Practice Mode for Mechanica
    fireEvent.click(screen.getByText('Terug naar overzicht'));
    fireEvent.change(screen.getByLabelText('Domein / onderwerp'), {
      target: { value: 'Mechanica' },
    });
    fireEvent.click(screen.getByTestId('topic-practice-all-btn'));
    expect(screen.getByTestId('topic-practice-session')).toBeTruthy();

    // CalculatorScratchpadOverlay toggle inside Topic Practice Mode
    fireEvent.click(screen.getByTestId('calc-scratchpad-toggle-btn'));
    expect(screen.getByTestId('calc-scratchpad-overlay')).toBeTruthy();
    fireEvent.click(screen.getByTestId('calc-scratchpad-close-btn'));
    expect(screen.queryByTestId('calc-scratchpad-overlay')).toBeNull();

    // Toggle criterion in practice mode -> notifies onProgressUpdated
    fireEvent.click(screen.getByRole('button', { name: /Toon uitwerking/i }));
    const firstCheckbox = screen.getAllByRole('checkbox')[0];
    fireEvent.click(firstCheckbox);
    expect(onProgressUpdated).toHaveBeenCalled();

    // MockExamView calls onProgressUpdated on handleSaveAttempt
    const mockExamUpdated = vi.fn();
    rerender(
      <AiContextProvider>
        <MockExamView exams={[exam]} onProgressUpdated={mockExamUpdated} />
      </AiContextProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: /Sla resultaat op/i }));
    expect(mockExamUpdated).toHaveBeenCalledTimes(1);
  });
});

describe('Milestone 2: FocusPomodoroBar', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });

  it('supports presets (25/5, 50/10, 90/0), countdown tick, reset, phase switch, and focus mode toggle', () => {
    const onToggleFocusMode = vi.fn();
    const { rerender } = render(
      <FocusPomodoroBar
        isFocusMode={false}
        onToggleFocusMode={onToggleFocusMode}
      />
    );

    expect(screen.getByTestId('focus-pomodoro-bar')).toBeTruthy();
    expect(screen.getByTestId('pomodoro-timer-display').textContent).toBe('25:00');

    // Start countdown & tick 3 seconds
    fireEvent.click(screen.getByTestId('pomodoro-start-pause-btn'));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId('pomodoro-timer-display').textContent).toBe('24:57');

    // Reset restores 25:00
    fireEvent.click(screen.getByTestId('pomodoro-reset-btn'));
    expect(screen.getByTestId('pomodoro-timer-display').textContent).toBe('25:00');

    // Switch to break phase -> 05:00
    fireEvent.click(screen.getByTestId('pomodoro-phase-switch-btn'));
    expect(screen.getByTestId('pomodoro-timer-display').textContent).toBe('05:00');
    expect(screen.getByTestId('pomodoro-phase-badge').textContent).toContain('Pauze');

    // Switch preset to Blok (50/10) and Examenfocus (90/0)
    fireEvent.click(screen.getByTestId('pomodoro-preset-blok'));
    expect(screen.getByTestId('pomodoro-timer-display').textContent).toBe('50:00');

    fireEvent.click(screen.getByTestId('pomodoro-preset-examenfocus'));
    expect(screen.getByTestId('pomodoro-timer-display').textContent).toBe('90:00');
    expect(
      (screen.getByTestId('pomodoro-phase-switch-btn') as HTMLButtonElement).disabled
    ).toBe(true);

    // Focus mode toggle label
    const focusBtn = screen.getByTestId('focus-mode-toggle-btn');
    expect(focusBtn.textContent).toContain('Focusmodus');
    fireEvent.click(focusBtn);
    expect(onToggleFocusMode).toHaveBeenCalledTimes(1);

    rerender(
      <FocusPomodoroBar
        isFocusMode={true}
        onToggleFocusMode={onToggleFocusMode}
      />
    );
    expect(screen.getByTestId('focus-mode-toggle-btn').textContent).toContain(
      'Focusmodus verlaten'
    );
  });
});

describe('Milestone 2: CalculatorScratchpadOverlay (safe parser & symbol scratchpad)', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('does not use eval() or new Function() in source code', () => {
    const src = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/CalculatorScratchpadOverlay.tsx'),
      'utf-8'
    );
    expect(src).not.toMatch(/\beval\s*\(/);
    expect(src).not.toMatch(/\bnew\s+Function\s*\(/);
  });

  it('evaluates scientific expressions safely with DEG/RAD, Dutch comma, Ans, constants, and clear errors', () => {
    expect(evaluateMathExpression('2 + 3 * 4')).toMatchObject({ ok: true, value: 14 });
    expect(evaluateMathExpression('(2 + 3) * 4')).toMatchObject({ ok: true, value: 20 });
    expect(evaluateMathExpression('-2^2')).toMatchObject({ ok: true, value: -4 });
    expect(evaluateMathExpression('10^-3')).toMatchObject({ ok: true, value: 0.001 });
    expect(evaluateMathExpression('2,5·10^3')).toMatchObject({ ok: true, value: 2500 });
    expect(evaluateMathExpression('1.5e2')).toMatchObject({ ok: true, value: 150 });
    expect(evaluateMathExpression('sqrt(16) + log(1000)')).toMatchObject({ ok: true, value: 7 });
    expect(evaluateMathExpression('√16')).toMatchObject({ ok: true, value: 4 });
    const placeholderExpr = evaluateMathExpression('2,5*10^-3 * sin(30) + √16');
    expect(placeholderExpr.ok).toBe(true);
    if (placeholderExpr.ok) expect(placeholderExpr.value).toBeCloseTo(4.00125, 10);

    // Sub-1e-12 scientific notation values are preserved (not zeroed out)
    const kw = evaluateMathExpression('10^-14');
    expect(kw.ok).toBe(true);
    if (kw.ok) expect(kw.value).toBeCloseTo(1e-14, 20);

    const elemCharge = evaluateMathExpression('1,602·10^-19');
    expect(elemCharge.ok).toBe(true);
    if (elemCharge.ok) expect(elemCharge.value).toBeCloseTo(1.602e-19, 25);

    expect(evaluateMathExpression('ln(e)')).toMatchObject({ ok: true, value: 1 });
    expect(evaluateMathExpression('abs(-7) + exp(0)')).toMatchObject({ ok: true, value: 8 });

    const sinDeg = evaluateMathExpression('sin(30)', { angleMode: 'DEG' });
    expect(sinDeg.ok).toBe(true);
    if (sinDeg.ok) expect(sinDeg.value).toBeCloseTo(0.5, 10);

    const cosRad = evaluateMathExpression('cos(π)', { angleMode: 'RAD' });
    expect(cosRad.ok).toBe(true);
    if (cosRad.ok) expect(cosRad.value).toBeCloseTo(-1, 10);

    const implicitMul = evaluateMathExpression('2π');
    expect(implicitMul.ok).toBe(true);
    if (implicitMul.ok) expect(implicitMul.value).toBeCloseTo(2 * Math.PI, 10);

    expect(evaluateMathExpression('Ans * 2', { ans: 6.5 })).toMatchObject({
      ok: true,
      value: 13,
    });

    // Clear Dutch error messages
    expect(evaluateMathExpression('1 / 0')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/nul/i),
    });
    expect(evaluateMathExpression('sqrt(-4)')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/negatief/i),
    });
    expect(evaluateMathExpression('log(0)')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/positief/i),
    });
    expect(evaluateMathExpression('tan(90)', { angleMode: 'DEG' })).toMatchObject({
      ok: false,
      error: expect.stringMatching(/ongedefinieerd/i),
    });
    expect(evaluateMathExpression('2 + * 3')).toMatchObject({ ok: false });
    expect(evaluateMathExpression('(2 + 3')).toMatchObject({ ok: false });
  });

  it('inserts symbols at cursor in scratchpad, persists per questionId, and updates calculator Ans & angle mode', () => {
    render(
      <CalculatorScratchpadOverlay
        isOpen={true}
        onClose={vi.fn()}
        subject="Scheikunde"
        questionId="q-chem-99"
      />
    );

    const exprInput = screen.getByTestId('calc-expression-input') as HTMLInputElement;
    fireEvent.change(exprInput, { target: { value: 'sin(30)' } });
    fireEvent.click(screen.getByTestId('calc-eval-btn'));
    expect(screen.getByTestId('calc-result-display').textContent).toContain('0.5');

    // Ans now equals 0.5 -> evaluate Ans * 10
    fireEvent.change(exprInput, { target: { value: 'Ans * 10' } });
    fireEvent.keyDown(exprInput, { key: 'Enter' });
    expect(screen.getByTestId('calc-result-display').textContent).toContain('5');

    // Toggle DEG -> RAD and verify cos(0) or error display on 1/0
    fireEvent.click(screen.getByTestId('calc-angle-mode-btn'));
    expect(screen.getByTestId('calc-angle-mode-btn').textContent).toBe('RAD');

    fireEvent.change(exprInput, { target: { value: '5/0' } });
    fireEvent.click(screen.getByTestId('calc-eval-btn'));
    expect(screen.getByTestId('calc-error-display').textContent).toMatch(/nul/i);

    // Scratchpad symbol insertion & persistence
    const scratchpad = screen.getByTestId('scratchpad-textarea') as HTMLTextAreaElement;
    fireEvent.change(scratchpad, { target: { value: 'H2 + O2  H2O' } });
    scratchpad.setSelectionRange(8, 8);
    fireEvent.click(screen.getByRole('button', { name: 'Voeg symbool ⇌ in' }));
    fireEvent.click(screen.getByRole('button', { name: 'Voeg symbool Δ in' }));

    expect(getScratchpadNote('q-chem-99')).toContain('H2 + O2 ⇌Δ H2O');
  });
});

describe('Milestone 2: AiQuestionTools (AI grading with text/photo & progressive hints)', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('prompts to open AI settings when no API key is set, and blocks copyright-restricted questions', async () => {
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({ activeProvider: 'gemini', keys: { gemini: '' } })
    );
    const q = makeEnrichedQuestion();
    let openSettingsClicked = false;

    function Probe() {
      const ctx = useAiChatContext();
      React.useEffect(() => {
        if (ctx.isChatOpen && ctx.showSettings) {
          openSettingsClicked = true;
        }
      }, [ctx.isChatOpen, ctx.showSettings]);
      return <AiQuestionTools question={q} onApplyScore={vi.fn()} />;
    }

    const { rerender } = render(
      <AiContextProvider>
        <Probe />
      </AiContextProvider>
    );

    expect(
      screen.getByTestId('ai-question-tools').getAttribute('data-no-highlight')
    ).toBe('true');

    fireEvent.click(screen.getByTestId('ai-tools-open-settings-btn'));
    await waitFor(() => {
      expect(openSettingsClicked).toBe(true);
    });

    // Copyright-restricted question shows copyright notice instead of tools
    const restricted = makeEnrichedQuestion({ copyright_restricted: true });
    rerender(
      <AiContextProvider>
        <AiQuestionTools question={restricted} onApplyScore={vi.fn()} />
      </AiContextProvider>
    );
    expect(screen.getByTestId('ai-question-tools').textContent).toContain(
      'auteursrechtelijk beschermd'
    );
    expect(screen.queryByTestId('ai-grade-submit-btn')).toBeNull();
  });

  it('grades typed answer + uploaded image (FileReader fallback), applies suggested score to QuestionDetailView (triggering R1.1 error book), and fetches hints 1/2/3', async () => {
    window.localStorage.setItem(
      AI_SETTINGS_STORAGE_KEY,
      JSON.stringify({
        activeProvider: 'openai',
        keys: { gemini: '', openai: 'sk-test-m2-1234', anthropic: '' },
        models: {
          gemini: 'gemini-4-hydrogen',
          openai: 'gpt-6-luna',
          anthropic: 'claude-sonnet-5-5',
        },
      })
    );

    const fetchMock = vi
      .fn<typeof fetch>()
      // Call 1: Grade student answer
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  suggestedScore: 1,
                  overallFeedback: 'De formule staat goed, maar de berekening ontbreekt.',
                  rubricBreakdown: [
                    {
                      criterion: 'Juiste formule F_res = m*a',
                      maxPoints: 2,
                      awardedPoints: 1,
                      met: true,
                      feedback: 'Formule genoemd.',
                    },
                    {
                      criterion: 'Juiste uitkomst F_span',
                      maxPoints: 2,
                      awardedPoints: 0,
                      met: false,
                      feedback: 'Geen getal berekend.',
                    },
                  ],
                }),
              },
            },
          ],
        })
      )
      // Call 2: Hint 1
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [{ message: { content: 'Hint 1: Gebruik de tweede wet van Newton.' } }],
        })
      )
      // Call 3: Hint 2
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [{ message: { content: 'Hint 2: Tel de zwaartekracht bij F_res op.' } }],
        })
      )
      // Call 4: Hint 3
      .mockResolvedValueOnce(
        makeJsonResponse({
          choices: [{ message: { content: 'Hint 3: Vul m en a in om F_span te vinden.' } }],
        })
      );

    globalThis.fetch = fetchMock;

    const q = makeEnrichedQuestion();
    render(
      <AiContextProvider>
        <QuestionDetailView question={q} />
      </AiContextProvider>
    );

    // Reject oversized image (> 4 MB)
    const oversizedBytes = new Uint8Array(4 * 1024 * 1024 + 100);
    const oversizedFile = new File([oversizedBytes], 'huge.png', {
      type: 'image/png',
    });
    const fileInput = screen.getByTestId('ai-grade-image-input') as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('ai-grade-image-error').textContent).toContain(
        'te groot'
      );
    });

    // Valid image upload (uses FileReader fallback cleanly in jsdom)
    const validFile = new File([new Uint8Array([137, 80, 78, 71])], 'schrift.png', {
      type: 'image/png',
    });
    fireEvent.change(fileInput, { target: { files: [validFile] } });
    await waitFor(() => {
      expect(screen.getByTestId('ai-grade-image-preview')).toBeTruthy();
    });

    // Enter typed answer and submit grading
    fireEvent.change(screen.getByTestId('ai-grade-answer-input'), {
      target: { value: 'F_res = m * a' },
    });
    fireEvent.click(screen.getByTestId('ai-grade-submit-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('ai-grade-result')).toBeTruthy();
    });
    expect(screen.getByTestId('ai-grade-suggested-score').textContent).toContain(
      '1 / 4 punten'
    );

    // Verify multimodal image_url was included in OpenAI payload
    const gradeBody = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    const userMsg = gradeBody.messages[gradeBody.messages.length - 1];
    expect(Array.isArray(userMsg.content)).toBe(true);
    expect(userMsg.content[1].type).toBe('image_url');

    // Apply suggested score -> updates QuestionDetailView & triggers R1.1 error-book (1/4 < 50%)
    fireEvent.click(screen.getByTestId('ai-apply-score-btn'));
    const saved = getQuestionProgress(q.id);
    expect(saved?.completed).toBe(true);
    expect(saved?.self_score).toBe(1);
    expect(saved?.spaced_repetition?.last_reason).toBe('low_score');
    expect(isQuestionInErrorBook(saved, q)).toBe(true);

    // Progressive hints 1 -> 2 -> 3
    fireEvent.click(screen.getByTestId('ai-hint-btn-1'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-hint-content-1').textContent).toContain(
        'tweede wet van Newton'
      );
    });

    fireEvent.click(screen.getByTestId('ai-hint-btn-2'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-hint-content-2').textContent).toContain(
        'zwaartekracht'
      );
    });
    const hint2Body = String(fetchMock.mock.calls[2][1]?.body);
    expect(hint2Body).toContain('tweede wet van Newton');

    fireEvent.click(screen.getByTestId('ai-hint-btn-3'));
    await waitFor(() => {
      expect(screen.getByTestId('ai-hint-content-3').textContent).toContain(
        'F_span'
      );
    });
    const hint3Body = String(fetchMock.mock.calls[3][1]?.body);
    expect(hint3Body).toContain('zwaartekracht');
  });
});
