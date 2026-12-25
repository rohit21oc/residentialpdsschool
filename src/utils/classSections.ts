import type { AcademicClass } from '../types';

/**
 * The sections a class has, as set up in Academic Structure: its section list plus any detailed
 * section that is not switched off, in order (A, B, C … then others). Used by every form that picks
 * a section, so a class with sections A–E shows all five and a class with only A shows only A.
 */
export function classSectionOptions(cls?: Pick<AcademicClass, 'sections' | 'detailedSections'> | null): string[] {
  if (!cls) return [];
  const inactive = new Set(
    (cls.detailedSections || []).filter((d) => d && d.status === 'INACTIVE').map((d) => String(d.name || '').trim().toUpperCase())
  );
  const names = [
    ...(Array.isArray(cls.sections) ? cls.sections : []),
    ...(cls.detailedSections || []).filter((d) => d && d.status !== 'INACTIVE').map((d) => d.name),
  ]
    .map((s) => String(s ?? '').trim())
    .filter((s) => s && !inactive.has(s.toUpperCase()));
  const seen = new Set<string>();
  const unique = names.filter((s) => {
    const k = s.toUpperCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return unique.sort((a, b) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' }));
}

/** The section to keep after the class changes: the current one if the class has it, else its first section. */
export function sectionForClass(cls: Pick<AcademicClass, 'sections' | 'detailedSections'> | null | undefined, current?: string): string {
  const options = classSectionOptions(cls);
  if (!options.length) return current || 'A';
  const match = options.find((s) => s.toUpperCase() === String(current || '').toUpperCase());
  return match || options[0];
}

type SectionedClass = Pick<AcademicClass, 'id' | 'name' | 'sections' | 'detailedSections'>;

/** Selected classes that have sections set up, but not this one (empty for "All sections"). */
export function classesWithoutSection(classes: SectionedClass[], classIds: string[], section?: string): SectionedClass[] {
  const wanted = String(section || 'ALL').trim().toUpperCase();
  if (wanted === 'ALL') return [];
  return classes.filter((c) => {
    if (!classIds.includes(c.id) && !classIds.includes(c.name)) return false;
    const options = classSectionOptions(c);
    return options.length > 0 && !options.some((s) => s.toUpperCase() === wanted);
  });
}

/** Why the section cannot be used: none of the selected classes has it. */
export function sectionUnavailable(classes: SectionedClass[], classIds: string[] = [], section?: string): string | null {
  const selected = classes.filter((c) => classIds.includes(c.id) || classIds.includes(c.name));
  return selected.length && classesWithoutSection(selected, classIds, section).length === selected.length
    ? `Section ${section} is not an active section of the selected classes. Choose All sections or one of their sections.`
    : null;
}
