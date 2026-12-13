import { expect, test } from '@playwright/test';

interface ApiQuestion {
  id: string;
  exam_id: string;
  question_number: number;
  subject: string;
  topic: string;
  worksheet_image?: string | null;
  copyright_restricted?: boolean;
  context_id?: string | null;
}

interface ApiContext {
  id: string;
  copyright_restricted?: boolean;
}

interface ApiExam {
  id: string;
  subject: string;
  year: number;
  period: number;
  title: string;
  contexts: ApiContext[];
  questions: ApiQuestion[];
}

function getSafeQuestions(exam: ApiExam): ApiQuestion[] {
  const restrictedContextIds = new Set(
    (exam.contexts ?? [])
      .filter((c) => c.copyright_restricted)
      .map((c) => c.id)
  );
  return (exam.questions ?? []).filter(
    (q) =>
      !q.copyright_restricted &&
      !(q.context_id && restrictedContextIds.has(q.context_id))
  );
}

test.describe('Year Sorting, Topic Practice & Mock Exam Ordering E2E', () => {
  test('1. QuestionBankView: enriched topic labels, year_desc/year_asc sorting, uncapped inline Topic Practice Mode & lazy WorksheetCanvas', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // Discover a Natuurkunde topic that has a worksheet_image if any exists,
    // while always exercising Natuurkunde -> Mechanica as well.
    const apiRes = await request.get('/api/exams');
    expect(apiRes.status()).toBe(200);
    const apiData = (await apiRes.json()) as { exams: ApiExam[] };
    const naExams = apiData.exams.filter((e) => e.subject === 'Natuurkunde');
    const safeNaQuestions = naExams.flatMap((e) =>
      getSafeQuestions(e).map((q) => ({ ...q, year: e.year, period: e.period }))
    );

    const mechanicaQuestions = safeNaQuestions.filter(
      (q) => q.topic === 'Mechanica'
    );
    expect(mechanicaQuestions.length).toBeGreaterThan(0);

    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Select Natuurkunde
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();

    // Verify <option value="Mechanica"> stays exact while option label includes count/year info
    const topicOptions = await page
      .locator('#bank-topic-select option')
      .evaluateAll((opts) =>
        opts.map((o) => ({
          value: (o as HTMLOptionElement).value,
          label: o.textContent?.trim() ?? '',
        }))
      );

    const mechanicaOption = topicOptions.find((o) => o.value === 'Mechanica');
    expect(mechanicaOption).toBeDefined();
    expect(mechanicaOption!.label).toContain('Mechanica');
    expect(mechanicaOption!.label).toMatch(/\d+/);

    // Select Mechanica
    await page.locator('#bank-topic-select').selectOption('Mechanica');

    // Verify default sort is year_desc and all Mechanica questions appear without truncation
    await expect(page.locator('#bank-sort-select')).toHaveValue('year_desc');
    const cards = page.locator('[data-testid^="question-card-"]');
    await expect(cards).toHaveCount(mechanicaQuestions.length);

    const extractCardYears = async (): Promise<number[]> => {
      const texts = await cards.allInnerTexts();
      return texts.map((t) => {
        const m = t.match(/\b(20\d{2})\b/);
        return m ? Number(m[1]) : 0;
      });
    };

    const descYears = await extractCardYears();
    for (let i = 1; i < descYears.length; i++) {
      if (descYears[i - 1] > 0 && descYears[i] > 0) {
        expect(descYears[i - 1]).toBeGreaterThanOrEqual(descYears[i]);
      }
    }

    // Toggle to year_asc
    await page.locator('#bank-sort-select').selectOption('year_asc');
    await expect(cards).toHaveCount(mechanicaQuestions.length);
    const ascYears = await extractCardYears();
    for (let i = 1; i < ascYears.length; i++) {
      if (ascYears[i - 1] > 0 && ascYears[i] > 0) {
        expect(ascYears[i - 1]).toBeLessThanOrEqual(ascYears[i]);
      }
    }
    if (
      descYears[0] > 0 &&
      ascYears[0] > 0 &&
      new Set(descYears).size > 1
    ) {
      expect(descYears[0]).toBeGreaterThan(ascYears[0]);
    }

    // Switch back to year_desc and enter inline Topic Practice Mode
    await page.locator('#bank-sort-select').selectOption('year_desc');
    const practiceBtn = page.getByTestId('topic-practice-all-btn');
    await expect(practiceBtn).toBeVisible();
    await practiceBtn.click();

    const backBtn = page.getByRole('button', { name: /Terug naar overzicht/i });
    await expect(backBtn).toBeVisible();

    // Every question across all years must be rendered without truncation
    for (const q of mechanicaQuestions) {
      await expect(
        page.getByText(new RegExp(`Vraag\\s+${q.question_number}\\b`)).first()
      ).toBeVisible();
    }

    // Lazy WorksheetCanvas: should NOT eagerly mount canvases on initial render
    const initialCanvasCount = await page.locator('canvas').count();
    expect(initialCanvasCount).toBe(0);

    // If any question in Mechanica (or another Natuurkunde topic) has a worksheet toggle, test it
    const worksheetToggle = page
      .getByRole('button', { name: /tekenveld|uitwerkbijlage/i })
      .first();
    if ((await worksheetToggle.count()) > 0) {
      await worksheetToggle.click();
      const wsContainer = page.getByTestId('worksheet-canvas-container').first();
      await expect(wsContainer).toBeVisible();
      const wsImg = wsContainer.locator('img');
      await expect(wsImg).toBeVisible();
      const naturalWidth = await wsImg.evaluate(
        (el: HTMLImageElement) => el.naturalWidth
      );
      expect(naturalWidth).toBeGreaterThan(0);
    }

    // Return cleanly to QuestionBank overview
    await backBtn.click();
    await expect(cards).toHaveCount(mechanicaQuestions.length);

    // If Mechanica had no worksheet_image, verify lazy WorksheetCanvas on a Natuurkunde topic that does
    if ((await worksheetToggle.count()) === 0) {
      const qWithWs = safeNaQuestions.find((q) => Boolean(q.worksheet_image));
      if (qWithWs) {
        await page.locator('#bank-topic-select').selectOption(qWithWs.topic);
        await page.getByTestId('topic-practice-all-btn').click();
        const wsBtn = page
          .getByRole('button', { name: /tekenveld|uitwerkbijlage/i })
          .first();
        await expect(wsBtn).toBeVisible();
        await wsBtn.click();
        const wsContainer = page.getByTestId('worksheet-canvas-container').first();
        await expect(wsContainer).toBeVisible();
        const wsImg = wsContainer.locator('img');
        await expect(wsImg).toBeVisible();
        expect(
          await wsImg.evaluate((el: HTMLImageElement) => el.naturalWidth)
        ).toBeGreaterThan(0);
        await page.getByRole('button', { name: /Terug naar overzicht/i }).click();
      }
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('2. ExamGeneratorView: mode-topic-practice-btn generates uncapped year-sorted exam matching full topic count', async ({
    page,
    request,
  }) => {
    const apiRes = await request.get('/api/exams');
    expect(apiRes.status()).toBe(200);
    const apiData = (await apiRes.json()) as { exams: ApiExam[] };

    // Count unrestricted questions per (subject, topic) and pick the largest topic
    // (will naturally be > 40 once multi-year dataset is populated).
    const topicCounts = new Map<
      string,
      { subject: string; topic: string; count: number }
    >();
    for (const exam of apiData.exams) {
      for (const q of getSafeQuestions(exam)) {
        const key = `${exam.subject}::${q.topic}`;
        const entry = topicCounts.get(key) ?? {
          subject: exam.subject,
          topic: q.topic,
          count: 0,
        };
        entry.count += 1;
        topicCounts.set(key, entry);
      }
    }

    const candidates = Array.from(topicCounts.values()).sort(
      (a, b) => b.count - a.count
    );
    expect(candidates.length).toBeGreaterThan(0);
    const chosen = candidates[0];

    await page.goto('/');
    await page.getByTestId('nav-tab-toetsgenerator').click();

    await page.locator('#gen-subject').selectOption(chosen.subject);
    await page.getByTestId('mode-topic-practice-btn').click();

    // Verify uncapped indicator and hidden/disabled 40-cap input
    await expect(
      page.getByText(/Alle beschikbare vragen \(geen limiet\)/i)
    ).toBeVisible();

    // Select only the chosen topic checkbox (or select element if rendered as select)
    const topicCheckbox = page
      .locator('form label')
      .filter({ hasText: chosen.topic })
      .locator('input[type="checkbox"]');

    if ((await topicCheckbox.count()) > 0) {
      // Uncheck all topic checkboxes inside the topic list first, then check chosen.topic
      const allTopicCheckboxes = page.locator(
        'form div input[type="checkbox"]'
      );
      const totalCbs = await allTopicCheckboxes.count();
      for (let i = 0; i < totalCbs; i++) {
        const cb = allTopicCheckboxes.nth(i);
        if (await cb.isChecked()) {
          await cb.uncheck();
        }
      }
      await topicCheckbox.first().check();
    }

    await page.getByTestId('generate-exam-btn').click();

    const summary = page.getByTestId('generated-exam-summary');
    await expect(summary).toBeVisible();

    const headingText = await summary
      .getByRole('heading', { name: /Opgaven in deze toets/i })
      .innerText();
    const match = headingText.match(/\((\d+)\)/);
    expect(match).not.toBeNull();
    const generatedCount = Number(match![1]);
    expect(generatedCount).toBe(chosen.count);
    if (chosen.count > 40) {
      expect(generatedCount).toBeGreaterThan(40);
    }

    // Verify year-sorted order (year_desc default) in generated question preview
    const previewLines = await summary
      .locator('div.space-y-3 > div')
      .allInnerTexts();
    const previewYears = previewLines
      .map((t) => {
        const m = t.match(/\b(20\d{2})\b/);
        return m ? Number(m[1]) : 0;
      })
      .filter((y) => y > 0);
    for (let i = 1; i < previewYears.length; i++) {
      expect(previewYears[i - 1]).toBeGreaterThanOrEqual(previewYears[i]);
    }
  });

  test('3. MockExamView: #mock-exam-select sorted newest-year-first and excludes 0-question copyright-restricted exams', async ({
    page,
    request,
  }) => {
    const apiRes = await request.get('/api/exams');
    expect(apiRes.status()).toBe(200);
    const apiData = (await apiRes.json()) as { exams: ApiExam[] };

    const expectedExams = apiData.exams
      .filter((exam) => getSafeQuestions(exam).length > 0)
      .sort(
        (a, b) =>
          b.year - a.year ||
          a.period - b.period ||
          a.subject.localeCompare(b.subject, 'nl')
      );
    expect(expectedExams.length).toBeGreaterThan(0);

    await page.goto('/');
    await page.getByTestId('nav-tab-oefenexamens').click();

    const selectEl = page.locator('#mock-exam-select');
    await expect(selectEl).toBeVisible();

    const optionValues = await selectEl
      .locator('option')
      .evaluateAll((opts) =>
        opts.map((o) => (o as HTMLOptionElement).value)
      );

    expect(optionValues).toEqual(expectedExams.map((e) => e.id));

    // Verify default selected exam has rendered questions (never 0-question empty notice)
    await expect(page.locator('article').first()).toBeVisible();
  });
});
