/**
 * Pure helpers for the teacher attendance screen: one lean roster + today's marks for a class section, and
 * the small store that makes "Save attendance" safe to retry.
 *
 * No Express, database or file access here, so every rule can be tested with plain arrays.
 */
import { createHash } from 'node:crypto';

export interface RosterStudent {
  id: string;
  name: string;
  rollNumber?: string;
  admissionNumber?: string;
  classId?: string;
  className?: string;
  section?: string;
  status?: string;
}

export interface RosterAttendanceRecord {
  id?: string;
  studentId: string;
  status: string;
  date: string;
  classId?: string;
  section?: string;
  remarks?: string;
  checkInTime?: string;
  markedAt?: string;
}

export interface RosterClass {
  id: string;
  name: string;
}

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Class given as an id or a name -> the class row (or null when it does not exist). */
export function resolveClass<C extends RosterClass>(classes: C[], classKey: string): C | null {
  const k = String(classKey || '').trim().toLowerCase();
  if (!k) return null;
  return classes.find((c) => String(c.id).toLowerCase() === k || String(c.name).toLowerCase() === k) || null;
}

/** "2", "10", "A12" ordered the way a register is read: by number first, then text. */
function rollOrder(a: RosterStudent, b: RosterStudent): number {
  const na = parseInt(String(a.rollNumber ?? ''), 10);
  const nb = parseInt(String(b.rollNumber ?? ''), 10);
  const hasA = Number.isFinite(na);
  const hasB = Number.isFinite(nb);
  if (hasA && hasB && na !== nb) return na - nb;
  if (hasA !== hasB) return hasA ? -1 : 1;
  return String(a.name || '').localeCompare(String(b.name || ''), 'en', { sensitivity: 'base' });
}

export interface BuildRosterInput {
  students: RosterStudent[];
  attendance: RosterAttendanceRecord[];
  classes: RosterClass[];
  classId: string;
  section: string;
  date: string;
  /** Session the register is for; echoed back in the payload. */
  academicSession?: string;
  /** Same rule the save endpoint uses, so the list and the save always agree on who is eligible. */
  isEligible: (student: RosterStudent) => boolean;
}

export interface RosterPayload {
  classId: string;
  className: string;
  section: string;
  date: string;
  /** Academic session the register belongs to (only students enrolled in it are listed). */
  academicSession?: string;
  students: Array<Pick<RosterStudent, 'id' | 'name' | 'rollNumber' | 'admissionNumber'>>;
  attendance: Array<Pick<RosterAttendanceRecord, 'studentId' | 'status' | 'remarks' | 'checkInTime' | 'markedAt'>>;
  /** Counts of the listed students only, so a screen never has to count a longer list itself. */
  counts: RosterCounts;
  rev: string;
}

export interface RosterCounts {
  total: number;
  present: number;
  absent: number;
  late: number;
  leave: number;
  notMarked: number;
}

export function countRoster(total: number, marks: Array<{ status: string }>): RosterCounts {
  const c: RosterCounts = { total, present: 0, absent: 0, late: 0, leave: 0, notMarked: 0 };
  for (const m of marks) {
    const st = String(m.status || '').toUpperCase();
    if (st === 'PRESENT') c.present++;
    else if (st === 'ABSENT') c.absent++;
    else if (st === 'LATE') c.late++;
    else if (st === 'LEAVE') c.leave++;
  }
  c.notMarked = Math.max(0, total - c.present - c.absent - c.late - c.leave);
  return c;
}

/** Revision of what the screen shows. Same revision = the phone already has exactly this data. */
export function rosterRevision(
  students: Array<{ id: string; name?: string; rollNumber?: string; admissionNumber?: string }>,
  records: Array<{ studentId: string; status: string; remarks?: string; checkInTime?: string; markedAt?: string }>
): string {
  const h = createHash('sha1');
  for (const s of students) h.update(`${s.id}|${s.name || ''}|${s.rollNumber || ''}|${s.admissionNumber || ''};`);
  h.update('#');
  for (const r of records) h.update(`${r.studentId}|${r.status}|${r.remarks || ''}|${r.checkInTime || ''}|${r.markedAt || ''};`);
  return h.digest('hex').slice(0, 16);
}

/**
 * Eligible students of one class section plus the marks saved for the date.
 * One pass over the students and one pass over that day's records (a Set/Map, never a nested scan).
 */
export function buildClassRoster(input: BuildRosterInput): RosterPayload {
  const cls = resolveClass(input.classes, input.classId);
  const canonId = cls ? String(cls.id) : String(input.classId);
  const canonName = cls ? String(cls.name).toLowerCase() : String(input.classId).toLowerCase();
  const sec = String(input.section || '').trim().toUpperCase();

  const roster = input.students
    .filter((s) => {
      const inClass = String(s.classId || '') === canonId || String(s.className || '').toLowerCase() === canonName;
      if (!inClass) return false;
      if (String(s.section || 'A').trim().toUpperCase() !== sec) return false;
      return input.isEligible(s);
    })
    .sort(rollOrder);

  const ids = new Set(roster.map((s) => s.id));
  const seen = new Set<string>();
  const marks: RosterPayload['attendance'] = [];
  for (const a of input.attendance) {
    if (a.date !== input.date || !ids.has(a.studentId) || seen.has(a.studentId)) continue;
    seen.add(a.studentId);
    marks.push({ studentId: a.studentId, status: a.status, remarks: a.remarks || '', checkInTime: a.checkInTime, markedAt: a.markedAt });
  }

  const students = roster.map((s) => ({ id: s.id, name: s.name, rollNumber: s.rollNumber, admissionNumber: s.admissionNumber }));
  return {
    classId: canonId,
    className: cls ? String(cls.name) : String(input.classId),
    section: sec,
    date: input.date,
    academicSession: input.academicSession,
    students,
    attendance: marks,
    counts: countRoster(students.length, marks),
    rev: rosterRevision(students, marks),
  };
}

/**
 * Remembers the result of a save for a few minutes. The phone sends the same requestId when it retries
 * (slow network, timeout, app restart), and the retry gets the first answer instead of saving again.
 */
export class IdempotencyStore<T = unknown> {
  private items = new Map<string, { at: number; value: T }>();
  constructor(
    private readonly ttlMs = 10 * 60 * 1000,
    private readonly maxItems = 500,
    private readonly now: () => number = Date.now
  ) {}

  get(key: string): T | undefined {
    const e = this.items.get(key);
    if (!e) return undefined;
    if (this.now() - e.at > this.ttlMs) {
      this.items.delete(key);
      return undefined;
    }
    return e.value;
  }

  set(key: string, value: T): void {
    this.items.delete(key);
    this.items.set(key, { at: this.now(), value });
    while (this.items.size > this.maxItems) {
      const oldest = this.items.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.items.delete(oldest);
    }
  }
}

/** requestId from the phone: a short token, or '' when absent/invalid (old app versions send none). */
export function cleanRequestId(v: unknown): string {
  const s = typeof v === 'string' ? v.trim() : '';
  return /^[A-Za-z0-9._:-]{8,80}$/.test(s) ? s : '';
}
