/**
 * Rules for the mobile Students list.
 *
 * Advance admissions (a session AFTER the school's current one) are saved by the server with status ADMITTED and
 * only become ACTIVE when that session is activated. The list used to open on "Active", so a student admitted for
 * 2027-2028 never appeared in the app although the website (which shows every status) listed them.
 */

export interface StatusFilter { id: string; label: string }

export const STUDENT_STATUS_FILTERS: StatusFilter[] = [
  { id: 'ACTIVE', label: 'Active' },
  { id: 'ADMITTED', label: 'Admitted' }, // advance admissions for an upcoming session
  { id: 'NOT_ACTIVE', label: 'Inactive' }, // every non-active status, like the Inactive counter above
  { id: 'ALL', label: 'All' },
];

/** Start year of a session name ("2027-2028" / "2027-28" / "session-2027-28" -> 2027), or null. */
export function sessionStartYear(name?: string | null): number | null {
  const m = String(name ?? '').match(/(\d{4})/);
  return m ? Number(m[1]) : null;
}

/** True when `name` starts after the school's current session (an advance admission session). */
export function isUpcomingSession(name?: string | null, currentSession?: string | null): boolean {
  const a = sessionStartYear(name);
  const c = sessionStartYear(currentSession);
  return a !== null && c !== null && a > c;
}

/**
 * Status filter to use after the person picks a session. Students of a future session are ADMITTED, not ACTIVE,
 * so staying on "Active" would show an empty list: switch to "All" so every admitted student is listed.
 * Any other filter the person chose on purpose is kept.
 */
export function statusAfterSessionPick(currentStatus: string, pickedSession: string, currentSession?: string | null): string {
  if (currentStatus === 'ACTIVE' && isUpcomingSession(pickedSession, currentSession)) return 'ALL';
  return currentStatus;
}
