/**
 * Matching and labels for the teacher pickers (Timetable "Assigned Teacher"). Pure functions, no React.
 * A teacher is found by any part of: name, employee ID (e.g. PDS0004), designation, department.
 */
export interface PickableTeacher {
  id: string;
  name: string;
  employeeId?: string;
  designation?: string;
  department?: string;
  photo?: string;
}

const norm = (v: unknown) => String(v ?? '').toLowerCase().trim();

/** "Mathematics Teacher · Academics", with whichever parts exist. */
export const teacherSubtitle = (t: Pick<PickableTeacher, 'designation' | 'department'>): string =>
  [t.designation, t.department].map((x) => String(x ?? '').trim()).filter(Boolean).join(' · ');

/**
 * Teachers matching every word of `query` (so "pds0004 math" works). An empty query returns everyone, by name.
 * Names that start with the text come first, then an exact employee ID match, then the rest by name.
 */
export function filterTeachers<T extends PickableTeacher>(teachers: T[], query: string): T[] {
  const q = norm(query);
  const words = q.split(/\s+/).filter(Boolean);
  const byName = (a: T, b: T) => String(a.name).localeCompare(String(b.name));
  if (!words.length) return [...teachers].sort(byName);
  const rank = (t: T) => (norm(t.employeeId) === q ? 0 : norm(t.name).startsWith(q) ? 1 : 2);
  return teachers
    .filter((t) => {
      const hay = [t.name, t.employeeId, t.designation, t.department].map(norm).join(' ');
      return words.every((w) => hay.includes(w));
    })
    .sort((a, b) => rank(a) - rank(b) || byName(a, b));
}

/** The photo to show: the stored photo, else the uploaded file key (PersonAvatar resolves either). */
export const teacherPhoto = (t: { photo?: string; photoFileKey?: string }): string | undefined =>
  (t.photo && t.photo.trim()) || (t.photoFileKey && t.photoFileKey.trim()) || undefined;
