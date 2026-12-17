/**
 * Small rules used to work out who teaches a class + section.
 * Checked by scripts/verify-parent-section-teachers.ts.
 */
const clean = (v: unknown): string => String(v ?? '').trim();

/**
 * Splits "Class 10-A", "Class 10: A" or "Pre-Nursery-A" into the class record and the section.
 * Class names may contain hyphens, so the whole value is tried as a class name first and otherwise only
 * the LAST separator divides class from section. `section` is '' when the value names a whole class.
 */
export function parseClassSection<T extends { id: string; name: string }>(value: unknown, classes: T[]): { cls: T; section: string } | null {
  const raw = clean(value);
  if (!raw) return null;
  const findClass = (name: string) => {
    const key = name.toLowerCase();
    return classes.find((c) => c.name.toLowerCase() === key || c.id.toLowerCase() === key);
  };
  const whole = findClass(raw);
  if (whole) return { cls: whole, section: '' };
  const cut = Math.max(raw.lastIndexOf('-'), raw.lastIndexOf(':'));
  if (cut <= 0) return null;
  const cls = findClass(raw.slice(0, cut).trim());
  return cls ? { cls, section: raw.slice(cut + 1).trim().toUpperCase() } : null;
}

/** True when sections were explicitly chosen for this qualified class on the staff form. */
export function hasPickedSections(staff: any, className: string, classes: Array<{ id: string; name: string }>): boolean {
  const key = clean(className).toLowerCase();
  const cls = classes.find((c) => c.name.toLowerCase() === key || c.id.toLowerCase() === key);
  if (!cls) return false;
  const names = [cls.name.toLowerCase(), cls.id.toLowerCase()];
  return (Array.isArray(staff?.qualifiedClassSections) ? staff.qualifiedClassSections : []).some(
    (e: any) => names.includes(clean(e?.className).toLowerCase()) && Array.isArray(e.sections) && e.sections.length > 0
  );
}

/** "2026-27" and "2026-2027" are the same session. A record with no session belongs to the current one. */
export function isSameAcademicSession(recorded: unknown, current: unknown): boolean {
  const key = (v: unknown) => {
    const m = clean(v).match(/^(\d{4})\s*[-/–]\s*(\d{2}|\d{4})$/);
    return m ? `${m[1]}-${m[2].slice(-2)}` : clean(v);
  };
  return !clean(recorded) || !clean(current) || key(recorded) === key(current);
}

const OFF_ROLL_STATES = ['INACTIVE', 'LEFT_SCHOOL', 'TERMINATED', 'RESIGNED', 'SUSPENDED'];

/** Resigned, inactive, suspended or terminated staff. */
export function isOffRollStaff(staff: any): boolean {
  return [staff?.status, staff?.accountStatus].some((v) => OFF_ROLL_STATES.includes(clean(v || 'ACTIVE').toUpperCase()));
}
