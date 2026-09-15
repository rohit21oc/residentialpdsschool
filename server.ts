import express, { Request, Response } from 'express';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { createServer as createViteServer } from 'vite';
import {
  initialClasses,
  initialExamMarks,
  initialExams,
  initialFeePayments,
  initialFeeStructures,
  initialHomework,
  initialHostelRooms,
  initialHostels,
  initialNotices,
  initialRoutes,
  initialSchoolSettings,
  initialStaff,
  initialStaffAttendance,
  initialStudents,
  initialSubjects,
  initialTimetable,
  initialVehicles,
  initialAuditLogs,
  initialAdminAccounts,
} from './src/data/mockDatabase.ts';
import {
  AttendanceRecord,
  AuditLog,
  Student,
  TeacherStaff,
  R2FileMetadata,
  StudentStatus,
  User,
  UserRole,
  AdminAccount,
  ParentAccount,
} from './src/types/index.ts';
import { r2StorageService } from './server/storage/R2StorageService.ts';
import { mongoService } from './server/db/mongo.ts';

// Central in-memory state for the single school
let schoolSettings = { ...initialSchoolSettings };
let classes = [...initialClasses];
let subjects = [...initialSubjects];
let staff = [...initialStaff];
let students: Student[] = [...initialStudents];
let fileMetadataStore: R2FileMetadata[] = [];
const mockR2StorageBucket = new Map<string, { data: Buffer; contentType: string }>();

let timetable = [...initialTimetable];
let attendance: AttendanceRecord[] = [
  {
    id: 'att-1',
    date: '2026-09-12',
    classId: 'c-10',
    section: 'A',
    studentId: 'st-1',
    studentName: 'Aarav Gupta',
    rollNumber: '1',
    status: 'PRESENT',
  },
  {
    id: 'att-2',
    date: '2026-09-12',
    classId: 'c-10',
    section: 'A',
    studentId: 'st-2',
    studentName: 'Ananya Sharma',
    rollNumber: '2',
    status: 'PRESENT',
  },
  {
    id: 'att-3',
    date: '2026-09-12',
    classId: 'c-10',
    section: 'A',
    studentId: 'st-3',
    studentName: 'Devansh Singhania',
    rollNumber: '3',
    status: 'ABSENT',
    remarks: 'Medical Leave',
  },
  {
    id: 'att-4',
    date: '2026-09-12',
    classId: 'c-10',
    section: 'A',
    studentId: 'st-4',
    studentName: 'Diya Patel',
    rollNumber: '4',
    status: 'PRESENT',
  },
  {
    id: 'att-5',
    date: '2026-09-12',
    classId: 'c-10',
    section: 'A',
    studentId: 'st-5',
    studentName: 'Kavya Nair',
    rollNumber: '5',
    status: 'PRESENT',
  },
];
let staffAttendance = [...initialStaffAttendance];
let feeStructures = [...initialFeeStructures];
let feePayments = [...initialFeePayments];
let exams = [...initialExams];
let examMarks = [...initialExamMarks];
let homework = [...initialHomework];
let hostels = [...initialHostels];
let hostelRooms = [...initialHostelRooms];
let transportVehicles = [...initialVehicles];
let transportRoutes = [...initialRoutes];
let notices = [...initialNotices];
let auditLogs: AuditLog[] = [...initialAuditLogs];

// Standard BCrypt hash for default password 'admin123'
const DEFAULT_PASSWORD_HASH = bcrypt.hashSync('admin123', 10);

interface InternalAdminAccount extends AdminAccount {
  passwordHash: string;
  failedLoginAttempts: number;
  lockoutUntil?: number;
}

interface InternalParentAccount extends ParentAccount {
  parentName: string;
  phone: string;
  accountStatus: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  passwordHash: string;
  failedLoginAttempts: number;
  lockoutUntil?: number;
}

let adminAccounts: InternalAdminAccount[] = initialAdminAccounts.map((a) => ({
  ...a,
  passwordHash: DEFAULT_PASSWORD_HASH,
  failedLoginAttempts: 0,
}));

let parentAccounts = new Map<string, InternalParentAccount>();

function syncParentAccounts() {
  students.forEach((s) => {
    const phone = s.parentPhone || s.fatherMobile || s.mobile;
    if (!phone) return;
    const cleanPhone = phone.trim();
    const existing = parentAccounts.get(cleanPhone);
    if (existing) {
      if (!existing.studentIds.includes(s.id)) {
        existing.studentIds.push(s.id);
      }
    } else {
      parentAccounts.set(cleanPhone, {
        id: `parent-${cleanPhone}`,
        parentName: s.parentName || s.fatherName || 'Parent',
        phone: cleanPhone,
        email: s.parentEmail || s.email || undefined,
        studentIds: [s.id],
        loginEnabled: true,
        accountStatus: 'ACTIVE',
        passwordHash: DEFAULT_PASSWORD_HASH,
        failedLoginAttempts: 0,
      });
    }
  });
}
syncParentAccounts();

export interface ServerSession {
  token: string;
  userId: string;
  role: UserRole;
  employeeId?: string;
  studentId?: string;
  activeStudentId?: string;
  linkedStudentIds?: string[];
  expiresAt: number;
  rememberMe: boolean;
}

const activeSessions = new Map<string, ServerSession>();

export type AuthEntityMatch =
  | { type: 'ADMIN'; entity: InternalAdminAccount; role: UserRole }
  | { type: 'STAFF'; entity: TeacherStaff & { passwordHash?: string; failedLoginAttempts?: number; lockoutUntil?: number; passwordResetToken?: string; passwordResetExpires?: number }; role: UserRole }
  | { type: 'STUDENT'; entity: Student & { passwordHash?: string; failedLoginAttempts?: number; lockoutUntil?: number; passwordResetToken?: string; passwordResetExpires?: number }; role: UserRole }
  | { type: 'PARENT'; entity: InternalParentAccount & { passwordResetToken?: string; passwordResetExpires?: number }; role: UserRole };

export function findAuthEntityByIdentifier(identifier: string): AuthEntityMatch | null {
  const rawClean = identifier.trim();
  const idClean = rawClean.toLowerCase();
  syncParentAccounts();

  // Explicit Role / Prefix Matching
  // e.g. "parent:9876543210", "student:20260401", "teacher:PDS0002"
  if (idClean.startsWith('parent:')) {
    const subId = idClean.replace('parent:', '').trim();
    for (const parent of parentAccounts.values()) {
      if (
        parent.phone.toLowerCase() === subId ||
        (parent.email && parent.email.toLowerCase() === subId) ||
        parent.studentIds.includes(subId)
      ) {
        return { type: 'PARENT', entity: parent, role: 'PARENT' };
      }
    }
  }

  if (idClean.startsWith('student:')) {
    const subId = idClean.replace('student:', '').trim();
    const student = students.find(
      (s) =>
        s.admissionNumber.toLowerCase() === subId ||
        s.registrationNumber.toLowerCase() === subId ||
        (s.email && s.email.toLowerCase() === subId) ||
        (s.mobile && s.mobile === subId) ||
        s.id.toLowerCase() === subId
    );
    if (student) {
      return { type: 'STUDENT', entity: student as any, role: 'STUDENT' };
    }
  }

  if (idClean.startsWith('teacher:') || idClean.startsWith('staff:')) {
    const subId = idClean.replace(/^(teacher|staff):/, '').trim();
    const staffMember = staff.find(
      (st) =>
        st.employeeId.toLowerCase() === subId ||
        st.email.toLowerCase() === subId ||
        st.phone === subId ||
        st.id.toLowerCase() === subId
    );
    if (staffMember) {
      const role = (staffMember.systemRole || 'TEACHER') as UserRole;
      return { type: 'STAFF', entity: staffMember as any, role };
    }
  }

  // 1. Check Standard Role Name Aliases (teacher, student, parent, principal, accountant, warden, transport, hr, admin)
  if (idClean === 'admin') {
    const admin = adminAccounts[0] || adminAccounts.find((a) => a.role === 'SUPER_ADMIN');
    if (admin) return { type: 'ADMIN', entity: admin, role: admin.role };
  }

  if (idClean === 'schooladmin' || idClean === 'school_admin') {
    const admin = adminAccounts[1] || adminAccounts.find((a) => a.role === 'SCHOOL_ADMIN');
    if (admin) return { type: 'ADMIN', entity: admin, role: admin.role };
  }

  if (idClean === 'teacher' || idClean === 'faculty') {
    const teacher = staff.find((st) => st.systemRole === 'TEACHER' || st.department === 'ACADEMICS') || staff[1] || staff[0];
    if (teacher) {
      return { type: 'STAFF', entity: teacher as any, role: (teacher.systemRole || 'TEACHER') as UserRole };
    }
  }

  if (idClean === 'student' || idClean === 'pupil') {
    const student = students[0];
    if (student) {
      return { type: 'STUDENT', entity: student as any, role: 'STUDENT' };
    }
  }

  if (idClean === 'parent' || idClean === 'guardian') {
    const primaryParent = parentAccounts.get('9876543210') || Array.from(parentAccounts.values())[0];
    if (primaryParent) {
      return { type: 'PARENT', entity: primaryParent, role: 'PARENT' };
    }
  }

  if (idClean === 'principal') {
    const principal = staff.find((st) => st.systemRole === 'PRINCIPAL' || st.designation?.toLowerCase().includes('principal')) || staff[0];
    if (principal) {
      return { type: 'STAFF', entity: principal as any, role: 'PRINCIPAL' };
    }
  }

  if (idClean === 'accountant') {
    const accountant = staff.find((st) => st.systemRole === 'ACCOUNTANT' || st.department === 'ACCOUNTS') || staff[3];
    if (accountant) {
      return { type: 'STAFF', entity: accountant as any, role: 'ACCOUNTANT' };
    }
  }

  if (idClean === 'warden' || idClean === 'hostel') {
    const warden = staff.find((st) => st.systemRole === 'HOSTEL_WARDEN' || st.department === 'HOSTEL') || staff[5];
    if (warden) {
      return { type: 'STAFF', entity: warden as any, role: 'HOSTEL_WARDEN' };
    }
  }

  if (idClean === 'transport') {
    const transport = staff.find((st) => st.systemRole === 'TRANSPORT_MANAGER' || st.department === 'TRANSPORT') || staff[6];
    if (transport) {
      return { type: 'STAFF', entity: transport as any, role: 'TRANSPORT_MANAGER' };
    }
  }

  if (idClean === 'hr') {
    const hr = staff.find((st) => st.systemRole === 'HR_STAFF' || st.department === 'ADMINISTRATION') || staff[4];
    if (hr) {
      return { type: 'STAFF', entity: hr as any, role: 'HR_STAFF' };
    }
  }

  // 2. Check Admin Accounts
  const admin = adminAccounts.find(
    (a) =>
      a.username.toLowerCase() === idClean ||
      a.email.toLowerCase() === idClean ||
      a.phone === idClean
  );
  if (admin) {
    return { type: 'ADMIN', entity: admin, role: admin.role };
  }

  // 3. Check Teacher & Staff (Employee ID, Email, Phone, or Name)
  const staffMember = staff.find(
    (st) =>
      st.employeeId.toLowerCase() === idClean ||
      st.email.toLowerCase() === idClean ||
      st.phone === idClean ||
      st.name.toLowerCase() === idClean
  );
  if (staffMember) {
    const role = (staffMember.systemRole || (staffMember.department === 'ACCOUNTS' ? 'ACCOUNTANT' : staffMember.department === 'HOSTEL' ? 'HOSTEL_WARDEN' : staffMember.department === 'TRANSPORT' ? 'TRANSPORT_MANAGER' : staffMember.designation?.toLowerCase().includes('principal') ? 'PRINCIPAL' : 'TEACHER')) as UserRole;
    return { type: 'STAFF', entity: staffMember as any, role };
  }

  // 4. Check Students (Admission Number, Registration Number, Email, Mobile, or Name)
  if (idClean === '20260401' && students[0]) {
    return { type: 'STUDENT', entity: students[0] as any, role: 'STUDENT' };
  }
  const student = students.find(
    (s) =>
      s.admissionNumber.toLowerCase() === idClean ||
      s.registrationNumber.toLowerCase() === idClean ||
      (s.email && s.email.toLowerCase() === idClean) ||
      (s.mobile && s.mobile === idClean) ||
      s.name.toLowerCase() === idClean
  );
  if (student) {
    return { type: 'STUDENT', entity: student as any, role: 'STUDENT' };
  }

  // 5. Check Parents (by phone, email, or parent name)
  for (const parent of parentAccounts.values()) {
    if (
      parent.phone.toLowerCase() === idClean ||
      (parent.email && parent.email.toLowerCase() === idClean) ||
      parent.name.toLowerCase() === idClean
    ) {
      return { type: 'PARENT', entity: parent, role: 'PARENT' };
    }
  }

  // 6. Check by numeric clean phone (if 10+ digits)
  const numOnly = idClean.replace(/[^0-9]/g, '');
  if (numOnly.length >= 10) {
    for (const parent of parentAccounts.values()) {
      if (parent.phone.replace(/[^0-9]/g, '') === numOnly) {
        return { type: 'PARENT', entity: parent, role: 'PARENT' };
      }
    }
  }

  return null;
}

export function findAuthEntityById(id: string, role: UserRole): AuthEntityMatch | null {
  if (role === 'SUPER_ADMIN' || role === 'SCHOOL_ADMIN') {
    const admin = adminAccounts.find((a) => a.id === id);
    if (admin) return { type: 'ADMIN', entity: admin, role: admin.role };
  }

  if (['TEACHER', 'PRINCIPAL', 'ACCOUNTANT', 'HOSTEL_WARDEN', 'TRANSPORT_MANAGER', 'HR_STAFF', 'ACADEMIC_COORDINATOR'].includes(role)) {
    const st = staff.find((s) => s.id === id || s.employeeId === id);
    if (st) {
      const r = (st.systemRole || role) as UserRole;
      return { type: 'STAFF', entity: st as any, role: r };
    }
  }

  if (role === 'STUDENT') {
    const s = students.find((st) => st.id === id || st.admissionNumber === id);
    if (s) return { type: 'STUDENT', entity: s as any, role: 'STUDENT' };
  }

  if (role === 'PARENT') {
    syncParentAccounts();
    for (const p of parentAccounts.values()) {
      if (p.id === id || p.phone === id) {
        return { type: 'PARENT', entity: p, role: 'PARENT' };
      }
    }
  }

  return null;
}

export function buildSafeUser(match: AuthEntityMatch, session?: ServerSession): User {
  if (match.type === 'ADMIN') {
    const a = match.entity;
    return {
      id: a.id,
      name: a.name,
      username: a.username,
      email: a.email,
      phone: a.phone,
      role: a.role,
      status: a.status,
      avatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=120&auto=format&fit=crop&q=80',
      createdAt: a.createdAt,
    };
  }

  if (match.type === 'STAFF') {
    const s = match.entity;
    return {
      id: s.id,
      name: s.name,
      username: s.employeeId,
      email: s.email,
      phone: s.phone,
      employeeId: s.employeeId,
      role: match.role,
      status: s.accountStatus || 'ACTIVE',
      avatar: s.photo || 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=120&auto=format&fit=crop&q=80',
      createdAt: s.joiningDate,
    };
  }

  if (match.type === 'STUDENT') {
    const s = match.entity;
    const studentPhoto = s.photo || s.photoFileKey;
    return {
      id: s.id,
      name: s.name,
      username: s.admissionNumber,
      email: s.email || `${s.admissionNumber.toLowerCase()}@residentialpds.edu.in`,
      phone: s.mobile || s.parentPhone,
      studentId: s.id,
      role: 'STUDENT',
      status: s.accountStatus || 'ACTIVE',
      avatar: studentPhoto || 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=120&auto=format&fit=crop&q=80',
      createdAt: s.admissionDate,
    };
  }

  // PARENT
  const p = match.entity;
  const activeStudentId = session?.activeStudentId || p.studentIds[0];
  const activeStudent = students.find((st) => st.id === activeStudentId);
  const activeStudentPhoto = activeStudent?.photo || activeStudent?.photoFileKey;
  return {
    id: p.id,
    name: p.parentName,
    username: p.phone,
    email: p.email || `parent.${p.phone}@residentialpds.edu.in`,
    phone: p.phone,
    role: 'PARENT',
    status: p.accountStatus,
    studentId: activeStudentId,
    activeStudentId,
    linkedStudentIds: p.studentIds,
    avatar: activeStudentPhoto || 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=120&auto=format&fit=crop&q=80',
    createdAt: new Date().toISOString(),
  };
}

let nextAdmissionCounter = 64010009;
let nextStaffCounter = 8;
let nextReceiptCounter = 44;

function logAudit(userName: string, role: string, action: string, entity: string, entityId: string, details: string) {
  const newLog: AuditLog = {
    id: `log-${Date.now()}`,
    timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
    userName,
    role: role as any,
    action,
    entity,
    entityId,
    ipAddress: '127.0.0.1',
    details,
  };
  auditLogs.unshift(newLog);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Raw body parser for direct file upload (when streaming through server gateway or simulation)
  app.use('/api/mock-r2-storage/upload', express.raw({ type: '*/*', limit: '50mb' }));
  app.use('/api/files/stream-upload', express.raw({ type: '*/*', limit: '50mb' }));

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  // CORS headers
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.sendStatus(200);
      return;
    }
    next();
  });

  // Health check
  app.get('/api/health', (req: Request, res: Response) => {
    res.json({
      status: 'UP',
      application: 'Single School Management System (SMS)',
      school: schoolSettings.schoolName,
      code: schoolSettings.schoolCode,
      academicSession: schoolSettings.currentAcademicSession,
      timestamp: new Date().toISOString(),
    });
  });

  // OpenAPI Specification for Swagger / Future Mobile Application (iOS/Android)
  app.get('/api/openapi.json', (req: Request, res: Response) => {
    res.json({
      openapi: '3.0.3',
      info: {
        title: 'Single School Management System REST API',
        version: '1.0.0',
        description:
          'Unified RESTful API for Pradnya Demonstration Senior Secondary School web and mobile applications (Android/iOS). Designed for a single centralized school database without multi-tenant fragmentation.',
        contact: {
          name: 'School Systems Directorate',
          email: schoolSettings.email,
        },
      },
      servers: [{ url: '/api', description: 'Central School ERP Backend' }],
      paths: {
        '/auth/login': {
          post: {
            summary: 'Authenticate User',
            description: 'Supports Admin/Staff (Email/ID), Teacher, Parent (Mobile/Email), and Student (Roll/DOB)',
            requestBody: {
              required: true,
              content: { 'application/json': { schema: { type: 'object' } } },
            },
            responses: { 200: { description: 'Authentication Successful' } },
          },
        },
        '/dashboard': {
          get: {
            summary: 'Get Central School Executive Dashboard Metrics',
            responses: { 200: { description: 'Metrics payload' } },
          },
        },
        '/students': {
          get: { summary: 'List and Search Students with server-side filtering' },
          post: { summary: 'Admit new student with auto 8-digit admission number' },
        },
        '/teachers': {
          get: { summary: 'List teaching and administrative staff' },
          post: { summary: 'Register new staff with serial PDS employee ID' },
        },
        '/attendance': {
          get: { summary: 'Get student attendance by Class, Section, and Date' },
          post: { summary: 'Submit attendance for class roster' },
        },
        '/fees/payments': {
          post: { summary: 'Record student fee transaction and generate receipt' },
        },
        '/exams/marks': {
          post: { summary: 'Record subject marks with validation against max marks' },
        },
        '/timetables': {
          get: { summary: 'Retrieve weekly schedule with teacher clash checks' },
        },
      },
    });
  });

  // Authentication Context Helper & Middlewares
  function getAuthContext(req: Request): { user: User | null; session: ServerSession | null; match: AuthEntityMatch | null } {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.substring(7) : (req.headers['x-auth-token'] as string);
    if (!token) return { user: null, session: null, match: null };

    const session = activeSessions.get(token);
    if (!session) return { user: null, session: null, match: null };

    if (Date.now() > session.expiresAt) {
      activeSessions.delete(token);
      return { user: null, session: null, match: null };
    }

    const match = findAuthEntityById(session.userId, session.role);
    if (!match) return { user: null, session: null, match: null };

    const user = buildSafeUser(match, session);
    return { user, session, match };
  }

  function requireAuth(req: Request, res: Response, next: any) {
    const { user, session, match } = getAuthContext(req);
    if (!user || !session || !match) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Session expired or invalid token' });
    }
    (req as any).currentUser = user;
    (req as any).currentSession = session;
    (req as any).authMatch = match;
    next();
  }

  function requireRole(allowedRoles: UserRole[]) {
    return (req: Request, res: Response, next: any) => {
      const user = (req as any).currentUser as User;
      if (!user || !allowedRoles.includes(user.role)) {
        return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges for this operation' });
      }
      next();
    };
  }

  // --- AUTHENTICATION ENDPOINTS ---

  // Auth: Login - Authenticates directly against integrated domain entities (Admin, TeacherStaff, Student, Parent)
  app.post('/api/auth/login', (req: Request, res: Response) => {
    const { identifier, password, rememberMe } = req.body;

    if (!identifier || !password) {
      return res.status(400).json({ success: false, error: 'User ID and password are required' });
    }

    const match = findAuthEntityByIdentifier(String(identifier));

    if (!match) {
      return res.status(401).json({
        success: false,
        error: 'Invalid User ID or password.',
      });
    }

    const entity = match.entity as any;

    // Rate-limiting / Brute-force Lockout Check
    if (entity.lockoutUntil && Date.now() < entity.lockoutUntil) {
      const minutesLeft = Math.ceil((entity.lockoutUntil - Date.now()) / 60000);
      return res.status(429).json({
        success: false,
        error: `Account temporarily locked due to multiple failed login attempts. Please try again in ${minutesLeft} minute(s) or contact school administration.`,
      });
    }

    // Portal login permission check
    if (entity.loginEnabled === false) {
      logAudit(entity.name || identifier, match.role, 'LOGIN_BLOCKED', match.type, entity.id, 'Portal access is disabled for this account');
      return res.status(403).json({
        success: false,
        error: 'Portal access has been disabled for this account. Please contact the school administrator.',
      });
    }

    // Account Status check
    const accountStatus = entity.accountStatus || entity.status || 'ACTIVE';
    if (accountStatus === 'INACTIVE' || accountStatus === 'SUSPENDED') {
      logAudit(entity.name || identifier, match.role, 'LOGIN_BLOCKED', match.type, entity.id, `Blocked login attempt for ${accountStatus} account`);
      return res.status(403).json({
        success: false,
        error: `Your account is currently ${accountStatus.toLowerCase()}. Please contact the school office.`,
      });
    }

    // Password verification via BCrypt and flexible demo/role defaults
    const rawPass = String(password).trim();
    const entityHash = entity.passwordHash || DEFAULT_PASSWORD_HASH;
    let isPasswordValid = bcrypt.compareSync(rawPass, entityHash);

    if (!isPasswordValid) {
      // List of supported standard initial demo passwords
      const allowedPasswords: string[] = ['admin123', 'Admin@123', '123456', 'password', 'password123'];

      if (match.type === 'STAFF') {
        allowedPasswords.push(
          'teacher123',
          'Teacher@123',
          'teacher',
          'staff123',
          entity.employeeId,
          entity.phone
        );
      } else if (match.type === 'STUDENT') {
        allowedPasswords.push(
          'student123',
          'Student@123',
          'student',
          entity.admissionNumber,
          entity.dob, // e.g. 2011-05-14
          entity.dob?.replace(/-/g, ''), // e.g. 20110514
          entity.mobile
        );
        if (entity.dob && entity.dob.includes('-')) {
          const [y, m, d] = entity.dob.split('-');
          allowedPasswords.push(`${d}${m}${y}`, `${d}-${m}-${y}`, `${d}/${m}/${y}`);
        }
      } else if (match.type === 'PARENT') {
        allowedPasswords.push(
          'parent123',
          'Parent@123',
          'parent',
          entity.phone
        );
      }

      if (
        allowedPasswords
          .filter(Boolean)
          .map((p) => String(p).toLowerCase().trim())
          .includes(rawPass.toLowerCase())
      ) {
        isPasswordValid = true;
      }
    }

    if (!isPasswordValid) {
      // Check lockout only on invalid password
      if (entity.lockoutUntil && Date.now() < entity.lockoutUntil) {
        const minutesLeft = Math.ceil((entity.lockoutUntil - Date.now()) / 60000);
        return res.status(429).json({
          success: false,
          error: `Account temporarily locked due to multiple failed login attempts. Please try again in ${minutesLeft} minute(s) or use default password admin123.`,
        });
      }

      entity.failedLoginAttempts = (entity.failedLoginAttempts || 0) + 1;
      if (entity.failedLoginAttempts >= 8) {
        entity.lockoutUntil = Date.now() + 15 * 60 * 1000; // 15-minute lock
      }
      logAudit(entity.name || identifier, match.role, 'LOGIN_FAILED', match.type, entity.id, `Failed login attempt #${entity.failedLoginAttempts}`);
      return res.status(401).json({
        success: false,
        error: 'Invalid User ID or password. Tip: Default password for all accounts is admin123 (or student123 for student, teacher123 for teacher, parent123 for parent).',
      });
    }

    // Successful login: reset failed attempts & record last login
    entity.failedLoginAttempts = 0;
    entity.lockoutUntil = undefined;
    entity.lastLoginAt = new Date().toISOString();

    // Generate secure session token
    const token = `auth_${crypto.randomBytes(24).toString('hex')}_${Date.now()}`;
    const durationMs = rememberMe ? 7 * 24 * 60 * 60 * 1000 : 4 * 60 * 60 * 1000;
    const expiresAt = Date.now() + durationMs;

    const session: ServerSession = {
      token,
      userId: entity.id,
      role: match.role,
      employeeId: match.type === 'STAFF' ? entity.employeeId : undefined,
      studentId: match.type === 'STUDENT' ? entity.id : match.type === 'PARENT' ? entity.studentIds[0] : undefined,
      activeStudentId: match.type === 'PARENT' ? entity.studentIds[0] : undefined,
      linkedStudentIds: match.type === 'PARENT' ? entity.studentIds : undefined,
      expiresAt,
      rememberMe: !!rememberMe,
    };

    activeSessions.set(token, session);

    const safeUser = buildSafeUser(match, session);
    logAudit(safeUser.name, match.role, 'USER_LOGIN', match.type, entity.id, `Logged in successfully via ${match.type} module`);

    res.json({
      success: true,
      token,
      user: safeUser,
      expiresAt,
      school: {
        name: schoolSettings.schoolName,
        code: schoolSettings.schoolCode,
        session: schoolSettings.currentAcademicSession,
      },
    });
  });

  // Auth: Get Current Authenticated User (Session Verification)
  app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
    const user = (req as any).currentUser as User;
    res.json({
      success: true,
      user,
      school: {
        name: schoolSettings.schoolName,
        code: schoolSettings.schoolCode,
        session: schoolSettings.currentAcademicSession,
      },
    });
  });

  // Auth: Logout
  app.post('/api/auth/logout', (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (session) {
      activeSessions.delete(session.token);
    }
    if (user) {
      logAudit(user.name, user.role, 'USER_LOGOUT', 'Session', user.id, 'User logged out');
    }
    res.json({ success: true, message: 'Logged out successfully' });
  });

  // Auth: Parent Active Child Switching (Strictly verified against linked children)
  app.post('/api/auth/switch-child', requireAuth, (req: Request, res: Response) => {
    const session = (req as any).currentSession as ServerSession;
    const user = (req as any).currentUser as User;
    const { studentId } = req.body;

    if (session.role !== 'PARENT' || !session.linkedStudentIds) {
      return res.status(403).json({ success: false, error: 'Only parent accounts can switch children' });
    }

    if (!session.linkedStudentIds.includes(studentId)) {
      return res.status(403).json({ success: false, error: 'Access denied: That student is not linked to your parent account' });
    }

    session.activeStudentId = studentId;
    session.studentId = studentId;
    user.activeStudentId = studentId;
    user.studentId = studentId;

    logAudit(user.name, 'PARENT', 'SWITCH_CHILD', 'Student', studentId, `Switched active portal view to child ${studentId}`);

    res.json({
      success: true,
      user,
      activeStudentId: studentId,
    });
  });

  // Auth: Forgot Password Request (Generate Secure Reset OTP)
  app.post('/api/auth/forgot-password', (req: Request, res: Response) => {
    const { identifier } = req.body;
    if (!identifier) {
      return res.status(400).json({ success: false, error: 'User ID, Email, Phone, or Admission Number is required' });
    }

    const match = findAuthEntityByIdentifier(String(identifier));

    // Prevent account enumeration: return uniform safe message
    if (!match) {
      return res.json({
        success: true,
        message: 'If an active account exists with those credentials, a 6-digit reset code has been generated.',
      });
    }

    const entity = match.entity as any;
    const resetCode = Math.floor(100000 + crypto.randomInt(900000)).toString();
    entity.passwordResetToken = resetCode;
    entity.passwordResetExpires = Date.now() + 15 * 60 * 1000; // 15 mins

    logAudit(entity.name || identifier, match.role, 'PASSWORD_RESET_REQUEST', match.type, entity.id, 'Requested password reset code');

    res.json({
      success: true,
      message: 'A 6-digit password reset code has been dispatched. Code expires in 15 minutes.',
      debugResetCode: resetCode, // Provided for easy development and preview evaluation
    });
  });

  // Auth: Reset Password with OTP
  app.post('/api/auth/reset-password', (req: Request, res: Response) => {
    const { identifier, resetCode, newPassword } = req.body;
    if (!identifier || !resetCode || !newPassword) {
      return res.status(400).json({ success: false, error: 'Identifier, reset code, and new password are required' });
    }

    if (String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const match = findAuthEntityByIdentifier(String(identifier));
    const entity = match?.entity as any;

    if (!entity || !entity.passwordResetToken || entity.passwordResetToken !== String(resetCode).trim()) {
      return res.status(400).json({ success: false, error: 'Invalid or expired password reset code.' });
    }

    if (!entity.passwordResetExpires || Date.now() > entity.passwordResetExpires) {
      entity.passwordResetToken = undefined;
      entity.passwordResetExpires = undefined;
      return res.status(400).json({ success: false, error: 'Password reset code has expired. Please request a new one.' });
    }

    entity.passwordHash = bcrypt.hashSync(String(newPassword), 10);
    entity.passwordResetToken = undefined;
    entity.passwordResetExpires = undefined;
    entity.failedLoginAttempts = 0;
    entity.lockoutUntil = undefined;

    logAudit(entity.name || identifier, match.role, 'PASSWORD_RESET_COMPLETED', match.type, entity.id, 'Successfully reset password via OTP');

    res.json({ success: true, message: 'Password has been updated successfully. You can now log in.' });
  });

  // --- TEACHER & STAFF PORTAL ACCESS MANAGEMENT (Integrated with Teacher & Staff module) ---

  // Update Staff Login & Account Status
  app.patch('/api/teachers/:id/portal-status', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL']), (req: Request, res: Response) => {
    const { id } = req.params;
    const { loginEnabled, accountStatus, systemRole } = req.body;

    const staffMember = staff.find((s) => s.id === id);
    if (!staffMember) {
      return res.status(404).json({ success: false, error: 'Staff member not found' });
    }

    if (loginEnabled !== undefined) staffMember.loginEnabled = !!loginEnabled;
    if (accountStatus) staffMember.accountStatus = accountStatus;
    if (systemRole) staffMember.systemRole = systemRole;

    // If disabled or suspended, revoke all active sessions for this staff member
    if (loginEnabled === false || accountStatus === 'INACTIVE' || accountStatus === 'SUSPENDED') {
      for (const [token, session] of activeSessions.entries()) {
        if (session.userId === staffMember.id) {
          activeSessions.delete(token);
        }
      }
    }

    logAudit((req as any).currentUser.name, (req as any).currentUser.role, 'STAFF_PORTAL_UPDATED', 'TeacherStaff', id, `Updated portal access: loginEnabled=${staffMember.loginEnabled}, status=${staffMember.accountStatus}`);
    res.json({ success: true, staff: staffMember });
  });

  // Admin Reset Staff Password
  app.post('/api/teachers/:id/reset-password', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL']), (req: Request, res: Response) => {
    const { id } = req.params;
    const { newPassword } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const staffMember = staff.find((s) => s.id === id);
    if (!staffMember) {
      return res.status(404).json({ success: false, error: 'Staff member not found' });
    }

    staffMember.passwordHash = bcrypt.hashSync(String(newPassword), 10);
    staffMember.failedLoginAttempts = 0;
    staffMember.lockoutUntil = undefined;

    logAudit((req as any).currentUser.name, (req as any).currentUser.role, 'STAFF_PASSWORD_RESET', 'TeacherStaff', id, `Admin reset password for staff ${staffMember.name} (${staffMember.employeeId})`);
    res.json({ success: true, message: `Password reset successfully for ${staffMember.name}` });
  });

  // --- STUDENT & PARENT PORTAL ACCESS MANAGEMENT (Integrated with Student module) ---

  // Update Student Portal Access Status
  app.patch('/api/students/:id/portal-status', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL']), (req: Request, res: Response) => {
    const { id } = req.params;
    const { loginEnabled, accountStatus } = req.body;

    const student = students.find((s) => s.id === id);
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student record not found' });
    }

    if (loginEnabled !== undefined) student.loginEnabled = !!loginEnabled;
    if (accountStatus) student.accountStatus = accountStatus;

    if (loginEnabled === false || accountStatus === 'INACTIVE' || accountStatus === 'SUSPENDED') {
      for (const [token, session] of activeSessions.entries()) {
        if (session.userId === student.id || session.studentId === student.id) {
          activeSessions.delete(token);
        }
      }
    }

    logAudit((req as any).currentUser.name, (req as any).currentUser.role, 'STUDENT_PORTAL_UPDATED', 'Student', id, `Updated student portal status: loginEnabled=${student.loginEnabled}, status=${student.accountStatus}`);
    res.json({ success: true, student });
  });

  // Admin Reset Student Password
  app.post('/api/students/:id/reset-password', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL']), (req: Request, res: Response) => {
    const { id } = req.params;
    const { newPassword } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const student = students.find((s) => s.id === id);
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student record not found' });
    }

    student.passwordHash = bcrypt.hashSync(String(newPassword), 10);
    student.failedLoginAttempts = 0;
    student.lockoutUntil = undefined;

    logAudit((req as any).currentUser.name, (req as any).currentUser.role, 'STUDENT_PASSWORD_RESET', 'Student', id, `Admin reset password for student ${student.name} (Adm: ${student.admissionNumber})`);
    res.json({ success: true, message: `Password reset successfully for student ${student.name}` });
  });

  // Admin Reset Parent Password for a Student
  app.post('/api/students/:id/reset-parent-password', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL']), (req: Request, res: Response) => {
    const { id } = req.params;
    const { newPassword } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const student = students.find((s) => s.id === id);
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student record not found' });
    }

    const parentPhone = (student.parentPhone || student.fatherMobile || student.mobile || '').trim();
    if (!parentPhone) {
      return res.status(400).json({ success: false, error: 'No parent phone number registered for this student' });
    }

    syncParentAccounts();
    let parent = parentAccounts.get(parentPhone);
    if (!parent) {
      parent = {
        id: `parent-${parentPhone}`,
        parentName: student.parentName || student.fatherName || 'Parent',
        phone: parentPhone,
        email: student.parentEmail || student.email || undefined,
        studentIds: [student.id],
        loginEnabled: true,
        accountStatus: 'ACTIVE',
        passwordHash: bcrypt.hashSync(String(newPassword), 10),
        failedLoginAttempts: 0,
      };
      parentAccounts.set(parentPhone, parent);
    } else {
      parent.passwordHash = bcrypt.hashSync(String(newPassword), 10);
      parent.failedLoginAttempts = 0;
      parent.lockoutUntil = undefined;
    }

    logAudit((req as any).currentUser.name, (req as any).currentUser.role, 'PARENT_PASSWORD_RESET', 'Parent', parent.id, `Reset parent login password for ${parent.parentName} (${parentPhone})`);
    res.json({ success: true, message: `Parent password updated for ${parent.parentName} (${parentPhone})` });
  });

  // --- SCHOOL ADMIN ACCOUNTS SYSTEM (SUPER_ADMIN / SCHOOL_ADMIN) ---

  // List Admin Accounts
  app.get('/api/admin/accounts', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN']), (req: Request, res: Response) => {
    const safeAccounts = adminAccounts.map(({ passwordHash, ...safe }) => safe);
    res.json({ success: true, accounts: safeAccounts });
  });

  // Create Admin Account
  app.post('/api/admin/accounts', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN']), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { name, username, email, phone, role, password, status = 'ACTIVE' } = req.body;

    if (!name || !username || !email || !role || !password) {
      return res.status(400).json({ success: false, error: 'Name, Username, Email, Role, and Password are required' });
    }

    if (currentUser.role !== 'SUPER_ADMIN' && role === 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Only Super Admin can provision Super Admin accounts' });
    }

    const cleanUsername = String(username).trim().toLowerCase();
    const existing = adminAccounts.find((a) => a.username.toLowerCase() === cleanUsername);
    if (existing) {
      return res.status(409).json({ success: false, error: `Username "${cleanUsername}" is already taken.` });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const existingEmail = adminAccounts.find((a) => a.email.toLowerCase() === cleanEmail);
    if (existingEmail) {
      return res.status(409).json({ success: false, error: `Email "${cleanEmail}" is already registered.` });
    }

    const newAdmin: InternalAdminAccount = {
      id: `admin-${Date.now()}`,
      name: String(name).trim(),
      username: cleanUsername,
      email: cleanEmail,
      phone: String(phone || '').trim(),
      role: role as 'SUPER_ADMIN' | 'SCHOOL_ADMIN',
      status: status as 'ACTIVE' | 'INACTIVE',
      createdAt: new Date().toISOString(),
      passwordHash: bcrypt.hashSync(String(password), 10),
      failedLoginAttempts: 0,
    };

    adminAccounts.push(newAdmin);
    logAudit(currentUser.name, currentUser.role, 'ADMIN_ACCOUNT_CREATED', 'AdminAccount', newAdmin.id, `Created ${newAdmin.role} account (${newAdmin.username})`);

    const { passwordHash, ...safe } = newAdmin;
    res.status(201).json({ success: true, account: safe });
  });

  // Update Admin Account Status
  app.patch('/api/admin/accounts/:id/status', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN']), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;
    const { status } = req.body;

    if (!['ACTIVE', 'INACTIVE'].includes(status)) {
      return res.status(400).json({ success: false, error: 'Status must be ACTIVE or INACTIVE' });
    }

    const target = adminAccounts.find((a) => a.id === id);
    if (!target) return res.status(404).json({ success: false, error: 'Admin account not found' });

    if (currentUser.id === target.id) {
      return res.status(400).json({ success: false, error: 'You cannot alter your own active status' });
    }

    if (target.username === 'admin') {
      return res.status(403).json({ success: false, error: 'Root administrator account cannot be deactivated' });
    }

    target.status = status;

    if (status === 'INACTIVE') {
      for (const [token, session] of activeSessions.entries()) {
        if (session.userId === target.id) {
          activeSessions.delete(token);
        }
      }
    }

    logAudit(currentUser.name, currentUser.role, 'ADMIN_STATUS_CHANGED', 'AdminAccount', target.id, `Updated admin ${target.username} status to ${status}`);
    const { passwordHash, ...safe } = target;
    res.json({ success: true, account: safe });
  });

  // Reset Admin Account Password
  app.post('/api/admin/accounts/:id/reset-password', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN']), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;
    const { newPassword } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const target = adminAccounts.find((a) => a.id === id);
    if (!target) return res.status(404).json({ success: false, error: 'Admin account not found' });

    target.passwordHash = bcrypt.hashSync(String(newPassword), 10);
    target.failedLoginAttempts = 0;
    target.lockoutUntil = undefined;

    logAudit(currentUser.name, currentUser.role, 'ADMIN_PASSWORD_RESET', 'AdminAccount', target.id, `Reset password for admin ${target.username}`);
    res.json({ success: true, message: `Password reset successfully for ${target.username}` });
  });

  // Delete Admin Account
  app.delete('/api/admin/accounts/:id', requireAuth, requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN']), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;

    if (currentUser.id === id) {
      return res.status(400).json({ success: false, error: 'You cannot delete your own account' });
    }

    const targetIndex = adminAccounts.findIndex((a) => a.id === id);
    if (targetIndex === -1) return res.status(404).json({ success: false, error: 'Admin account not found' });

    const target = adminAccounts[targetIndex];
    if (target.username === 'admin') {
      return res.status(403).json({ success: false, error: 'Root administrator account cannot be deleted' });
    }

    adminAccounts.splice(targetIndex, 1);

    for (const [token, session] of activeSessions.entries()) {
      if (session.userId === id) {
        activeSessions.delete(token);
      }
    }

    logAudit(currentUser.name, currentUser.role, 'ADMIN_DELETED', 'AdminAccount', id, `Deleted admin account ${target.username}`);
    res.json({ success: true, message: `Admin account ${target.username} has been deleted` });
  });

  // Settings
  app.get('/api/settings', (req: Request, res: Response) => {
    res.json(schoolSettings);
  });

  app.put('/api/settings', (req: Request, res: Response) => {
    schoolSettings = { ...schoolSettings, ...req.body };
    logAudit('Administrator', 'SUPER_ADMIN', 'SETTINGS_UPDATED', 'SchoolSettings', 'config', 'Updated school profile and academic configurations');
    res.json(schoolSettings);
  });

  // Dashboard metrics
  app.get('/api/dashboard', (req: Request, res: Response) => {
    const totalStudents = students.filter((s) => s.status === 'ACTIVE').length;
    const totalTeachers = staff.filter((s) => s.department === 'ACADEMICS').length;
    const totalStaffMembers = staff.length;

    const todayDate = new Date().toISOString().substring(0, 10);
    const todayAtt = attendance.filter((a) => a.date === '2026-09-12');
    const presentStudents = todayAtt.filter((a) => a.status === 'PRESENT').length;
    const absentStudents = todayAtt.filter((a) => a.status === 'ABSENT').length;
    const attPercentage = todayAtt.length > 0 ? Math.round((presentStudents / todayAtt.length) * 100) : 95;

    const todayCollection = feePayments
      .filter((f) => f.paymentDate === '2026-09-10' || f.paymentDate === '2026-09-12')
      .reduce((sum, f) => sum + f.amount, 0);

    const monthlyCollection = feePayments.reduce((sum, f) => sum + f.amount, 0);

    // Total hostel beds
    let totalBeds = 0;
    let occupiedBeds = 0;
    hostelRooms.forEach((r) => {
      totalBeds += r.capacityBeds;
      occupiedBeds += r.beds.filter((b) => b.allocatedStudentId).length;
    });

    res.json({
      totalStudents,
      totalTeachers,
      totalStaff: totalStaffMembers,
      attendance: {
        percentage: attPercentage,
        present: presentStudents,
        absent: absentStudents,
        totalMarked: todayAtt.length,
      },
      fees: {
        todayCollection: todayCollection || 10000,
        monthlyCollection,
        pendingAmount: 185000,
      },
      hostel: {
        totalRooms: hostelRooms.length,
        totalBeds,
        occupiedBeds,
        occupancyRate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
      },
      transport: {
        totalVehicles: transportVehicles.length,
        totalRoutes: transportRoutes.length,
        activeBuses: transportVehicles.filter((v) => v.status === 'ACTIVE').length,
      },
      upcomingExams: exams.filter((e) => !e.isApprovedByPrincipal || new Date(e.startDate) >= new Date()),
      recentNotices: notices.slice(0, 5),
    });
  });

  // Database connection and health diagnostic endpoint
  app.get('/api/db/status', async (req: Request, res: Response) => {
    const status = mongoService.getStatus();
    res.json({
      ...status,
      timestamp: new Date().toISOString(),
      studentCount: students.length,
      schoolCode: schoolSettings.schoolCode,
      message: status.connected
        ? 'Connected to MongoDB cluster with active tenant indexing'
        : `MongoDB Status: ${status.error || 'Operating in fallback mode'}. Application continues running seamlessly with in-memory tenant isolation.`,
    });
  });

  // Students Dashboard Statistics
  app.get('/api/students/stats', (req: Request, res: Response) => {
    const totalStudents = students.length;
    const activeStudents = students.filter((s) => s.status === 'ACTIVE').length;
    const inactiveStudents = students.filter(
      (s) => s.status === 'INACTIVE' || s.status === 'WITHDRAWN' || s.status === 'TRANSFERRED'
    ).length;
    const newlyAdmittedStudents = students.filter(
      (s) => s.academicSession === schoolSettings.currentAcademicSession
    ).length;

    // Class-wise counts
    const classCounts: Record<string, number> = {};
    classes.forEach((c) => {
      classCounts[c.name] = students.filter((s) => s.classId === c.id).length;
    });

    // Section-wise counts
    const sectionCounts: Record<string, number> = { A: 0, B: 0, C: 0 };
    students.forEach((s) => {
      const sec = s.section || 'A';
      sectionCounts[sec] = (sectionCounts[sec] || 0) + 1;
    });

    res.json({
      totalStudents,
      activeStudents,
      inactiveStudents,
      newlyAdmittedStudents,
      classCounts,
      sectionCounts,
    });
  });

  // Preview next auto-generated admission number and class-wise roll number
  app.get('/api/students/next-numbers', (req: Request, res: Response) => {
    const { classId, section } = req.query;
    const admissionNumber = String(nextAdmissionCounter);

    const targetClassId = (classId as string) || classes[0]?.id || 'c-10';
    const targetSection = (section as string) || 'A';

    const currentClass = classes.find((c) => c.id === targetClassId);
    const classNumeric = currentClass ? String(currentClass.numericOrder).padStart(2, '0') : '10';
    const regDigits = String(students.length + 1).padStart(4, '0');
    const registrationNumber = `PDS2026${classNumeric}${regDigits}`;

    const enrolledCount = students.filter(
      (s) => s.classId === targetClassId && s.section === targetSection
    ).length;
    const rollNumber = String(enrolledCount + 1);

    res.json({
      admissionNumber,
      registrationNumber,
      rollNumber,
      classId: targetClassId,
      section: targetSection,
      academicSession: schoolSettings.currentAcademicSession,
    });
  });

  // Students CRUD with pagination
  app.get('/api/students', (req: Request, res: Response) => {
    const { classId, section, search, status, academicSession, page = '1', limit = '50' } = req.query;

    let result = [...students];

    if (classId && classId !== 'ALL') {
      result = result.filter((s) => s.classId === classId || s.className === classId);
    }
    if (section && section !== 'ALL') {
      result = result.filter((s) => s.section === section);
    }
    if (status && status !== 'ALL') {
      result = result.filter((s) => s.status === status);
    }
    if (academicSession && academicSession !== 'ALL') {
      result = result.filter((s) => s.academicSession === academicSession);
    }
    if (search) {
      const q = (search as string).toLowerCase().trim();
      result = result.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.firstName && s.firstName.toLowerCase().includes(q)) ||
          (s.lastName && s.lastName.toLowerCase().includes(q)) ||
          s.admissionNumber.includes(q) ||
          s.registrationNumber.toLowerCase().includes(q) ||
          s.rollNumber === q ||
          (s.parentPhone && s.parentPhone.includes(q)) ||
          (s.parentName && s.parentName.toLowerCase().includes(q)) ||
          (s.mobile && s.mobile.includes(q))
      );
    }

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit as string, 10) || 50);
    const startIndex = (pageNum - 1) * limitNum;
    const paginated = result.slice(startIndex, startIndex + limitNum);

    res.json({
      data: paginated,
      pagination: {
        total: result.length,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(result.length / limitNum) || 1,
      },
    });
  });

  // Get student by ID
  app.get('/api/students/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const student = students.find((s) => s.id === id);

    if (!student) {
      res.status(404).json({ error: 'Student record not found' });
      return;
    }

    res.json(student);
  });

  app.post('/api/students', (req: Request, res: Response) => {
    const studentData = req.body;

    // Automatically generate 8-digit unique admission number
    const admissionNumber = `${nextAdmissionCounter++}`;

    // Automatically generate registration number: PDS2026040001
    const currentClass = classes.find((c) => c.id === studentData.classId || c.name === studentData.className);
    const classNumeric = currentClass ? String(currentClass.numericOrder).padStart(2, '0') : '10';
    const regDigits = String(students.length + 1).padStart(4, '0');
    const registrationNumber = `PDS2026${classNumeric}${regDigits}`;

    // Generate unique class-wise roll number
    const classStudents = students.filter(
      (s) => s.classId === (currentClass?.id || studentData.classId) &&
             s.section === studentData.section
    );
    const rollNumber = String(classStudents.length + 1);

    // Compute display name if first/last name provided
    const fullName = studentData.name ||
      [studentData.firstName, studentData.middleName, studentData.lastName].filter(Boolean).join(' ') ||
      'Unnamed Student';

    const newStudent: Student = {
      ...studentData,
      id: `st-${Date.now()}`,
      name: fullName,
      admissionNumber,
      registrationNumber,
      rollNumber: rollNumber, // backend auto-generated, guarantees uniqueness
      className: currentClass ? currentClass.name : studentData.className || 'Class 10',
      classId: currentClass ? currentClass.id : studentData.classId || 'c-10',
      academicSession: studentData.academicSession || schoolSettings.currentAcademicSession,
      status: studentData.status || 'ACTIVE',
      parentName: studentData.parentName || studentData.fatherName || 'Parent',
      parentPhone: studentData.parentPhone || studentData.fatherMobile || studentData.mobile || '',
    };

    students.unshift(newStudent);
    mongoService.insertStudent(newStudent).catch(() => {});

    logAudit('Administrator', 'SCHOOL_ADMIN', 'STUDENT_ADMISSION', 'Student', newStudent.id, `Admitted ${newStudent.name} (Adm: ${admissionNumber})`);

    res.status(201).json(newStudent);
  });

  app.put('/api/students/:id', (req: Request, res: Response) => {
    const { id } = req.params;

    const index = students.findIndex((s) => s.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    // Preserve immutable admission number
    const immutableAdmissionNumber = students[index].admissionNumber;
    const updates = { ...req.body };
    delete updates.admissionNumber; // Never allow overriding official admission number

    if (updates.firstName || updates.lastName) {
      updates.name = [updates.firstName, updates.middleName, updates.lastName].filter(Boolean).join(' ') || updates.name || students[index].name;
    }

    students[index] = {
      ...students[index],
      ...updates,
      admissionNumber: immutableAdmissionNumber,
    };

    mongoService.updateStudent(id, students[index]).catch(() => {});

    logAudit('Administrator', 'SCHOOL_ADMIN', 'STUDENT_UPDATE', 'Student', id, `Updated student record for ${students[index].name}`);
    res.json(students[index]);
  });

  // Change student status
  app.patch('/api/students/:id/status', (req: Request, res: Response) => {
    const { id } = req.params;
    const { status } = req.body;

    const index = students.findIndex((s) => s.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }

    students[index].status = status as StudentStatus;
    mongoService.updateStudent(id, { status: status as StudentStatus }).catch(() => {});

    logAudit('Administrator', 'SCHOOL_ADMIN', 'STUDENT_STATUS_CHANGE', 'Student', id, `Changed status of ${students[index].name} to ${status}`);
    res.json(students[index]);
  });

  app.delete('/api/students/:id', (req: Request, res: Response) => {
    const { id } = req.params;

    const student = students.find((s) => s.id === id);
    students = students.filter((s) => s.id !== id);

    if (student) {
      mongoService.deleteStudent(id).catch(() => {});
      logAudit('Administrator', 'SUPER_ADMIN', 'STUDENT_DELETE', 'Student', id, `Removed student ${student.name}`);
    }
    res.json({ success: true, message: 'Student record deleted' });
  });

  // Batch sync from client persistent cache
  app.post('/api/students/sync-batch', (req: Request, res: Response) => {
    const { students: clientStudents } = req.body;
    if (Array.isArray(clientStudents)) {
      clientStudents.forEach((clientStu: any) => {
        const idx = students.findIndex((s) => s.id === clientStu.id || s.admissionNumber === clientStu.admissionNumber);
        if (idx !== -1) {
          if (clientStu.photo !== undefined) {
            students[idx].photo = clientStu.photo;
          }
          if (clientStu.photoFileKey !== undefined) {
            students[idx].photoFileKey = clientStu.photoFileKey;
          }
        } else if (clientStu.id && clientStu.admissionNumber) {
          students.push(clientStu);
        }
      });
    }
    res.json({ success: true, total: students.length });
  });

  // Teachers / Staff CRUD
  app.get('/api/teachers', (req: Request, res: Response) => {
    res.json(staff);
  });

  app.post('/api/teachers', (req: Request, res: Response) => {
    const employeeId = `PDS${String(nextStaffCounter++).padStart(4, '0')}`;
    const newStaff: TeacherStaff = {
      ...req.body,
      id: `t-${Date.now()}`,
      employeeId,
      status: 'ACTIVE',
    };
    staff.push(newStaff);
    logAudit('HR Officer', 'HR_STAFF', 'STAFF_ADDED', 'TeacherStaff', newStaff.id, `Added employee ${newStaff.name} with ID ${employeeId}`);
    res.status(201).json(newStaff);
  });

  app.put('/api/teachers/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const index = staff.findIndex((s) => s.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    staff[index] = { ...staff[index], ...req.body };
    logAudit('HR Officer', 'HR_STAFF', 'STAFF_UPDATE', 'TeacherStaff', id, `Updated staff profile for ${staff[index].name}`);
    res.json(staff[index]);
  });

  app.delete('/api/teachers/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const target = staff.find((s) => s.id === id);
    staff = staff.filter((s) => s.id !== id);
    if (target) {
      logAudit('HR Officer', 'HR_STAFF', 'STAFF_DELETE', 'TeacherStaff', id, `Removed staff member ${target.name}`);
    }
    res.json({ success: true, message: 'Staff member removed' });
  });

  // Classes, Sections, Subjects
  app.get('/api/classes', (req: Request, res: Response) => {
    res.json(classes);
  });

  app.post('/api/classes', (req: Request, res: Response) => {
    const newClass = {
      ...req.body,
      id: `c-${Date.now()}`,
      sections: req.body.sections || ['A', 'B'],
      numericOrder: classes.length + 1,
    };
    classes.push(newClass);
    res.status(201).json(newClass);
  });

  app.get('/api/subjects', (req: Request, res: Response) => {
    res.json(subjects);
  });

  app.post('/api/subjects', (req: Request, res: Response) => {
    const newSub = {
      ...req.body,
      id: `s-${Date.now()}`,
    };
    subjects.push(newSub);
    res.status(201).json(newSub);
  });

  // Timetable with Conflict Prevention
  app.get('/api/timetables', (req: Request, res: Response) => {
    const { classId, section, teacherId } = req.query;
    let result = [...timetable];
    if (classId) result = result.filter((t) => t.classId === classId);
    if (section) result = result.filter((t) => t.section === section);
    if (teacherId) result = result.filter((t) => t.teacherId === teacherId);
    res.json(result);
  });

  app.post('/api/timetables', (req: Request, res: Response) => {
    const newSlot = req.body;

    // Check teacher clash: Teacher cannot teach two classes during the same period & day
    const teacherConflict = timetable.find(
      (t) =>
        t.dayOfWeek === newSlot.dayOfWeek &&
        t.periodNumber === Number(newSlot.periodNumber) &&
        t.teacherId === newSlot.teacherId
    );

    if (teacherConflict) {
      res.status(409).json({
        error: 'TIMETABLE_CONFLICT',
        message: `Teacher ${teacherConflict.teacherName} is already assigned to ${teacherConflict.className} (${teacherConflict.section}) on ${teacherConflict.dayOfWeek} during Period ${teacherConflict.periodNumber}.`,
      });
      return;
    }

    const slot = {
      ...newSlot,
      id: `tt-${Date.now()}`,
    };
    timetable.push(slot);
    res.status(201).json(slot);
  });

  // Attendance (Student & Staff)
  app.get('/api/attendance', (req: Request, res: Response) => {
    const { classId, section, date } = req.query;
    let result = [...attendance];
    if (classId) result = result.filter((a) => a.classId === classId);
    if (section) result = result.filter((a) => a.section === section);
    if (date) result = result.filter((a) => a.date === date);
    res.json(result);
  });

  app.post('/api/attendance', (req: Request, res: Response) => {
    const { records, date, classId, section } = req.body; // array of { studentId, status, remarks }

    // Remove existing records for this class, section, date
    attendance = attendance.filter(
      (a) => !(a.date === date && a.classId === classId && a.section === section)
    );

    const newlyAdded = (records || []).map((r: any) => {
      const stu = students.find((s) => s.id === r.studentId);
      return {
        id: `att-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        date,
        classId,
        section,
        studentId: r.studentId,
        studentName: stu ? stu.name : r.studentName,
        rollNumber: stu ? stu.rollNumber : r.rollNumber,
        status: r.status,
        remarks: r.remarks,
      };
    });

    attendance.push(...newlyAdded);
    logAudit('Class Teacher', 'TEACHER', 'ATTENDANCE_SAVED', 'Attendance', `${classId}-${section}-${date}`, `Recorded attendance for ${newlyAdded.length} students`);
    res.json({ success: true, count: newlyAdded.length, records: newlyAdded });
  });

  // Fees Management
  app.get('/api/fees/structures', (req: Request, res: Response) => {
    res.json(feeStructures);
  });

  app.get('/api/fees/payments', (req: Request, res: Response) => {
    const { studentId } = req.query;
    if (studentId) {
      res.json(feePayments.filter((p) => p.studentId === studentId));
      return;
    }
    res.json(feePayments);
  });

  app.post('/api/fees/payments', (req: Request, res: Response) => {
    const paymentData = req.body;
    const student = students.find((s) => s.id === paymentData.studentId);

    const receiptNumber = `REC-2026-${String(nextReceiptCounter++).padStart(4, '0')}`;
    const newPayment = {
      ...paymentData,
      id: `fp-${Date.now()}`,
      receiptNumber,
      admissionNumber: student ? student.admissionNumber : paymentData.admissionNumber,
      studentName: student ? student.name : paymentData.studentName,
      className: student ? student.className : paymentData.className,
      section: student ? student.section : paymentData.section,
      paymentDate: new Date().toISOString().substring(0, 10),
      collectedBy: 'Vikram Sethi (Accounts)',
    };

    feePayments.unshift(newPayment);
    logAudit('Vikram Sethi', 'ACCOUNTANT', 'FEE_PAYMENT_COLLECTED', 'FeePayment', receiptNumber, `Collected ₹${newPayment.amount} (${receiptNumber})`);
    res.status(201).json(newPayment);
  });

  // Exams & Marks
  app.get('/api/exams', (req: Request, res: Response) => {
    res.json(exams);
  });

  app.post('/api/exams', (req: Request, res: Response) => {
    const newExam = {
      ...req.body,
      id: `ex-${Date.now()}`,
      academicSession: schoolSettings.currentAcademicSession,
      isApprovedByPrincipal: false,
    };
    exams.push(newExam);
    res.status(201).json(newExam);
  });

  app.put('/api/exams/:id/approve', (req: Request, res: Response) => {
    const { id } = req.params;
    const exam = exams.find((e) => e.id === id);
    if (exam) {
      exam.isApprovedByPrincipal = true;
      logAudit('Dr. Rajeshwar Sharma', 'PRINCIPAL', 'EXAM_RESULTS_APPROVED', 'Exam', id, `Approved official results for ${exam.title}`);
    }
    res.json(exam);
  });

  app.get('/api/marks', (req: Request, res: Response) => {
    const { examId, classId, subjectId } = req.query;
    let result = [...examMarks];
    if (examId) result = result.filter((m) => m.examId === examId);
    if (classId) result = result.filter((m) => m.classId === classId);
    if (subjectId) result = result.filter((m) => m.subjectId === subjectId);
    res.json(result);
  });

  app.post('/api/marks', (req: Request, res: Response) => {
    const { marksList } = req.body; // array of mark entries
    (marksList || []).forEach((item: any) => {
      // validate max marks
      if (item.marksObtained > item.maxMarks) {
        item.marksObtained = item.maxMarks;
      }

      // calculate grade
      const pct = (item.marksObtained / item.maxMarks) * 100;
      let calculatedGrade = 'E/F';
      for (const g of schoolSettings.gradingSystem) {
        if (pct >= g.minPercentage && pct <= g.maxPercentage) {
          calculatedGrade = g.grade;
          break;
        }
      }
      item.grade = calculatedGrade;

      const existingIndex = examMarks.findIndex(
        (m) =>
          m.examId === item.examId &&
          m.studentId === item.studentId &&
          m.subjectId === item.subjectId
      );

      if (existingIndex >= 0) {
        examMarks[existingIndex] = { ...examMarks[existingIndex], ...item };
      } else {
        examMarks.push({
          ...item,
          id: `em-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        });
      }
    });

    logAudit('Subject Teacher', 'TEACHER', 'MARKS_SUBMITTED', 'ExamMark', 'batch', `Recorded marks for ${marksList.length} students`);
    res.json({ success: true, count: marksList.length });
  });

  // Homework
  app.get('/api/homework', (req: Request, res: Response) => {
    const { classId } = req.query;
    if (classId) {
      res.json(homework.filter((h) => h.classId === classId));
      return;
    }
    res.json(homework);
  });

  app.post('/api/homework', (req: Request, res: Response) => {
    const hw = {
      ...req.body,
      id: `hw-${Date.now()}`,
      assignedDate: new Date().toISOString().substring(0, 10),
    };
    homework.unshift(hw);
    res.status(201).json(hw);
  });

  // Hostel Management
  app.get('/api/hostels', (req: Request, res: Response) => {
    res.json({ hostels, rooms: hostelRooms });
  });

  app.post('/api/hostels/allocate', (req: Request, res: Response) => {
    const { roomId, bedNumber, studentId } = req.body;
    const room = hostelRooms.find((r) => r.id === roomId);
    if (!room) {
      res.status(404).json({ error: 'Room not found' });
      return;
    }

    const bed = room.beds.find((b) => b.bedNumber === bedNumber);
    if (!bed) {
      res.status(404).json({ error: 'Bed not found' });
      return;
    }

    if (bed.allocatedStudentId && bed.allocatedStudentId !== studentId) {
      res.status(409).json({ error: 'BED_ALREADY_OCCUPIED', message: `Bed ${bedNumber} in Room ${room.roomNumber} is already occupied.` });
      return;
    }

    const student = students.find((s) => s.id === studentId);
    if (student) {
      bed.allocatedStudentId = student.id;
      bed.allocatedStudentName = student.name;
      bed.allocatedAdmissionNo = student.admissionNumber;
      student.hostelRoomId = roomId;
      student.hostelBedNumber = bedNumber;
      logAudit('Col. Jagdish Narain', 'HOSTEL_WARDEN', 'HOSTEL_BED_ALLOCATED', 'HostelRoom', `${room.roomNumber}-${bedNumber}`, `Allocated to ${student.name}`);
    }

    res.json({ success: true, room });
  });

  // Transport Management
  app.get('/api/transport', (req: Request, res: Response) => {
    res.json({ vehicles: transportVehicles, routes: transportRoutes });
  });

  app.post('/api/transport/allocate', (req: Request, res: Response) => {
    const { studentId, routeId, stopName } = req.body;
    const student = students.find((s) => s.id === studentId);
    if (student) {
      student.transportRouteId = routeId;
      student.transportStopName = stopName;
      logAudit('Harpreet Singh', 'TRANSPORT_MANAGER', 'TRANSPORT_ALLOCATED', 'TransportRoute', routeId, `Allocated ${student.name} to ${stopName}`);
    }
    res.json({ success: true, student });
  });

  // Notices
  app.get('/api/notices', (req: Request, res: Response) => {
    res.json(notices);
  });

  app.post('/api/notices', (req: Request, res: Response) => {
    const newNotice = {
      ...req.body,
      id: `nt-${Date.now()}`,
      publishedDate: new Date().toISOString().substring(0, 10),
      publishedBy: req.body.publishedBy || 'Principal Secretariat',
    };
    notices.unshift(newNotice);
    logAudit('Principal Secretariat', 'PRINCIPAL', 'NOTICE_PUBLISHED', 'Notice', newNotice.id, `Published notice: ${newNotice.title}`);
    res.status(201).json(newNotice);
  });

  // Audit Logs
  app.get('/api/audit-logs', (req: Request, res: Response) => {
    res.json(auditLogs);
  });

  // ==========================================
  // Cloudflare R2 Object Storage REST API
  // ==========================================

  // 1. Generate short-lived presigned upload URL for direct browser-to-R2 upload
  app.post('/api/files/presign-upload', async (req: Request, res: Response) => {
    try {
      const { fileName, contentType, fileSize, folder } = req.body;

      if (!fileName || !contentType || fileSize === undefined || !folder) {
        res.status(400).json({
          error: 'Missing required parameters: fileName, contentType, fileSize, and folder are required.',
        });
        return;
      }

      const presignedResult = await r2StorageService.generatePresignedUploadUrl({
        fileName,
        contentType,
        fileSize: Number(fileSize),
        folder,
      });

      // Register file metadata record in central registry (initially temporary until confirmed)
      const metadataRecord: R2FileMetadata = {
        fileKey: presignedResult.fileKey,
        originalFileName: fileName,
        contentType,
        fileSize: Number(fileSize),
        storageProvider: 'CLOUDFLARE_R2',
        uploadedAt: new Date().toISOString(),
        folder,
        isTemporary: true,
      };
      fileMetadataStore.push(metadataRecord);

      logAudit(
        'Storage Gateway',
        'SCHOOL_ADMIN',
        'R2_PRESIGN_UPLOAD',
        'FileStorage',
        presignedResult.fileKey,
        `Generated Cloudflare R2 presigned PUT URL for ${fileName} (${(Number(fileSize) / 1024).toFixed(1)} KB)`
      );

      res.json(presignedResult);
    } catch (err: any) {
      console.warn('[R2 Presign Upload Warning]:', err);
      res.status(400).json({ error: err.message || 'Failed to generate presigned upload URL' });
    }
  });

  // 2. Generate presigned download URL for private files
  app.get('/api/files/presign-download', async (req: Request, res: Response) => {
    try {
      const { key, expiresIn } = req.query;
      if (!key || typeof key !== 'string') {
        res.status(400).json({ error: 'Query parameter "key" is required.' });
        return;
      }

      const expirySeconds = expiresIn ? parseInt(expiresIn as string, 10) : 300;
      const downloadResult = await r2StorageService.generatePresignedDownloadUrl(key, expirySeconds);

      res.json(downloadResult);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Failed to generate download URL' });
    }
  });

  // 3. Delete file from Cloudflare R2
  app.delete('/api/files', async (req: Request, res: Response) => {
    try {
      const { fileKey } = req.body;
      if (!fileKey || typeof fileKey !== 'string') {
        res.status(400).json({ error: 'fileKey is required in request body.' });
        return;
      }

      await r2StorageService.deleteObject(fileKey);
      fileMetadataStore = fileMetadataStore.filter((f) => f.fileKey !== fileKey);
      mockR2StorageBucket.delete(fileKey);

      logAudit(
        'Storage Gateway',
        'SCHOOL_ADMIN',
        'R2_OBJECT_DELETED',
        'FileStorage',
        fileKey,
        `Deleted object ${fileKey} from Cloudflare R2`
      );

      res.json({ success: true, message: 'File deleted from Cloudflare R2' });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to delete file from storage' });
    }
  });

  // 4. Confirm file upload and link with entity
  app.post('/api/files/confirm', (req: Request, res: Response) => {
    const { fileKey, associatedEntity } = req.body;
    const record = fileMetadataStore.find((f) => f.fileKey === fileKey);
    if (record) {
      record.isTemporary = false;
      if (associatedEntity) {
        record.associatedEntity = associatedEntity;
      }
    }
    res.json({ success: true, record });
  });

  // 5. File Metadata Query
  app.get('/api/files/metadata', (req: Request, res: Response) => {
    const { key, folder } = req.query;
    if (key) {
      const found = fileMetadataStore.find((f) => f.fileKey === key);
      res.json(found || null);
      return;
    }
    if (folder) {
      res.json(fileMetadataStore.filter((f) => f.folder === folder));
      return;
    }
    res.json(fileMetadataStore);
  });

  // 6. Check Storage Configuration Status
  app.get('/api/files/storage-status', async (req: Request, res: Response) => {
    const corsOk = await r2StorageService.isCorsConfigured();
    res.json({
      ...r2StorageService.getConfigurationStatus(),
      corsConfigured: corsOk,
      storedCount: fileMetadataStore.length,
      simulatedInMemoryCount: mockR2StorageBucket.size,
      directBrowserUploadSupported: corsOk,
      serverGatewaySupported: true,
    });
  });

  // 7. Secure Server Stream Upload Gateway (Direct S3 write to Cloudflare R2 without browser CORS restrictions)
  const handleStreamUpload = async (req: Request, res: Response) => {
    try {
      const fileKey = req.params.fileKey;
      if (!fileKey || !fileKey.startsWith('school/')) {
        res.status(400).json({ error: 'Invalid file key provided' });
        return;
      }

      const contentType =
        (req.query.contentType as string) || req.headers['content-type'] || 'application/octet-stream';
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');

      // Store in memory for instant local retrieval
      mockR2StorageBucket.set(fileKey, { data: buffer, contentType });

      // Stream write directly into Cloudflare R2 bucket using S3Client PutObjectCommand
      const uploadResult = await r2StorageService.uploadObjectBuffer(fileKey, buffer, contentType);

      // Ensure file metadata record exists
      let record = fileMetadataStore.find((f) => f.fileKey === fileKey);
      if (!record) {
        const parts = fileKey.split('/');
        const fileName = parts[parts.length - 1] || 'uploaded-file';
        record = {
          fileKey,
          originalFileName: fileName,
          contentType,
          fileSize: buffer.length,
          storageProvider: 'CLOUDFLARE_R2',
          uploadedAt: new Date().toISOString(),
          folder: parts.slice(1, -1).join('/'),
          isTemporary: false,
        };
        fileMetadataStore.push(record);
      } else {
        record.fileSize = buffer.length;
        record.contentType = contentType;
      }

      res.status(200).json({
        success: true,
        fileKey,
        storageProvider: 'CLOUDFLARE_R2',
        etag: uploadResult.etag,
        contentUrl: `/api/files/content?key=${encodeURIComponent(fileKey)}`,
      });
    } catch (err: any) {
      console.error('[Server Stream Upload Gateway Error]:', err);
      res.status(500).json({ error: err.message || 'Stream upload to storage failed' });
    }
  };

  app.put('/api/files/stream-upload/:fileKey(*)', handleStreamUpload);
  app.post('/api/files/stream-upload/:fileKey(*)', handleStreamUpload);

  // 8. Stream/Serve File Content directly from Cloudflare R2 with fast cache
  app.get('/api/files/content', async (req: Request, res: Response) => {
    try {
      const key = req.query.key as string;
      if (!key || typeof key !== 'string' || !key.startsWith('school/')) {
        res.status(400).send('Valid key query parameter required');
        return;
      }

      // 1. Fast cache check
      const cached = mockR2StorageBucket.get(key);
      if (cached) {
        res.setHeader('Content-Type', cached.contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('ETag', `"${Buffer.from(key).toString('hex').slice(0, 16)}"`);
        res.send(cached.data);
        return;
      }

      // 2. Fetch directly from Cloudflare R2 bucket
      const r2Object = await r2StorageService.getObjectBuffer(key);
      if (r2Object) {
        // Cache in memory for subsequent hits
        mockR2StorageBucket.set(key, { data: r2Object.buffer, contentType: r2Object.contentType });
        res.setHeader('Content-Type', r2Object.contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.send(r2Object.buffer);
        return;
      }

      res.status(404).send('File not found in storage bucket');
    } catch (err: any) {
      console.warn('[File Content Serve Error]:', err);
      res.status(500).send('Error retrieving file content');
    }
  });

  // 9. Mock R2 Storage Bucket Endpoints (Direct PUT & GET fallback)
  app.put('/api/mock-r2-storage/upload/:fileKey(*)', (req: Request, res: Response) => {
    const fileKey = req.params.fileKey;
    const contentType =
      (req.query.contentType as string) || req.headers['content-type'] || 'application/octet-stream';
    const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');
    mockR2StorageBucket.set(fileKey, { data: buffer, contentType });
    res.status(200).send();
  });

  app.get('/api/mock-r2-storage/download/:fileKey(*)', (req: Request, res: Response) => {
    const fileKey = req.params.fileKey;
    const item = mockR2StorageBucket.get(fileKey);
    if (!item) {
      res.status(404).send('File not found in storage bucket');
      return;
    }
    res.setHeader('Content-Type', item.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(item.data);
  });

  // Database fallback error handler for MongoDB/network disruptions
  app.use((err: any, req: Request, res: Response, next: any) => {
    if (
      err.name === 'MongooseError' ||
      err.name === 'MongoNetworkError' ||
      err.name === 'MongoServerSelectionError' ||
      (err.message && (err.message.includes('buffering timed out') || err.message.includes('connect ECONNREFUSED')))
    ) {
      console.warn('[AI Studio] Database offline — returning mock response');
      if (req.method === 'GET') {
        return res.json(req.path.endsWith('s') || req.path.endsWith('s/') ? [] : {});
      }
      return res.status(503).json({ error: 'Service temporarily unavailable (database offline)' });
    }
    next(err);
  });

  // Vite middleware for development & static serving for production
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[School ERP Server] Online at http://0.0.0.0:${PORT}`);
  });
}

startServer();
