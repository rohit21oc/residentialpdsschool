/**
 * Academic session lifecycle rules. One module for the server (the authority) and the Academics screen
 * (which only displays what the server decides), so both always agree. No browser or server imports.
 *
 *  - ACTIVE   the one running session the whole ERP is bound to. At most one, and one whenever any session exists.
 *  - INACTIVE an upcoming session: it starts after the active session.
 *  - ARCHIVE  a past session: it ended, or it comes before the active session. Kept for history.
 *
 * Categories follow the tenure dates; the only manual choice is WHICH session is active. Nothing here
 * changes or removes a student, attendance, fee or exam record: a session is only a label they point to.
 */
import { sessionKey, findSavedSession } from './academicSession';

export type SessionStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVE';
export type SessionTenure = 'RUNNING' | 'UPCOMING' | 'COMPLETED';

export interface SessionRecord {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status?: string | null;
  description?: string;
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(v: unknown): v is string {
  if (typeof v !== 'string' || !ISO.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

const day = (v?: string | null) => String(v ?? '').slice(0, 10);

/** Where today falls in a session's dates (by date only; says nothing about which session is active). */
export function sessionTenure(s: Pick<SessionRecord, 'startDate' | 'endDate'>, today: string): SessionTenure {
  const start = day(s.startDate);
  const end = day(s.endDate);
  if (end && end < today) return 'COMPLETED';
  if (start && start > today) return 'UPCOMING';
  return 'RUNNING';
}

/**
 * The session that is active. In order: the session named `preferredName` (School Settings'
 * current session), then one already marked ACTIVE, then the one whose dates contain today, then the
 * latest one that has started, then the earliest. Returns null only when there are no sessions.
 */
export function pickActiveSession<T extends SessionRecord>(sessions: T[], today: string, preferredName?: string | null): T | null {
  const list = (sessions || []).filter((s) => s && s.name);
  if (!list.length) return null;
  const byName = preferredName ? list.find((s) => s.name === preferredName) || list.find((s) => sessionKey(s.name) === sessionKey(preferredName)) : undefined;
  if (byName) return byName;
  const marked = list.filter((s) => String(s.status || '').toUpperCase() === 'ACTIVE');
  if (marked.length === 1) return marked[0];
  const pool = marked.length ? marked : list;
  const running = pool.find((s) => day(s.startDate) <= today && today <= day(s.endDate));
  if (running) return running;
  const started = pool.filter((s) => day(s.startDate) <= today).sort((a, b) => day(b.startDate).localeCompare(day(a.startDate)));
  if (started.length) return started[0];
  return [...pool].sort((a, b) => day(a.startDate).localeCompare(day(b.startDate)))[0];
}

/**
 * Gives every session its category. Exactly one is ACTIVE. Any other session is ARCHIVE when it has
 * ended or starts before the active session, and INACTIVE (upcoming) otherwise.
 */
export function categorizeSessions<T extends SessionRecord>(
  sessions: T[],
  today: string,
  preferredActiveName?: string | null
): Array<T & { status: SessionStatus }> {
  const active = pickActiveSession(sessions, today, preferredActiveName);
  return (sessions || []).map((s) => {
    let status: SessionStatus;
    if (active && s.id === active.id) status = 'ACTIVE';
    else if (day(s.endDate) && day(s.endDate) < today) status = 'ARCHIVE';
    else if (active && day(s.startDate) && day(s.startDate) < day(active.startDate)) status = 'ARCHIVE';
    else status = 'INACTIVE';
    return { ...s, status };
  });
}

/** True when categorizing changed any session's stored status. */
export function categoriesChanged(before: SessionRecord[], after: SessionRecord[]): boolean {
  if (before.length !== after.length) return true;
  const was = new Map(before.map((s) => [s.id, String(s.status || '').toUpperCase()]));
  return after.some((s) => was.get(s.id) !== s.status);
}

// ---------------------------------------------------------------------------------------------
// Create / edit validation
// ---------------------------------------------------------------------------------------------

export interface SessionInput {
  name?: string;
  startDate?: string;
  endDate?: string;
}

/** Why a new or edited session is refused (empty list = fine). `selfId` is the session being edited. */
export function validateSessionInput(input: SessionInput, existing: SessionRecord[], selfId?: string): string[] {
  const errors: string[] = [];
  const name = String(input.name ?? '').trim();
  const m = name.match(/^(\d{4})-(\d{4})$/);
  if (!name) errors.push('Session name is required (for example 2027-2028).');
  else if (!m) errors.push('Session name must look like 2027-2028.');
  else if (Number(m[2]) !== Number(m[1]) + 1) errors.push('Session name must cover consecutive years, such as 2027-2028.');

  const startOk = isIsoDate(input.startDate);
  const endOk = isIsoDate(input.endDate);
  if (!startOk || !endOk) errors.push('Enter a valid start date and end date.');
  else if (String(input.startDate) >= String(input.endDate)) errors.push('End date must be after the start date.');
  else if (m && String(input.startDate).slice(0, 4) !== m[1]) errors.push(`A session named ${name} must start in ${m[1]}.`);

  const others = (existing || []).filter((s) => s.id !== selfId);
  if (name && others.some((s) => sessionKey(s.name) === sessionKey(name))) {
    errors.push(`Academic session ${name} already exists.`);
  }
  if (startOk && endOk && String(input.startDate) < String(input.endDate)) {
    const clash = others.find((s) => day(s.startDate) <= String(input.endDate) && String(input.startDate) <= day(s.endDate));
    if (clash) errors.push(`These dates overlap session ${clash.name} (${day(clash.startDate)} to ${day(clash.endDate)}).`);
  }
  return errors;
}

// ---------------------------------------------------------------------------------------------
// Enrollment counts and the guards that depend on them
// ---------------------------------------------------------------------------------------------

/** Records that point at a session by name. They are never touched by session changes. */
export interface SessionHistory {
  attendance: number;
  fees: number;
  exams: number;
  marks: number;
}

export const emptyHistory = (): SessionHistory => ({ attendance: 0, fees: 0, exams: 0, marks: 0 });
export const historyTotal = (h: SessionHistory) => h.attendance + h.fees + h.exams + h.marks;

/**
 * Students enrolled per session, any status (a transferred or withdrawn student is still on that
 * session's roll). A student with no session on the record belongs to the active session, the same
 * rule as inCurrentSession(). Keyed by session id.
 */
export function enrolledBySession(
  students: Array<{ academicSession?: string | null }>,
  sessions: SessionRecord[],
  activeName: string | null | undefined
): Map<string, number> {
  const out = new Map<string, number>(sessions.map((s) => [s.id, 0]));
  for (const st of students || []) {
    const target = st?.academicSession ? findSavedSession(sessions, st.academicSession) : findSavedSession(sessions, activeName || '');
    if (target) out.set(target.id, (out.get(target.id) || 0) + 1);
  }
  return out;
}

/** Number of records (by name) per session id, from rows that carry an `academicSession`. */
export function countBySession(rows: Array<{ academicSession?: string | null }>, sessions: SessionRecord[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of rows || []) {
    if (!r?.academicSession) continue;
    const s = findSavedSession(sessions, r.academicSession);
    if (s) out.set(s.id, (out.get(s.id) || 0) + 1);
  }
  return out;
}

export interface Decision {
  ok: boolean;
  /** Machine-readable reason when refused ('' when ok). */
  code: string;
  message: string;
}
const yes = (): Decision => ({ ok: true, code: '', message: '' });
const no = (code: string, message: string): Decision => ({ ok: false, code, message });

const plural = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/**
 * A session can be deleted only when nothing belongs to it: no enrolled student, not the active session, and no
 * attendance, fee, exam or marks record that names it.
 */
export function evaluateDelete(session: SessionRecord, status: SessionStatus, enrolled: number, history: SessionHistory): Decision {
  // Students first: that is the reason people need to see, even for the active session.
  if (enrolled > 0) {
    return no(
      'HAS_STUDENTS',
      `This session (${session.name}) has ${plural(enrolled, 'student', 'students')} enrolled. Please remove all students before deleting.`
    );
  }
  if (status === 'ACTIVE') {
    return no('SESSION_ACTIVE', `Session ${session.name} is the active session and cannot be deleted. Make another session active first.`);
  }
  const parts: string[] = [];
  if (history.attendance) parts.push(`${history.attendance.toLocaleString('en-IN')} attendance`);
  if (history.fees) parts.push(`${history.fees.toLocaleString('en-IN')} fee`);
  if (history.exams) parts.push(`${history.exams.toLocaleString('en-IN')} exam`);
  if (history.marks) parts.push(`${history.marks.toLocaleString('en-IN')} marks`);
  if (parts.length) {
    return no('HAS_HISTORY', `Session ${session.name} still holds ${parts.join(', ')} records. They are kept as history, so the session cannot be deleted.`);
  }
  return yes();
}

/** A session that has already ended cannot become the active one; an earlier session that is still running can. */
export function evaluateActivation(session: SessionRecord, status: SessionStatus, today: string): Decision {
  if (status === 'ACTIVE') return no('ALREADY_ACTIVE', `Session ${session.name} is already the active session.`);
  if (sessionTenure(session, today) === 'COMPLETED') {
    return no('SESSION_COMPLETED', `Session ${session.name} ended on ${day(session.endDate)}. Completed sessions stay in the archive and cannot be made active.`);
  }
  return yes();
}

export interface EditPatch extends SessionInput {
  description?: string;
}

/**
 * What an edit may change. A session that has students or records keeps its name (they point to it by
 * name), and an archived session keeps its name and dates (only the note can change).
 */
export function evaluateEdit(
  session: SessionRecord,
  status: SessionStatus,
  patch: EditPatch,
  enrolled: number,
  history: SessionHistory
): Decision {
  const renames = patch.name !== undefined && String(patch.name).trim() !== session.name;
  const redates =
    (patch.startDate !== undefined && day(patch.startDate) !== day(session.startDate)) ||
    (patch.endDate !== undefined && day(patch.endDate) !== day(session.endDate));
  if (status === 'ARCHIVE' && (renames || redates)) {
    return no('ARCHIVED_LOCKED', `Session ${session.name} is archived. Its name and dates are kept as they were; only the note can be edited.`);
  }
  if (renames && (enrolled > 0 || historyTotal(history) > 0)) {
    return no('NAME_LOCKED', `Session ${session.name} has students or records that refer to it by name, so it cannot be renamed.`);
  }
  return yes();
}

// ---------------------------------------------------------------------------------------------
// One row per session for the screen
// ---------------------------------------------------------------------------------------------

export interface SessionRow extends SessionRecord {
  status: SessionStatus;
  tenure: SessionTenure;
  studentCount: number;
  history: SessionHistory;
  isCurrent: boolean;
  canActivate: boolean;
  activateBlock: string;
  canDelete: boolean;
  deleteBlock: string;
}

export interface SessionOverview {
  today: string;
  activeSession: SessionRow | null;
  sessions: SessionRow[];
  counts: { total: number; active: number; inactive: number; archive: number };
}

/** The Academic Sessions screen's data, newest session first. */
export function buildSessionOverview(args: {
  sessions: SessionRecord[];
  students: Array<{ academicSession?: string | null }>;
  history?: { attendance?: Array<{ academicSession?: string | null }>; fees?: Array<{ academicSession?: string | null }>; exams?: Array<{ academicSession?: string | null }>; marks?: Array<{ academicSession?: string | null }> };
  today: string;
  currentName?: string | null;
}): SessionOverview {
  const categorized = categorizeSessions(args.sessions, args.today, args.currentName);
  const active = categorized.find((s) => s.status === 'ACTIVE') || null;
  const enrolled = enrolledBySession(args.students, categorized, active?.name);
  const att = countBySession(args.history?.attendance || [], categorized);
  const fee = countBySession(args.history?.fees || [], categorized);
  const exm = countBySession(args.history?.exams || [], categorized);
  const mrk = countBySession(args.history?.marks || [], categorized);

  const rows: SessionRow[] = categorized.map((s) => {
    const history: SessionHistory = {
      attendance: att.get(s.id) || 0,
      fees: fee.get(s.id) || 0,
      exams: exm.get(s.id) || 0,
      marks: mrk.get(s.id) || 0,
    };
    const studentCount = enrolled.get(s.id) || 0;
    const act = evaluateActivation(s, s.status, args.today);
    const del = evaluateDelete(s, s.status, studentCount, history);
    return {
      ...s,
      tenure: sessionTenure(s, args.today),
      studentCount,
      history,
      isCurrent: s.status === 'ACTIVE',
      canActivate: act.ok,
      activateBlock: act.ok ? '' : act.message,
      canDelete: del.ok,
      deleteBlock: del.ok ? '' : del.message,
    };
  });
  rows.sort((a, b) => day(b.startDate).localeCompare(day(a.startDate)) || b.name.localeCompare(a.name));
  const activeRow = rows.find((r) => r.status === 'ACTIVE') || null;
  return {
    today: args.today,
    activeSession: activeRow,
    sessions: rows,
    counts: {
      total: rows.length,
      active: rows.filter((r) => r.status === 'ACTIVE').length,
      inactive: rows.filter((r) => r.status === 'INACTIVE').length,
      archive: rows.filter((r) => r.status === 'ARCHIVE').length,
    },
  };
}
