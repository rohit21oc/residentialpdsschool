import type { ClassItem, SubjectItem } from '../types';
import type { TeacherAuthorizedAssignments } from '../types/teacher';

/**
 * Pure scoping rules for teacher pickers. No runtime imports, so these can be
 * unit-tested without the API client or React Native.
 */
const norm = (v?: string) => (v || '').trim().toLowerCase();
const sectionName = (s: string | { id?: string; name: string }) => (typeof s === 'string' ? s : s.name);

export function scopeClassesForTeacher(
  classes: ClassItem[],
  assignments: TeacherAuthorizedAssignments
): ClassItem[] {
  if (assignments.allAccess) return classes;

  const scoped: ClassItem[] = [];
  for (const cls of classes) {
    const match = assignments.classes.find(
      (a) => norm(a.classId) === norm(cls.id) || norm(a.className) === norm(cls.name)
    );
    if (!match) continue;
    const allowed = new Set(match.sections.map(norm));
    const sections = (cls.sections || []).filter((s) => allowed.has(norm(sectionName(s as any))));
    if (sections.length > 0) scoped.push({ ...cls, sections: sections as ClassItem['sections'] });
  }
  return scoped;
}

export function scopeSubjectsForTeacher(
  subjects: SubjectItem[],
  assignments: TeacherAuthorizedAssignments
): SubjectItem[] {
  if (assignments.allAccess) return subjects;
  const allowedIds = new Set(assignments.subjects.map((s) => s.id));
  return subjects.filter((s) => allowedIds.has(s.id));
}
