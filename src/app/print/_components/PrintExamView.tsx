'use client';

import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';

import { ExamAnswersPdf } from '@/components/pdf/ExamAnswersPdf';
import { ExamTestPdf } from '@/components/pdf/ExamTestPdf';
import { getGeneratedExamById } from '@/lib/progressStorage';
import { IS_STATIC_EXPORT, withBasePath } from '@/lib/staticConfig';
import { Exam, GeneratedExam } from '@/types/exam';

export interface PrintExamViewProps {
  kind: 'test' | 'answers';
}

declare global {
  interface Window {
    __PRINT_EXAM_PAYLOAD__?: GeneratedExam | Exam;
  }
}

export function PrintExamView({ kind }: PrintExamViewProps) {
  const params = useParams<{ id?: string }>();
  const searchParams = useSearchParams();
  const rawId =
    typeof params?.id === 'string' && params.id.length > 0
      ? params.id
      : searchParams.get('id') ?? '';
  const examId = rawId ? decodeURIComponent(rawId) : '';
  const autoPrint = searchParams.get('autoprint') === '1';
  const didAutoPrintRef = useRef<boolean>(false);

  const [exam, setExam] = useState<GeneratedExam | Exam | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function resolveExam() {
      if (!examId) {
        setErrorMsg('Geen toets-ID opgegeven.');
        setLoading(false);
        return;
      }

      // 1. Injected payload from /api/export-pdf (headless Chromium)
      if (typeof window !== 'undefined' && window.__PRINT_EXAM_PAYLOAD__) {
        if (!cancelled) {
          setExam(window.__PRINT_EXAM_PAYLOAD__);
          setLoading(false);
        }
        return;
      }

      // 2. Client-generated exam persisted in localStorage
      const storedGenerated = getGeneratedExamById(examId);
      if (storedGenerated) {
        if (!cancelled) {
          setExam(storedGenerated);
          setLoading(false);
        }
        return;
      }

      // 3. Official/static exam via /exams-bundle.json (static export) or /api/exams?examId=...
      try {
        if (IS_STATIC_EXPORT) {
          const res = await fetch(withBasePath('/exams-bundle.json'), {
            cache: 'no-store',
          });
          if (!res.ok) {
            throw new Error(`HTTP ${res.status}`);
          }
          const data = (await res.json()) as { exams?: Exam[] };
          const found = Array.isArray(data.exams)
            ? data.exams.find((item) => item.id === examId)
            : undefined;
          if (!found) {
            throw new Error('Examen niet gevonden.');
          }
          if (!cancelled) {
            setExam(found);
            setLoading(false);
          }
          return;
        }

        const res = await fetch(
          `/api/exams?examId=${encodeURIComponent(examId)}`,
          { cache: 'no-store' }
        );
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        const data = (await res.json()) as { exam?: Exam };
        if (!data.exam) {
          throw new Error('Examen niet gevonden.');
        }
        if (!cancelled) {
          setExam(data.exam);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMsg(
            err instanceof Error
              ? `Kon toets '${examId}' niet laden (${err.message}).`
              : `Kon toets '${examId}' niet laden.`
          );
          setLoading(false);
        }
      }
    }

    resolveExam();
    return () => {
      cancelled = true;
    };
  }, [examId]);

  useEffect(() => {
    if (!autoPrint || loading || !exam || didAutoPrintRef.current) return;
    didAutoPrintRef.current = true;
    const timer = window.setTimeout(() => {
      window.print();
    }, 450);
    return () => window.clearTimeout(timer);
  }, [autoPrint, loading, exam]);

  if (loading) {
    return (
      <div className="min-h-screen bg-white text-slate-900 flex flex-col items-center justify-center p-8">
        <Loader2 className="h-8 w-8 animate-spin text-blue-700" />
        <p className="mt-3 text-sm font-medium text-slate-600">
          Printweergave voorbereiden...
        </p>
      </div>
    );
  }

  if (errorMsg || !exam) {
    return (
      <div className="min-h-screen bg-white text-slate-900 flex flex-col items-center justify-center p-8 text-center">
        <h1 className="text-lg font-bold text-slate-900">
          Toets niet gevonden
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {errorMsg ?? 'De gevraagde toets kon niet worden geladen.'}
        </p>
        <Link
          href="/"
          className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Terug naar platform
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white text-slate-950 print:bg-white">
      {/* Discrete non-printing toolbar */}
      <div className="no-print sticky top-0 z-20 border-b border-slate-200 bg-slate-50/95 backdrop-blur px-4 py-3">
        <div className="mx-auto flex max-w-[210mm] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Terug
            </Link>
            <span className="text-xs font-medium text-slate-600">
              {kind === 'test'
                ? 'A4 Printweergave — Opgavenboekje'
                : 'A4 Printweergave — Correctievoorschrift'}
            </span>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-1.5 text-xs font-bold text-white shadow-sm hover:bg-blue-800"
          >
            <Printer className="h-3.5 w-3.5" />
            Afdrukken / Opslaan als PDF
          </button>
        </div>
      </div>

      <main className="px-3 py-6 print:p-0">
        {kind === 'test' ? (
          <ExamTestPdf exam={exam} />
        ) : (
          <ExamAnswersPdf exam={exam} />
        )}
      </main>
    </div>
  );
}
