import type { AcademicClass } from '../types';

/**
 * A timetable period has no room of its own. The room is the classroom assigned to the section in
 * Academic Structure (AcademicClass.detailedSections[].roomNumber) for the session + class + section of the period.
 * Looking it up here, every time it is shown, means a change in Academic Structure shows up in the timetable
 * immediately and no timetable record has to be migrated or edited.
 */
export const ROOM_NOT_ASSIGNED = 'Not Assigned';

export interface SectionRoomRef {
  classId?: string;
  className?: string;
  section?: string;
  academicSession?: string;
}

const norm = (v: unknown) => String(v ?? '').trim().toLowerCase();
const sameSession = (a?: string, b?: string) => !a || !b || norm(a).replace(/[\s/]/g, '-') === norm(b).replace(/[\s/]/g, '-');

/** "204" → "Room 204"; "Room 204" and names such as "Physics Lab" stay as typed; nothing → "Not Assigned". */
export function formatRoomLabel(value: unknown): string {
  const v = String(value ?? '').trim();
  if (!v || norm(v) === norm(ROOM_NOT_ASSIGNED)) return ROOM_NOT_ASSIGNED;
  if (/^room\b/i.test(v)) return v;
  // A bare number or code (204, 115A, B-12, 3/4) is a room number; anything else ("Physics Lab") is printed as typed.
  return /^[A-Za-z]{0,2}[-/]?\d+[A-Za-z]?(?:[-/]\d+)?$/.test(v) ? `Room ${v}` : v;
}

/** The class record of Academic Structure that a period belongs to, for its session. */
export function findClassForRef(classes: AcademicClass[] | undefined, ref: SectionRoomRef): AcademicClass | undefined {
  const list = Array.isArray(classes) ? classes : [];
  const byId = ref.classId ? list.find((c) => c.id === ref.classId) : undefined;
  if (byId && sameSession(byId.academicSession, ref.academicSession)) return byId;
  const name = norm(ref.className || byId?.name);
  if (!name) return undefined;
  // The same class can exist once per session: pick the one for the session of this period.
  return list.find((c) => norm(c.name) === name && !!ref.academicSession && sameSession(c.academicSession, ref.academicSession) && !!c.academicSession)
    || (byId ? undefined : list.find((c) => norm(c.name) === name && sameSession(c.academicSession, ref.academicSession)));
}

/** Raw assigned room text of a section, or '' when none is assigned. */
export function sectionRoomValue(classes: AcademicClass[] | undefined, ref: SectionRoomRef): string {
  const cls = findClassForRef(classes, ref);
  const sec = (cls?.detailedSections || []).find((s) => norm(s.name) === norm(ref.section));
  return String(sec?.roomNumber ?? '').trim();
}

/** What to print for a period: the section's assigned room, or "Not Assigned". */
export function resolveSectionRoom(classes: AcademicClass[] | undefined, ref: SectionRoomRef): string {
  return formatRoomLabel(sectionRoomValue(classes, ref));
}

/**
 * The room to print for one period. When the class is known (Academic Structure loaded) the answer is always the live
 * section room or "Not Assigned". Portals that are not allowed to load classes get periods from the server, which already
 * carries the resolved room in roomNumber, so that value is formatted instead.
 */
export function resolveSlotRoom(classes: AcademicClass[] | undefined, slot: SectionRoomRef & { roomNumber?: string }): string {
  return findClassForRef(classes, slot) ? resolveSectionRoom(classes, slot) : formatRoomLabel(slot.roomNumber);
}

/** A copy of the slots whose roomNumber is the live Academic Structure room (stored room values are ignored). */
export function withSectionRooms<T extends SectionRoomRef & { roomNumber?: string }>(classes: AcademicClass[] | undefined, slots: T[]): T[] {
  const memo = new Map<string, string>();
  return slots.map((s) => {
    const key = `${s.classId || ''}|${s.className || ''}|${norm(s.section)}|${s.academicSession || ''}`;
    let room = memo.get(key);
    if (room === undefined) { room = resolveSectionRoom(classes, s); memo.set(key, room); }
    return { ...s, roomNumber: room };
  });
}
