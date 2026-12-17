/**
 * Which students belong to the current academic session. One rule for the Dashboard (server) and the
 * Students module (website), so both show the same "Active Students" number. No browser imports.
 *
 * A student belongs to the current session when their record has no session, or a session with the
 * same starting year ("2026-27" and "2026-2027" are the same session).
 */
import { canStudentDo } from './studentStatus';

/** Start year of a session name ("2026-2027" → "2026"), or the cleaned text when there is none. */
export function sessionKey(name?: string | null): string {
  const raw = String(name ?? '').trim().replace(/^session-/i, '');
  const m = raw.match(/(\d{4})/);
  return m ? m[1] : raw.toLowerCase().replace(/\s+/g, '');
}

export function sameSession(a?: string | null, b?: string | null): boolean {
  return sessionKey(a) === sessionKey(b);
}

export function inCurrentSession(student: { academicSession?: string | null }, currentSession: string): boolean {
  return !student.academicSession || sameSession(student.academicSession, currentSession);
}

/** Statuses that count as "inactive" on the Students module. */
export const INACTIVE_STUDENT_STATUSES = ['INACTIVE', 'SUSPENDED', 'WITHDRAWN', 'TRANSFERRED', 'GRADUATED'];

export interface StudentCounts {
  /** Students of the current session (any status). */
  total: number;
  /** ACTIVE students of the current session: the Dashboard's "Active Students". */
  active: number;
  inactive: number;
  /** Admitted on or after the session's start date (or, without dates, saved in the session). */
  newlyAdmitted: number;
  /** ACTIVE students saved under another session, by session name. Not counted above. */
  otherSession: { session: string; count: number }[];
  otherSessionIds: string[];
}

export function countStudents(
  students: Array<{ id: string; status?: string; academicSession?: string | null; admissionDate?: string | null }>,
  currentSession: string,
  sessionStartDate?: string | null
): StudentCounts {
  let total = 0;
  let active = 0;
  let inactive = 0;
  let newlyAdmitted = 0;
  const other = new Map<string, number>();
  const otherIds: string[] = [];
  for (const s of students) {
    const status = String(s.status || '').toUpperCase();
    if (!inCurrentSession(s, currentSession)) {
      if (status === 'ACTIVE') {
        other.set(String(s.academicSession), (other.get(String(s.academicSession)) || 0) + 1);
        otherIds.push(s.id);
      }
      continue;
    }
    total++;
    if (status === 'ACTIVE') active++;
    else if (INACTIVE_STUDENT_STATUSES.includes(status)) inactive++;
    const adm = String(s.admissionDate || '').slice(0, 10);
    if (sessionStartDate ? adm >= String(sessionStartDate).slice(0, 10) : !!s.academicSession) newlyAdmitted++;
  }
  return {
    total,
    active,
    inactive,
    newlyAdmitted,
    otherSession: Array.from(other, ([session, count]) => ({ session, count })).sort((a, b) => b.count - a.count),
    otherSessionIds: otherIds,
  };
}

/** True when `name` starts after the current session (an advance admission). */
export function isUpcomingSession(name: string | null | undefined, currentSession: string): boolean {
  const a = Number(sessionKey(name));
  const c = Number(sessionKey(currentSession));
  return Number.isFinite(a) && Number.isFinite(c) && a > c;
}

/**
 * First day of a session: its saved start date when that is in the session's own start year,
 * otherwise 1 April of that year (a start date typed for the wrong year is ignored).
 */
export function sessionStartDate(name: string | null | undefined, startDate?: string | null): string {
  const k = sessionKey(name);
  const d = String(startDate || '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(d) && (!/^\d{4}$/.test(k) || d.startsWith(k))) return d;
  return /^\d{4}$/.test(k) ? `${k}-04-01` : d;
}

export interface AdmissionSessionOption {
  name: string;
  startDate: string;
  upcoming: boolean;
}

/**
 * Sessions a new admission can be saved in: the current session and the upcoming ones set up in
 * School Settings (oldest first). Start date falls back to 1 April of the session's year.
 */
export function admissionSessionOptions(
  sessions: Array<{ name: string; startDate?: string | null }>,
  currentSession: string
): AdmissionSessionOption[] {
  const seen = new Set<string>();
  const out: AdmissionSessionOption[] = [];
  const add = (name: string, startDate?: string | null) => {
    const k = sessionKey(name);
    if (!name || seen.has(k)) return;
    seen.add(k);
    out.push({ name, startDate: sessionStartDate(name, startDate), upcoming: isUpcomingSession(name, currentSession) });
  };
  const cur = sessions.find((s) => sameSession(s.name, currentSession));
  add(cur?.name || currentSession, cur?.startDate);
  sessions.filter((s) => isUpcomingSession(s.name, currentSession)).forEach((s) => add(s.name, s.startDate));
  return out.sort((a, b) => sessionKey(a.name).localeCompare(sessionKey(b.name), 'en', { numeric: true }));
}

// ---------------------------------------------------------------------------------------------
// Sessions created in Academics: choosing one (promotion, attendance) and who is enrolled in it
// ---------------------------------------------------------------------------------------------

/** A session as saved in Academics (School Settings → academicSessions). */
export interface SavedSession {
  name: string;
  startDate?: string | null;
  endDate?: string | null;
  status?: string | null;
}

/** Flat on purpose (not a union): the repo's tsconfig is not strict, so a union would not narrow on `ok`. */
export interface SessionChoice {
  ok: boolean;
  /** The session's name as Academics saved it ('' when refused). */
  session: string;
  /** Why it was refused ('' when accepted). */
  error: string;
}

/** The Academics session that `name` refers to ("2027-28" and "2027-2028" are the same session). */
export function findSavedSession<T extends { name?: string | null }>(
  sessions: T[] | null | undefined,
  name?: string | null
): T | undefined {
  const k = sessionKey(name);
  if (!k) return undefined;
  return (sessions || []).find((s) => sessionKey(s?.name) === k);
}

/**
 * Validates a session picked for a screen or API call against the sessions created in Academics.
 * Nothing is invented: an empty choice means the current session, and a name that Academics does not
 * know is refused. Returns the session's name exactly as Academics saved it.
 */
export function resolveSessionChoice(
  requested: string | null | undefined,
  sessions: SavedSession[] | null | undefined,
  currentSession: string
): SessionChoice {
  const asked = String(requested ?? '').trim();
  if (!asked) return { ok: true, session: currentSession, error: '' };
  const saved = findSavedSession(sessions, asked);
  if (saved) return { ok: true, session: saved.name, error: '' };
  // The active session is always valid even when an older settings copy lacks its row.
  if (sameSession(asked, currentSession)) return { ok: true, session: currentSession, error: '' };
  return { ok: false, session: '', error: `Academic session "${asked}" is not set up in Academics.` };
}

/** Exact session name (ignoring case and spaces), or its short form: "2027-28" is "2027-2028". */
function isSameSessionName(saved: string | null | undefined, asked: string): boolean {
  const a = String(saved ?? '').replace(/\s+/g, '').toLowerCase();
  const b = String(asked ?? '').replace(/\s+/g, '').toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  const full = a.match(/^(\d{4})-(\d{4})$/);
  const short = b.match(/^(\d{4})-(\d{2})$/);
  return !!full && !!short && full[1] === short[1] && full[2].slice(2) === short[2];
}

/**
 * Promotion target: must be a session created in Academics and must not be older than the current
 * session (students are never promoted back into the past).
 */
export function validatePromotionSession(
  requested: string | null | undefined,
  sessions: SavedSession[] | null | undefined,
  currentSession: string
): SessionChoice {
  const asked = String(requested ?? '').trim();
  if (!asked) return { ok: false, session: '', error: 'Choose the new session from the list of sessions created in Academics.' };
  // Stricter than the start-year match used elsewhere: only the exact name, or its short form ("2027-28"),
  // is accepted. "2027-2099" must not silently become "2027-2028".
  const saved = (sessions || []).find((s) => isSameSessionName(s?.name, asked));
  if (!saved) {
    return { ok: false, session: '', error: `Academic session "${asked}" has not been created in Academics. Create it there first, then promote.` };
  }
  const target = Number(sessionKey(saved.name));
  const current = Number(sessionKey(currentSession));
  if (Number.isFinite(target) && Number.isFinite(current) && target < current) {
    return { ok: false, session: '', error: `Students cannot be promoted into the past session ${saved.name}.` };
  }
  return { ok: true, session: saved.name, error: '' };
}

/**
 * Sessions the Promote forms offer: only sessions created in Academics, from the current session
 * onwards (oldest first). Nothing is generated from a pattern.
 */
export function promotionSessionOptions(sessions: SavedSession[] | null | undefined, currentSession: string): SavedSession[] {
  const cur = Number(sessionKey(currentSession));
  const seen = new Set<string>();
  const out: SavedSession[] = [];
  for (const s of sessions || []) {
    const k = sessionKey(s?.name);
    if (!s?.name || !k || seen.has(k)) continue;
    const y = Number(k);
    if (Number.isFinite(cur) && Number.isFinite(y) && y < cur) continue;
    seen.add(k);
    out.push(s);
  }
  return out.sort((a, b) => sessionKey(a.name).localeCompare(sessionKey(b.name), 'en', { numeric: true }));
}

/** The session a promotion most naturally goes to: the first one after the current session, if Academics has it. */
export function defaultPromotionSession(options: SavedSession[], currentSession: string): string {
  const next = options.find((s) => isUpcomingSession(s.name, currentSession));
  return next?.name || '';
}

/**
 * Who may be on the attendance register of `session`: a student whose status allows attendance AND who is
 * enrolled in that session. A student promoted or admitted into a LATER session is not on this session's
 * register, even though their profile already shows the new class.
 */
export function isAttendanceEligible(
  student: { status?: unknown; academicSession?: string | null },
  session: string
): boolean {
  return canStudentDo(student as any, 'attendance') && inCurrentSession(student, session);
}

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();

/**
 * True for an attendance mark saved against a student's FUTURE enrollment: the student now belongs to a
 * later session and the mark carries the class and section they were moved to. Such marks (made by the old
 * register that listed promoted students) are left in the database untouched, but they do not belong to
 * the current session's counts or lists. A mark made in the class the student really attended stays.
 */
export function isFutureEnrollmentMark(
  record: { classId?: string | null; className?: string | null; section?: string | null },
  student: { classId?: string | null; className?: string | null; section?: string | null; academicSession?: string | null } | undefined,
  currentSession: string
): boolean {
  if (!student?.academicSession || !isUpcomingSession(student.academicSession, currentSession)) return false;
  const rc = norm(record.classId || record.className);
  const sameClass = !!rc && (rc === norm(student.classId) || rc === norm(student.className));
  const sameSection = (norm(record.section) || 'a') === (norm(student.section) || 'a');
  return sameClass && sameSection;
}

/**
 * Attendance rows that belong to `currentSession` for lists and counts. Nothing is deleted: history of
 * earlier sessions and of students since promoted stays; only marks saved against a future enrollment
 * (see isFutureEnrollmentMark) are left out.
 */
export function attendanceForSession<R extends { studentId: string; classId?: string | null; section?: string | null }>(
  records: R[],
  studentsById: Map<string, { classId?: string | null; className?: string | null; section?: string | null; academicSession?: string | null }>,
  currentSession: string
): R[] {
  return records.filter((r) => !isFutureEnrollmentMark(r, studentsById.get(r.studentId), currentSession));
}
