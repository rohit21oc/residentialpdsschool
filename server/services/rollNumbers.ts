/**
 * Roll number rules, kept free of Express / MongoDB so they can be unit tested.
 *
 * A roll number is unique inside one GROUP = Class + Section + Academic Session.
 * Only students who are still on the class roll occupy a number: ACTIVE, SUSPENDED, ADMITTED and INACTIVE.
 * WITHDRAWN / TRANSFERRED / GRADUATED students keep the number they had (it stays in their profile and in
 * their closed enrollment row) but they no longer occupy a place in the group, so removing or transferring
 * a student never renumbers anybody.
 */
import { sessionKey } from '../../src/utils/academicSession';

export const ROLL_OCCUPYING_STATUSES = ['ACTIVE', 'SUSPENDED', 'ADMITTED', 'INACTIVE'] as const;

export interface RollStudent {
  id: string;
  name?: string;
  admissionNumber?: string;
  classId?: string;
  className?: string;
  section?: string;
  academicSession?: string;
  rollNumber?: string | number | null;
  status?: string;
  admissionDate?: string;
  createdAt?: string | Date;
}

export interface RollGroupKey {
  classId: string;
  section: string;
  academicSession: string;
}

export function normalizeSection(section: unknown): string {
  return String(section ?? '').trim().toUpperCase();
}

export function groupKeyOf(s: { classId?: string; section?: string; academicSession?: string }): string {
  return `${String(s.classId ?? '').trim()}|${normalizeSection(s.section)}|${sessionKey(s.academicSession)}`;
}

export function sameGroup(a: RollGroupKey | RollStudent, b: RollGroupKey | RollStudent): boolean {
  return groupKeyOf(a) === groupKeyOf(b);
}

export function occupiesRoll(s: { status?: string }): boolean {
  const st = String(s.status || 'ACTIVE').trim().toUpperCase();
  return (ROLL_OCCUPYING_STATUSES as readonly string[]).includes(st);
}

/** Roll numbers are whole numbers written as digits ("7"). Returns null for anything else. */
export function parseRoll(value: unknown): number | null {
  const raw = String(value ?? '').trim();
  if (!/^\d+$/.test(raw)) return null;
  const n = parseInt(raw, 10);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Students of one group that currently occupy a roll number. */
export function groupMembers<T extends RollStudent>(all: T[], key: RollGroupKey): T[] {
  const k = groupKeyOf(key);
  return all.filter((s) => occupiesRoll(s) && groupKeyOf(s) === k);
}

/** MAX(existing roll number) + 1 inside the group. Non-numeric / empty rolls count as 0. */
export function nextRollNumber(all: RollStudent[], key: RollGroupKey, ignoreStudentId?: string): string {
  const max = groupMembers(all, key)
    .filter((s) => s.id !== ignoreStudentId)
    .reduce((m, s) => Math.max(m, parseRoll(s.rollNumber) ?? 0), 0);
  return String(max + 1);
}

export interface RollValidation {
  ok: boolean;
  code?: 'ROLL_NUMBER_REQUIRED' | 'ROLL_NUMBER_INVALID' | 'ROLL_NUMBER_IN_USE';
  error?: string;
  /** Next free number (MAX + 1) offered when the typed one is not usable. */
  suggestion?: string;
  conflictStudent?: { id: string; name?: string; admissionNumber?: string };
}

/** Checks a typed roll number against the group. `studentId` is the student being edited (ignored in the check). */
export function validateRollNumber(all: RollStudent[], key: RollGroupKey, wanted: unknown, studentId?: string): RollValidation {
  const suggestion = nextRollNumber(all, key, studentId);
  const raw = String(wanted ?? '').trim();
  if (!raw) {
    return { ok: false, code: 'ROLL_NUMBER_REQUIRED', error: 'Roll number is required.', suggestion };
  }
  const n = parseRoll(raw);
  if (n === null) {
    return { ok: false, code: 'ROLL_NUMBER_INVALID', error: 'Roll number must be a whole number greater than 0.', suggestion };
  }
  const normalized = String(n);
  const clash = groupMembers(all, key).find((s) => s.id !== studentId && parseRoll(s.rollNumber) === n);
  if (clash) {
    return {
      ok: false,
      code: 'ROLL_NUMBER_IN_USE',
      error: `Roll number ${normalized} is already used by ${clash.name || 'another student'} in this class, section and session. Next available roll number is ${suggestion}.`,
      suggestion,
      conflictStudent: { id: clash.id, name: clash.name, admissionNumber: clash.admissionNumber },
    };
  }
  return { ok: true, suggestion: normalized };
}

// ---------------------------------------------------------------------------------------------
// Reorganize (admin tool)
// ---------------------------------------------------------------------------------------------

export interface RollPlanRow {
  studentId: string;
  name?: string;
  admissionNumber?: string;
  currentRollNumber: string;
  proposedRollNumber: string;
  changed: boolean;
}

export interface RollPlanGroup {
  key: string;
  classId: string;
  className?: string;
  section: string;
  academicSession: string;
  total: number;
  changedCount: number;
  rows: RollPlanRow[];
}

export interface RollPlan {
  groups: RollPlanGroup[];
  totalStudents: number;
  totalChanges: number;
  /** Fingerprint of (student, current roll, proposed roll). The apply call must send the same value. */
  planHash: string;
}

/**
 * Sort order inside a group: existing numeric roll first (so the existing order is kept), students without a
 * usable roll after them, then by name and admission number. Ties are therefore always broken the same way.
 */
function compareForPlan(a: RollStudent, b: RollStudent): number {
  const ra = parseRoll(a.rollNumber);
  const rb = parseRoll(b.rollNumber);
  if (ra !== null && rb !== null && ra !== rb) return ra - rb;
  if (ra !== null && rb === null) return -1;
  if (ra === null && rb !== null) return 1;
  const byName = String(a.name || '').localeCompare(String(b.name || ''));
  if (byName) return byName;
  return String(a.admissionNumber || a.id).localeCompare(String(b.admissionNumber || b.id));
}

export interface RollPlanFilter {
  classId?: string;
  section?: string;
  academicSession?: string;
}

/** Simple, dependency-free 53-bit string hash (FNV-1a style) rendered in hex. Not security sensitive. */
export function fingerprint(text: string): string {
  let h1 = 0xdeadbeef ^ text.length;
  let h2 = 0x41c6ce57 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/**
 * Builds the preview: every group (Class + Section + Session) with each student's current and proposed roll
 * number (1..n in the existing order). Nothing is written.
 */
export function buildReorganizePlan(all: RollStudent[], filter: RollPlanFilter = {}): RollPlan {
  const wantSection = filter.section ? normalizeSection(filter.section) : '';
  const wantSession = filter.academicSession ? sessionKey(filter.academicSession) : '';
  const buckets = new Map<string, RollStudent[]>();
  for (const s of all) {
    if (!occupiesRoll(s)) continue;
    if (filter.classId && s.classId !== filter.classId) continue;
    if (wantSection && normalizeSection(s.section) !== wantSection) continue;
    if (wantSession && sessionKey(s.academicSession) !== wantSession) continue;
    const k = groupKeyOf(s);
    const list = buckets.get(k);
    if (list) list.push(s);
    else buckets.set(k, [s]);
  }

  const groups: RollPlanGroup[] = [];
  for (const [key, members] of buckets) {
    members.sort(compareForPlan);
    const rows: RollPlanRow[] = members.map((s, i) => {
      const current = String(s.rollNumber ?? '').trim();
      const proposed = String(i + 1);
      return {
        studentId: s.id,
        name: s.name,
        admissionNumber: s.admissionNumber,
        currentRollNumber: current,
        proposedRollNumber: proposed,
        changed: current !== proposed,
      };
    });
    const first = members[0];
    groups.push({
      key,
      classId: String(first.classId ?? ''),
      className: first.className,
      section: normalizeSection(first.section),
      academicSession: String(first.academicSession ?? ''),
      total: rows.length,
      changedCount: rows.filter((r) => r.changed).length,
      rows,
    });
  }
  groups.sort(
    (a, b) =>
      String(a.className || a.classId).localeCompare(String(b.className || b.classId), undefined, { numeric: true }) ||
      a.section.localeCompare(b.section) ||
      a.academicSession.localeCompare(b.academicSession)
  );

  const totalChanges = groups.reduce((n, g) => n + g.changedCount, 0);
  const planHash = fingerprint(
    groups.flatMap((g) => g.rows.map((r) => `${g.key}:${r.studentId}:${r.currentRollNumber}>${r.proposedRollNumber}`)).join('|')
  );
  return { groups, totalStudents: groups.reduce((n, g) => n + g.total, 0), totalChanges, planHash };
}

/** The rows that actually change, flattened for the database write. */
export function changesOf(plan: RollPlan): Array<{ studentId: string; from: string; to: string; groupKey: string }> {
  return plan.groups.flatMap((g) =>
    g.rows.filter((r) => r.changed).map((r) => ({ studentId: r.studentId, from: r.currentRollNumber, to: r.proposedRollNumber, groupKey: g.key }))
  );
}

// ---------------------------------------------------------------------------------------------
// Serialising roll number writes
// ---------------------------------------------------------------------------------------------

let lockChain: Promise<void> = Promise.resolve();

/**
 * Waits for its turn and returns a release function. Roll number allocation and writes run one at a time inside
 * this process, so two admissions can never read the same MAX and take the same number. The lock frees itself
 * after `maxHoldMs` so a handler that never finishes cannot block everybody else.
 */
export function acquireRollLock(maxHoldMs = 30000): Promise<() => void> {
  let release!: () => void;
  const mine = new Promise<void>((resolve) => {
    release = () => resolve();
  });
  const prev = lockChain;
  lockChain = prev.then(() => mine);
  return prev.then(() => {
    const timer = setTimeout(release, maxHoldMs);
    return () => {
      clearTimeout(timer);
      release();
    };
  });
}

/** Runs `fn` while holding the roll number lock. */
export async function withRollLock<T>(fn: () => Promise<T>): Promise<T> {
  const release = await acquireRollLock();
  try {
    return await fn();
  } finally {
    release();
  }
}
