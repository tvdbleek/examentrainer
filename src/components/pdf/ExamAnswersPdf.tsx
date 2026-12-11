'use client';

import React, { useEffect, useMemo, useState } from 'react';

import { MathMarkdown } from '@/components/MathMarkdown';
import { normalizePdfExam } from '@/components/pdf/normalizePdfExam';
import { formatDutchGrade } from '@/lib/cvte';
import { buildScoreToGradeTable } from '@/lib/examPdfHelpers';
import { cn } from '@/lib/utils';
import { Exam, GeneratedExam } from '@/types/exam';

export interface ExamAnswersPdfProps {
  exam: GeneratedExam | Exam;
}

export function ExamAnswersPdf({ exam }: ExamAnswersPdfProps) {
  const [printReady, setPrintReady] = useState(false);

  const normalized = useMemo(() => normalizePdfExam(exam), [exam]);

  const gradeTableRows = useMemo(
    () =>
      normalized.totalPoints > 0
        ? buildScoreToGradeTable(normalized.totalPoints, normalized.officialNTerm)
        : [],
    [normalized.totalPoints, normalized.officialNTerm]
  );

  const hasCustomNTerm =
    gradeTableRows.length > 0 && gradeTableRows[0].custom_n !== undefined;

  useEffect(() => {
    setPrintReady(true);
  }, [normalized.id]);

  return (
    <div
      data-testid="exam-answers-pdf"
      data-print-ready={printReady ? 'true' : 'false'}
      className="mx-auto max-w-[210mm] bg-white text-slate-950 font-sans text-[10pt] leading-relaxed"
    >
      {/* Header / Cover Summary */}
      <section
        className="mb-6 border-2 border-slate-900 p-6"
        data-testid="pdf-answers-header"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
              CORRECTIEVOORSCHRIFT VWO
            </div>
            <h1 className="mt-1 text-xl font-extrabold tracking-tight text-slate-950">
              VAK: {normalized.subject.toUpperCase()}
            </h1>
            <p className="mt-0.5 text-sm font-medium text-slate-700">
              {normalized.title}
            </p>
          </div>
          <div className="rounded border-2 border-slate-900 px-3 py-1.5 text-right">
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
              Toetscode
            </div>
            <div className="font-mono text-sm font-bold text-slate-950">
              {normalized.id}
            </div>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
            <div className="text-[10px] font-semibold uppercase text-slate-600">
              Totaal punten (L)
            </div>
            <div className="mt-0.5 text-base font-bold text-slate-950">
              {normalized.totalPoints} punten
            </div>
          </div>
          <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
            <div className="text-[10px] font-semibold uppercase text-slate-600">
              Cesuur 5,5 (N = 0,5)
            </div>
            <div className="mt-0.5 text-base font-bold text-slate-950">
              {normalized.passingScores.n_0_5} / {normalized.totalPoints} pt
            </div>
          </div>
          <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
            <div className="text-[10px] font-semibold uppercase text-slate-600">
              Cesuur 5,5 (N = 1,0)
            </div>
            <div className="mt-0.5 text-base font-bold text-slate-950">
              {normalized.passingScores.n_1_0} / {normalized.totalPoints} pt
            </div>
          </div>
          <div className="rounded border border-slate-300 bg-slate-50 p-2.5">
            <div className="text-[10px] font-semibold uppercase text-slate-600">
              Cesuur 5,5 (N = 1,5)
            </div>
            <div className="mt-0.5 text-base font-bold text-slate-950">
              {normalized.passingScores.n_1_5} / {normalized.totalPoints} pt
            </div>
          </div>
        </div>

        {normalized.officialNTerm !== null && (
          <div className="mt-3 text-xs font-semibold text-slate-800">
            Officiële Examenblad N-term:{' '}
            <span className="font-mono font-bold">
              {formatDutchGrade(normalized.officialNTerm)}
            </span>
          </div>
        )}
      </section>

      {/* Step-by-Step Solutions & Rubrics */}
      <section className="space-y-5" data-testid="pdf-answers-solutions">
        <div className="border-b-2 border-slate-900 pb-1.5">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-950">
            BEOORDELINGSNORMEN &amp; UITWERKINGEN
          </h2>
        </div>

        {normalized.questions.map((q) => (
          <article
            key={`ans-${q.id}-${q.displayNumber}`}
            className="cvte-question rounded border border-slate-300 p-4 space-y-3"
            data-testid={`pdf-answer-${q.displayNumber}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div className="flex items-center gap-2">
                <span className="rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-white">
                  Vraag {q.displayNumber}
                </span>
                <span className="text-xs font-semibold text-slate-700">
                  {q.topic}
                </span>
              </div>
              <span className="font-mono text-xs font-extrabold text-slate-950">
                Maximaal {q.max_points} {q.max_points === 1 ? 'punt' : 'punten'}
              </span>
            </div>

            {/* Model Answer */}
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Modelantwoord / Uitwerking
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 font-serif text-[10pt] text-slate-950">
                <MathMarkdown content={q.model_answer} />
              </div>
            </div>

            {/* Structured CvTE Rubric Table */}
            <div>
              <div className="mb-1 text-[10px] font-bold uppercase tracking-wider text-slate-600">
                Deelscores (Beoordelingsmodel)
              </div>
              <table className="w-full border-collapse border border-slate-300 text-xs">
                <thead>
                  <tr className="bg-slate-100 text-left text-slate-900">
                    <th className="border border-slate-300 px-2.5 py-1.5 font-bold">
                      Deelscore / Criterium
                    </th>
                    <th className="w-16 border border-slate-300 px-2.5 py-1.5 text-right font-bold">
                      Punten
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {q.rubric.map((crit, idx) => (
                    <tr key={idx} className="align-top">
                      <td className="border border-slate-300 px-2.5 py-1.5 text-slate-900">
                        <MathMarkdown content={crit.criterion} inline />
                        {crit.notes && (
                          <div className="mt-1 text-[11px] italic text-slate-600">
                            Opmerking: <MathMarkdown content={crit.notes} inline />
                          </div>
                        )}
                      </td>
                      <td className="border border-slate-300 px-2.5 py-1.5 text-right font-mono font-bold text-slate-950">
                        {crit.points}p
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        ))}
      </section>

      {/* Score-to-Grade Conversion Table */}
      {gradeTableRows.length > 0 && (
      <section
        className="cvte-page-break-before pt-2 space-y-3"
        data-testid="pdf-grade-table"
      >
        <div className="border-b-2 border-slate-900 pb-2">
          <h2 className="text-sm font-extrabold uppercase tracking-wider text-slate-950">
            Omzettingstabel scores naar cijfers
          </h2>
          <p className="mt-0.5 text-xs text-slate-700">
            Regeling omzetting scores in cijfers VO (L = {normalized.totalPoints} punten).
            De vetgedrukte rijen markeren de cesuur voor het cijfer <strong>5,5</strong>{' '}
            (voldoende).
          </p>
        </div>

        <table className="w-full border-collapse border border-slate-400 text-xs">
          <thead>
            <tr className="bg-slate-900 text-white">
              <th className="border border-slate-400 px-2.5 py-1.5 text-left font-bold">
                Score (S)
              </th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center font-bold">
                N = 0,5
              </th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center font-bold">
                N = 1,0
              </th>
              <th className="border border-slate-400 px-2.5 py-1.5 text-center font-bold">
                N = 1,5
              </th>
              {hasCustomNTerm && normalized.officialNTerm !== null && (
                <th className="border border-slate-400 px-2.5 py-1.5 text-center font-bold">
                  N = {formatDutchGrade(normalized.officialNTerm)} (Officieel)
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {gradeTableRows.map((row) => {
              const isAnyThreshold =
                row.isPassThreshold_0_5 ||
                row.isPassThreshold_1_0 ||
                row.isPassThreshold_1_5 ||
                Boolean(row.isPassThreshold_custom);

              return (
                <tr
                  key={row.score}
                  className={cn(
                    'break-inside-avoid',
                    isAnyThreshold
                      ? 'bg-blue-50 font-bold text-slate-950'
                      : row.score % 2 === 0
                        ? 'bg-white'
                        : 'bg-slate-50/70'
                  )}
                >
                  <td className="border border-slate-300 px-2.5 py-1 font-mono">
                    {row.score}
                    {isAnyThreshold && (
                      <span className="ml-2 rounded bg-blue-700 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                        Cesuur 5,5
                      </span>
                    )}
                  </td>
                  <td
                    className={cn(
                      'border border-slate-300 px-2.5 py-1 text-center font-mono',
                      row.isPassThreshold_0_5 && 'bg-blue-100 font-extrabold text-blue-950'
                    )}
                  >
                    {formatDutchGrade(row.n_0_5)}
                  </td>
                  <td
                    className={cn(
                      'border border-slate-300 px-2.5 py-1 text-center font-mono',
                      row.isPassThreshold_1_0 && 'bg-blue-100 font-extrabold text-blue-950'
                    )}
                  >
                    {formatDutchGrade(row.n_1_0)}
                  </td>
                  <td
                    className={cn(
                      'border border-slate-300 px-2.5 py-1 text-center font-mono',
                      row.isPassThreshold_1_5 && 'bg-blue-100 font-extrabold text-blue-950'
                    )}
                  >
                    {formatDutchGrade(row.n_1_5)}
                  </td>
                  {hasCustomNTerm && row.custom_n !== undefined && (
                    <td
                      className={cn(
                        'border border-slate-300 px-2.5 py-1 text-center font-mono',
                        row.isPassThreshold_custom &&
                          'bg-blue-100 font-extrabold text-blue-950'
                      )}
                    >
                      {formatDutchGrade(row.custom_n)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      )}
    </div>
  );
}

export default ExamAnswersPdf;
