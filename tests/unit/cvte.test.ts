import { describe, expect, it } from 'vitest';

import {
  calculateCvteGrade,
  calculatePassingScore,
  calculatePassingScores,
  calculateRecommendedDuration,
  formatDutchGrade,
  getDifficultyCategory,
  pValueToDifficultyLevel,
} from '@/lib/cvte';
import {
  buildScoreToGradeTable,
  getAnswersPdfFilename,
  getTestPdfFilename,
} from '@/lib/examPdfHelpers';

describe('pValueToDifficultyLevel & getDifficultyCategory', () => {
  it('converts CvTE p-values with round-half-up and clamping to 1..10', () => {
    expect(pValueToDifficultyLevel(100)).toBe(1);
    expect(pValueToDifficultyLevel(96)).toBe(1);
    expect(pValueToDifficultyLevel(95)).toBe(2);
    expect(pValueToDifficultyLevel(55)).toBe(6); // 11 - 5.5 = 5.5 -> 6 (round half up)
    expect(pValueToDifficultyLevel(65)).toBe(5); // 11 - 6.5 = 4.5 -> 5
    expect(pValueToDifficultyLevel(15)).toBe(10); // 11 - 1.5 = 9.5 -> 10
    expect(pValueToDifficultyLevel(5)).toBe(10); // 10.5 -> 11 clamped to 10
    expect(pValueToDifficultyLevel(0)).toBe(10);
  });

  it('throws RangeError for non-finite p-values', () => {
    expect(() => pValueToDifficultyLevel(Number.NaN)).toThrow(RangeError);
    expect(() => pValueToDifficultyLevel(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });

  it('maps difficulty_level 1..10 to Dutch categories', () => {
    for (const lvl of [1, 2, 3]) {
      expect(getDifficultyCategory(lvl)).toBe('makkelijk');
    }
    for (const lvl of [4, 5, 6, 7]) {
      expect(getDifficultyCategory(lvl)).toBe('gemiddeld');
    }
    for (const lvl of [8, 9, 10]) {
      expect(getDifficultyCategory(lvl)).toBe('moeilijk');
    }
  });
});

describe('calculateCvteGrade (Official Regeling omzetting scores in cijfers VO)', () => {
  it('throws RangeError when max_points <= 0', () => {
    expect(() => calculateCvteGrade(10, 0, 1.0)).toThrow(RangeError);
    expect(() => calculateCvteGrade(10, -5, 1.0)).toThrow(RangeError);
  });

  it('satisfies S=0 => 1.0 and S=L => 10.0 for all N in [0.0, 2.0]', () => {
    const nTerms = [0.0, 0.3, 0.5, 1.0, 1.3, 1.5, 2.0];
    for (const n of nTerms) {
      expect(calculateCvteGrade(0, 60, n)).toBe(1.0);
      expect(calculateCvteGrade(60, 60, n)).toBe(10.0);
    }
  });

  it('clamps out-of-range scores to [0, L]', () => {
    expect(calculateCvteGrade(-10, 50, 1.0)).toBe(1.0);
    expect(calculateCvteGrade(999, 50, 1.0)).toBe(10.0);
  });

  it('is monotonically non-decreasing across 0..L for low, neutral, and high N-terms', () => {
    const L = 75;
    for (const n of [0.2, 0.5, 1.0, 1.5, 1.9]) {
      let prev = 0;
      for (let s = 0; s <= L; s++) {
        const grade = calculateCvteGrade(s, L, n);
        expect(grade).toBeGreaterThanOrEqual(prev);
        expect(grade).toBeGreaterThanOrEqual(1.0);
        expect(grade).toBeLessThanOrEqual(10.0);
        prev = grade;
      }
    }
  });

  it('matches exact SPEC.md verification examples for L = 60 and handles IEEE-754 half-up', () => {
    expect(calculateCvteGrade(30, 60, 1.0)).toBe(5.5);
    expect(calculateCvteGrade(33, 60, 0.5)).toBe(5.5); // 5.45 -> 5.5
    expect(calculateCvteGrade(32, 60, 0.5)).toBe(5.3);
    expect(calculateCvteGrade(26, 60, 1.5)).toBe(5.4);
    expect(calculateCvteGrade(27, 60, 1.5)).toBe(5.6);
  });

  it('applies boundary relations cleanly when N > 1.0 and N < 1.0', () => {
    // Near S = 1 with N = 2.0 on L = 90: cMain = 2.1, cLow = 1 + 0.2 = 1.2 => clamped to 1.2
    expect(calculateCvteGrade(1, 90, 2.0)).toBe(1.2);
    // Near S = 89 with N = 0.0 on L = 90: cMain = 8.9, cHigh = 10 - 0.2 = 9.8 => max = 9.8
    expect(calculateCvteGrade(89, 90, 0.0)).toBe(9.8);
  });
});

describe('calculatePassingScores, duration & PDF helpers', () => {
  it('computes exact passing scores at 5,5 for L = 60', () => {
    expect(calculatePassingScore(60, 0.5)).toBe(33);
    expect(calculatePassingScore(60, 1.0)).toBe(30);
    expect(calculatePassingScore(60, 1.5)).toBe(27);
    expect(calculatePassingScores(60)).toEqual({
      n_0_5: 33,
      n_1_0: 30,
      n_1_5: 27,
    });
  });

  it('computes recommended duration rounded to nearest 5 minutes with 15-min minimum', () => {
    expect(calculateRecommendedDuration('Natuurkunde', 2)).toBe(15);
    expect(calculateRecommendedDuration('Natuurkunde', 75)).toBe(180);
    expect(calculateRecommendedDuration('Nederlands', 50)).toBe(175);
    expect(calculateRecommendedDuration('Engels', 46)).toBe(145);
  });

  it('builds complete score-to-grade table highlighting 5,5 thresholds', () => {
    const rows = buildScoreToGradeTable(60, 1.2);
    expect(rows).toHaveLength(61);
    expect(rows[0].score).toBe(0);
    expect(rows[60].score).toBe(60);
    expect(rows[33].isPassThreshold_0_5).toBe(true);
    expect(rows[30].isPassThreshold_1_0).toBe(true);
    expect(rows[27].isPassThreshold_1_5).toBe(true);
    expect(rows[30].custom_n).toBe(5.7);
    expect(formatDutchGrade(5.5)).toBe('5,5');
  });

  it('slugifies PDF filenames accurately', () => {
    expect(getTestPdfFilename('Wiskunde B', 'WB25-A1B2')).toBe(
      'VWO-Wiskunde-B-Toets-WB25-A1B2.pdf'
    );
    expect(getAnswersPdfFilename('Wiskunde B', 'WB25-A1B2')).toBe(
      'VWO-Wiskunde-B-Antwoorden-WB25-A1B2.pdf'
    );
  });
});
