/**
 * Dynamic roll number management (Student Management).
 *
 *   GET  /api/students/roll-numbers/preview      Admin only. Current vs proposed roll numbers, per Class + Section + Session.
 *   POST /api/students/roll-numbers/reorganize   Admin only. Applies the previewed plan after explicit confirmation.
 *   GET  /api/students/roll-numbers/next         Next free roll number (MAX + 1) for a Class + Section + Session.
 *   POST /api/students/roll-numbers/validate     Checks a typed roll number; on a clash it suggests the next free one.
 *
 * MongoDB is the source of truth: previews, the apply step and new-student allocation read the students collection
 * directly (the in-memory list is only used when MongoDB is not configured, and never for the reorganize tool).
 */
import type { Express, Request, Response } from 'express';
import { mongoService } from '../db/mongo.ts';
import {
  acquireRollLock,
  buildReorganizePlan,
  changesOf,
  nextRollNumber,
  parseRoll,
  validateRollNumber,
  withRollLock,
  type RollGroupKey,
  type RollStudent,
} from '../services/rollNumbers.ts';

export const ROLL_ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN'];
const ROLL_EDIT_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ACCOUNTANT', 'ADMIN'];

export interface RollNumberDeps {
  requireRole: (roles: string[]) => (req: Request, res: Response, next: any) => any;
  getStudents: () => any[];
  isDbConnected: () => boolean;
  persistStudents: () => void;
  syncEnrollment: (student: any, by?: string) => Promise<any>;
  audit: (req: Request, action: string, entity: string, entityId: string, details: string, extra?: Record<string, any>) => any;
  broadcast: (student: any, description: string) => void;
}

const clean = (v: unknown, max = 80) => String(v ?? '').trim().slice(0, max);

export function registerRollNumberRoutes(app: Express, deps: RollNumberDeps) {
  /** Students for the roll number rules: MongoDB when connected, else the in-memory list. */
  async function loadStudents(classId?: string): Promise<RollStudent[] | null> {
    if (deps.isDbConnected()) {
      const rows = await mongoService.getStudentsForRollNumbers(classId || undefined);
      if (rows) return rows as RollStudent[];
      return null; // connected but the read failed: never fall back to a possibly older copy
    }
    const mem = deps.getStudents() as RollStudent[];
    return classId ? mem.filter((s) => s.classId === classId) : mem;
  }

  const keyFrom = (src: any): RollGroupKey => ({
    classId: clean(src.classId),
    section: clean(src.section, 20),
    academicSession: clean(src.academicSession, 40),
  });

  /** Next roll number for a group, read fresh from the database. Used by admission, promotion and the form preview. */
  async function nextFor(key: RollGroupKey): Promise<string> {
    const rows = await loadStudents(key.classId);
    return nextRollNumber(rows || (deps.getStudents() as RollStudent[]), key);
  }

  /** Validation of a typed roll number against fresh database rows. */
  async function validateFor(key: RollGroupKey, wanted: unknown, studentId?: string) {
    const rows = await loadStudents(key.classId);
    return validateRollNumber(rows || (deps.getStudents() as RollStudent[]), key, wanted, studentId);
  }

  // ------------------------------------------------------------------ preview (admin only)
  app.get('/api/students/roll-numbers/preview', deps.requireRole(ROLL_ADMIN_ROLES), async (req: Request, res: Response) => {
    const rows = await loadStudents(clean(req.query.classId) || undefined);
    if (!rows) return res.status(503).json({ success: false, error: 'The database could not be read. Try again in a moment.' });
    const plan = buildReorganizePlan(rows, {
      classId: clean(req.query.classId) || undefined,
      section: clean(req.query.section, 20) || undefined,
      academicSession: clean(req.query.academicSession, 40) || undefined,
    });
    res.json({ success: true, ...plan });
  });

  // ------------------------------------------------------------------ reorganize (admin only, explicit confirmation)
  app.post('/api/students/roll-numbers/reorganize', deps.requireRole(ROLL_ADMIN_ROLES), async (req: Request, res: Response) => {
    const body = req.body || {};
    if (body.confirm !== true) {
      return res.status(400).json({ success: false, code: 'CONFIRMATION_REQUIRED', error: 'Confirm the reorganization after reviewing the preview.' });
    }
    if (!clean(body.planHash)) {
      return res.status(400).json({ success: false, code: 'PLAN_HASH_REQUIRED', error: 'Open the preview first, then confirm that preview.' });
    }
    if (!deps.isDbConnected()) {
      return res.status(503).json({ success: false, error: 'MongoDB is not connected, so roll numbers cannot be reorganized right now.' });
    }
    const filter = {
      classId: clean(body.classId) || undefined,
      section: clean(body.section, 20) || undefined,
      academicSession: clean(body.academicSession, 40) || undefined,
    };

    const release = await acquireRollLock();
    try {
      const rows = await loadStudents(filter.classId);
      if (!rows) return res.status(503).json({ success: false, error: 'The database could not be read. Nothing was changed.' });
      const plan = buildReorganizePlan(rows, filter);
      if (plan.planHash !== clean(body.planHash)) {
        return res.status(409).json({
          success: false,
          code: 'PLAN_STALE',
          error: 'Student records changed after the preview was made. Review the new preview and confirm again.',
          ...plan,
        });
      }
      const changes = changesOf(plan);
      if (changes.length === 0) {
        return res.json({ success: true, applied: 0, message: 'Roll numbers are already sequential. Nothing to change.' });
      }

      const result = await mongoService.applyRollNumberChanges(changes.map((c) => ({ studentId: c.studentId, from: c.from, to: c.to })));
      if (!result.ok) {
        return res.status(409).json({ success: false, code: 'APPLY_FAILED', error: result.error || 'Nothing was changed.' });
      }

      // Keep the in-memory copy, the disk copy and the enrollment rows in step with MongoDB.
      const actor = (req as any).currentUser || {};
      const byId = new Map(changes.map((c) => [c.studentId, c]));
      for (const s of deps.getStudents()) {
        const c = byId.get(s.id);
        if (!c) continue;
        s.rollNumber = c.to;
        s.updatedAt = new Date().toISOString();
        void deps.syncEnrollment(s, actor.name || 'Admin').catch(() => {});
      }
      deps.persistStudents();

      const changeMap: Record<string, { from: any; to: any }> = {};
      for (const c of changes.slice(0, 1500)) changeMap[c.studentId] = { from: c.from, to: c.to };
      const groupSummary = plan.groups
        .filter((g) => g.changedCount > 0)
        .map((g) => `${g.className || g.classId}-${g.section} (${g.academicSession}): ${g.changedCount}/${g.total}`)
        .join('; ')
        .slice(0, 600);
      deps.audit(
        req,
        'STUDENT_ROLL_NUMBERS_REORGANIZED',
        'Student',
        filter.classId || 'ALL',
        `Reorganized roll numbers: ${changes.length} student(s) updated across ${plan.groups.filter((g) => g.changedCount > 0).length} group(s). ${groupSummary}`,
        { changes: changeMap, planHash: plan.planHash, writeMode: result.mode, scope: filter }
      );
      deps.broadcast({ id: 'roll-numbers', classId: filter.classId, section: filter.section }, 'Roll numbers reorganized');

      return res.json({
        success: true,
        applied: result.applied,
        mode: result.mode,
        groupsChanged: plan.groups.filter((g) => g.changedCount > 0).length,
        message: `${result.applied} roll number(s) updated. Existing roll numbers will not change automatically from now on.`,
      });
    } catch (err: any) {
      console.error('[RollNumbers] Reorganize failed:', err);
      return res.status(500).json({ success: false, error: 'Could not reorganize roll numbers. Nothing was changed.' });
    } finally {
      release();
    }
  });

  // ------------------------------------------------------------------ helpers for forms
  app.get('/api/students/roll-numbers/next', deps.requireRole(ROLL_EDIT_ROLES), async (req: Request, res: Response) => {
    const key = keyFrom(req.query);
    if (!key.classId || !key.section) return res.status(400).json({ success: false, error: 'Class and section are required.' });
    res.json({ success: true, rollNumber: await nextFor(key), ...key });
  });

  app.post('/api/students/roll-numbers/validate', deps.requireRole(ROLL_EDIT_ROLES), async (req: Request, res: Response) => {
    const body = req.body || {};
    const key = keyFrom(body);
    if (!key.classId || !key.section) return res.status(400).json({ success: false, error: 'Class and section are required.' });
    const result = await validateFor(key, body.rollNumber, clean(body.studentId) || undefined);
    res.json({ success: true, ...result });
  });

  return { nextFor, validateFor, acquireLock: acquireRollLock, withLock: withRollLock, parseRoll };
}
