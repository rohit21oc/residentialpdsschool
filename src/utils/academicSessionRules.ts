/**
 * Academic session lifecycle rules. One module for the server (the authority) and the Academics screen
 * (which only displays what the server decides), so both always agree. No browser or server imports.
 *
 *  - ACTIVE   the one session the whole ERP is bound to (School Settings' current session). Exactly one.
 *  - INACTIVE a session that is not in use: upcoming, or taken out of archive.
 *  - ARCHIVE  a completed session kept for history.
 *
 * The status is STORED (MongoDB, school settings) and changes only when an admin changes it. Reading the
 * sessions never rewrites them, dates never flip a status, and no student, attendance, fee or exam record
 * is touched: a session is only a label those records point to.
 */
import { sessionKey, findSavedSession } from './academicSession';

export type SessionStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVE';
export type SessionTenure = 'RUNNING' | 'UPCOMING' | 'COMPLETED';

export const STATUS_LABEL: Record<SessionStatus, string> = { ACTIVE: 'Active', INACTIVE: 'Inactive', ARCHIVE: 'Archive' };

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

/** The stored status as one of the three known values. Anything unknown (legacy data) reads as INACTIVE. */
export function normalizeStatus(raw: unknown): SessionStatus {
  const v = String(raw ?? '').trim().toUpperCase();
  if (v === 'ACTIVE') return 'ACTIVE';
  if (v === 'ARCHIVE' || v === 'ARCHIVED') return 'ARCHIVE';
  return 'INACTIVE';
}

/** Where today falls in a session's dates (by date only; says nothing about which session is active). */
export function sessionTenure(s: Pick<SessionRecord, 'startDate' | 'endDate'>, today: string): SessionTenure {
  const start = day(s.startDate);
  const end = day(s.endDate);
  if (end && end < today) return 'COMPLETED';
  if (start && start > today) return 'UPCOMING';
  return 'RUNNING';
}

export interface ResolvedSessions<T extends SessionRecord> {
  /** Every session with its status as it should be SHOWN. Nothing here is saved. */
  sessions: Array<T & { status: SessionStatus }>;
  /** The session the ERP is bound to, or null when there are no sessions. */
  activeId: string | null;
  /** Plain-words problems in the stored data (empty when the data is consistent). */
  warnings: string[];
  /** True when the stored statuses disagree with the current session, so the admin should confirm it with Set Active. */
  needsRepair: boolean;
}

/**
 * Read-only view of the saved sessions. The session named by School Settings' current session is the active
 * one (that is what the whole ERP already uses); failing that, the one saved as ACTIVE. Stored statuses are
 * never changed here: when they are inconsistent the view shows one active session and reports a warning.
 */
export function resolveSessions<T extends SessionRecord>(sessions: T[], preferredName?: string | null): ResolvedSessions<T> {
  const list = (sessions || []).filter((s) => s && s.id && s.name);
  const warnings: string[] = [];
  if (!list.length) return { sessions: [], activeId: null, warnings, needsRepair: false };

  const marked = list.filter((s) => normalizeStatus(s.status) === 'ACTIVE');
  const byName = preferredName ? list.find((s) => s.name === preferredName) || list.find((s) => sessionKey(s.name) === sessionKey(preferredName)) : undefined;
  let active: T | undefined = byName;
  if (!active && marked.length) active = [...marked].sort((a, b) => day(b.startDate).localeCompare(day(a.startDate)))[0];

  let needsRepair = false;
  if (!active) {
    warnings.push('No session is marked Active. Use Set Active on the session the school is running.');
    needsRepair = true;
  } else {
    if (marked.length > 1) warnings.push(`${marked.length} sessions are saved as Active. ${active.name} is shown as the active one.`);
    if (marked.length === 0) warnings.push(`No session is saved as Active; ${active.name} is the current session in School Settings.`);
    if (marked.length === 1 && marked[0].id !== active.id) warnings.push(`School Settings uses ${active.name} but ${marked[0].name} is saved as Active.`);
    needsRepair = warnings.length > 0;
  }
  const out = list.map((s) => {
    const stored = normalizeStatus(s.status);
    const status: SessionStatus = active && s.id === active.id ? 'ACTIVE' : stored === 'ACTIVE' ? 'INACTIVE' : stored;
    return { ...s, status };
  });
  return { sessions: out, activeId: active?.id || null, warnings, needsRepair };
}

/** True when `after` has a different stored status for any session. */
export function statusesChanged(before: SessionRecord[], after: SessionRecord[]): boolean {
  if (before.length !== after.length) return true;
  const was = new Map(before.map((s) => [s.id, normalizeStatus(s.status)]));
  return after.some((s) => was.get(s.id) !== normalizeStatus(s.status));
}

export interface StatusChange {
  id: string;
  name: string;
  from: SessionStatus;
  to: SessionStatus;
}

/**
 * What happens to the sessions when `targetId` becomes active: the target becomes ACTIVE, the session that was
 * active becomes ARCHIVE when it has ended and INACTIVE otherwise. Every other session keeps its status.
 * `sessions` must be the resolved view (statuses as shown). Returns the changes in the order they apply.
 */
export function planActivation<T extends SessionRecord>(sessions: Array<T & { status: SessionStatus }>, targetId: string, today: string): StatusChange[] {
  const changes: StatusChange[] = [];
  for (const s of sessions) {
    if (s.id === targetId) {
      if (s.status !== 'ACTIVE') changes.push({ id: s.id, name: s.name, from: s.status, to: 'ACTIVE' });
    } else if (s.status === 'ACTIVE') {
      changes.push({ id: s.id, name: s.name, from: 'ACTIVE', to: sessionTenure(s, today) === 'COMPLETED' ? 'ARCHIVE' : 'INACTIVE' });
    }
  }
  return changes.sort((a, b) => (a.to === 'ACTIVE' ? 1 : 0) - (b.to === 'ACTIVE' ? 1 : 0));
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

/**
 * Manual status change. Allowed moves:
 *  - Inactive -> Active   (not for a session that has already ended)
 *  - Active   -> Inactive / Archive: never directly. One session must always stay active, so the admin makes
 *    ANOTHER session active and this one is moved for them (see planActivation).
 *  - Inactive -> Archive  (only a session that has ended; upcoming sessions stay Inactive)
 *  - Archive  -> Inactive (takes a session out of the archive; it must then be set Active as a second step)
 * `needsRepair` lets the shown-active session be confirmed again when the stored statuses disagree with it.
 */
export function evaluateTransition(session: SessionRecord, from: SessionStatus, to: SessionStatus, today: string, needsRepair = false): Decision {
  const tenure = sessionTenure(session, today);
  if (from === to) {
    if (to === 'ACTIVE' && needsRepair) return yes();
    return no('UNCHANGED', `Session ${session.name} is already ${STATUS_LABEL[to]}.`);
  }
  if (to === 'ACTIVE') {
    if (from === 'ARCHIVE') return no('ARCHIVED', `Session ${session.name} is archived. Set it Inactive first, then make it Active.`);
    if (tenure === 'COMPLETED') {
      return no('SESSION_COMPLETED', `Session ${session.name} ended on ${day(session.endDate)}. A completed session cannot be made active; it belongs in the archive.`);
    }
    return yes();
  }
  if (from === 'ACTIVE') {
    return no(
      'LAST_ACTIVE',
      `Session ${session.name} is the active session. One session must always stay active, so make another session active instead; ${session.name} is then moved out of Active for you.`
    );
  }
  if (to === 'ARCHIVE') {
    if (tenure !== 'COMPLETED') {
      return no('NOT_COMPLETED', `Session ${session.name} has not ended yet (ends ${day(session.endDate)}). Only completed sessions can be archived; upcoming or running sessions stay Inactive.`);
    }
    return yes();
  }
  return yes();
}

export type TransitionMap = Record<SessionStatus, { ok: boolean; reason: string }>;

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
  /** For each target status: whether this session may move there now, and why not. */
  transitions: TransitionMap;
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
  /** Problems in the stored statuses (empty when consistent). Shown to the admin; never auto-fixed. */
  warnings: string[];
  needsRepair: boolean;
}

/** The Academic Sessions screen's data, newest session first. Reads only: nothing is saved or changed. */
export function buildSessionOverview(args: {
  sessions: SessionRecord[];
  students: Array<{ academicSession?: string | null }>;
  history?: { attendance?: Array<{ academicSession?: string | null }>; fees?: Array<{ academicSession?: string | null }>; exams?: Array<{ academicSession?: string | null }>; marks?: Array<{ academicSession?: string | null }> };
  today: string;
  currentName?: string | null;
}): SessionOverview {
  const resolved = resolveSessions(args.sessions, args.currentName);
  const view = resolved.sessions;
  const active = view.find((s) => s.id === resolved.activeId) || null;
  const enrolled = enrolledBySession(args.students, view, active?.name || args.currentName);
  const att = countBySession(args.history?.attendance || [], view);
  const fee = countBySession(args.history?.fees || [], view);
  const exm = countBySession(args.history?.exams || [], view);
  const mrk = countBySession(args.history?.marks || [], view);

  const rows: SessionRow[] = view.map((s) => {
    const history: SessionHistory = {
      attendance: att.get(s.id) || 0,
      fees: fee.get(s.id) || 0,
      exams: exm.get(s.id) || 0,
      marks: mrk.get(s.id) || 0,
    };
    const studentCount = enrolled.get(s.id) || 0;
    const repair = resolved.needsRepair && s.id === resolved.activeId;
    const transitions = {} as TransitionMap;
    (['ACTIVE', 'INACTIVE', 'ARCHIVE'] as SessionStatus[]).forEach((to) => {
      const d = evaluateTransition(s, s.status, to, args.today, repair);
      transitions[to] = { ok: d.ok, reason: d.ok ? '' : d.message };
    });
    const del = evaluateDelete(s, s.status, studentCount, history);
    return {
      ...s,
      tenure: sessionTenure(s, args.today),
      studentCount,
      history,
      isCurrent: s.status === 'ACTIVE',
      transitions,
      canActivate: transitions.ACTIVE.ok,
      activateBlock: transitions.ACTIVE.reason,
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
    warnings: resolved.warnings,
    needsRepair: resolved.needsRepair,
  };
}
