import { expect, test } from '@playwright/test';

// Minimal valid 1x1 PNG bytes for testing photo upload in AI grading
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO7+X2kAAAAASUVORK5CYII=',
  'base64'
);

test.describe('VWO Examentrainer — 9 Features Integrated E2E Suite', () => {
  test('1. R1.1 Foutenboek & Herhalen (Spaced Repetition 1/3/7d) + deep-link back to question', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Open a Natuurkunde question and mark it as "Lastig / Herhalen"
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await page.getByTestId('question-card-vwo-natuurkunde-2024-1-q02').click();
    await page.getByTestId('difficult-toggle-btn').click();
    await expect(page.getByTestId('difficult-toggle-btn')).toContainText('Lastig');

    // Back to overview -> newly flagged item is scheduled for +1 day (upcoming, so due badge is 0)
    await page.getByRole('button', { name: 'Terug naar overzicht' }).click();
    await expect(page.getByTestId('nav-tab-herhalen-badge')).toHaveText('0');

    // Open Herhalen tab -> verify card appears in upcoming section with 1 dag interval
    await page.getByTestId('nav-tab-herhalen').click();
    await expect(page.getByTestId('review-queue-view')).toBeVisible();
    await expect(page.getByTestId('review-upcoming-section')).toBeVisible();
    const reviewItem = page.getByTestId(
      'review-item-vwo-natuurkunde-2024-1-q02'
    );
    await expect(reviewItem).toBeVisible();
    await expect(
      page.getByTestId('review-interval-vwo-natuurkunde-2024-1-q02')
    ).toContainText('1 dag');

    // Backdate next_review_at to simulate due date arriving -> badge updates to 1 and card moves to due section
    await page.evaluate(() => {
      const raw = window.localStorage.getItem('vwo_question_progress_v1');
      if (!raw) return;
      const map = JSON.parse(raw);
      if (map['vwo-natuurkunde-2024-1-q02']?.spaced_repetition) {
        map['vwo-natuurkunde-2024-1-q02'].spaced_repetition.next_review_at =
          '2020-01-01T00:00:00.000Z';
        window.localStorage.setItem('vwo_question_progress_v1', JSON.stringify(map));
      }
    });
    await page.reload();
    await expect(page.getByTestId('nav-tab-herhalen-badge')).toHaveText('1');
    await page.getByTestId('nav-tab-herhalen').click();
    await expect(page.getByTestId('review-due-section')).toContainText(
      'Vandaag te herhalen (1)'
    );

    // Mark as "Goed gekend" -> advances interval to 3 dagen and moves to upcoming section
    await page
      .getByTestId('review-pass-btn-vwo-natuurkunde-2024-1-q02')
      .click();
    await expect(page.getByTestId('nav-tab-herhalen-badge')).toHaveText('0');
    await expect(page.getByTestId('review-upcoming-section')).toBeVisible();
    await expect(
      page.getByTestId('review-interval-vwo-natuurkunde-2024-1-q02')
    ).toContainText('3 dagen');

    // Deep-link "Oefen nu" opens the exact question in Vragenbank
    await page
      .getByTestId('review-open-btn-vwo-natuurkunde-2024-1-q02')
      .click();
    await expect(
      page.getByRole('button', { name: 'Terug naar overzicht' })
    ).toBeVisible();
    await expect(page.getByTestId('difficult-toggle-btn')).toContainText('Lastig');

    // Regression check: returning to overview, switching to Dashboard, and switching back to Vragenbank
    // must show the Vragenbank overview instead of replaying the old Herhalen question.
    await page.getByRole('button', { name: 'Terug naar overzicht' }).click();
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();
    await page.getByTestId('nav-tab-dashboard').click();
    await expect(page.getByTestId('dashboard-view')).toBeVisible();
    await page.getByTestId('nav-tab-vragenbank').click();
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Terug naar overzicht' })
    ).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test('2. R1.2 & R2.3 Dashboard (grades, topics, streak, CE countdown) & Weekplanning persistence', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Score & complete one Natuurkunde question so Dashboard & streak have data
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await page.getByTestId('question-card-vwo-natuurkunde-2024-1-q02').click();
    await page.getByTestId('toggle-answer-btn').click();
    const firstCheckbox = page
      .locator('input[type="checkbox"]')
      .first();
    await firstCheckbox.check();
    await page.getByTestId('toggle-completed-btn').click();

    // Navigate to Dashboard
    await page.getByTestId('nav-tab-dashboard').click();
    await expect(page.getByTestId('dashboard-view')).toBeVisible();
    await expect(page.getByTestId('ce-countdown-card')).toBeVisible();
    await expect(page.getByTestId('ce-countdown-values')).toBeVisible();
    await expect(page.getByTestId('study-streak-card')).toBeVisible();
    await expect(page.getByTestId('study-streak-count')).toHaveText('1');
    await expect(page.getByTestId('practiced-today-badge')).toContainText(
      'Vandaag geoefend'
    );
    await expect(page.getByTestId('subject-grades-section')).toBeVisible();
    await expect(page.getByTestId('topic-analytics-section')).toBeVisible();

    // Switch to Weekplanning sub-tab and generate a weekly schedule
    await page.getByTestId('dashboard-tab-plan').click();
    await expect(page.getByTestId('study-plan-view')).toBeVisible();
    await page.getByTestId('study-plan-hours-input').fill('8');
    await page.getByTestId('generate-study-plan-btn').click();

    const schedule = page.getByTestId('study-plan-schedule');
    await expect(schedule).toBeVisible();
    await expect(page.getByTestId('study-plan-day-0')).toBeVisible();
    await expect(page.getByTestId('study-plan-day-6')).toBeVisible();

    // Verify generated study plan persists across reload
    await page.reload();
    await page.getByTestId('nav-tab-dashboard').click();
    await page.getByTestId('dashboard-tab-plan').click();
    await expect(page.getByTestId('study-plan-schedule')).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('3. R1.3 Keyboard shortcuts (with input guard) + Pomodoro presets & Focus Mode exit safety', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Verify Pomodoro Bar presets & Focus Mode toggle
    await expect(page.getByTestId('focus-pomodoro-bar')).toBeVisible();
    await page.getByTestId('pomodoro-preset-blok').click();
    await expect(page.getByTestId('pomodoro-timer-display')).toHaveText('50:00');

    // Activate Focus Mode -> header navigation hides, FocusPomodoroBar stays visible
    await page.getByTestId('focus-mode-toggle-btn').click();
    await expect(page.getByTestId('nav-tab-vragenbank')).toHaveCount(0);
    await expect(page.getByTestId('focus-mode-toggle-btn')).toContainText(
      'Focusmodus verlaten'
    );

    // Exit Focus Mode -> header navigation returns
    await page.getByTestId('focus-mode-toggle-btn').click();
    await expect(page.getByTestId('nav-tab-vragenbank')).toBeVisible();

    // Open a question and test keyboard shortcuts A, M, V, ArrowRight, ArrowLeft
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await page.locator('[data-testid^="question-card-"]').first().click();
    await expect(page.getByTestId('shortcuts-legend-pill')).toBeVisible();

    // Press 'a' -> reveals model answer; press 'a' again -> hides
    await page.keyboard.press('a');
    await expect(page.getByText('Modelantwoord')).toBeVisible();
    await page.keyboard.press('a');
    await expect(page.getByText('Modelantwoord')).toHaveCount(0);

    // Press 'm' -> toggles highlighter on & off
    await page.keyboard.press('m');
    await expect(page.getByTestId('highlighter-toggle-btn')).toContainText(
      'Markeren: AAN'
    );
    await page.keyboard.press('m');
    await expect(page.getByTestId('highlighter-toggle-btn')).toContainText(
      'Markeerstift'
    );

    // Press 'v' -> toggles completed
    await page.keyboard.press('v');
    await expect(page.getByTestId('toggle-completed-btn')).toContainText(
      '✓ Voltooid'
    );

    // Input guard: typing 'amv' inside notes textarea MUST NOT trigger shortcuts
    const notesBox = page.getByTestId('question-notes-textarea');
    await notesBox.click();
    await notesBox.type('amv');
    await expect(notesBox).toHaveValue('amv');
    await expect(page.getByText('Modelantwoord')).toHaveCount(0);
    await expect(page.getByTestId('toggle-completed-btn')).toContainText(
      '✓ Voltooid'
    );
    await notesBox.blur();

    // ArrowRight / ArrowLeft navigation
    const firstHeading = await page.locator('span:has-text("Vraag ")').first().innerText();
    await page.keyboard.press('ArrowRight');
    const secondHeading = await page.locator('span:has-text("Vraag ")').first().innerText();
    expect(secondHeading).not.toBe(firstHeading);
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('span:has-text("Vraag ")').first()).toHaveText(
      firstHeading
    );

    expect(pageErrors).toEqual([]);
  });

  test('4. R2.1 & R2.2 AI Nakijken (text + photo) & Stapsgewijze Hints 1/2/3 with mocked Gemini', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const capturedPayloads: string[] = [];
    await page.route(
      'https://generativelanguage.googleapis.com/**',
      async (route) => {
        const postData = route.request().postData() ?? '';
        capturedPayloads.push(postData);

        const levelMatch = /Geef nu hint\s*(\d)/i.exec(postData);
        if (levelMatch) {
          const lvl = levelMatch[1];
          await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({
              candidates: [
                {
                  content: {
                    parts: [
                      {
                        text: `Gemockte Hint ${lvl}: kijk in Binas tabel 7A voor de relevante constante.`,
                      },
                    ],
                  },
                },
              ],
            }),
          });
          return;
        }

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        suggestedScore: 1,
                        overallFeedback:
                          'Goede aanzet met juiste eenheid, maar de tweede stap mist.',
                        rubricBreakdown: [
                          {
                            criterion: 'Juiste formule genoteerd',
                            maxPoints: 1,
                            awardedPoints: 1,
                            met: true,
                            feedback: 'Correct opgeschreven.',
                          },
                          {
                            criterion: 'Eindantwoord in juiste eenheid',
                            maxPoints: 1,
                            awardedPoints: 0,
                            met: false,
                            feedback: 'Berekening nog afronden.',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        });
      }
    );

    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Configure Gemini API key in AI settings
    await page.getByTestId('ai-chat-open-btn').click();
    await page.getByTestId('ai-settings-toggle-btn').click();
    await page.getByTestId('ai-key-input-gemini').fill('AIzaTestKeyFeatures123');
    await page.getByTestId('ai-key-save-gemini').click();
    await page.getByTestId('ai-chat-close-btn').click();

    // Open Natuurkunde question
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await page.getByTestId('question-card-vwo-natuurkunde-2024-1-q02').click();

    // Request progressive hints 1 -> 2 -> 3
    await page.getByTestId('ai-hint-btn-1').click();
    await expect(page.getByTestId('ai-hint-content-1')).toContainText(
      'Gemockte Hint 1'
    );
    await page.getByTestId('ai-hint-btn-2').click();
    await expect(page.getByTestId('ai-hint-content-2')).toContainText(
      'Gemockte Hint 2'
    );
    await page.getByTestId('ai-hint-btn-3').click();
    await expect(page.getByTestId('ai-hint-content-3')).toContainText(
      'Gemockte Hint 3'
    );

    // Grade answer with both text and uploaded PNG photo
    await page
      .getByTestId('ai-grade-answer-input')
      .fill('F = m * a = 2,0 * 9,81');
    await page.getByTestId('ai-grade-image-input').setInputFiles({
      name: 'uitwerking.png',
      mimeType: 'image/png',
      buffer: TINY_PNG_BUFFER,
    });
    await expect(page.getByTestId('ai-grade-image-preview')).toBeVisible();

    await page.getByTestId('ai-grade-submit-btn').click();
    await expect(page.getByTestId('ai-grade-result')).toBeVisible();
    await expect(page.getByTestId('ai-grade-suggested-score')).toContainText(
      '1 /'
    );

    // Apply suggested score
    await page.getByTestId('ai-apply-score-btn').click();
    await expect(page.getByTestId('ai-apply-score-btn')).toContainText(
      'Score overgenomen'
    );
    await expect(page.getByTestId('toggle-completed-btn')).toContainText(
      '✓ Voltooid'
    );

    // Verify multimodal inlineData was included in the grading request
    const gradePayload = capturedPayloads.find((p) =>
      p.includes('F = m * a = 2,0 * 9,81')
    );
    expect(gradePayload).toBeDefined();
    expect(gradePayload).toContain('inlineData');

    expect(pageErrors).toEqual([]);
  });

  test('5. R3.1 & R3.2 Calculator/Scratchpad overlay & Bookmarks persistence across reload', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // R3.2 Bookmark a question card and verify Bladwijzers filter persists across reload
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    const targetCard = page.getByTestId(
      'question-card-vwo-natuurkunde-2024-1-q02'
    );
    await targetCard.getByTestId('bookmark-toggle-btn').click();
    await expect(page.getByTestId('filter-bookmarks-btn')).toContainText(
      'Bladwijzers (1)'
    );

    await page.getByTestId('filter-bookmarks-btn').click();
    await expect(page.locator('[data-testid^="question-card-"]')).toHaveCount(1);
    await expect(targetCard).toBeVisible();

    // Open question and test R3.1 Scientific Calculator + Scratchpad overlay
    await targetCard.click();
    await page.getByTestId('calc-scratchpad-toggle-btn').click();
    const overlay = page.getByTestId('calc-scratchpad-overlay');
    await expect(overlay).toBeVisible();

    await page.getByTestId('calc-expression-input').fill('2,5 * 10^2 + sin(30)');
    await page.getByTestId('calc-eval-btn').click();
    await expect(page.getByTestId('calc-result-display')).toContainText(
      '= 250.5'
    );

    // Insert mathematical & chemical symbols into scratchpad and persist
    const scratchpad = page.getByTestId('scratchpad-textarea');
    await scratchpad.fill('Stap 1: ');
    await overlay.getByRole('button', { name: 'Voeg symbool π in' }).click();
    await overlay.getByRole('button', { name: 'Voeg symbool → in' }).click();
    await expect(scratchpad).toHaveValue('Stap 1: π→');

    // Reload and verify both Bookmark and Scratchpad persisted
    await page.reload();
    await expect(page.getByTestId('filter-bookmarks-btn')).toContainText(
      'Bladwijzers (1)'
    );
    await page.getByTestId('filter-bookmarks-btn').click();
    await page.getByTestId('question-card-vwo-natuurkunde-2024-1-q02').click();
    await page.getByTestId('calc-scratchpad-toggle-btn').click();
    await expect(page.getByTestId('scratchpad-textarea')).toHaveValue(
      'Stap 1: π→'
    );

    expect(pageErrors).toEqual([]);
  });

  test('6. R3.3 Service Worker registers, caches /api/exams, and allows offline practice after reload', async ({
    page,
    context,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'networkidle' });
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Verify SW registration and warm Cache Storage
    const swUrl = await page.evaluate(async () => {
      const reg = await navigator.serviceWorker.ready;
      return reg.active?.scriptURL ?? null;
    });
    expect(swUrl).toContain('/sw.js');

    await page.waitForFunction(
      async () => {
        const names = await caches.keys();
        for (const name of names) {
          const cache = await caches.open(name);
          const keys = await cache.keys();
          if (keys.some((req) => req.url.endsWith('/api/exams'))) {
            return true;
          }
        }
        return false;
      },
      null,
      { timeout: 15_000 }
    );

    // Reload once online so SW controls the client and caches all runtime chunks
    await page.reload({ waitUntil: 'networkidle' });

    // Switch browser context offline
    await context.setOffline(true);
    await expect(page.getByTestId('offline-status-badge')).toBeVisible();

    // Reload offline -> app shell & /api/exams load from Service Worker cache!
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();
    await expect(page.getByTestId('offline-status-badge')).toBeVisible();

    // Verify cached questions can still be filtered & opened offline
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await expect(
      page.getByTestId('question-card-vwo-natuurkunde-2024-1-q02')
    ).toBeVisible();
    await page.getByTestId('question-card-vwo-natuurkunde-2024-1-q02').click();
    await expect(
      page.getByRole('button', { name: 'Terug naar overzicht' })
    ).toBeVisible();

    await context.setOffline(false);
    expect(pageErrors).toEqual([]);
  });
});
