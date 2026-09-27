/**
 * Centralized Grading System & Evaluation Rules
 * RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR
 *
 * EXACT Grade Configuration:
 * | Grade | Percentage | Grade Point | Remark           | Status   |
 * | A1    | 91–100%    |          10 | Outstanding      | PASS     |
 * | A2    | 81–90%     |           9 | Excellent        | PASS     |
 * | B1    | 71–80%     |           8 | Very Good        | PASS     |
 * | B2    | 61–70%     |           7 | Good             | PASS     |
 * | C1    | 51–60%     |           6 | Fair             | PASS     |
 * | C2    | 41–50%     |           5 | Average          | PASS     |
 * | D     | 33–40%     |           4 | Pass             | PASS     |
 * | E/F   | 0–32%      |           0 | Essential Repeat | FAIL     |
 *
 * Critical Rules:
 *  - 32% = FAIL
 *  - 32.99% = FAIL
 *  - 33% = PASS
 *  - 33% or above = PASS
 *  - E/F status is strictly FAIL
 */

import { GradeDefinition } from '../types';

export type GradeType = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2' | 'D' | 'E/F';
export type GradeRemark =
  | 'Outstanding'
  | 'Excellent'
  | 'Very Good'
  | 'Good'
  | 'Fair'
  | 'Average'
  | 'Pass'
  | 'Essential Repeat';
export type GradeStatus = 'PASS' | 'FAIL';

export interface EvaluationResult {
  grade: GradeType;
  gradeDisplay: GradeType;
  gradePoint: number;
  remark: GradeRemark;
  status: GradeStatus;
  percentage: number;
}

export const OFFICIAL_GRADING_SYSTEM: GradeDefinition[] = [
  {
    id: 'grd-1',
    grade: 'A1',
    minPercentage: 91,
    maxPercentage: 100,
    gradePoint: 10,
    remark: 'Outstanding',
    description: 'Outstanding',
    status: 'PASS',
    academicSession: '2026-2027',
  },
  {
    id: 'grd-2',
    grade: 'A2',
    minPercentage: 81,
    maxPercentage: 90,
    gradePoint: 9,
    remark: 'Excellent',
    description: 'Excellent',
    status: 'PASS',
    academicSession: '2026-2027',
  },
  {
    id: 'grd-3',
    grade: 'B1',
    minPercentage: 71,
    maxPercentage: 80,
    gradePoint: 8,
    remark: 'Very Good',
    description: 'Very Good',
    status: 'PASS',
    academicSession: '2026-2027',
  },
  {
    id: 'grd-4',
    grade: 'B2',
    minPercentage: 61,
    maxPercentage: 70,
    gradePoint: 7,
    remark: 'Good',
    description: 'Good',
    status: 'PASS',
    academicSession: '2026-2027',
  },
  {
    id: 'grd-5',
    grade: 'C1',
    minPercentage: 51,
    maxPercentage: 60,
    gradePoint: 6,
    remark: 'Fair',
    description: 'Fair',
    status: 'PASS',
    academicSession: '2026-2027',
  },
  {
    id: 'grd-6',
    grade: 'C2',
    minPercentage: 41,
    maxPercentage: 50,
    gradePoint: 5,
    remark: 'Average',
    description: 'Average',
    status: 'PASS',
    academicSession: '2026-2027',
  },
  {
    id: 'grd-7',
    grade: 'D',
    minPercentage: 33,
    maxPercentage: 40,
    gradePoint: 4,
    remark: 'Pass',
    description: 'Pass',
    status: 'PASS',
    academicSession: '2026-2027',
  },
  {
    id: 'grd-8',
    grade: 'E/F',
    minPercentage: 0,
    maxPercentage: 32,
    gradePoint: 0,
    remark: 'Essential Repeat',
    description: 'Essential Repeat',
    status: 'FAIL',
    academicSession: '2026-2027',
  },
];

export const GRADING_SCALE_RULES = OFFICIAL_GRADING_SYSTEM;

/**
 * Calculates grade, grade point, remark, and status from obtained marks or raw percentage.
 * Critical Rule:
 *  - 32% = FAIL
 *  - 32.99% = FAIL
 *  - 33% = PASS
 *  - 33% or above = PASS
 *  - E/F = FAIL
 */
export function calculateEvaluation(obtainedOrPct: number, maxMarks?: number): EvaluationResult {
  let pct: number;
  if (maxMarks !== undefined && maxMarks > 0) {
    pct = (obtainedOrPct / maxMarks) * 100;
  } else {
    pct = obtainedOrPct;
  }

  const roundedPct = Math.round(pct * 100) / 100;

  if (pct >= 91) {
    return {
      grade: 'A1',
      gradeDisplay: 'A1',
      gradePoint: 10,
      remark: 'Outstanding',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (pct >= 81) {
    return {
      grade: 'A2',
      gradeDisplay: 'A2',
      gradePoint: 9,
      remark: 'Excellent',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (pct >= 71) {
    return {
      grade: 'B1',
      gradeDisplay: 'B1',
      gradePoint: 8,
      remark: 'Very Good',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (pct >= 61) {
    return {
      grade: 'B2',
      gradeDisplay: 'B2',
      gradePoint: 7,
      remark: 'Good',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (pct >= 51) {
    return {
      grade: 'C1',
      gradeDisplay: 'C1',
      gradePoint: 6,
      remark: 'Fair',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (pct >= 41) {
    return {
      grade: 'C2',
      gradeDisplay: 'C2',
      gradePoint: 5,
      remark: 'Average',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  if (pct >= 33) {
    return {
      grade: 'D',
      gradeDisplay: 'D',
      gradePoint: 4,
      remark: 'Pass',
      status: 'PASS',
      percentage: roundedPct,
    };
  }
  // Strictly FAIL for < 33% (including 32% and 32.99%)
  return {
    grade: 'E/F',
    gradeDisplay: 'E/F',
    gradePoint: 0,
    remark: 'Essential Repeat',
    status: 'FAIL',
    percentage: roundedPct,
  };
}

/**
 * Returns Grade Point (10, 9, 8, 7, 6, 5, 4, or 0) for a given letter grade string.
 * E/F, E, F → 0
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
    case 'E/F':
    case 'E':
    case 'F':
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
export function getGradeRemark(grade?: string): GradeRemark {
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
    case 'E/F':
    case 'E':
    case 'F':
    case 'E1':
    case 'E2':
      return 'Essential Repeat';
    default:
      return 'Essential Repeat';
  }
}

/**
 * Returns PASS or FAIL status for a given letter grade string or percentage.
 * E/F, E, F → FAIL
 */
export function getGradeStatus(gradeOrPct?: string | number): GradeStatus {
  if (typeof gradeOrPct === 'number') {
    return gradeOrPct >= 33 ? 'PASS' : 'FAIL';
  }
  if (!gradeOrPct) return 'FAIL';
  const normalized = gradeOrPct.trim().toUpperCase();
  if (['E/F', 'E', 'F', 'E1', 'E2', 'FAIL'].includes(normalized)) {
    return 'FAIL';
  }
  if (['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'D', 'PASS'].includes(normalized)) {
    return 'PASS';
  }
  return 'FAIL';
}

/**
 * Computes Cumulative Grade Point Average (CGPA / GPA) across a collection of subject evaluations.
 * Weighted by subject credit or simple mean of Grade Points.
 * Any subject with FAIL (< 33% or E/F) yields 0 points for that subject and marks status as FAIL.
 */
export function calculateGPA(
  marksList: { marksObtained: number; maxMarks: number; gradePoint?: number; credits?: number }[]
): { gpa: number; totalCredits: number; status: GradeStatus } {
  if (!marksList || marksList.length === 0) {
    return { gpa: 0, totalCredits: 0, status: 'FAIL' };
  }

  let totalWeightedPoints = 0;
  let totalCredits = 0;
  let hasFailedSubject = false;

  for (const m of marksList) {
    const credits = m.credits || 1;
    const evalRes = calculateEvaluation(m.marksObtained, m.maxMarks);
    if (evalRes.status === 'FAIL') {
      hasFailedSubject = true;
    }
    const points = evalRes.status === 'FAIL' ? 0 : (m.gradePoint !== undefined ? m.gradePoint : evalRes.gradePoint);
    totalWeightedPoints += points * credits;
    totalCredits += credits;
  }

  const gpa = totalCredits > 0 ? Math.round((totalWeightedPoints / totalCredits) * 10) / 10 : 0;
  return {
    gpa,
    totalCredits,
    status: hasFailedSubject ? 'FAIL' : 'PASS',
  };
}

/**
 * Calculates Promotional Status based on percentage.
 * 32% → FAIL (Essential Repeat)
 * 32.99% → FAIL (Essential Repeat)
 * 33% → PASS (Promoted to Next Class)
 * 33% or above → PASS (Promoted to Next Class)
 */
export function getPromotionalStatus(
  obtainedOrPct: number,
  maxMarks?: number
): { status: GradeStatus; badgeText: string; remark: string; isPromoted: boolean } {
  const evalRes = calculateEvaluation(obtainedOrPct, maxMarks);
  if (evalRes.status === 'PASS') {
    return {
      status: 'PASS',
      badgeText: 'PASS / PROMOTED',
      remark: 'Promoted to the next academic level',
      isPromoted: true,
    };
  }
  return {
    status: 'FAIL',
    badgeText: 'FAIL / ESSENTIAL REPEAT',
    remark: 'Essential repeat required. Not qualified for promotion.',
    isPromoted: false,
  };
}

