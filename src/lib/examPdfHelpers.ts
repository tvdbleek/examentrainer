import { calculateCvteGrade, calculatePassingScores } from '@/lib/cvte';
import { Subject } from '@/types/exam';

export function slugifySubjectForFilename(subject: Subject | string): string {
  return subject
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9\-]/g, '');
}

export function sanitizeExamIdForFilename(id: string): string {
  return id.trim().replace(/[^A-Za-z0-9\-_]/g, '');
}

export function getTestPdfFilename(subject: Subject | string, id: string): string {
  const subjectSlug = slugifySubjectForFilename(subject);
  const safeId = sanitizeExamIdForFilename(id);
  return `VWO-${subjectSlug}-Toets-${safeId}.pdf`;
}

export function getAnswersPdfFilename(subject: Subject | string, id: string): string {
  const subjectSlug = slugifySubjectForFilename(subject);
  const safeId = sanitizeExamIdForFilename(id);
  return `VWO-${subjectSlug}-Antwoorden-${safeId}.pdf`;
}

export interface ScoreGradeRow {
  score: number;
  n_0_5: number;
  n_1_0: number;
  n_1_5: number;
  custom_n?: number;
  isPassThreshold_0_5: boolean;
  isPassThreshold_1_0: boolean;
  isPassThreshold_1_5: boolean;
  isPassThreshold_custom?: boolean;
}

/**
 * Builds a complete 0..maxPoints score-to-grade conversion table for N-terms 0.5, 1.0, 1.5
 * (and an optional custom/official N-term), marking the exact 5,5 pass threshold rows.
 */
export function buildScoreToGradeTable(
  maxPoints: number,
  customNTerm?: number | null
): ScoreGradeRow[] {
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
    throw new RangeError('maxPoints must be > 0');
  }

  const L = Math.round(maxPoints);
  const passing = calculatePassingScores(L);

  let customPassingScore: number | undefined;
  const hasCustom =
    customNTerm !== null &&
    customNTerm !== undefined &&
    Number.isFinite(customNTerm) &&
    Math.abs(customNTerm - 0.5) > 1e-6 &&
    Math.abs(customNTerm - 1.0) > 1e-6 &&
    Math.abs(customNTerm - 1.5) > 1e-6;

  if (hasCustom && customNTerm !== null && customNTerm !== undefined) {
    for (let s = 0; s <= L; s++) {
      if (calculateCvteGrade(s, L, customNTerm) >= 5.5) {
        customPassingScore = s;
        break;
      }
    }
  }

  const rows: ScoreGradeRow[] = [];
  for (let score = 0; score <= L; score++) {
    const row: ScoreGradeRow = {
      score,
      n_0_5: calculateCvteGrade(score, L, 0.5),
      n_1_0: calculateCvteGrade(score, L, 1.0),
      n_1_5: calculateCvteGrade(score, L, 1.5),
      isPassThreshold_0_5: score === passing.n_0_5,
      isPassThreshold_1_0: score === passing.n_1_0,
      isPassThreshold_1_5: score === passing.n_1_5,
    };

    if (hasCustom && customNTerm !== null && customNTerm !== undefined) {
      row.custom_n = calculateCvteGrade(score, L, customNTerm);
      row.isPassThreshold_custom = score === customPassingScore;
    }

    rows.push(row);
  }

  return rows;
}
