import {
  DifficultyCategory,
  PassingScores,
  SUBJECT_MINUTES_PER_POINT,
  Subject,
} from '@/types/exam';

/**
 * Converts a CvTE p-value (0..100) into an integer difficulty level (1..10)
 * using round-half-up: clamp(round_half_up(11 - p / 10), 1, 10).
 */
export function pValueToDifficultyLevel(pValue: number): number {
  if (!Number.isFinite(pValue)) {
    throw new RangeError('p_value must be a finite number');
  }
  const clampedP = Math.min(100, Math.max(0, pValue));
  const raw = Number((11 - clampedP / 10).toFixed(6));
  const rounded = Math.round(raw);
  return Math.min(10, Math.max(1, rounded));
}

/**
 * Maps an integer difficulty level (1..10) to a DifficultyCategory:
 * 1..3 => 'makkelijk', 4..7 => 'gemiddeld', 8..10 => 'moeilijk'.
 */
export function getDifficultyCategory(difficultyLevel: number): DifficultyCategory {
  if (difficultyLevel <= 3) return 'makkelijk';
  if (difficultyLevel <= 7) return 'gemiddeld';
  return 'moeilijk';
}

/**
 * Official CvTE N-term grade calculation (Regeling omzetting scores in cijfers VO).
 * Throws RangeError if maxPoints <= 0.
 */
export function calculateCvteGrade(
  score: number,
  maxPoints: number,
  nTerm: number
): number {
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
    throw new RangeError('max_points (L) must be > 0');
  }
  if (!Number.isFinite(score) || !Number.isFinite(nTerm)) {
    throw new RangeError('score and nTerm must be finite numbers');
  }

  const L = maxPoints;
  const S = Math.min(L, Math.max(0, score));
  const N = nTerm;

  const cMain = 9.0 * (S / L) + N;
  let cRaw: number;

  if (Math.abs(N - 1.0) < 1e-12) {
    cRaw = cMain;
  } else if (N > 1.0) {
    const cLow = 1.0 + S * (9.0 / L) * 2.0;
    const cHigh = 10.0 - (L - S) * (9.0 / L) * 0.5;
    cRaw = Math.min(cMain, cLow, cHigh);
  } else {
    const cLow = 1.0 + S * (9.0 / L) * 0.5;
    const cHigh = 10.0 - (L - S) * (9.0 / L) * 2.0;
    cRaw = Math.max(cMain, cLow, cHigh);
  }

  const cClamped = Math.min(10.0, Math.max(1.0, cRaw));
  // Epsilon-safe round-half-up to 1 decimal place
  return Math.round(Number((cClamped * 10).toFixed(6))) / 10;
}

/**
 * Finds the smallest integer score S in [0, maxPoints] achieving calculateCvteGrade(S, maxPoints, nTerm) >= 5.5.
 */
export function calculatePassingScore(maxPoints: number, nTerm: number): number {
  if (!Number.isFinite(maxPoints) || maxPoints <= 0) {
    throw new RangeError('max_points (L) must be > 0');
  }
  const L = Math.round(maxPoints);
  for (let s = 0; s <= L; s++) {
    if (calculateCvteGrade(s, L, nTerm) >= 5.5) {
      return s;
    }
  }
  return L;
}

/**
 * Computes minimum passing integer scores (grade >= 5.5) at N-terms 0.5, 1.0, and 1.5.
 */
export function calculatePassingScores(maxPoints: number): PassingScores {
  return {
    n_0_5: calculatePassingScore(maxPoints, 0.5),
    n_1_0: calculatePassingScore(maxPoints, 1.0),
    n_1_5: calculatePassingScore(maxPoints, 1.5),
  };
}

/**
 * Computes recommended duration in minutes rounded to nearest 5 minutes (minimum 15 minutes).
 */
export function calculateRecommendedDuration(
  subject: Subject,
  totalPoints: number
): number {
  const factor = SUBJECT_MINUTES_PER_POINT[subject] ?? 2.4;
  return Math.max(15, Math.round((totalPoints * factor) / 5) * 5);
}

/**
 * Formats a numeric grade with Dutch decimal comma (e.g. 5.5 -> "5,5").
 */
export function formatDutchGrade(grade: number): string {
  return grade.toFixed(1).replace('.', ',');
}
