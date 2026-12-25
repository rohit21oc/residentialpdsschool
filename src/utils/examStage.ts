/**
 * Two-stage examinations: one record is announced (with its fee) first and timetabled later.
 * Shared by the server (which enforces the rules) and the screens (which show the status).
 */
import { parseExamTime } from './examSchedule';
import { classesWithoutSection, sectionUnavailable } from './classSections';

export const TWO_STAGE = 'TWO_STAGE';

export type ExamStage = 'DRAFT' | 'ANNOUNCED' | 'SCHEDULE_PENDING' | 'SCHEDULED' | 'ADMIT_CARDS_PUBLISHED';

export const EXAM_STAGE_LABELS: Record<ExamStage, string> = {
  DRAFT: 'Draft',
  ANNOUNCED: 'Announced',
  SCHEDULE_PENDING: 'Schedule pending',
  SCHEDULED: 'Scheduled',
  ADMIT_CARDS_PUBLISHED: 'Admit cards published',
};

type ClassLike = { id: string; name: string; sections?: string[] };

export function isTwoStage(exam: any): boolean {
  return exam?.workflow === TWO_STAGE;
}

/** What is still missing before admit cards can be released (empty = complete). */
export function scheduleGaps(exam: any, classes: ClassLike[]): string[] {
  const papers: any[] = Array.isArray(exam?.schedule) ? exam.schedule : [];
  const gaps: string[] = [];
  const examSection = String(exam?.section || 'ALL').toUpperCase();
  // A class that does not have the chosen section has nobody sitting the exam, so it needs no papers.
  const skip = sectionUnavailable(classes as any, exam?.classIds, examSection)
    ? []
    : classesWithoutSection(classes as any, exam?.classIds || [], examSection).map((c) => c.id);
  for (const classId of (exam?.classIds || []) as string[]) {
    const cls = classes.find((c) => c.id === classId || c.name === classId);
    if (cls && skip.includes(cls.id)) continue;
    const mine = papers.filter((p) => p.classId === classId || (cls && (p.classId === cls.id || p.className === cls.name)));
    const covered = new Set(mine.map((p) => String(p.section || 'ALL').toUpperCase()));
    const wanted = examSection !== 'ALL' ? [examSection] : (cls?.sections || []).map((s) => String(s).toUpperCase());
    const complete = covered.has('ALL') || (wanted.length > 0 && wanted.every((s) => covered.has(s)));
    if (!complete) gaps.push(`${cls?.name || classId}: add the papers${covered.size ? ' for every section' : ''}.`);
  }
  for (const p of papers) {
    const label = `${p.className || 'Class'} – ${p.subjectName || 'Subject'}`;
    if (!p.date) gaps.push(`${label}: exam date is missing.`);
    if (parseExamTime(p.startTime) === null || parseExamTime(p.endTime) === null) gaps.push(`${label}: shift timing is missing.`);
    if (!String(p.roomNumber || exam?.roomVenue || '').trim()) gaps.push(`${label}: room is missing.`);
  }
  return gaps;
}

export function examStage(exam: any, classes: ClassLike[]): ExamStage {
  const announcement = isTwoStage(exam);
  if (announcement ? !exam.announcedAt : exam?.status === 'DRAFT') return 'DRAFT';
  if (exam?.admitCardStatus === 'PUBLISHED') return 'ADMIT_CARDS_PUBLISHED';
  const count = Array.isArray(exam?.schedule) ? exam.schedule.length : 0;
  // Exams made the old way have always counted as scheduled once they carry papers.
  if (!announcement) return count ? 'SCHEDULED' : 'SCHEDULE_PENDING';
  if (!count) return 'ANNOUNCED';
  return scheduleGaps(exam, classes).length ? 'SCHEDULE_PENDING' : 'SCHEDULED';
}

/** First and last paper date; empty strings while there are no papers. */
export function scheduleWindow(schedule: any[] | undefined): { startDate: string; endDate: string } {
  const dates = (schedule || []).map((p) => String(p?.date || '')).filter(Boolean).sort();
  return { startDate: dates[0] || '', endDate: dates[dates.length - 1] || '' };
}
