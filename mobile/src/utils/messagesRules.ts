/** Small pure rules shared by the Messages screens (kept free of React Native so tests can import them). */

/** "Class 1-A", "Nursery-A": adds "Class" only to bare numbers (records store either "1" or "Class 1"). */
export function classLabel(s: { className?: string; section?: string }): string {
  const c = String(s?.className || '').trim();
  if (!c) return '';
  const name = /^(\d+|[ivx]+)$/i.test(c) ? `Class ${c}` : c;
  return `${name}${s.section ? `-${s.section}` : ''}`;
}

/** Principal / admins may send an emergency message (same list as EMERGENCY_MESSAGE_ROLES on the server). */
export const EMERGENCY_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'];

/**
 * Parent Messages sections. `teachers` holds EVERY teacher the server sent (chatted with or not), so all parents
 * of a section see the same profiles; those with messages come first, newest on top. Each person appears once.
 */
export function splitChatContacts<T extends { staffId: string; group?: string; lastAt?: string | null }>(contacts: T[]) {
  const unique = Array.from(new Map(contacts.map((c) => [c.staffId, c])).values());
  const byRecent = (a: T, b: T) => String(b.lastAt || '').localeCompare(String(a.lastAt || ''));
  const teachers = unique.filter((c) => c.group === 'TEACHER').sort(byRecent);
  const others = unique.filter((c) => c.group !== 'TEACHER');
  const quiet = others.filter((c) => !c.lastAt);
  return {
    teachers,
    recent: others.filter((c) => c.lastAt).sort(byRecent),
    hostel: quiet.filter((c) => c.group === 'HOSTEL'),
    transport: quiet.filter((c) => c.group === 'TRANSPORT'),
    leaders: quiet.filter((c) => c.group !== 'HOSTEL' && c.group !== 'TRANSPORT'),
  };
}
