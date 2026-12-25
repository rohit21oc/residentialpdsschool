/**
 * Switches the existing Student Profile "Exam Fee" head back on. Pure functions;
 * scripts/enable-exam-fee.ts reads and saves. Only `feeProfile.feeHeads[].selected`
 * and the two totals derived from it change. No bill is created or edited here.
 */
import { feeProfileTotals, isExamHead, isMonthlyHead, normalizeFeeHeads } from '../../src/utils/feeProfileEdit';
import { sameSession } from '../../src/utils/academicSession';
import { canStudentDo } from '../../src/utils/studentStatus';

/** The head billing reads (same test as examFeeForStudentServer in server.ts). */
export function examHeadIndex(heads: any[]): number {
  return heads.findIndex(
    (h) => isExamHead(h?.head) && (h.category === 'EXAMINATION' || /year|annual|exam/i.test(String(h.frequency || ''))),
  );
}

/** A copy of the profile with the Exam Fee head on, or null when it is not switched off. */
export function enableExamFee(feeProfile: any, now: string): any | null {
  const heads: any[] = Array.isArray(feeProfile?.feeHeads) ? feeProfile.feeHeads : [];
  const i = examHeadIndex(heads);
  if (i === -1 || heads[i].selected) return null;
  const next = heads.map((h, n) => (n === i ? { ...h, selected: true } : h));
  const before: any = feeProfileTotals(normalizeFeeHeads(heads));
  const after: any = feeProfileTotals(normalizeFeeHeads(next));
  const totals: Record<string, number> = {};
  // Add only this head's difference, so other stored totals are not recalculated.
  for (const key of Object.keys(after)) {
    const diff = after[key] - before[key];
    if (diff && typeof feeProfile[key] === 'number') totals[key] = Math.round((feeProfile[key] + diff) * 100) / 100;
  }
  return { ...feeProfile, ...totals, feeHeads: next, updatedAt: now };
}

export interface EnablePlan {
  changes: { student: any; feeProfile: any }[];
  alreadyOn: number;
  /** Switched off but left alone, with the reason. */
  skipped: { student: any; reason: string }[];
}

export function planExamFeeEnable(students: any[], classes: any[], session: string, now: string): EnablePlan {
  const active = classes.filter((c) => String(c.status || 'ACTIVE').toUpperCase() === 'ACTIVE');
  const plan: EnablePlan = { changes: [], alreadyOn: 0, skipped: [] };
  for (const student of students) {
    const feeProfile = enableExamFee(student.feeProfile, now);
    if (!feeProfile) {
      plan.alreadyOn++;
      continue;
    }
    const head = student.feeProfile.feeHeads[examHeadIndex(student.feeProfile.feeHeads)];
    let reason = '';
    if (String(student.status || 'ACTIVE').toUpperCase() !== 'ACTIVE' || !canStudentDo(student, 'feeGeneration')) {
      reason = `status ${student.status}`;
    } else if (student.academicSession && !sameSession(student.academicSession, session)) {
      reason = `session ${student.academicSession}`;
    } else if (!active.some((c) => c.id === student.classId || c.name === student.className)) {
      reason = 'not in an active class';
    } else if (isMonthlyHead(head)) {
      reason = 'Exam Fee head is set up as monthly: switching it on would add a monthly charge, check by hand';
    }
    if (reason) plan.skipped.push({ student, reason });
    else plan.changes.push({ student, feeProfile });
  }
  return plan;
}
