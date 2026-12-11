'use client';

import React, { useEffect, useMemo, useState } from 'react';

import { MathMarkdown } from '@/components/MathMarkdown';
import { normalizePdfExam } from '@/components/pdf/normalizePdfExam';
import { Exam, GeneratedExam } from '@/types/exam';

export interface ExamTestPdfProps {
  exam: GeneratedExam | Exam;
}

const BINAS_SUBJECTS = new Set(['Natuurkunde', 'Scheikunde', 'Biologie']);
const FORMULA_SUBJECTS = new Set(['Wiskunde B', 'Wiskunde D']);

export function ExamTestPdf({ exam }: ExamTestPdfProps) {
  const [printReady, setPrintReady] = useState(false);

  const normalized = useMemo(() => normalizePdfExam(exam), [exam]);

  useEffect(() => {
    setPrintReady(true);
  }, [normalized.id]);

  const contextNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    normalized.contexts.forEach((ctx, idx) => {
      map.set(ctx.id, idx + 1);
    });
    return map;
  }, [normalized.contexts]);

  const periodLabel =
    normalized.period === 1
      ? '1e tijdvak'
      : normalized.period === 2
        ? '2e tijdvak'
        : normalized.period === 3
          ? 'Schoolexamen / Syllabus'
          : 'Oefentoets';

  return (
    <div
      data-testid="exam-test-pdf"
      data-print-ready={printReady ? 'true' : 'false'}
      className="mx-auto max-w-[210mm] bg-white text-slate-950 font-sans text-[10.5pt] leading-relaxed"
    >
      {/* PAGE 1: Official CvTE Cover Page */}
      <section
        className="cvte-page-break-after flex min-h-[245mm] flex-col justify-between border-2 border-slate-900 p-8 sm:p-10"
        data-testid="pdf-test-cover"
      >
        <div>
          <div className="flex items-start justify-between border-b-2 border-slate-900 pb-4">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-700">
                {normalized.isOfficialCse
                  ? 'CENTRAAL EXAMEN VWO'
                  : 'OEFENTOETS VWO'}
              </div>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-950">
                VAK: {normalized.subject.toUpperCase()}
              </h1>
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

          <div className="mt-6">
            <h2 className="text-lg font-bold text-slate-900">{normalized.title}</h2>
            <p className="mt-1 text-sm text-slate-700">
              {normalized.year ? `Jaargang ${normalized.year} • ${periodLabel}` : 'Samengestelde VWO-oefentoets'}
            </p>
          </div>

          {/* Official Metadata Summary */}
          <div className="mt-6 grid grid-cols-2 gap-4 rounded border border-slate-400 bg-slate-50 p-4 text-sm">
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Maximaal aantal punten
              </div>
              <div className="mt-0.5 text-lg font-bold text-slate-950">
                {normalized.totalPoints} punten
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {normalized.isOfficialCse ? 'Officiële tijdsduur' : 'Aanbevolen tijdsduur'}
              </div>
              <div className="mt-0.5 text-lg font-bold text-slate-950">
                {normalized.durationMinutes} minuten
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Aantal opgaven
              </div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {normalized.questions.length}{' '}
                {normalized.questions.length === 1 ? 'vraag' : 'vragen'}
              </div>
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Uitwerkbijlage
              </div>
              <div className="mt-0.5 font-semibold text-slate-900">
                {normalized.worksheetQuestions.length > 0
                  ? `Ja (${normalized.worksheetQuestions.length} bijlage${normalized.worksheetQuestions.length === 1 ? '' : 'n'} achteraan)`
                  : 'Niet van toepassing'}
              </div>
            </div>
          </div>

          {/* CvTE Candidate Instructions */}
          <div className="mt-8 space-y-3 border-t border-slate-300 pt-6 text-sm text-slate-900">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
              Aanwijzingen voor de kandidaat
            </h3>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                Lees alle vragen aandachtig door en controleer of dit opgavenboekje compleet is
                ({normalized.questions.length} vragen).
              </li>
              <li>
                Voor elke vraag staat in de kantlijn vermeld hoeveel punten maximaal behaald
                kunnen worden (bijvoorbeeld <strong>3p</strong>).
              </li>
              {BINAS_SUBJECTS.has(normalized.subject) && (
                <li>
                  Het gebruik van Binas (6e druk) en een toegestane grafische rekenmachine is
                  conform het CvTE-reglement toegestaan.
                </li>
              )}
              {FORMULA_SUBJECTS.has(normalized.subject) && (
                <li>
                  Het gebruik van een toegestane rekenmachine en de officiële formulekaart
                  wiskunde is toegestaan, tenzij bij een vraag &ldquo;bereken exact&rdquo; of
                  &ldquo;bewijs&rdquo; staat.
                </li>
              )}
              {!BINAS_SUBJECTS.has(normalized.subject) &&
                !FORMULA_SUBJECTS.has(normalized.subject) && (
                  <li>
                    Gebruik eventueel een toegestaan woordenboek conform de VWO-richtlijnen voor{' '}
                    {normalized.subject}.
                  </li>
                )}
              <li>
                Schrijf bij berekeningen en redeneringen alle tussenstappen, gebruikte formules,
                significantie en eenheden duidelijk op.
              </li>
              {normalized.worksheetQuestions.length > 0 && (
                <li>
                  Controleer de <strong>uitwerkbijlage</strong> achteraan dit boekje voor de
                  vragen waarbij een figuur of tabel ingevuld moet worden.
                </li>
              )}
            </ul>
          </div>
        </div>

        {/* Bottom Candidate Info Box */}
        <div className="mt-8 border-t border-slate-300 pt-4 text-xs text-slate-700">
          <div className="grid grid-cols-2 gap-6 pb-3">
            <div>
              Naam kandidaat: <span className="inline-block w-48 border-b border-slate-500" />
            </div>
            <div>
              Klas / Examencode: <span className="inline-block w-36 border-b border-slate-500" />
            </div>
          </div>
          <div className="text-[11px] text-slate-600">
            Opgavenboekje zonder antwoorden en zonder correctievoorschrift &bull; Succes!
          </div>
        </div>
      </section>

      {/* SOURCE CONTEXTS (TEKSTEN / BRONNEN) */}
      {normalized.contexts.length > 0 && (
        <section
          className="cvte-page-break-after space-y-6 py-4"
          data-testid="pdf-test-contexts"
        >
          <div className="border-b-2 border-slate-900 pb-2">
            <h2 className="text-base font-extrabold uppercase tracking-wider text-slate-950">
              TEKSTEN / BRONNEN
            </h2>
            <p className="text-xs text-slate-600">
              Gebruik onderstaande bronteksten bij het beantwoorden van de bijbehorende opgaven.
            </p>
          </div>

          {normalized.contexts.map((ctx, ctxIdx) => (
            <article
              key={`${ctx.id}-${ctxIdx}`}
              className="space-y-3 rounded border border-slate-300 bg-slate-50/40 p-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-300 pb-2">
                <h3 className="text-sm font-bold text-slate-950">
                  Tekst {ctxIdx + 1}: {ctx.title}
                </h3>
                {ctx.source_attribution && (
                  <span className="text-[11px] italic text-slate-600">
                    {ctx.source_attribution}
                  </span>
                )}
              </div>

              {ctx.paragraphs && ctx.paragraphs.length > 0 ? (
                <div className="space-y-2.5 font-serif text-[10pt] leading-relaxed text-slate-950">
                  {ctx.paragraphs.map((para, pIdx) => (
                    <div
                      key={`${ctx.id}-p-${para.number}-${pIdx}`}
                      className="grid grid-cols-[3rem_1fr] gap-3 items-start"
                    >
                      <div className="pt-0.5 text-right font-mono text-[9pt] text-slate-600">
                        <span className="font-bold">[{para.number}]</span>
                        {para.start_line !== null && para.start_line !== undefined && (
                          <div className="text-[8pt]">r. {para.start_line}</div>
                        )}
                      </div>
                      <div>
                        <MathMarkdown content={para.text} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="space-y-1.5 font-serif text-[10pt] leading-relaxed text-slate-950">
                  {ctx.content.split('\n').map((line, lineIdx) => (
                    <div
                      key={lineIdx}
                      className="grid grid-cols-[2.5rem_1fr] gap-2 items-start"
                    >
                      <span className="pt-0.5 text-right font-mono text-[8.5pt] text-slate-500">
                        {lineIdx + 1}
                      </span>
                      <MathMarkdown content={line} />
                    </div>
                  ))}
                </div>
              )}

              {ctx.images.length > 0 && (
                <div className="space-y-2 pt-2">
                  {ctx.images.map((src, imgIdx) => (
                    <img
                      key={`${ctx.id}-img-${imgIdx}-${src}`}
                      src={src}
                      alt={`Afbeelding ${imgIdx + 1} bij ${ctx.title}`}
                      className="mx-auto max-h-[340px] w-auto object-contain border border-slate-200 bg-white p-1"
                    />
                  ))}
                </div>
              )}
            </article>
          ))}
        </section>
      )}

      {/* QUESTIONS SECTION */}
      <section className="space-y-5 py-2" data-testid="pdf-test-questions">
        <div className="border-b-2 border-slate-900 pb-2 flex items-baseline justify-between">
          <h2 className="text-base font-extrabold uppercase tracking-wider text-slate-950">
            OPGAVEN
          </h2>
          <span className="text-xs font-semibold text-slate-700">
            VWO {normalized.subject} &bull; Totaal {normalized.totalPoints} punten
          </span>
        </div>

        <div className="space-y-5">
          {normalized.questions.map((q, index) => {
            const prevGroup = index > 0 ? normalized.questions[index - 1].group_title : null;
            const showGroupHeader = Boolean(q.group_title && q.group_title !== prevGroup);
            const ctxIndex = q.context_id ? contextNumberMap.get(q.context_id) : undefined;

            return (
              <React.Fragment key={`${q.id}-${q.displayNumber}-${index}`}>
                {showGroupHeader && (
                  <div className="border-b border-slate-400 pt-3 pb-1">
                    <h3 className="text-sm font-extrabold uppercase tracking-wide text-slate-900">
                      {q.group_title}
                    </h3>
                  </div>
                )}

                <article
                  className="cvte-question grid grid-cols-[3.2rem_1fr] gap-4 border-b border-slate-200 pb-4"
                  data-testid={`pdf-question-${q.displayNumber}`}
                >
                  {/* Dedicated CvTE Margin Point Column */}
                  <div className="flex flex-col items-center pt-0.5">
                    <span className="inline-flex min-w-[2.5rem] items-center justify-center rounded border border-slate-900 bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-extrabold text-slate-950">
                      {q.max_points}p
                    </span>
                  </div>

                  {/* Question Body */}
                  <div className="min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="text-sm font-extrabold text-slate-950">
                        Vraag {q.displayNumber}
                        {ctxIndex !== undefined && (
                          <span className="ml-2 text-xs font-normal text-slate-600">
                            (bij Tekst {ctxIndex})
                          </span>
                        )}
                      </div>
                      <span className="text-[9.5pt] text-slate-500">
                        {q.topic}
                      </span>
                    </div>

                    {q.intro_text && (
                      <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 font-serif text-[10pt] text-slate-900">
                        <MathMarkdown content={q.intro_text} />
                      </div>
                    )}

                    {q.images.length > 0 && (
                      <div className="space-y-2 py-1">
                        {q.images.map((src, imgIdx) => (
                          <figure key={`${q.id}-img-${imgIdx}-${src}`} className="text-center">
                            <img
                              src={src}
                              alt={`Figuur ${imgIdx + 1} bij vraag ${q.displayNumber}`}
                              className="mx-auto max-h-[360px] w-auto object-contain border border-slate-200 bg-white p-1"
                            />
                          </figure>
                        ))}
                      </div>
                    )}

                    <div className="font-serif text-[10.5pt] text-slate-950">
                      <MathMarkdown content={q.question_text} />
                    </div>

                    {q.is_multiple_choice && q.options.length > 0 && (
                      <ul className="space-y-1 pl-2 font-serif text-[10pt] text-slate-950">
                        {q.options.map((opt, optIdx) => (
                          <li key={optIdx} className="py-0.5">
                            <MathMarkdown content={opt} inline />
                          </li>
                        ))}
                      </ul>
                    )}

                    {q.worksheet_image && (
                      <div className="rounded border border-dashed border-slate-400 bg-slate-50 px-2.5 py-1 text-[9.5pt] font-medium text-slate-700">
                        Zie de uitwerkbijlage bij vraag {q.displayNumber} achteraan dit boekje.
                      </div>
                    )}
                  </div>
                </article>
              </React.Fragment>
            );
          })}
        </div>
      </section>

      {/* APPENDED UITWERKBIJLAGE SECTION */}
      {normalized.worksheetQuestions.length > 0 && (
        <section
          className="cvte-page-break-before space-y-6 pt-2"
          data-testid="pdf-test-uitwerkbijlage"
        >
          <div className="border-b-2 border-slate-900 pb-2">
            <h2 className="text-base font-extrabold uppercase tracking-wider text-slate-950">
              UITWERKBIJLAGE
            </h2>
            <div className="mt-2 flex flex-wrap gap-6 text-xs text-slate-700">
              <span>
                Naam: <span className="inline-block w-48 border-b border-slate-500" />
              </span>
              <span>
                Klas: <span className="inline-block w-24 border-b border-slate-500" />
              </span>
            </div>
          </div>

          <div className="space-y-8">
            {normalized.worksheetQuestions.map((q) => (
              <div
                key={`ws-${q.id}-${q.displayNumber}`}
                className="cvte-question space-y-2 rounded border border-slate-300 p-3"
              >
                <div className="flex items-center justify-between border-b border-slate-200 pb-1.5">
                  <span className="text-sm font-bold text-slate-950">
                    Uitwerkbijlage bij vraag {q.displayNumber}
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-700">
                    ({q.max_points}p)
                  </span>
                </div>
                <img
                  src={q.worksheet_image!}
                  alt={`Uitwerkbijlage bij vraag ${q.displayNumber}`}
                  className="w-full h-auto max-h-[215mm] object-contain bg-white"
                />
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

export default ExamTestPdf;
