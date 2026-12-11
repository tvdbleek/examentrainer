import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { getDifficultyCategory, pValueToDifficultyLevel } from '@/lib/cvte';
import { loadExamsFromDirectory } from '@/lib/questionBankServer';
import { Exam, SUBJECTS, SUBJECT_TOPICS } from '@/types/exam';

const EXAMS_DIR = path.join(process.cwd(), 'data', 'exams');
const PUBLIC_DIR = path.join(process.cwd(), 'public');

function validateExamSchemaParity(exam: Exam, fileLabel: string): void {
  expect(exam.id, `${fileLabel}: id must be non-empty`).toBeTruthy();
  expect(SUBJECTS).toContain(exam.subject);
  expect(Number.isInteger(exam.year)).toBe(true);
  expect(exam.year).toBeGreaterThanOrEqual(2015);
  expect([1, 2, 3]).toContain(exam.period);
  expect(exam.title).toBeTruthy();
  expect(exam.duration_minutes).toBeGreaterThan(0);
  expect(exam.max_points).toBeGreaterThan(0);
  expect(exam.source_url).toMatch(/^https?:\/\//);
  expect(typeof exam.is_official_cse).toBe('boolean');
  expect(Array.isArray(exam.contexts)).toBe(true);
  expect(Array.isArray(exam.questions)).toBe(true);
  expect(exam.questions.length).toBeGreaterThan(0);

  const contextIds = new Set(exam.contexts.map((c) => c.id));
  const allowedTopics = SUBJECT_TOPICS[exam.subject];
  let sumQuestionPoints = 0;

  for (const q of exam.questions) {
    const qLabel = `${fileLabel} -> ${q.id}`;
    expect(q.exam_id, qLabel).toBe(exam.id);
    expect(q.subject, qLabel).toBe(exam.subject);
    expect(allowedTopics, `${qLabel}: invalid topic "${q.topic}"`).toContain(q.topic);
    expect(Number.isInteger(q.question_number), qLabel).toBe(true);
    expect(q.question_number, qLabel).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(q.max_points), qLabel).toBe(true);
    expect(q.max_points, qLabel).toBeGreaterThanOrEqual(1);
    expect(Number.isInteger(q.difficulty_level), qLabel).toBe(true);
    expect(q.difficulty_level, qLabel).toBeGreaterThanOrEqual(1);
    expect(q.difficulty_level, qLabel).toBeLessThanOrEqual(10);
    expect(q.difficulty_category, qLabel).toBe(
      getDifficultyCategory(q.difficulty_level)
    );

    if (q.p_value !== null && q.p_value !== undefined) {
      expect(q.p_value, qLabel).toBeGreaterThanOrEqual(0);
      expect(q.p_value, qLabel).toBeLessThanOrEqual(100);
      expect(q.difficulty_level, qLabel).toBe(pValueToDifficultyLevel(q.p_value));
    }

    if (q.context_id) {
      expect(contextIds.has(q.context_id), `${qLabel}: missing context ${q.context_id}`).toBe(
        true
      );
    }

    expect(q.rubric.length, `${qLabel}: rubric must be non-empty`).toBeGreaterThan(0);
    const rubricSum = q.rubric.reduce((acc, r) => acc + r.points, 0);
    expect(rubricSum, `${qLabel}: rubric points must sum to max_points`).toBe(q.max_points);

    for (const imgPath of q.images) {
      expect(imgPath, qLabel).toMatch(/^\/exam-assets\//);
      const diskPath = path.join(PUBLIC_DIR, imgPath.replace(/^\//, ''));
      expect(fs.existsSync(diskPath), `${qLabel}: missing asset ${diskPath}`).toBe(true);
    }

    if (q.worksheet_image) {
      expect(q.worksheet_image, qLabel).toMatch(/^\/exam-assets\//);
      const wsPath = path.join(PUBLIC_DIR, q.worksheet_image.replace(/^\//, ''));
      expect(fs.existsSync(wsPath), `${qLabel}: missing worksheet ${wsPath}`).toBe(true);
    }

    sumQuestionPoints += q.max_points;
  }

  expect(sumQuestionPoints, `${fileLabel}: exam.max_points mismatch`).toBe(
    exam.max_points
  );
}

describe('Dataset TypeScript strict parity (/data/exams/*.json)', () => {
  it('validates all existing exam JSON files and enforces 8-subject coverage when REQUIRE_FULL_DATASET=1', () => {
    const requireFull = process.env.REQUIRE_FULL_DATASET === '1';
    const exams = loadExamsFromDirectory(EXAMS_DIR);

    if (exams.length === 0) {
      if (requireFull) {
        throw new Error('REQUIRE_FULL_DATASET=1 set, but data/exams/ contains no JSON files.');
      }
      // M1 runs before M2 populates data/exams/
      expect(exams).toEqual([]);
      return;
    }

    const coveredSubjects = new Set<string>();
    for (const exam of exams) {
      validateExamSchemaParity(exam, `${exam.id}.json`);
      coveredSubjects.add(exam.subject);
    }

    if (requireFull) {
      for (const subject of SUBJECTS) {
        expect(
          coveredSubjects.has(subject),
          `Missing dataset coverage for subject: ${subject}`
        ).toBe(true);
      }
    }
  });
});
