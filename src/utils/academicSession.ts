/**
 * Which students belong to the current academic session. One rule for the Dashboard (server) and the
 * Students module (website), so both show the same "Active Students" number. No browser imports.
 *
 * A student belongs to the current session when their record has no session, or a session with the
 * same starting year ("2026-27" and "2026-2027" are the same session).
 */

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
