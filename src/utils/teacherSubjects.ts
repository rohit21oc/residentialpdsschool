/**
 * Teacher qualification fields: one list of subjects (Subject Expertise) and one list of classes
 * (Classes Qualified to Teach). The old "Additional Subjects Handled" field is folded into Subject
 * Expertise, so nothing a teacher was already recorded for is lost.
 * Used by the staff forms (web) and by the server on startup. Checked by scripts/verify-teacher-subjects.ts.
 */

type Loose = Record<string, any>;

const clean = (v: unknown): string => String(v ?? '').trim();

/** Unique, trimmed values in first-seen order, compared case-insensitively. */
export function uniqueNames(values: unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const s = clean(v);
    if (!s) continue;
    const key = s.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out;
}

const asList = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : []);

/** Subject Expertise including anything recorded earlier as Additional Subjects. */
export function unifiedSubjectExpertise(staff: Loose | null | undefined): string[] {
  if (!staff) return [];
  const tp: Loose = staff.teachingProfile || {};
  return uniqueNames([
    ...asList(staff.subjectExpertise),
    ...asList(tp.subjectExpertise),
    ...asList(staff.specializationSubjects),
    ...asList(staff.additionalSubjects),
    ...asList(tp.additionalSubjects),
  ]);
}

/** Classes Qualified to Teach, read from whichever field holds them (array, comma list or teaching profile). */
export function qualifiedClassNames(staff: Loose | null | undefined): string[] {
  if (!staff) return [];
  const tp: Loose = staff.teachingProfile || {};
  return uniqueNames([
    ...asList(staff.qualifiedClasses),
    ...asList(staff.classesQualifiedToTeach),
    ...asList(tp.classesQualifiedToTeach),
  ]);
}

/**
 * Returns the staff record with Additional Subjects merged into Subject Expertise and the qualified
 * classes written consistently. `changed` is true only when something had to be rewritten.
 */
export function migrateTeachingFields<T extends Loose>(staff: T): { staff: T; changed: boolean } {
  const hasLegacy =
    (Array.isArray(staff.additionalSubjects) && staff.additionalSubjects.length > 0) ||
    (Array.isArray(staff.teachingProfile?.additionalSubjects) && staff.teachingProfile.additionalSubjects.length > 0) ||
    'additionalSubjects' in staff ||
    (staff.teachingProfile && 'additionalSubjects' in staff.teachingProfile);
  if (!hasLegacy) return { staff, changed: false };

  const expertise = unifiedSubjectExpertise(staff);
  const next: Loose = { ...staff };
  delete next.additionalSubjects;
  if (expertise.length > 0) {
    next.subjectExpertise = expertise;
    next.specializationSubjects = expertise;
  }
  if (staff.teachingProfile) {
    const tp: Loose = { ...staff.teachingProfile };
    delete tp.additionalSubjects;
    if (expertise.length > 0) tp.subjectExpertise = expertise;
    next.teachingProfile = tp;
  }
  return { staff: next as T, changed: true };
}
