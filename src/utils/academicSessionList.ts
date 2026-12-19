/**
 * One entry per session in dropdowns (Academics, Students, Timetable, Reports, forms).
 *
 * If the same session was saved more than once ("2026-2027" twice, or "2026-27" next to "2026-2027") every copy used
 * to be listed, and the copy that was not the current one showed as "(Inactive)" beside the Active one.
 * DISPLAY ONLY: nothing is saved, merged or deleted, and no stored status changes. The Academic Sessions screen still
 * lists every saved record so an admin can see and clean up a duplicate there. No browser imports.
 *
 * Which copy is shown: the one named by the current session, then the one saved as ACTIVE, then the one with dates.
 * Sessions are the same when they start in the same year ("2026-27" = "2026-2027").
 */
import { sessionKey } from './academicSession';

export interface ListedSession {
  id?: string;
  name: string;
  status?: string;
  startDate?: string;
  endDate?: string;
}

export function uniqueSessions<T extends ListedSession>(sessions: T[] | null | undefined, currentName?: string | null): T[] {
  const current = String(currentName ?? '').trim();
  const groups = new Map<string, T[]>();
  for (const s of sessions || []) {
    if (!s || !String(s.name ?? '').trim()) continue;
    const k = sessionKey(s.name);
    const g = groups.get(k);
    if (g) g.push(s);
    else groups.set(k, [s]);
  }
  const score = (s: T) => (current && s.name.trim() === current ? 4 : 0) + (s.status === 'ACTIVE' ? 2 : 0) + (s.startDate && s.endDate ? 1 : 0);
  const out: T[] = [];
  for (const g of groups.values()) {
    let best = g[0];
    for (const s of g) if (score(s) > score(best)) best = s;
    // A copy of the current session is never shown as Inactive beside the Active one.
    const isCurrent = !!current && sessionKey(best.name) === sessionKey(current);
    out.push(isCurrent && best.status !== 'ACTIVE' && g.some((s) => s.status === 'ACTIVE') ? { ...best, status: 'ACTIVE' } : best);
  }
  return out;
}
