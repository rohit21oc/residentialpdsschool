/**
 * Report Card Evaluation & Calculation Rules
 * RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR
 *
 * Implements CBSE scholastic assessment 9-point evaluation grading scale,
 * subject-wise pass/fail criteria, and promotional result determination.
 */

export interface CbseSubjectEvaluation {
  percentage: number;
  grade: string;
  gradePoint: number;
  status: 'PASS' | 'FAIL';
  remark: string;
}

/**
 * Standard CBSE 9-Point Grading Scale:
 *   91% - 100% : A1 (Outstanding)
 *   81% - 90%  : A2 (Excellent)
 *   71% - 80%  : B1 (Very Good)
 *   61% - 70%  : B2 (Good)
 *   51% - 60%  : C1 (Above Average)
 *   41% - 50%  : C2 (Average)
 *   33% - 40%  : D  (Pass / Satisfactory)
 *   < 33%      : E  (Needs Improvement / Compartment)
 */
export function computeCbseEvaluation(obtained: number, max: number): CbseSubjectEvaluation {
  if (max <= 0) {
    return { percentage: 0, grade: 'E', gradePoint: 0, status: 'FAIL', remark: 'Needs Improvement' };
  }
  const pct = Math.round((obtained / max) * 1000) / 10;
  if (pct >= 91) return { percentage: pct, grade: 'A1', gradePoint: 10, status: 'PASS', remark: 'Outstanding Performance' };
  if (pct >= 81) return { percentage: pct, grade: 'A2', gradePoint: 9, status: 'PASS', remark: 'Excellent' };
  if (pct >= 71) return { percentage: pct, grade: 'B1', gradePoint: 8, status: 'PASS', remark: 'Very Good' };
  if (pct >= 61) return { percentage: pct, grade: 'B2', gradePoint: 7, status: 'PASS', remark: 'Good' };
  if (pct >= 51) return { percentage: pct, grade: 'C1', gradePoint: 6, status: 'PASS', remark: 'Above Average' };
  if (pct >= 41) return { percentage: pct, grade: 'C2', gradePoint: 5, status: 'PASS', remark: 'Average' };
  if (pct >= 33) return { percentage: pct, grade: 'D', gradePoint: 4, status: 'PASS', remark: 'Pass / Satisfactory' };
  return { percentage: pct, grade: 'E', gradePoint: 0, status: 'FAIL', remark: 'Needs Improvement / Compartment' };
}

/**
 * Filter examinations strictly by chosen academic session.
 */
export function filterExamsBySession<T extends { academicSession?: string }>(exams: T[], session: string): T[] {
  if (!session) return exams;
  return exams.filter((e) => !e.academicSession || e.academicSession === session);
}
