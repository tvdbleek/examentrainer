import fs from 'node:fs';
import { NextRequest, NextResponse } from 'next/server';
import { chromium } from 'playwright-core';

import {
  getAnswersPdfFilename,
  getTestPdfFilename,
} from '@/lib/examPdfHelpers';
import { getServerQuestionBank } from '@/lib/questionBankServer';
import { Exam, GeneratedExam } from '@/types/exam';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type PdfKind = 'test' | 'answers';

function isValidKind(value: unknown): value is PdfKind {
  return value === 'test' || value === 'answers';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveBrowserExecutable(): string | undefined {
  const candidates: Array<string | undefined> = [
    process.env.CHROMIUM_PATH?.trim(),
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];

  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }

  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) {
      return bundled;
    }
  } catch {
    // Ignore if playwright bundled browser is not installed
  }

  return undefined;
}

function resolveOrigin(request: NextRequest): string {
  const url = new URL(request.url);
  if (url.hostname === '0.0.0.0' || url.hostname === '::') {
    url.hostname = '127.0.0.1';
  }
  return url.origin;
}

async function renderExamPdf(
  origin: string,
  kind: PdfKind,
  exam: GeneratedExam | Exam
): Promise<Uint8Array> {
  const executablePath = resolveBrowserExecutable();
  if (!executablePath) {
    throw new Error(
      'Geen headless Chromium/Chrome/Edge browser gevonden. Stel CHROMIUM_PATH in of installeer Playwright Chromium.'
    );
  }

  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-gpu',
      '--disable-crash-reporter',
    ],
  });

  try {
    const context = await browser.newContext({
      viewport: { width: 1240, height: 1754 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();

    await page.addInitScript((payload: GeneratedExam | Exam) => {
      (window as unknown as { __PRINT_EXAM_PAYLOAD__?: GeneratedExam | Exam }).__PRINT_EXAM_PAYLOAD__ =
        payload;
    }, exam);

    const targetUrl = `${origin}/print/${kind}/${encodeURIComponent(exam.id)}`;
    await page.goto(targetUrl, { waitUntil: 'networkidle', timeout: 30000 });
    await page.waitForSelector('[data-print-ready="true"]', { timeout: 20000 });

    await page.evaluate(async () => {
      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }
      const imgs = Array.from(document.querySelectorAll('img'));
      await Promise.all(
        imgs.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true });
            img.addEventListener('error', () => resolve(), { once: true });
          });
        })
      );
    });

    await page.emulateMedia({ media: 'print' });

    const docLabel = kind === 'test' ? 'Opgaven' : 'Correctievoorschrift';
    const footerSubject = escapeHtml(exam.subject);
    const footerId = escapeHtml(exam.id);

    const pdfBuffer = await page.pdf({
      format: 'A4',
      printBackground: true,
      displayHeaderFooter: true,
      margin: {
        top: '18mm',
        right: '16mm',
        bottom: '20mm',
        left: '16mm',
      },
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="width:100%;font-size:8pt;color:#475569;padding:0 16mm;display:flex;justify-content:space-between;align-items:center;font-family:Arial,Helvetica,sans-serif;"><span>VWO ${footerSubject} &bull; ${footerId} (${docLabel})</span><span>Pagina <span class="pageNumber"></span> van <span class="totalPages"></span></span></div>`,
    });

    return new Uint8Array(pdfBuffer);
  } finally {
    await browser.close();
  }
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get('kind');
    const id = searchParams.get('id')?.trim();

    if (!isValidKind(kind)) {
      return NextResponse.json(
        { error: "Parameter 'kind' moet 'test' of 'answers' zijn." },
        { status: 400 }
      );
    }

    if (!id) {
      return NextResponse.json(
        { error: "Parameter 'id' is verplicht." },
        { status: 400 }
      );
    }

    const repo = getServerQuestionBank();
    const exam = await repo.getExamById(id);
    if (!exam) {
      return NextResponse.json(
        { error: `Examen '${id}' niet gevonden.` },
        { status: 404 }
      );
    }

    const origin = resolveOrigin(request);
    const pdfBytes = await renderExamPdf(origin, kind, exam);
    const filename =
      kind === 'test'
        ? getTestPdfFilename(exam.subject, exam.id)
        : getAnswersPdfFilename(exam.subject, exam.id);

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('GET /api/export-pdf error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `PDF-export mislukt: ${error.message}`
            : 'PDF-export mislukt.',
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => null)) as {
      kind?: unknown;
      exam?: GeneratedExam | Exam;
    } | null;

    if (!body || !isValidKind(body.kind)) {
      return NextResponse.json(
        { error: "Veld 'kind' moet 'test' of 'answers' zijn." },
        { status: 400 }
      );
    }

    const exam = body.exam;
    if (
      !exam ||
      typeof exam.id !== 'string' ||
      !exam.id.trim() ||
      typeof exam.subject !== 'string' ||
      !Array.isArray(exam.questions)
    ) {
      return NextResponse.json(
        { error: "Ongeldig 'exam' object voor PDF-export." },
        { status: 400 }
      );
    }

    const origin = resolveOrigin(request);
    const pdfBytes = await renderExamPdf(origin, body.kind, exam);
    const filename =
      body.kind === 'test'
        ? getTestPdfFilename(exam.subject, exam.id)
        : getAnswersPdfFilename(exam.subject, exam.id);

    return new NextResponse(Buffer.from(pdfBytes), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    console.error('POST /api/export-pdf error:', error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? `PDF-export mislukt: ${error.message}`
            : 'PDF-export mislukt.',
      },
      { status: 500 }
    );
  }
}
