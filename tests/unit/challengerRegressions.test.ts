import path from 'node:path';
import { render } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it } from 'vitest';

import { MockExamView } from '@/components/MockExamView';
import { normalizePdfExam } from '@/components/pdf/normalizePdfExam';
import {
  getGeneratedExamById,
  saveGeneratedExam,
} from '@/lib/progressStorage';
import {
  filterQuestions,
  generateExam,
} from '@/lib/questionBank';
import { loadExamsFromDirectory } from '@/lib/questionBankServer';
import { Exam, SUBJECTS, SUBJECT_TOPICS } from '@/types/exam';

const EXAMS_DIR = path.join(process.cwd(), 'data', 'exams');

describe('Gate 2 Empirical Challenger: Real 134-exam dataset probes', () => {
  const realExams = loadExamsFromDirectory(EXAMS_DIR);

  beforeEach(() => {
    window.localStorage.clear();
  });

  it('loads all 324 exams sorted canonically (year DESC, period ASC, subject ASC)', () => {
    expect(realExams.length).toBe(324);
    for (let i = 1; i < realExams.length; i++) {
      const a = realExams[i - 1];
      const b = realExams[i];
      const cmp =
        b.year - a.year ||
        a.period - b.period ||
        a.subject.localeCompare(b.subject, 'nl');
      expect(cmp).toBeLessThanOrEqual(0);
    }
  });

  it('filters and sorts all >40-question topics via filterQuestions and generateExam(topic_practice) with zero truncation', () => {
    const gt40Topics: Array<{ subject: (typeof SUBJECTS)[number]; topic: string; count: number }> = [];

    for (const subject of SUBJECTS) {
      for (const topic of SUBJECT_TOPICS[subject]) {
        const filteredDesc = filterQuestions(realExams, {
          subject,
          topic,
          sortBy: 'year_desc',
        });
        const filteredAsc = filterQuestions(realExams, {
          subject,
          topic,
          sortBy: 'year_asc',
        });
        expect(filteredDesc.length).toBe(filteredAsc.length);
        if (filteredDesc.length > 40) {
          gt40Topics.push({ subject, topic, count: filteredDesc.length });
        }

        if (filteredDesc.length > 0) {
          const generatedDesc = generateExam(realExams, {
            subject,
            mode: 'topic_practice',
            topics: [topic],
            difficulty_range: [1, 10],
            sort_order: 'year_desc',
          });
          expect(generatedDesc.questions.length).toBe(filteredDesc.length);
          expect(generatedDesc.questions.map((q) => q.id)).toEqual(
            filteredDesc.map((q) => q.id)
          );
          expect(generatedDesc.questions.map((q) => q.display_number)).toEqual(
            Array.from({ length: filteredDesc.length }, (_, idx) => idx + 1)
          );

          const pdfNorm = normalizePdfExam(generatedDesc);
          expect(pdfNorm.questions.length).toBe(filteredDesc.length);
          expect(pdfNorm.totalPoints).toBe(generatedDesc.total_points);
        }
      }
    }

    expect(gt40Topics.length).toBe(54);
  });

  it('keeps localStorage payload bounded for largest topics (Engels 758q, Nederlands 593q) and preserves each question context', () => {
    const nlGenerated = generateExam(realExams, {
      subject: 'Nederlands',
      mode: 'topic_practice',
      topics: ['Tekstbegrip & Structuur'],
      difficulty_range: [1, 10],
      sort_order: 'year_desc',
    });
    expect(nlGenerated.questions.length).toBe(593);

    const enGenerated = generateExam(realExams, {
      subject: 'Engels',
      mode: 'topic_practice',
      topics: ['Detailvragen & Citeervragen'],
      difficulty_range: [1, 10],
      sort_order: 'year_desc',
    });
    expect(enGenerated.questions.length).toBe(758);

    // Save Engels (758q) and Nederlands (593q) to localStorage
    saveGeneratedExam(enGenerated);
    const enStored = window.localStorage.getItem('vwo_generated_exams_v1');
    expect(enStored).toBeTruthy();
    expect(enStored!.length).toBeLessThan(5 * 1024 * 1024);

    window.localStorage.clear();
    saveGeneratedExam(nlGenerated);
    const nlStored = window.localStorage.getItem('vwo_generated_exams_v1');
    expect(nlStored).toBeTruthy();
    expect(nlStored!.length).toBeLessThan(5 * 1024 * 1024);

    // Rehydration must preserve each question's OWN exam context across multi-year exams
    const rehydratedNl = getGeneratedExamById(nlGenerated.id);
    expect(rehydratedNl).not.toBeNull();
    for (let i = 0; i < nlGenerated.questions.length; i++) {
      const orig = nlGenerated.questions[i];
      const rehyd = rehydratedNl!.questions[i];
      if (orig.context) {
        expect(
          rehyd.context?.title,
          `Rehydrated context title mismatch for ${orig.id} (${orig.exam_id}, ${orig.context_id})`
        ).toBe(orig.context.title);
        expect(
          rehyd.context?.content,
          `Rehydrated context content mismatch for ${orig.id} (${orig.exam_id}, ${orig.context_id})`
        ).toBe(orig.context.content);
      }
    }
  });

  it('ensures every exam in data/exams has unique context IDs and non-empty contexts for linked questions', () => {
    for (const exam of realExams) {
      const ctxIds = exam.contexts.map((c) => c.id);
      const uniqueCtxIds = new Set(ctxIds);
      expect(
        uniqueCtxIds.size,
        `${exam.id}: duplicate context IDs found: ${ctxIds.join(', ')}`
      ).toBe(ctxIds.length);

      for (const q of exam.questions) {
        if (q.context_id && !q.copyright_restricted) {
          const matched = exam.contexts.find((c) => c.id === q.context_id);
          expect(matched, `${exam.id} ${q.id}: missing context ${q.context_id}`).toBeDefined();
          if (matched && !matched.copyright_restricted) {
            expect(
              matched.content.trim().length,
              `${exam.id} ${q.id}: linked context ${q.context_id} has empty content`
            ).toBeGreaterThan(0);
          }
        }
      }
    }
  });

  it('preserves all distinct exam contexts in generateExam and normalizePdfExam across multi-year topic_practice', () => {
    const nlGenerated = generateExam(realExams, {
      subject: 'Nederlands',
      mode: 'topic_practice',
      topics: ['Tekstbegrip & Structuur'],
      difficulty_range: [1, 10],
      sort_order: 'year_desc',
    });

    const expectedDistinctContexts = new Set(
      nlGenerated.questions
        .filter((q) => q.context && !q.context.copyright_restricted)
        .map((q) => `${q.exam_id}::${q.context!.id}`)
    );

    expect(nlGenerated.contexts.length).toBe(expectedDistinctContexts.size);

    const pdfNorm = normalizePdfExam(nlGenerated);
    expect(pdfNorm.contexts.length).toBe(expectedDistinctContexts.size);
  });

  it('renders MockExamView with all 134 real exams sorted canonically and excludes 100%-restricted exams without leaking restricted text', () => {
    const baseExam = realExams[0];
    const restrictedOnlyExam: Exam = {
      ...baseExam,
      id: 'vwo-engels-2099-1-restricted',
      subject: 'Engels',
      year: 2099,
      period: 1,
      title: 'VWO Engels 2099-I (100% restricted)',
      contexts: [
        {
          id: 'ctx-secret',
          title: 'Secret Context',
          content: 'LEAK_FORBIDDEN_CONTEXT_2099',
          images: [],
          copyright_restricted: true,
        },
      ],
      questions: [
        {
          ...baseExam.questions[0],
          id: 'q-secret-2099',
          exam_id: 'vwo-engels-2099-1-restricted',
          subject: 'Engels',
          topic: 'Hoofdgedachte & Conclusies',
          context_id: 'ctx-secret',
          question_text: 'LEAK_FORBIDDEN_QUESTION_2099',
          copyright_restricted: false,
        },
      ],
    };

    const { container } = render(
      React.createElement(MockExamView, { exams: [restrictedOnlyExam, ...realExams] })
    );
    const select = container.querySelector('#mock-exam-select') as HTMLSelectElement | null;
    expect(select).not.toBeNull();
    const options = Array.from(select!.querySelectorAll('option'));
    expect(options.length).toBe(realExams.length);
    expect(options.some((opt) => opt.value === restrictedOnlyExam.id)).toBe(false);
    expect(options[0].value).toBe(realExams[0].id);
    expect(container.textContent).not.toContain('LEAK_FORBIDDEN');

    // Verify topic_practice, filterQuestions, and normalizePdfExam also exclude restrictedOnlyExam
    expect(
      filterQuestions([restrictedOnlyExam, ...realExams], {
        subject: 'Engels',
        topic: 'Hoofdgedachte & Conclusies',
      }).some((q) => q.id === 'q-secret-2099')
    ).toBe(false);

    const tp = generateExam([restrictedOnlyExam, ...realExams], {
      subject: 'Engels',
      mode: 'topic_practice',
      topics: ['Hoofdgedachte & Conclusies'],
      difficulty_range: [1, 10],
    });
    expect(tp.questions.some((q) => q.id === 'q-secret-2099')).toBe(false);
    expect(JSON.stringify(tp)).not.toContain('LEAK_FORBIDDEN');

    const norm = normalizePdfExam(restrictedOnlyExam);
    expect(norm.questions).toHaveLength(0);
    expect(norm.contexts).toHaveLength(0);
  });
});
