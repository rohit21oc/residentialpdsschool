/**
 * Examination shifts. A shift is saved on each paper of the timetable (`shift`, next to `startTime` / `endTime`),
 * so admit cards and schedule views print exactly what was saved. Papers saved before shifts existed have no
 * `shift` and keep showing their timing alone. Marksheets and results never read any of this.
 */
import type { ExamScheduleItem } from '../types';

export interface ExamShift {
  name: string;
  startTime: string;
  endTime: string;
}

/** Names offered by default. Their timings are always entered by the school. */
export const PRESET_SHIFT_NAMES = ['Morning', 'Afternoon'];
export const MAX_SHIFT_NAME = 40;

export const normalizeShiftName = (value: unknown): string =>
  String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_SHIFT_NAME).trim();

const sameShift = (a: unknown, b: unknown) => normalizeShiftName(a).toLowerCase() === normalizeShiftName(b).toLowerCase();

/** "10:00 AM - 01:00 PM", the single time that was saved, or "" when none was. */
export function formatExamTiming(paper: { startTime?: string; endTime?: string }): string {
  const start = String(paper.startTime ?? '').trim();
  const end = String(paper.endTime ?? '').trim();
  return start && end ? `${start} - ${end}` : start || end;
}

/** The shifts to offer when editing an exam: the presets, then the custom ones its saved papers use. */
export function shiftsFromSchedule(schedule: ExamScheduleItem[] | undefined): ExamShift[] {
  const shifts: ExamShift[] = PRESET_SHIFT_NAMES.map((name) => ({ name, startTime: '', endTime: '' }));
  for (const paper of schedule || []) {
    const name = normalizeShiftName(paper.shift);
    if (!name) continue;
    let shift = shifts.find((s) => sameShift(s.name, name));
    if (!shift) shifts.push((shift = { name, startTime: '', endTime: '' }));
    if (!shift.startTime && !shift.endTime) Object.assign(shift, { startTime: paper.startTime || '', endTime: paper.endTime || '' });
  }
  return shifts;
}

export const hasShiftName = (shifts: ExamShift[], name: string): boolean => shifts.some((s) => sameShift(s.name, name));

/** True when papers of one shift were saved with different timings (allowed, but worth showing the admin). */
export function shiftTimingsDiffer(schedule: ExamScheduleItem[], name: string): boolean {
  return new Set(schedule.filter((p) => p.shift && sameShift(p.shift, name)).map(formatExamTiming)).size > 1;
}

/** Puts a paper in a shift and gives it that shift's timing. "No shift" leaves the timing as it was. */
export function assignShift(paper: ExamScheduleItem, name: string, shifts: ExamShift[]): ExamScheduleItem {
  if (!normalizeShiftName(name)) return { ...paper, shift: '' };
  const shift = shifts.find((s) => sameShift(s.name, name));
  if (!shift) return { ...paper, shift: normalizeShiftName(name) };
  return { ...paper, shift: shift.name, startTime: shift.startTime, endTime: shift.endTime };
}

/** A change to a shift's timing applies to every paper in that shift. */
export function retimeShift(
  schedule: ExamScheduleItem[],
  name: string,
  field: 'startTime' | 'endTime',
  value: string
): ExamScheduleItem[] {
  return schedule.map((p) => (p.shift && sameShift(p.shift, name) ? { ...p, [field]: value } : p));
}
