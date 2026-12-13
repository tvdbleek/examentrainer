import { expect, test } from '@playwright/test';

interface CapturedVendorRequest {
  provider: 'gemini' | 'openai' | 'anthropic';
  url: string;
  headers: Record<string, string>;
  postData: string;
}

interface ApiQuestion {
  id: string;
  question_number: number;
  subject: string;
  topic: string;
  question_text: string;
  model_answer: string;
  copyright_restricted?: boolean;
  context_id?: string | null;
}

interface ApiExam {
  id: string;
  subject: string;
  contexts: Array<{ id: string; copyright_restricted?: boolean }>;
  questions: ApiQuestion[];
}

test.describe('Multi-Provider AI Chatbot E2E (Mocked Vendor Routes)', () => {
  test('1. Opens AI Chatbot drawer, configures Gemini/ChatGPT/Claude keys, switches providers, chats & resets with zero /api/* calls', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const capturedRequests: CapturedVendorRequest[] = [];
    const apiRequestsDuringChat: string[] = [];
    let recordingChatRequests = false;

    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/api/chat') || url.includes('/api/ai')) {
        apiRequestsDuringChat.push(url);
      } else if (recordingChatRequests && url.includes('/api/')) {
        apiRequestsDuringChat.push(url);
      }
    });

    await page.route(
      'https://generativelanguage.googleapis.com/**',
      async (route) => {
        const req = route.request();
        capturedRequests.push({
          provider: 'gemini',
          url: req.url(),
          headers: req.headers(),
          postData: req.postData() ?? '',
        });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [{ text: 'Gemini E2E antwoord: begin met de balans.' }],
                },
              },
            ],
          }),
        });
      }
    );

    await page.route('https://api.openai.com/**', async (route) => {
      const req = route.request();
      capturedRequests.push({
        provider: 'openai',
        url: req.url(),
        headers: req.headers(),
        postData: req.postData() ?? '',
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          choices: [
            {
              message: {
                content: 'ChatGPT E2E antwoord: gebruik $F = m \\cdot a$.',
              },
            },
          ],
        }),
      });
    });

    await page.route('https://api.anthropic.com/**', async (route) => {
      const req = route.request();
      capturedRequests.push({
        provider: 'anthropic',
        url: req.url(),
        headers: req.headers(),
        postData: req.postData() ?? '',
      });
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          content: [
            {
              type: 'text',
              text: 'Claude E2E antwoord: controleer de eenheden.',
            },
          ],
        }),
      });
    });

    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Open AI Chatbot drawer from sticky header
    await page.getByTestId('ai-chat-open-btn').click();
    const sidebar = page.getByTestId('ai-chat-sidebar');
    await expect(sidebar).toBeVisible();

    // Open settings and configure API keys for all 3 providers
    await page.getByTestId('ai-settings-toggle-btn').click();
    await expect(page.getByTestId('ai-settings-panel')).toBeVisible();

    await page.getByTestId('ai-key-input-gemini').fill('AIzaE2EGeminiKey1234');
    await page.getByTestId('ai-key-save-gemini').click();
    await expect(sidebar.getByText('Ingesteld (AIza••••1234)')).toBeVisible();

    await page.getByTestId('ai-key-input-openai').fill('sk-E2EOpenAIKey5678');
    await page.getByTestId('ai-key-save-openai').click();
    await expect(sidebar.getByText('Ingesteld (sk-E••••5678)')).toBeVisible();

    await page
      .getByTestId('ai-key-input-anthropic')
      .fill('sk-ant-E2EClaude9012');
    await page.getByTestId('ai-key-save-anthropic').click();
    await expect(sidebar.getByText('Ingesteld (sk-a••••9012)')).toBeVisible();

    await page
      .getByTestId('ai-settings-panel')
      .getByRole('button', { name: 'Terug naar chat' })
      .click();
    await expect(
      sidebar.getByText('Algemene chat (geen actieve vraag of toets)')
    ).toBeVisible();

    recordingChatRequests = true;

    // 1. General chat with Gemini
    await page.getByTestId('ai-chat-input').fill('Wat is een redoxreactie?');
    await page.getByTestId('ai-chat-send-btn').click();
    await expect(
      sidebar.getByText('Gemini E2E antwoord: begin met de balans.')
    ).toBeVisible();

    // 2. Switch to ChatGPT (OpenAI) and continue conversation
    await page.getByTestId('ai-active-provider-select').selectOption('openai');
    await page.getByTestId('ai-chat-input').fill('En bij mechanica?');
    await page.getByTestId('ai-chat-send-btn').click();
    await expect(sidebar.getByText(/ChatGPT E2E antwoord:/)).toBeVisible();

    // 3. Switch to Claude (Anthropic) and continue conversation
    await page
      .getByTestId('ai-active-provider-select')
      .selectOption('anthropic');
    await page.getByTestId('ai-chat-input').fill('Nog een laatste tip?');
    await page.getByTestId('ai-chat-send-btn').click();
    await expect(
      sidebar.getByText('Claude E2E antwoord: controleer de eenheden.')
    ).toBeVisible();

    expect(capturedRequests).toHaveLength(3);
    expect(capturedRequests[0].provider).toBe('gemini');
    expect(capturedRequests[0].headers['x-goog-api-key']).toBe(
      'AIzaE2EGeminiKey1234'
    );
    expect(capturedRequests[1].provider).toBe('openai');
    expect(capturedRequests[1].headers['authorization']).toBe(
      'Bearer sk-E2EOpenAIKey5678'
    );
    expect(capturedRequests[2].provider).toBe('anthropic');
    expect(capturedRequests[2].headers['x-api-key']).toBe(
      'sk-ant-E2EClaude9012'
    );
    expect(
      capturedRequests[2].headers['anthropic-dangerous-direct-browser-access']
    ).toBe('true');

    // Reset chat conversation
    await page.getByTestId('ai-chat-reset-btn').click();
    await expect(
      sidebar.getByText('Gemini E2E antwoord: begin met de balans.')
    ).toHaveCount(0);
    await expect(sidebar.getByText('VWO AI-Examentrainer')).toBeVisible();

    expect(apiRequestsDuringChat).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('2. Includes/omits active exam question context via ai-context-toggle and handles HTTP 401/429 errors without crashing', async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    const examsRes = await request.get('/api/exams');
    expect(examsRes.status()).toBe(200);
    const examsData = (await examsRes.json()) as { exams: ApiExam[] };
    const targetExam = examsData.exams.find(
      (e) => e.id === 'vwo-natuurkunde-2024-1'
    );
    expect(targetExam).toBeDefined();
    const targetQuestion = targetExam!.questions.find(
      (q) => q.id === 'vwo-natuurkunde-2024-1-q02' && !q.copyright_restricted
    );
    expect(targetQuestion).toBeDefined();

    // Use a distinctive substring from the real question text
    const questionSnippet = targetQuestion!.question_text
      .replace(/\$[^$]*\$/g, ' ')
      .trim()
      .slice(0, 40)
      .trim();
    expect(questionSnippet.length).toBeGreaterThan(8);

    let mode: 'ok' | '401' | '429' = 'ok';
    const capturedPayloads: string[] = [];

    await page.route(
      'https://generativelanguage.googleapis.com/**',
      async (route) => {
        capturedPayloads.push(route.request().postData() ?? '');
        if (mode === '401') {
          await route.fulfill({
            status: 401,
            contentType: 'application/json',
            body: JSON.stringify({ error: { message: 'API key invalid' } }),
          });
          return;
        }
        if (mode === '429') {
          await route.fulfill({
            status: 429,
            contentType: 'application/json',
            body: JSON.stringify({ error: { message: 'Quota exceeded' } }),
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
                  parts: [{ text: 'Context-check antwoord van Gemini.' }],
                },
              },
            ],
          }),
        });
      }
    );

    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    // Navigate to an active exam question
    await page.getByRole('button', { name: 'Natuurkunde', exact: true }).click();
    await page.getByTestId('question-card-vwo-natuurkunde-2024-1-q02').click();
    await expect(
      page.getByRole('button', { name: 'Terug naar overzicht' })
    ).toBeVisible();

    // Open AI Chatbot and configure Gemini key
    await page.getByTestId('ai-chat-open-btn').click();
    const sidebar = page.getByTestId('ai-chat-sidebar');
    await expect(sidebar).toBeVisible();

    await page.getByTestId('ai-settings-toggle-btn').click();
    await page.getByTestId('ai-key-input-gemini').fill('AIzaE2EContextKey1234');
    await page.getByTestId('ai-key-save-gemini').click();
    await page
      .getByTestId('ai-settings-panel')
      .getByRole('button', { name: 'Terug naar chat' })
      .click();

    // Verify context toggle is visible & checked by default
    const contextToggle = page.getByTestId('ai-context-toggle');
    await expect(contextToggle).toBeVisible();
    await expect(contextToggle).toBeChecked();

    // Send message WITH context enabled -> vendor payload must contain active question text
    await page.getByTestId('ai-chat-input').fill('Geef me een hint.');
    await page.getByTestId('ai-chat-send-btn').click();
    await expect(
      sidebar.getByText('Context-check antwoord van Gemini.')
    ).toBeVisible();
    const payloadWithContext = JSON.parse(capturedPayloads[0]) as {
      systemInstruction: { parts: Array<{ text: string }> };
    };
    expect(payloadWithContext.systemInstruction.parts[0].text).toContain(
      questionSnippet
    );

    // Disable context toggle -> vendor payload must OMIT active question text
    await contextToggle.uncheck();
    await expect(contextToggle).not.toBeChecked();

    await page.getByTestId('ai-chat-input').fill('Algemene formulevraag.');
    await page.getByTestId('ai-chat-send-btn').click();
    await expect(
      sidebar.getByText('Context-check antwoord van Gemini.')
    ).toHaveCount(2);
    const payloadWithoutContext = JSON.parse(capturedPayloads[1]) as {
      systemInstruction: { parts: Array<{ text: string }> };
    };
    expect(payloadWithoutContext.systemInstruction.parts[0].text).not.toContain(
      questionSnippet
    );

    // Simulate HTTP 401 -> visible error alert without crashing
    mode = '401';
    await page.getByTestId('ai-chat-input').fill('Test fout 401.');
    await page.getByTestId('ai-chat-send-btn').click();
    const errorAlert = page.getByTestId('ai-chat-error');
    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toContainText('401');

    // Simulate HTTP 429 on retry -> visible rate-limit alert without crashing
    mode = '429';
    await sidebar.getByRole('button', { name: 'Opnieuw proberen' }).click();
    await expect(errorAlert).toBeVisible();
    await expect(errorAlert).toContainText('429');

    expect(pageErrors).toEqual([]);
  });

  test('3. Desktop (1280x800) and tablet (768x1024) viewports have zero horizontal overflow with AI Chatbot open', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByText('Vragenbank (VWO Examenblad)')).toBeVisible();

    await page.getByTestId('ai-chat-open-btn').click();
    await expect(page.getByTestId('ai-chat-sidebar')).toBeVisible();

    for (const vp of [
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(vp);

      // Chat view overflow check
      const chatMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(chatMetrics.scrollWidth).toBeLessThanOrEqual(
        chatMetrics.innerWidth + 2
      );

      // Settings view overflow check
      await page.getByTestId('ai-settings-toggle-btn').click();
      await expect(page.getByTestId('ai-settings-panel')).toBeVisible();

      const settingsMetrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(settingsMetrics.scrollWidth).toBeLessThanOrEqual(
        settingsMetrics.innerWidth + 2
      );

      await page.getByTestId('ai-settings-toggle-btn').click();
    }
  });
});
