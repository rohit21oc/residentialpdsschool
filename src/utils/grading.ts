/**
 * Centralized Grading System & Evaluation Rules
 * RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR
 *
 * Rules:
 *  91–100% → A1 → Grade Point: 10 → Outstanding → PASS
 *  81–90%  → A2 → Grade Point:  9 → Excellent   → PASS
 *  71–80%  → B1 → Grade Point:  8 → Very Good   → PASS
 *  61–70%  → B2 → Grade Point:  7 → Good        → PASS
 *  51–60%  → C1 → Grade Point:  6 → Fair        → PASS
 *  41–50%  → C2 → Grade Point:  5 → Average     → PASS
 *  33–40%  → D  → Grade Point:  4 → Pass        → PASS
 *   0–32%  → E  → Grade Point:  0 → Essential Repeat → FAIL
 *
 * Critical Rule:
 *  32% = FAIL
 *  33% or above = PASS
 */

export interface EvaluationResult {
  grade: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'D' | 'E';
  gradeDisplay: 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'D' | 'E/F';
  gradePoint: number;
  remark: 'Outstanding' | 'Excellent' | 'Very Good' | 'Good' | 'Fair' | 'Average' | 'Pass' | 'Essential Repeat';
  status: 'PASS' | 'FAIL';
  percentage: number;
}

export const GRADING_SCALE_RULES = [
  { grade: 'A1', gradeDisplay: 'A1', minPercentage: 91, maxPercentage: 100, gradePoint: 10, remark: 'Outstanding', status: 'PASS' as const },
  { grade: 'A2', gradeDisplay: 'A2', minPercentage: 81, maxPercentage: 90, gradePoint: 9, remark: 'Excellent', status: 'PASS' as const },
  { grade: 'B1', gradeDisplay: 'B1', minPercentage: 71, maxPercentage: 80, gradePoint: 8, remark: 'Very Good', status: 'PASS' as const },
  { grade: 'B2', gradeDisplay: 'B2', minPercentage: 61, maxPercentage: 70, gradePoint: 7, remark: 'Good', status: 'PASS' as const },
  { grade: 'C1', gradeDisplay: 'C1', minPercentage: 51, maxPercentage: 60, gradePoint: 6, remark: 'Fair', status: 'PASS' as const },
  { grade: 'C2', gradeDisplay: 'C2', minPercentage: 41, maxPercentage: 50, gradePoint: 5, remark: 'Average', status: 'PASS' as const },
  { grade: 'D', gradeDisplay: 'D', minPercentage: 33, maxPercentage: 40, gradePoint: 4, remark: 'Pass', status: 'PASS' as const },
  { grade: 'E', gradeDisplay: 'E/F', minPercentage: 0, maxPercentage: 32, gradePoint: 0, remark: 'Essential Repeat', status: 'FAIL' as const },
];

/**
 * Calculates grade, grade point, remark, and status from obtained marks or raw percentage.
 * Minimum passing percentage is strictly 33%. 32% is FAIL.
 */
export function calculateEvaluation(obtainedOrPct: number, maxMarks?: number): EvaluationResult {
  let pct: number;
  if (maxMarks !== undefined && maxMarks > 0) {
    pct = (obtainedOrPct / maxMarks) * 100;
  } else {
    pct = obtainedOrPct;
  }

  const roundedPct = Math.round(pct * 10) / 10;

  if (roundedPct >= 91) {
    return {
      grade: 'A1',
      gradeDisplay: 'A1',
      gradePoint: 10,
      remark: 'Outstanding',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (roundedPct >= 81) {
    return {
      grade: 'A2',
      gradeDisplay: 'A2',
      gradePoint: 9,
      remark: 'Excellent',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (roundedPct >= 71) {
    return {
      grade: 'B1',
      gradeDisplay: 'B1',
      gradePoint: 8,
      remark: 'Very Good',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (roundedPct >= 61) {
    return {
      grade: 'B2',
      gradeDisplay: 'B2',
      gradePoint: 7,
      remark: 'Good',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (roundedPct >= 51) {
    return {
      grade: 'C1',
      gradeDisplay: 'C1',
      gradePoint: 6,
      remark: 'Fair',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (roundedPct >= 41) {
    return {
      grade: 'C2',
      gradeDisplay: 'C2',
      gradePoint: 5,
      remark: 'Average',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (roundedPct >= 33) {
    return {
      grade: 'D',
      gradeDisplay: 'D',
      gradePoint: 4,
      remark: 'Pass',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  return {
    grade: 'E',
    gradeDisplay: 'E/F',
    gradePoint: 0,
    remark: 'Essential Repeat',
    status: 'FAIL',
    percentage: roundedPct,
  };
}

/**
 * Returns Grade Point for a given letter grade string.
 */
export function getGradePoint(grade?: string): number {
  if (!grade) return 0;
  const normalized = grade.trim().toUpperCase();
  switch (normalized) {
    case 'A1':
      return 10;
    case 'A2':
      return 9;
    case 'B1':
      return 8;
    case 'B2':
      return 7;
    case 'C1':
      return 6;
    case 'C2':
      return 5;
    case 'D':
      return 4;
    case 'E':
    case 'F':
    case 'E/F':
    case 'E1':
    case 'E2':
      return 0;
    default:
      return 0;
  }
}

/**
 * Returns performance remark for a given letter grade string.
 */
export function getGradeRemark(grade?: string): string {
  if (!grade) return 'Essential Repeat';
  const normalized = grade.trim().toUpperCase();
  switch (normalized) {
    case 'A1':
      return 'Outstanding';
    case 'A2':
      return 'Excellent';
    case 'B1':
      return 'Very Good';
    case 'B2':
      return 'Good';
    case 'C1':
      return 'Fair';
    case 'C2':
      return 'Average';
    case 'D':
      return 'Pass';
    case 'E':
    case 'F':
    case 'E/F':
    case 'E1':
    case 'E2':
      return 'Essential Repeat';
    default:
      return 'Essential Repeat';
  }
}

/**
 * Returns PASS or FAIL status for a given letter grade string.
 */
export function getGradeStatus(grade?: string): 'PASS' | 'FAIL' {
  if (!grade) return 'FAIL';
  const normalized = grade.trim().toUpperCase();
  if (['E', 'F', 'E/F', 'E1', 'E2'].includes(normalized)) {
    return 'FAIL';
  }
  return 'PASS';
}
