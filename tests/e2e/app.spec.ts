import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

function extractPdfTextWithPyMuPdf(pdfPath: string): string {
  const pythonScript = [
    'import sys, pymupdf',
    'doc = pymupdf.open(sys.argv[1])',
    'print("\\n---PAGE---\\n".join(page.get_text("text") for page in doc))',
  ].join('\n');

  const pythonCmd = process.platform === 'win32' ? 'python' : 'python3';
  return execFileSync(pythonCmd, ['-c', pythonScript, pdfPath], {
    encoding: 'utf-8',
    maxBuffer: 10 * 1024 * 1024,
  });
}

test.describe('VWO Examenblad Oefenplatform — Full E2E & Dual A4 PDF Suite', () => {
  test('1. PWA manifest, PNG icons, and mobile-web-app metadata', async ({
    page,
    request,
  }) => {
    const manifestRes = await request.get('/manifest.json');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toContain('VWO');
    expect(manifest.display).toBe('standalone');
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(3);

    for (const iconPath of [
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/apple-touch-icon.png',
    ]) {
      const iconRes = await request.get(iconPath);
      expect(iconRes.status()).toBe(200);
      expect(iconRes.headers()['content-type']).toContain('image/png');
      const body = await iconRes.body();
      expect(body.byteLength).toBeGreaterThan(100);
      // PNG magic header
      expect(body.subarray(0, 4).toString('hex')).toBe('89504e47');
    }

    await page.goto('/');
    const manifestHref = await page
      .locator('head link[rel="manifest"]')
      .getAttribute('href');
    expect(manifestHref).toBe('/manifest.json');

    const mobileCapable = await page
      .locator('head meta[name="mobile-web-app-capable"]')
      .first()
      .getAttribute('content');
    expect(mobileCapable).toBe('yes');

    const appleTitle = await page
      .locator('head meta[name="apple-mobile-web-app-title"]')
      .first()
      .getAttribute('content');
    expect(appleTitle).toBe('VWO Examens');

    const appleIconHref = await page
      .locator('head link[rel="apple-touch-icon"]')
      .first()
      .getAttribute('href');
    expect(appleIconHref).toBe('/icons/apple-touch-icon.png');
  });

  test('2. 3 Themes (light, dark, dyslexia) across laptop (1280x800) & tablet (768x1024) viewports', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    const viewports = [
      { name: 'laptop', width: 1280, height: 800 },
      { name: 'tablet', width: 768, height: 1024 },
    ];
    const themes = ['light', 'dark', 'dyslexia'] as const;

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const theme of themes) {
        await page.getByTestId('settings-open-btn').click();
        await page.getByTestId(`theme-btn-${theme}`).click();
        await page.getByTestId('settings-close-btn').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
          bg: getComputedStyle(document.body).backgroundColor,
          color: getComputedStyle(document.body).color,
        }));

        expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 2);
        expect(metrics.bg).not.toBe(metrics.color);
      }
    }

    // Verify theme and design theme persist across reload
    await page.getByTestId('settings-open-btn').click();
    await page.getByTestId('theme-btn-dyslexia').click();
    await page.getByTestId('design-theme-btn-simpel').click();
    await page.getByTestId('settings-close-btn').click();
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dyslexia');
    await expect(page.locator('html')).toHaveAttribute('data-design', 'simpel');
  });

  test('3. Question Bank filtering, sorting, completion toggle, localStorage persistence & Voltooid tab', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Filter by Natuurkunde
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await page.locator('#bank-topic-select').selectOption('Mechanica');
    await page.getByLabel('Minimale moeilijkheid').selectOption('3');
    await page.getByLabel('Maximale moeilijkheid').selectOption('8');

    const firstCard = page.locator('[data-testid^="question-card-"]').first();
    await expect(firstCard).toBeVisible();
    const firstCardTestId = await firstCard.getAttribute('data-testid');
    expect(firstCardTestId).toBeTruthy();

    // Sorting check (1 -> 10 vs 10 -> 1)
    await page.locator('#bank-sort-select').selectOption('difficulty_asc');
    const ascText = await firstCard.innerText();
    await page.locator('#bank-sort-select').selectOption('difficulty_desc');
    const descText = await page.locator('[data-testid^="question-card-"]').first().innerText();
    expect(ascText).not.toEqual(descText);

    // Mark a question completed
    const targetCard = page.locator(`[data-testid="${firstCardTestId}"]`);
    const completeBtn = targetCard.getByRole('button', {
      name: /Markeer vraag .* als voltooid/i,
    });
    await completeBtn.click();
    await expect(targetCard.getByText('✓')).toBeVisible();

    // Verify persistence across reload
    await page.reload();
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();
    await page.getByTestId('nav-tab-voltooid').click();
    await expect(
      page.getByRole('heading', { name: 'Voltooide vragen' })
    ).toBeVisible();
    await expect(page.locator(`[data-testid="${firstCardTestId}"]`)).toBeVisible();
  });

  test('4. Subject capabilities: KaTeX + mhchem, WorksheetCanvas, FormulaCardSidebar, BinasSidebar & Language split-screen', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // A. Natuurkunde WorksheetCanvas + BinasSidebar (KaTeX + mhchem)
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await page.getByTestId('question-card-vwo-natuurkunde-2024-1-q02').click();

    // Check WorksheetCanvas & draw strokes + save
    const wsContainer = page.getByTestId('worksheet-canvas-container');
    await expect(wsContainer).toBeVisible();
    const wsImg = wsContainer.locator('img');
    await expect(wsImg).toBeVisible();
    const naturalWidth = await wsImg.evaluate(
      (el: HTMLImageElement) => el.naturalWidth
    );
    expect(naturalWidth).toBeGreaterThan(0);

    const canvas = wsContainer.locator('canvas');
    const box = await canvas.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.mouse.move(box.x + 40, box.y + 40);
      await page.mouse.down();
      await page.mouse.move(box.x + 120, box.y + 80);
      await page.mouse.up();
    }
    await wsContainer.getByRole('button', { name: 'Opslaan' }).click();
    await expect(wsContainer.getByText('Opgeslagen')).toBeVisible();

    const savedCanvasData = await page.evaluate(() => {
      const raw = window.localStorage.getItem('vwo_question_progress_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed['vwo-natuurkunde-2024-1-q02']?.canvas_annotation_data_url ?? null;
    });
    expect(savedCanvasData).toMatch(/^data:image\/png;base64,/);

    // Open BinasSidebar from question detail toolbar (verifies KaTeX + mhchem)
    await page.getByRole('main').getByRole('button', { name: /^Binas$/i }).click();
    const binasSidebar = page.getByTestId('binas-sidebar');
    await expect(binasSidebar).toBeVisible();
    await expect(binasSidebar.getByText('Tabel 7A')).toBeVisible();
    await expect(binasSidebar.getByText('Tabel 48')).toBeVisible();
    await expect(binasSidebar.locator('.katex').first()).toBeVisible();
    await binasSidebar.getByRole('button', { name: 'Sluit Binas' }).click();
    await expect(binasSidebar).not.toBeVisible();

    await page.getByRole('button', { name: 'Terug naar overzicht' }).click();

    // B. Wiskunde D KaTeX question + FormulaCardSidebar
    await page.getByRole('button', { name: 'Wiskunde D', exact: true }).click();
    await page.locator('[data-testid^="question-card-"]').first().click();
    await expect(page.locator('.katex').first()).toBeVisible();
    await page.getByRole('main').getByRole('button', { name: /^Formulekaart$/i }).click();
    const formulaSidebar = page.getByTestId('formula-card-sidebar');
    await expect(formulaSidebar).toBeVisible();
    await expect(formulaSidebar.getByText('Kettingregel')).toBeVisible();
    await expect(formulaSidebar.locator('.katex').first()).toBeVisible();
    await formulaSidebar.getByRole('button', { name: 'Sluit formulekaart' }).click();
    await expect(formulaSidebar).not.toBeVisible();

    await page.getByRole('button', { name: 'Terug naar overzicht' }).click();

    // C. Nederlands split-screen ExamContext with paragraph/line gutter numbers
    await page.getByRole('button', { name: 'Nederlands', exact: true }).click();
    await page
      .locator('[data-testid^="question-card-"]')
      .filter({ hasText: 'Met brontekst' })
      .first()
      .click();
    const contextPane = page.getByTestId('language-context-pane');
    await expect(contextPane).toBeVisible();
    await expect(contextPane.getByText('[1]', { exact: true }).first()).toBeVisible();
  });

  test('5. Mock Exam countdown timer and CvTE N-term grade calculation', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('nav-tab-oefenexamens').click();

    const timerEl = page.getByTestId('mock-exam-timer');
    await expect(timerEl).toBeVisible();
    const initialTime = await timerEl.innerText();

    await page.getByRole('button', { name: 'Start' }).click();
    await page.waitForTimeout(1300);
    const afterTickTime = await timerEl.innerText();
    expect(afterTickTime).not.toBe(initialTime);
    await page.getByRole('button', { name: 'Pauze' }).click();

    // Score input & grade calculation
    const gradeEl = page.getByTestId('mock-exam-grade');
    const initialGrade = await gradeEl.innerText();
    expect(initialGrade).toBe('1,0');

    const firstScoreInput = page.locator('input[id^="score-"]').first();
    await firstScoreInput.fill('3');
    const updatedGrade = await gradeEl.innerText();
    expect(updatedGrade).not.toBe('1,0');
  });

  test('6. BSM Studio generates schema-compliant BSM questions via UI & API', async ({
    page,
    request,
  }) => {
    const apiRes = await request.post('/api/generate-bsm', {
      data: {
        domain: 'Bewegen en sport',
        difficulty: 7,
        count: 2,
      },
    });
    expect(apiRes.status()).toBe(200);
    const apiJson = await apiRes.json();
    expect(Array.isArray(apiJson.questions)).toBe(true);
    expect(apiJson.questions).toHaveLength(2);
    expect(apiJson.questions[0].subject).toBe('BSM');
    expect(apiJson.questions[0].topic).toBe('Bewegen en sport');

    await page.goto('/');
    await page.getByTestId('nav-tab-bsm').click();
    await page.getByRole('button', { name: 'Bewegen en sport' }).click();
    await page.getByTestId('generate-bsm-btn').click();

    const bsmResults = page.getByTestId('bsm-results');
    await expect(bsmResults).toBeVisible();
    await expect(bsmResults.locator('article')).toHaveCount(2);

    await bsmResults
      .getByRole('button', { name: /Toon modelantwoord & rubric/i })
      .first()
      .click();
    await expect(bsmResults.getByText('Beoordelingsmodel').first()).toBeVisible();
  });

  test('7. Dual A4 PDF Export binary & PyMuPDF text verification (GeneratedExam + Official Uitwerkbijlage & Contexts)', async ({
    page,
    request,
  }) => {
    await page.goto('/');
    await page.getByTestId('nav-tab-toetsgenerator').click();

    // Generate a Natuurkunde practice exam
    await page.locator('#gen-subject').selectOption('Natuurkunde');
    await page.locator('#gen-count').fill('8');
    await page.getByTestId('generate-exam-btn').click();

    const summary = page.getByTestId('generated-exam-summary');
    await expect(summary).toBeVisible();
    const idHeading = await summary.getByText(/Oefentoets ID:/).innerText();
    const generatedId = idHeading.replace(/oefentoets id:/i, '').trim();
    expect(generatedId.length).toBeGreaterThanOrEqual(4);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vwo-pdf-e2e-'));

    try {
      // Download PDF 1: Test booklet
      const testDownloadPromise = page.waitForEvent('download', {
        timeout: 60_000,
      });
      await page.getByTestId('download-test-pdf-btn').click();
      const testDownload = await testDownloadPromise;
      expect(testDownload.suggestedFilename()).toBe(
        `VWO-Natuurkunde-Toets-${generatedId}.pdf`
      );
      const testPdfPath = path.join(tmpDir, testDownload.suggestedFilename());
      await testDownload.saveAs(testPdfPath);

      const testBytes = fs.readFileSync(testPdfPath);
      expect(testBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(testBytes.byteLength).toBeGreaterThan(15_000);

      // Download PDF 2: Answers & rubric
      const answersDownloadPromise = page.waitForEvent('download', {
        timeout: 60_000,
      });
      await page.getByTestId('download-answers-pdf-btn').click();
      const answersDownload = await answersDownloadPromise;
      expect(answersDownload.suggestedFilename()).toBe(
        `VWO-Natuurkunde-Antwoorden-${generatedId}.pdf`
      );
      const answersPdfPath = path.join(tmpDir, answersDownload.suggestedFilename());
      await answersDownload.saveAs(answersPdfPath);

      const answersBytes = fs.readFileSync(answersPdfPath);
      expect(answersBytes.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(answersBytes.byteLength).toBeGreaterThan(15_000);

      // Extract & inspect text from PDF 1
      const testText = extractPdfTextWithPyMuPdf(testPdfPath);
      expect(testText).toContain('OEFENTOETS VWO');
      expect(testText).toContain('VAK: NATUURKUNDE');
      expect(testText).toContain(generatedId);
      expect(testText).toContain('OPGAVEN');
      expect(testText).toContain('Vraag 1');
      expect(testText).toMatch(/\d+p/);
      // PDF 1 must NOT contain answer key / rubric / conversion table
      expect(testText).not.toContain('CORRECTIEVOORSCHRIFT');
      expect(testText).not.toContain('Modelantwoord');
      expect(testText).not.toContain('Deelscores');
      expect(testText).not.toContain('Omzettingstabel scores naar cijfers');

      // Extract & inspect text from PDF 2
      const answersText = extractPdfTextWithPyMuPdf(answersPdfPath);
      expect(answersText).toContain('CORRECTIEVOORSCHRIFT VWO');
      expect(answersText).toContain('VAK: NATUURKUNDE');
      expect(answersText).toContain(generatedId);
      expect(answersText).toMatch(/modelantwoord/i);
      expect(answersText).toMatch(/deelscores/i);
      expect(answersText).toMatch(/omzettingstabel scores naar cijfers/i);
      expect(answersText).toContain('5,5');
      expect(answersText).toMatch(/cesuur 5,5/i);

      // Also verify official Natuurkunde exam PDF includes appended UITWERKBIJLAGE
      const officialNaRes = await request.get(
        '/api/export-pdf?kind=test&id=vwo-natuurkunde-2024-1'
      );
      expect(officialNaRes.status()).toBe(200);
      expect(officialNaRes.headers()['content-type']).toContain('application/pdf');
      const officialNaPath = path.join(tmpDir, 'official-na-test.pdf');
      fs.writeFileSync(officialNaPath, await officialNaRes.body());
      const officialNaText = extractPdfTextWithPyMuPdf(officialNaPath);
      expect(officialNaText).toContain('CENTRAAL EXAMEN VWO');
      expect(officialNaText).toContain('UITWERKBIJLAGE');
      expect(officialNaText).not.toContain('CORRECTIEVOORSCHRIFT');

      // Also verify official Nederlands exam PDF includes self-contained TEKSTEN / BRONNEN
      const officialNlRes = await request.get(
        '/api/export-pdf?kind=test&id=vwo-nederlands-2024-1'
      );
      expect(officialNlRes.status()).toBe(200);
      const officialNlPath = path.join(tmpDir, 'official-nl-test.pdf');
      fs.writeFileSync(officialNlPath, await officialNlRes.body());
      const officialNlText = extractPdfTextWithPyMuPdf(officialNlPath);
      expect(officialNlText).toContain('TEKSTEN / BRONNEN');
      expect(officialNlText).toContain('[1]');
      expect(officialNlText).not.toContain('CORRECTIEVOORSCHRIFT');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
