/**
 * One row per class in lists. If the same class was saved twice (same id, or two records with the same
 * name such as two "Class 7"), the list shows it once. Display only: nothing is deleted or changed, and the
 * hidden duplicate's id is remembered so its students are still counted with the class that is shown.
 * No browser imports.
 */

export interface ClassLike {
  id: string;
  name?: string | null;
}

export interface DedupedClasses<C extends ClassLike> {
  /** The classes to show, in their original order. */
  classes: C[];
  /** shown class id -> every id that belongs to it (its own first). */
  idsByClass: Map<string, string[]>;
}

/**
 * The classes that belong to the session being viewed. A class without a session belongs to the active session.
 * If the ACTIVE session matches no class at all (old data saved under another name) the list is kept as it is, so the
 * screen is never blank; another session simply shows what it has.
 */
export function classesForSession<C extends ClassLike & { academicSession?: string | null }>(
  classes: C[] | null | undefined,
  session: string,
  isActiveSession: boolean,
  sameSession: (a?: string | null, b?: string | null) => boolean
): C[] {
  const list = classes || [];
  const mine = list.filter((c) => (c.academicSession ? sameSession(c.academicSession, session) : isActiveSession));
  return mine.length === 0 && isActiveSession ? list : mine;
}

const nameKey = (c: ClassLike) => String(c.name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Groups records that are the same class (same id, or same name ignoring case and spacing).
 * The record shown is the one with the most students; on a tie, the first one in the list.
 */
export function dedupeClassesForDisplay<C extends ClassLike>(
  classes: C[] | null | undefined,
  students: Array<{ classId?: string | null }> | null | undefined
): DedupedClasses<C> {
  const list = (classes || []).filter((c) => c && c.id);
  const perId = new Map<string, number>();
  for (const s of students || []) {
    const id = String(s?.classId ?? '');
    if (id) perId.set(id, (perId.get(id) || 0) + 1);
  }

  const groups: C[][] = [];
  const byId = new Map<string, C[]>();
  const byName = new Map<string, C[]>();
  for (const c of list) {
    const nk = nameKey(c);
    const group = byId.get(c.id) || (nk ? byName.get(nk) : undefined);
    if (group) {
      group.push(c);
    } else {
      groups.push([c]);
    }
    const g = group || groups[groups.length - 1];
    byId.set(c.id, g);
    if (nk) byName.set(nk, g);
  }

  const shown: C[] = [];
  const idsByClass = new Map<string, string[]>();
  for (const g of groups) {
    let best = g[0];
    for (const c of g) if ((perId.get(c.id) || 0) > (perId.get(best.id) || 0)) best = c;
    shown.push(best);
    const ids = [best.id, ...g.map((c) => c.id).filter((id) => id !== best.id)];
    idsByClass.set(best.id, Array.from(new Set(ids)));
  }
  return { classes: shown, idsByClass };
}

/** Students of a shown class, including those saved under a hidden duplicate record of the same class. */
export function studentsOfClass<S extends { classId?: string | null }>(
  students: S[] | null | undefined,
  classId: string,
  idsByClass: Map<string, string[]>
): S[] {
  const ids = new Set(idsByClass.get(classId) || [classId]);
  return (students || []).filter((s) => !!s.classId && ids.has(String(s.classId)));
}
