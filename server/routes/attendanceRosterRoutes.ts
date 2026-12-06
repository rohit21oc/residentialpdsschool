/**
 * GET /api/attendance/roster?classId=&section=&date=[&rev=]
 *
 * ONE request for the teacher attendance screen: the eligible students of the class section and the marks
 * already saved for the date. It replaces "all students (several pages) + attendance" (two requests, and a
 * per-student permission check across the whole school).
 *
 * Access is the same as saving attendance: office roles for any class, a teacher only for the class section
 * where she is Class Incharge. Students and parents never use it.
 */
import type { Express, Request, RequestHandler, Response } from 'express';
import {
  DATE_RE,
  buildClassRoster,
  rosterRevision,
  resolveClass,
  type RosterAttendanceRecord,
  type RosterClass,
  type RosterStudent,
} from '../services/attendanceRoster.ts';

export const ROSTER_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'ACADEMIC_COORDINATOR', 'TEACHER'];

export interface AttendanceRosterDeps {
  requireAuth: RequestHandler;
  getAuth: (req: Request) => { user: any; session: any };
  /** The teacher's staff record, or null when it cannot be resolved. */
  findTeacher: (user: any, session: any) => any | null;
  isIncharge: (teacher: any, classId: string, section: string) => boolean;
  getStudents: () => RosterStudent[];
  getAttendance: () => RosterAttendanceRecord[];
  getClasses: () => RosterClass[];
  isEligible: (student: RosterStudent) => boolean;
  today: () => string;
  holidayOn?: (date: string) => { name?: string } | null | undefined;
  /** Answer from memory now and refresh the student list for the next request. */
  refreshStudentsInBackground?: () => void;
}

export function registerAttendanceRosterRoutes(app: Express, deps: AttendanceRosterDeps) {
  app.get('/api/attendance/roster', deps.requireAuth, (req: Request, res: Response) => {
    const { user, session } = deps.getAuth(req);
    if (!session || !ROSTER_ROLES.includes(session.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to view the attendance register.' });
    }

    const classId = String(req.query.classId || '').trim();
    const section = String(req.query.section || '').trim();
    const date = String(req.query.date || '').trim() || deps.today();
    const knownRev = String(req.query.rev || '').trim();
    if (!classId || !section) {
      return res.status(400).json({ success: false, error: 'classId and section are required.' });
    }
    if (!DATE_RE.test(date)) {
      return res.status(400).json({ success: false, error: 'date must be YYYY-MM-DD.' });
    }
    if (!resolveClass(deps.getClasses(), classId)) {
      return res.status(404).json({ success: false, error: 'Class not found.' });
    }

    if (session.role === 'TEACHER') {
      const teacher = deps.findTeacher(user, session);
      if (!teacher) return res.status(403).json({ success: false, error: 'Forbidden: Teacher profile not found.' });
      if (!deps.isIncharge(teacher, classId, section)) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: Attendance is available only for your Class Incharge class and section.',
        });
      }
    }

    deps.refreshStudentsInBackground?.();
    const roster = buildClassRoster({
      students: deps.getStudents(),
      attendance: deps.getAttendance(),
      classes: deps.getClasses(),
      classId,
      section,
      date,
      isEligible: deps.isEligible,
    });

    res.setHeader('Cache-Control', 'private, no-cache');
    const serverTime = new Date().toISOString();
    if (knownRev && knownRev === roster.rev) {
      return res.json({ success: true, unchanged: true, rev: roster.rev, serverTime });
    }
    const holiday = deps.holidayOn?.(date);
    res.json({ success: true, ...roster, holiday: holiday ? { name: holiday.name || 'Holiday' } : null, serverTime });
  });
}

export { rosterRevision };
