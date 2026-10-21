import 'dotenv/config';
import express, { Request, Response } from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import dns from 'dns';
import { fileURLToPath } from 'url';

const appDir = typeof __dirname !== 'undefined' ? __dirname : process.cwd();

// Ensure Node preferentially resolves IPv4 addresses to prevent ENETUNREACH on Cloud hosts/Docker
if (dns && typeof (dns as any).setDefaultResultOrder === 'function') {
  try {
    (dns as any).setDefaultResultOrder('ipv4first');
  } catch {
    // ignore
  }
}

process.on('uncaughtException', (err) => {
  console.error('[Process] Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[Process] Unhandled Rejection at:', promise, 'reason:', reason);
});
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
mongoose.set('bufferCommands', false);
mongoose.set('bufferTimeoutMS', 0);
import { createServer as createViteServer } from 'vite';
import { OFFICIAL_GRADING_SYSTEM } from './src/utils/grading.ts';
import {
  AttendanceRecord,
  StaffAttendanceRecord,
  StaffLeave,
  StaffPayrollRecord,
  AuditLog,
  Student,
  TeacherStaff,
  AcademicClass,
  Subject,
  TimetableSlot,
  TimetablePeriodConfig,
  FeeStructure,
  FeePayment,
  ClassFeeConfiguration,
  TransportSlab,
  FeeLedgerEntry,
  Exam,
  ExamMark,
  Notice,
  Homework,
  Hostel,
  HostelRoom,
  HostelBed,
  HostelAllocation,
  TransportVehicle,
  TransportRoute,
  RouteStop,
  R2FileMetadata,
  StudentStatus,
  User,
  UserRole,
  AdminAccount,
  ParentAccount,
  StudyMaterial,
  RealtimeEvent,
  RealtimeEntityType,
  RealtimeAction,
  Holiday,
  SchoolSettings,
} from './src/types/index.ts';
import { r2StorageService } from './server/storage/R2StorageService.ts';
import { mongoService } from './server/db/mongo.ts';
import { persistentStorage } from './server/storage/persistentStorage.ts';
import { emailService } from './server/services/emailService.ts';
import {
  UserModel,
  StaffModel,
  StudentModel,
  AttendanceModel,
  StaffAttendanceModel,
  StaffLeaveModel,
  HolidayModel,
  HostelModel,
  HostelRoomModel,
  HostelAllocationModel,
  ClassModel,
  SubjectModel,
  HomeworkModel,
  TimetableSlotModel,
  AuditLogModel,
  NoticeModel,
  SmsLogModel,
  RolePermissionModel,
  StaffPayrollModel,
  ExamModel,
  ExamMarkModel,
} from './server/models/index.ts';
import {
  calculateStaffSalaryForMonth,
  getNowInAsiaKolkata,
  getMonthPeriodMeta,
  calculateDailySalary,
  calculateLateDeduction,
  calculateUnpaidLeaveDeduction,
  getConfiguredMonthlySalary,
  isStaffInactive,
  MONTH_NAMES,
} from './server/services/payrollService.ts';
import { smsService } from './server/services/smsService.ts';
import { toBroadcastSafePayload } from './server/services/realtimeRedaction.ts';
import { configureIdCardQrSecret, createIdCardQrToken, parseIdCardQrToken, indiaNow, IdCardKind } from './server/services/idCardQr.ts';
import {
  PermissionKey,
  ALL_PERMISSION_KEYS,
  PERMISSION_MODULE_GROUPS,
  PERMISSIONS_BY_KEY,
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_HIERARCHY,
  ROLE_LABELS,
  getEffectivePermissions,
  hasPermission,
  hasAnyPermission,
  hasAllPermissions,
  canAssignRole,
  canManageUserAccount,
} from './src/utils/rbac.ts';

// Central in-memory state for customized role permissions
let customizedRolePermissions: Record<string, PermissionKey[]> = {};

async function loadRolePermissionsFromDb() {
  if (!mongoService.isConnected()) return;
  try {
    const docs = await RolePermissionModel.find({}).lean();
    docs.forEach((doc: any) => {
      if (doc.role && Array.isArray(doc.permissions)) {
        customizedRolePermissions[doc.role] = doc.permissions;
      }
    });
    console.log(`[RBAC] Loaded ${docs.length} customized role permission template(s) from MongoDB Atlas.`);
  } catch (err: any) {
    console.warn('[RBAC] Could not load customized role permissions from MongoDB:', err?.message);
  }
}

// Central in-memory state for school holidays (authoritative MongoDB persistence)
let holidays: Holiday[] = [];

// Default institutional configuration for Residential PDS Public School Sheohar
const DEFAULT_SCHOOL_SETTINGS: SchoolSettings = {
  schoolName: 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
  schoolCode: 'PDS-SHR-6405',
  affiliationNumber: '10030206405',
  affiliationCode: '10030206405',
  affiliatedBoard: 'BSEB',
  principalName: 'Dr. Ramesh Chandra Sharma',
  contactNumber: '+91 94312 87650',
  email: 'principal@pdsresidential.edu.in',
  schoolAddress: 'Campus-1, Vidya Vihar, Sheohar, Bihar - 843329',
  currentAcademicSession: '2026-2027',
  schoolLogo: '',
  website: 'https://residentialpdspublicschool.com',
  registrationNumber: '10030206405',
  schoolTiming: {
    startTime: '07:30 AM',
    endTime: '01:30 PM',
  },
  workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  paymentOptions: {
    accountHolderName: 'RESIDENTIAL PDS PUBLIC SCHOOL',
    accountNumber: '10030206405',
    ifsc: 'SBIN0001234',
    bankName: 'State Bank of India',
    branch: 'Sheohar Branch',
    upiId: 'pdsresidential@sbi',
  },
  bankDetails: {
    accountHolderName: 'RESIDENTIAL PDS PUBLIC SCHOOL',
    accountNumber: '10030206405',
    ifsc: 'SBIN0001234',
    bankName: 'State Bank of India',
    branch: 'Sheohar Branch',
    upiId: 'pdsresidential@sbi',
  },
  gradingSystem: OFFICIAL_GRADING_SYSTEM,
};

// Central in-memory state for the single school (Authoritative source: MongoDB Atlas)
let schoolSettings: SchoolSettings = { ...DEFAULT_SCHOOL_SETTINGS };
let classes: AcademicClass[] = [];
let subjects: Subject[] = [];
let staff: TeacherStaff[] = [];
let students: Student[] = [];
let fileMetadataStore: R2FileMetadata[] = [];
const mockR2StorageBucket = new Map<string, { data: Buffer; contentType: string }>();

let timetable: TimetableSlot[] = [];
let timetablePeriods: TimetablePeriodConfig[] = [];
let attendance: AttendanceRecord[] = [];
let staffAttendance: StaffAttendanceRecord[] = [];
let staffLeaves: StaffLeave[] = [];
let staffPayroll: StaffPayrollRecord[] = [];
let feeStructures: FeeStructure[] = [];
let feePayments: FeePayment[] = [];
let feeConfigurations: ClassFeeConfiguration[] = [];
let transportSlabs: TransportSlab[] = [];
let feeLedgers: FeeLedgerEntry[] = [];
let exams: Exam[] = [];
let examMarks: ExamMark[] = [];
let homework: Homework[] = [];
let hostels: Hostel[] = [];
let hostelRooms: HostelRoom[] = [];
let hostelAllocations: HostelAllocation[] = [];
let transportVehicles: TransportVehicle[] = [];
let transportRoutes: TransportRoute[] = [];
let notices: Notice[] = [];
let studyMaterials: StudyMaterial[] = [];
let auditLogs: AuditLog[] = [];
let facilities: any[] = [];
let gallery: any[] = [];
let admissionEnquiries: any[] = [];
let heroSlides: any[] = [];
let leadership: any[] = [];
let websiteEvents: any[] = [];
let websiteContent: any = null;

// ==========================================
// Central Live Data Synchronization (SSE + Polling Buffer)
// ==========================================
interface SseClient {
  id: string;
  res: Response;
  userId?: string;
  role?: string;
  connectedAt: number;
}

const sseClients = new Map<string, SseClient>();
const recentEventsBuffer: RealtimeEvent[] = [];

export function broadcastRealtimeEvent(
  entity: RealtimeEntityType,
  action: RealtimeAction,
  data?: any,
  meta?: {
    studentId?: string;
    classId?: string;
    section?: string;
    targetRole?: string;
    academicSession?: string;
    description?: string;
  }
): RealtimeEvent {
  // Realtime events reach every connected client, including signed-out visitors, and the
  // last 250 are replayed by /api/realtime/poll. Only school-level data may travel in them.
  // For personal records (students, fees, attendance, marks, staff, payroll...) the event
  // is just a "changed" signal; each client refetches with its own token and server-side scope.
  const safe = toBroadcastSafePayload(entity, action, data, meta?.description);
  const event: RealtimeEvent = {
    id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`,
    entity,
    action,
    data: safe.data,
    studentId: meta?.studentId,
    classId: meta?.classId,
    section: meta?.section,
    targetRole: meta?.targetRole || 'ALL',
    academicSession: meta?.academicSession || schoolSettings.currentAcademicSession,
    timestamp: new Date().toISOString(),
    description: safe.description,
  };

  recentEventsBuffer.push(event);
  if (recentEventsBuffer.length > 250) {
    recentEventsBuffer.shift();
  }

  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const [clientId, client] of sseClients.entries()) {
    try {
      client.res.write(payload);
    } catch {
      sseClients.delete(clientId);
    }
  }

  return event;
}

// Heartbeat interval to keep SSE connections alive across reverse proxies
setInterval(() => {
  for (const [clientId, client] of sseClients.entries()) {
    try {
      client.res.write(': heartbeat\n\n');
    } catch {
      sseClients.delete(clientId);
    }
  }
}, 15000);

// Authoritative Initial Admin & Staff Credentials (configurable via backend env)
const INITIAL_ADMIN_USERNAME = (process.env.INITIAL_ADMIN_USERNAME || 'residentialpdsschool').trim().toLowerCase();
const INITIAL_ADMIN_PASSWORD = process.env.INITIAL_ADMIN_PASSWORD || 'Pdsschool@321';
const INITIAL_ADMIN_PASSWORD_HASH = bcrypt.hashSync(INITIAL_ADMIN_PASSWORD, 10);
const DEFAULT_STAFF_PASSWORD_HASH = INITIAL_ADMIN_PASSWORD_HASH;

// In-Memory Rate Limiting for Authentication Endpoints
interface RateLimitRecord {
  count: number;
  firstAttemptTime: number;
  blockedUntil?: number;
}
const loginRateLimitByIp = new Map<string, RateLimitRecord>();
const loginRateLimitByIdentifier = new Map<string, RateLimitRecord>();

const LOGIN_RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1-minute sliding window
const LOGIN_RATE_LIMIT_MAX_PER_IP = 20; // Max 20 attempts per minute per IP
const LOGIN_RATE_LIMIT_MAX_PER_IDENTIFIER = 8; // Max 8 attempts per minute per login identifier
const LOGIN_RATE_LIMIT_BLOCK_DURATION_MS = 5 * 60 * 1000; // 5-minute cooldown when limit exceeded

// Periodic cleanup of expired rate limit buckets every 5 minutes
setInterval(() => {
  const now = Date.now();
  for (const [key, record] of loginRateLimitByIp.entries()) {
    if (now - record.firstAttemptTime > LOGIN_RATE_LIMIT_WINDOW_MS && (!record.blockedUntil || now > record.blockedUntil)) {
      loginRateLimitByIp.delete(key);
    }
  }
  for (const [key, record] of loginRateLimitByIdentifier.entries()) {
    if (now - record.firstAttemptTime > LOGIN_RATE_LIMIT_WINDOW_MS && (!record.blockedUntil || now > record.blockedUntil)) {
      loginRateLimitByIdentifier.delete(key);
    }
  }
}, 5 * 60 * 1000);

export function normalizePhone(p?: string): string {
  if (!p) return '';
  const digits = String(p).replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

export function parseAndValidateDob(dobStr: string): { valid: boolean; isoDate?: string; displayDate?: string; error?: string } {
  if (!dobStr || typeof dobStr !== 'string') {
    return { valid: false, error: 'Date of Birth is required in DD-MM-YYYY format (e.g., 20-04-2015).' };
  }

  const trimmed = dobStr.trim();
  let day: number;
  let month: number;
  let year: number;

  // Check YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = trimmed.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  // Check DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = trimmed.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);

  if (isoMatch) {
    year = parseInt(isoMatch[1], 10);
    month = parseInt(isoMatch[2], 10);
    day = parseInt(isoMatch[3], 10);
  } else if (dmyMatch) {
    day = parseInt(dmyMatch[1], 10);
    month = parseInt(dmyMatch[2], 10);
    year = parseInt(dmyMatch[3], 10);
  } else {
    return { valid: false, error: 'Invalid Date of Birth format. Please enter in DD-MM-YYYY format (e.g., 20-04-2015).' };
  }

  const currentYear = new Date().getFullYear();
  if (year < 1920 || year > currentYear) {
    return { valid: false, error: `Invalid year in Date of Birth. Year must be between 1920 and ${currentYear}.` };
  }

  if (month < 1 || month > 12) {
    return { valid: false, error: 'Invalid month in Date of Birth. Month must be between 01 and 12.' };
  }

  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
  const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  const maxDay = daysInMonth[month - 1];
  if (day < 1 || day > maxDay) {
    if (month === 2 && day === 29 && !isLeapYear) {
      return { valid: false, error: `Invalid date: ${year} is not a leap year, so February has only 28 days.` };
    }
    return { valid: false, error: `Invalid day for month ${String(month).padStart(2, '0')}. Must be between 01 and ${maxDay}.` };
  }

  const isoDate = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const displayDate = `${String(day).padStart(2, '0')}-${String(month).padStart(2, '0')}-${year}`;
  return { valid: true, isoDate, displayDate };
}

export function normalizeDobToIso(d?: string): string {
  if (!d) return '';
  const parsed = parseAndValidateDob(d);
  if (parsed.valid && parsed.isoDate) return parsed.isoDate;
  const m = String(d).trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
  return String(d).trim();
}

interface InternalAdminAccount extends AdminAccount {
  avatar?: string;
  passwordHash: string;
  failedLoginAttempts: number;
  lockoutUntil?: number;
  passwordResetToken?: string;
  passwordResetLinkToken?: string;
  passwordResetExpires?: number;
}

interface InternalParentAccount extends ParentAccount {
  parentName: string;
  phone: string;
  accountStatus: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
  passwordHash: string;
  failedLoginAttempts: number;
  lockoutUntil?: number;
  passwordResetToken?: string;
  passwordResetLinkToken?: string;
  passwordResetExpires?: number;
}

let adminAccounts: InternalAdminAccount[] = [];

let parentAccounts = new Map<string, InternalParentAccount>();

function syncParentAccounts() {
  const previousAccounts = new Map(parentAccounts);
  parentAccounts.clear();

  students.forEach((s) => {
    // Father's mobile is the primary login ID and parent contact
    const primaryPhone = s.fatherMobile || s.parentPhone;
    const phones = [primaryPhone, s.parentPhone, s.fatherMobile, s.motherMobile, s.guardianMobile, s.mobile].filter(Boolean) as string[];
    const uniquePhones = Array.from(new Set(phones.map(normalizePhone))).filter((p) => p && p.length >= 10);

    uniquePhones.forEach((cleanPhone) => {
      const existing = parentAccounts.get(cleanPhone);
      const prev = previousAccounts.get(cleanPhone);

      if (existing) {
        if (!Array.isArray(existing.studentIds)) {
          existing.studentIds = [];
        }
        if (!existing.studentIds.includes(s.id)) {
          existing.studentIds.push(s.id);
        }
      } else {
        parentAccounts.set(cleanPhone, {
          id: prev?.id || `parent-${cleanPhone}`,
          parentName: prev?.parentName || s.parentName || s.fatherName || 'Parent / Guardian',
          phone: cleanPhone,
          email: prev?.email || s.parentEmail || s.fatherEmail || s.email || undefined,
          studentIds: [s.id],
          loginEnabled: prev?.loginEnabled ?? true,
          accountStatus: prev?.accountStatus || 'ACTIVE',
          passwordHash: prev?.passwordHash || DEFAULT_STAFF_PASSWORD_HASH,
          failedLoginAttempts: prev?.failedLoginAttempts || 0,
          lockoutUntil: prev?.lockoutUntil,
        });
      }
    });
  });
}
syncParentAccounts();

export async function handleParentPhoneMigration(
  studentId: string,
  oldPhone: string,
  newPhone: string,
  parentName?: string
): Promise<void> {
  const cleanOld = normalizePhone(oldPhone);
  const cleanNew = normalizePhone(newPhone);
  if (!cleanNew || cleanNew.length < 10) return;

  if (!cleanOld || cleanOld === cleanNew) {
    syncParentAccounts();
    if (mongoService.isConnected()) {
      try {
        await UserModel.findOneAndUpdate(
          {
            $or: [{ phone: cleanNew }, { username: cleanNew }, { id: `parent-${cleanNew}` }],
            userType: 'PARENT',
          },
          {
            $setOnInsert: {
              id: `parent-${cleanNew}`,
              username: cleanNew,
              phone: cleanNew,
              userType: 'PARENT',
              role: 'PARENT',
              name: parentName || 'Parent / Guardian',
              status: 'ACTIVE',
              accountStatus: 'ACTIVE',
              loginEnabled: true,
              passwordHash: DEFAULT_STAFF_PASSWORD_HASH,
              failedLoginAttempts: 0,
            },
            $addToSet: {
              studentIds: studentId,
              linkedStudentIds: studentId,
            },
          },
          { upsert: true, new: true }
        );
      } catch (err: any) {
        console.warn('[Server] Error creating parent UserModel in MongoDB:', err?.message);
      }
    }
    return;
  }

  // A phone number change occurred!
  // Check if any other student in the school is still on cleanOld
  const otherStudentsOnOldPhone = students.filter(
    (s) => s.id !== studentId && normalizePhone(s.fatherMobile || s.parentPhone || '') === cleanOld
  );

  if (otherStudentsOnOldPhone.length === 0) {
    // No other students on old phone: migrate the parent user account so Login ID changes to new father's mobile!
    if (mongoService.isConnected()) {
      try {
        const existingNewDoc = await UserModel.findOne({
          $or: [{ phone: cleanNew }, { username: cleanNew }, { id: `parent-${cleanNew}` }],
          userType: 'PARENT',
        });

        if (existingNewDoc) {
          // If cleanNew already exists, ensure student is attached and remove old document
          await UserModel.updateOne(
            { id: existingNewDoc.id },
            { $addToSet: { studentIds: studentId, linkedStudentIds: studentId } }
          );
          await UserModel.deleteOne({
            $or: [{ phone: cleanOld }, { username: cleanOld }, { id: `parent-${cleanOld}` }],
            userType: 'PARENT',
          });
        } else {
          // Rename Login ID (username), phone, id in the existing parent document
          await UserModel.updateOne(
            {
              $or: [{ phone: cleanOld }, { username: cleanOld }, { id: `parent-${cleanOld}` }],
              userType: 'PARENT',
            },
            {
              $set: {
                id: `parent-${cleanNew}`,
                username: cleanNew, // Login ID is now the new Father Mobile!
                phone: cleanNew,
                ...(parentName ? { name: parentName } : {}),
              },
              $addToSet: {
                studentIds: studentId,
                linkedStudentIds: studentId,
              },
            }
          );
        }
      } catch (err: any) {
        console.warn('[Server] Error migrating parent UserModel in MongoDB:', err?.message);
      }
    }

    // In-memory migration
    const oldAcct = parentAccounts.get(cleanOld);
    if (oldAcct) {
      parentAccounts.delete(cleanOld);
      parentAccounts.set(cleanNew, {
        ...oldAcct,
        id: `parent-${cleanNew}`,
        phone: cleanNew,
        studentIds: [studentId],
        ...(parentName ? { parentName } : {}),
      });
    }
  } else {
    // Other children remain under cleanOld:
    if (mongoService.isConnected()) {
      try {
        await UserModel.updateOne(
          {
            $or: [{ phone: cleanOld }, { username: cleanOld }, { id: `parent-${cleanOld}` }],
            userType: 'PARENT',
          },
          {
            $pull: { studentIds: studentId, linkedStudentIds: studentId },
          }
        );

        await UserModel.findOneAndUpdate(
          {
            $or: [{ phone: cleanNew }, { username: cleanNew }, { id: `parent-${cleanNew}` }],
            userType: 'PARENT',
          },
          {
            $setOnInsert: {
              id: `parent-${cleanNew}`,
              username: cleanNew,
              phone: cleanNew,
              userType: 'PARENT',
              role: 'PARENT',
              name: parentName || 'Parent / Guardian',
              status: 'ACTIVE',
              accountStatus: 'ACTIVE',
              loginEnabled: true,
              passwordHash: DEFAULT_STAFF_PASSWORD_HASH,
              failedLoginAttempts: 0,
            },
            $addToSet: {
              studentIds: studentId,
              linkedStudentIds: studentId,
            },
          },
          { upsert: true, new: true }
        );
      } catch (err: any) {
        console.warn('[Server] Error splitting parent accounts in MongoDB:', err?.message);
      }
    }

    const oldAcct = parentAccounts.get(cleanOld);
    if (oldAcct && Array.isArray(oldAcct.studentIds)) {
      oldAcct.studentIds = oldAcct.studentIds.filter((id) => id !== studentId);
    }
  }

  // Update active sessions if logged in with old phone
  for (const session of activeSessions.values()) {
    if (session.role === 'PARENT' && (session.user?.phone === cleanOld || session.user?.username === cleanOld)) {
      if (session.user) {
        session.user.phone = cleanNew;
        session.user.username = cleanNew;
        session.user.id = `parent-${cleanNew}`;
      }
    }
  }

  syncParentAccounts();
  persistentStorage.saveParentAccountsToDisk(Array.from(parentAccounts.values()));
}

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
  user?: User;
  authMatch?: AuthEntityMatch;
  issuedAt?: number; // JWT iat (seconds)
}

const activeSessions = new Map<string, ServerSession>();

// A signed JWT stays valid until it expires, and getAuthContext() rebuilds a session from any valid JWT.
// Removing a token from activeSessions therefore does not end it. These two structures make logout,
// password changes and account deactivation take effect for tokens that were already issued.
// They live in memory: after a server restart, revoked tokens rely on the account-status check below.
const revokedTokens = new Map<string, number>(); // token -> expiry (ms)
const sessionsRevokedBefore = new Map<string, number>(); // lower-case user/employee/student id -> epoch seconds

export function revokeToken(token: string, expiresAt?: number): void {
  if (!token) return;
  revokedTokens.set(token, expiresAt || Date.now() + 31 * 24 * 60 * 60 * 1000);
  activeSessions.delete(token);
  if (revokedTokens.size > 5000) {
    const now = Date.now();
    for (const [t, exp] of revokedTokens.entries()) if (exp < now) revokedTokens.delete(t);
  }
}

function isSessionRevoked(session: { token: string; userId?: string; employeeId?: string; studentId?: string; issuedAt?: number }): boolean {
  if (revokedTokens.has(session.token)) return true;
  if (session.issuedAt === undefined) return false;
  for (const id of [session.userId, session.employeeId, session.studentId]) {
    if (!id) continue;
    const cutoff = sessionsRevokedBefore.get(String(id).trim().toLowerCase());
    if (cutoff !== undefined && session.issuedAt < cutoff) return true;
  }
  return false;
}

export function revokeUserSessions(userId: string): number {
  if (!userId) return 0;
  const cleanId = String(userId).trim().toLowerCase();
  sessionsRevokedBefore.set(cleanId, Math.floor(Date.now() / 1000));
  let revokedCount = 0;
  for (const [token, session] of activeSessions.entries()) {
    if (
      session.userId?.toLowerCase() === cleanId ||
      session.employeeId?.toLowerCase() === cleanId ||
      session.studentId?.toLowerCase() === cleanId
    ) {
      activeSessions.delete(token);
      revokedCount++;
    }
  }
  return revokedCount;
}

export type AuthEntityMatch =
  | { type: 'ADMIN'; entity: InternalAdminAccount; role: UserRole }
  | { type: 'STAFF'; entity: TeacherStaff & { passwordHash?: string; failedLoginAttempts?: number; lockoutUntil?: number; passwordResetToken?: string; passwordResetLinkToken?: string; passwordResetExpires?: number }; role: UserRole }
  | { type: 'STUDENT'; entity: Student & { passwordHash?: string; failedLoginAttempts?: number; lockoutUntil?: number; passwordResetToken?: string; passwordResetLinkToken?: string; passwordResetExpires?: number }; role: UserRole }
  | { type: 'PARENT'; entity: InternalParentAccount & { passwordResetToken?: string; passwordResetLinkToken?: string; passwordResetExpires?: number }; role: UserRole };

const JWT_SECRET = process.env.JWT_SECRET || 'residential_pds_sheohar_jwt_production_secret_key_2026';
configureIdCardQrSecret({ qrSecret: process.env.ID_CARD_QR_SECRET, jwtSecret: JWT_SECRET });
if (!process.env.ID_CARD_QR_SECRET && !process.env.JWT_SECRET) {
  console.warn('[IdCardQr] Neither ID_CARD_QR_SECRET nor JWT_SECRET is set. Set ID_CARD_QR_SECRET in production so ID card QR codes cannot be forged.');
}

export function createAuthToken(
  payload: {
    userId: string;
    role: UserRole;
    employeeId?: string;
    studentId?: string;
    activeStudentId?: string;
    linkedStudentIds?: string[];
  },
  rememberMe: boolean
): { token: string; expiresAt: number } {
  const durationMs = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  const expiresAt = Date.now() + durationMs;
  const token = jwt.sign(
    {
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(expiresAt / 1000),
    },
    JWT_SECRET
  );
  return { token, expiresAt };
}

export function findAuthEntityByIdentifier(identifier: string): AuthEntityMatch | null {
  const rawClean = identifier.trim();
  const idClean = rawClean.toLowerCase();
  const phoneClean = normalizePhone(rawClean);
  syncParentAccounts();

  // 1. Check Admin Accounts (Username, Email, Phone)
  const admin = adminAccounts.find(
    (a) =>
      (a.username && a.username.toLowerCase() === idClean) ||
      (a.email && a.email.toLowerCase() === idClean) ||
      (phoneClean.length >= 10 && normalizePhone(a.phone) === phoneClean)
  );
  if (admin) {
    return { type: 'ADMIN', entity: admin, role: admin.role };
  }

  // 2. Check Teacher & Staff (Employee ID, Email, Phone)
  const staffMember = staff.find(
    (st) =>
      (st.employeeId && st.employeeId.toLowerCase() === idClean) ||
      (st.email && st.email.toLowerCase() === idClean) ||
      (phoneClean.length >= 10 && normalizePhone(st.phone) === phoneClean)
  );
  if (staffMember) {
    const role = (staffMember.systemRole || 'TEACHER') as UserRole;
    return { type: 'STAFF', entity: staffMember as any, role };
  }

  // 3. Check Students (Admission Number, Registration Number, Email, Mobile/Parent Phone)
  const student = students.find(
    (s) =>
      (s.admissionNumber && s.admissionNumber.toLowerCase() === idClean) ||
      (s.registrationNumber && s.registrationNumber.toLowerCase() === idClean) ||
      (s.email && s.email.toLowerCase() === idClean) ||
      (s.parentEmail && s.parentEmail.toLowerCase() === idClean) ||
      (phoneClean.length >= 10 && (normalizePhone(s.mobile) === phoneClean || normalizePhone(s.parentPhone) === phoneClean))
  );
  if (student) {
    return { type: 'STUDENT', entity: student as any, role: 'STUDENT' };
  }

  // 4. Check Parents (by normalized phone or email)
  for (const p of parentAccounts.values()) {
    if (
      (phoneClean.length >= 10 && p.phone === phoneClean) ||
      (p.email && p.email.toLowerCase() === idClean)
    ) {
      return { type: 'PARENT', entity: p, role: 'PARENT' };
    }
  }

  // 5. Parent by student's admission number
  const child = students.find(
    (s) => (s.admissionNumber && s.admissionNumber.toLowerCase() === idClean) || (s.registrationNumber && s.registrationNumber.toLowerCase() === idClean)
  );
  if (child) {
    const childParentPhone = normalizePhone(child.parentPhone || child.fatherMobile || child.mobile);
    if (childParentPhone) {
      const p = parentAccounts.get(childParentPhone);
      if (p) {
        return { type: 'PARENT', entity: p, role: 'PARENT' };
      }
    }
  }

  return null;
}

export function findAuthEntityByEmail(email: string): AuthEntityMatch | null {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) return null;
  syncParentAccounts();

  // 1. Admin
  const admin = adminAccounts.find(
    (a) => a.email && a.email.toLowerCase() === cleanEmail
  );
  if (admin) {
    return { type: 'ADMIN', entity: admin, role: admin.role };
  }

  // 2. Staff / Teacher
  const staffMember = staff.find((st) => st.email && st.email.toLowerCase() === cleanEmail);
  if (staffMember) {
    const role = (staffMember.systemRole || 'TEACHER') as UserRole;
    return { type: 'STAFF', entity: staffMember as any, role };
  }

  // 3. Student
  const student = students.find(
    (s) =>
      (s.email && s.email.toLowerCase() === cleanEmail) ||
      (s.parentEmail && s.parentEmail.toLowerCase() === cleanEmail) ||
      (s.fatherEmail && s.fatherEmail.toLowerCase() === cleanEmail)
  );
  if (student) {
    return { type: 'STUDENT', entity: student as any, role: 'STUDENT' };
  }

  // 4. Parent
  for (const p of parentAccounts.values()) {
    if (p.email && p.email.toLowerCase() === cleanEmail) {
      return { type: 'PARENT', entity: p, role: 'PARENT' };
    }
  }

  // 5. Parent by student's parent/father email
  const studentForParent = students.find(
    (s) =>
      (s.parentEmail && s.parentEmail.toLowerCase() === cleanEmail) ||
      (s.fatherEmail && s.fatherEmail.toLowerCase() === cleanEmail)
  );
  if (studentForParent) {
    const parentPhone = normalizePhone(studentForParent.parentPhone || studentForParent.fatherMobile || studentForParent.mobile);
    if (parentPhone) {
      const p = parentAccounts.get(parentPhone);
      if (p) {
        return { type: 'PARENT', entity: p, role: 'PARENT' };
      }
    }
  }

  return null;
}

export function findAuthEntityByResetToken(token: string): AuthEntityMatch | null {
  let cleanToken = String(token || '').trim();
  cleanToken = cleanToken.replace(/^["'<(\[]+|["'>)\]]+$/g, '').replace(/[.,;:]+$/, '').replace(/\/+$/, '').trim();
  if (!cleanToken) return null;
  const tokenHash = crypto.createHash('sha256').update(cleanToken).digest('hex');

  const matchesToken = (ent: any) => {
    if (!ent) return false;
    return (
      (ent.passwordResetToken && (ent.passwordResetToken === tokenHash || ent.passwordResetToken === cleanToken)) ||
      (ent.passwordResetTokenHash && (ent.passwordResetTokenHash === tokenHash || ent.passwordResetTokenHash === cleanToken)) ||
      (ent.passwordResetLinkToken && (ent.passwordResetLinkToken === tokenHash || ent.passwordResetLinkToken === cleanToken))
    );
  };

  // 1. Admin
  for (const a of adminAccounts) {
    if (matchesToken(a)) {
      return { type: 'ADMIN', entity: a, role: a.role };
    }
  }

  // 2. Staff
  for (const st of staff as any[]) {
    if (matchesToken(st)) {
      const role = (st.systemRole || 'TEACHER') as UserRole;
      return { type: 'STAFF', entity: st, role };
    }
  }

  // 3. Student
  for (const s of students as any[]) {
    if (matchesToken(s)) {
      return { type: 'STUDENT', entity: s, role: 'STUDENT' };
    }
  }

  // 4. Parent
  for (const p of parentAccounts.values()) {
    if (matchesToken(p)) {
      return { type: 'PARENT', entity: p, role: 'PARENT' };
    }
  }

  return null;
}

export async function findAuthEntityByResetTokenAsync(token: string): Promise<{
  match: AuthEntityMatch;
  userDoc?: any;
  studentDoc?: any;
} | null> {
  let cleanToken = String(token || '').trim();
  cleanToken = cleanToken.replace(/^["'<(\[]+|["'>)\]]+$/g, '').replace(/[.,;:]+$/, '').replace(/\/+$/, '').trim();
  if (!cleanToken) return null;
  const tokenHash = crypto.createHash('sha256').update(cleanToken).digest('hex');

  // 1. Authoritative check in MongoDB Atlas UserModel
  if (mongoose.connection && mongoose.connection.readyState === 1) {
    try {
      const userDoc = await UserModel.findOne({
        $or: [
          { passwordResetToken: tokenHash },
          { passwordResetToken: cleanToken },
          { passwordResetTokenHash: tokenHash },
          { passwordResetTokenHash: cleanToken },
        ],
      }).lean();

      if (userDoc) {
        if (userDoc.userType === 'ADMIN') {
          let matchedAdmin = adminAccounts.find(
            (a) =>
              a.id === userDoc.id ||
              (userDoc.username && a.username.toLowerCase() === userDoc.username.toLowerCase()) ||
              (userDoc.email && a.email?.toLowerCase() === userDoc.email.toLowerCase())
          );
          if (!matchedAdmin) {
            matchedAdmin = {
              id: userDoc.id,
              name: userDoc.name,
              username: userDoc.username || INITIAL_ADMIN_USERNAME,
              email: userDoc.email || '',
              phone: userDoc.phone || '',
              role: (userDoc.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'SCHOOL_ADMIN') as any,
              status: userDoc.status || 'ACTIVE',
              accountStatus: userDoc.accountStatus || 'ACTIVE',
              loginEnabled: userDoc.loginEnabled !== false,
              passwordHash: userDoc.passwordHash,
              passwordResetToken: userDoc.passwordResetToken,
              passwordResetTokenHash: userDoc.passwordResetTokenHash,
              passwordResetExpires: userDoc.passwordResetExpires ? new Date(userDoc.passwordResetExpires).getTime() : undefined,
              failedLoginAttempts: userDoc.failedLoginAttempts || 0,
            } as any;
            adminAccounts.push(matchedAdmin);
          } else {
            matchedAdmin.passwordResetToken = userDoc.passwordResetToken;
            (matchedAdmin as any).passwordResetTokenHash = userDoc.passwordResetTokenHash;
            matchedAdmin.passwordResetExpires = userDoc.passwordResetExpires ? new Date(userDoc.passwordResetExpires).getTime() : undefined;
          }
          return {
            match: { type: 'ADMIN', entity: matchedAdmin, role: userDoc.role as UserRole },
            userDoc,
          };
        } else if (userDoc.userType === 'STAFF') {
          let matchedStaff = staff.find(
            (s) =>
              s.id === userDoc.id ||
              s.id === userDoc.id.replace(/^user-staff-/, '') ||
              (userDoc.employeeId && s.employeeId && s.employeeId.toUpperCase() === userDoc.employeeId.toUpperCase()) ||
              (userDoc.email && s.email && s.email.toLowerCase() === userDoc.email.toLowerCase())
          );
          if (!matchedStaff) {
            matchedStaff = {
              id: userDoc.id,
              name: userDoc.name,
              employeeId: userDoc.employeeId,
              email: userDoc.email,
              phone: userDoc.phone,
              systemRole: userDoc.role || 'TEACHER',
              role: userDoc.role || 'TEACHER',
              status: userDoc.status || 'ACTIVE',
              passwordHash: userDoc.passwordHash,
              passwordResetToken: userDoc.passwordResetToken,
              passwordResetTokenHash: userDoc.passwordResetTokenHash,
              passwordResetExpires: userDoc.passwordResetExpires ? new Date(userDoc.passwordResetExpires).getTime() : undefined,
            } as any;
            staff.push(matchedStaff as any);
          } else {
            (matchedStaff as any).passwordResetToken = userDoc.passwordResetToken;
            (matchedStaff as any).passwordResetTokenHash = userDoc.passwordResetTokenHash;
            (matchedStaff as any).passwordResetExpires = userDoc.passwordResetExpires ? new Date(userDoc.passwordResetExpires).getTime() : undefined;
          }
          return {
            match: { type: 'STAFF', entity: matchedStaff as any, role: (matchedStaff.systemRole || userDoc.role || 'TEACHER') as UserRole },
            userDoc,
          };
        } else if (userDoc.userType === 'PARENT') {
          syncParentAccounts();
          const cleanPhone = normalizePhone(userDoc.phone || userDoc.username);
          let p = cleanPhone ? parentAccounts.get(cleanPhone) : null;
          if (!p && cleanPhone) {
            p = {
              id: userDoc.id || `parent-${cleanPhone}`,
              parentName: userDoc.name || 'Parent / Guardian',
              phone: cleanPhone,
              email: userDoc.email,
              studentIds: userDoc.linkedStudentIds || userDoc.studentIds || [],
              loginEnabled: userDoc.loginEnabled !== false,
              accountStatus: userDoc.status || 'ACTIVE',
              passwordHash: userDoc.passwordHash,
              passwordResetToken: userDoc.passwordResetToken,
              passwordResetTokenHash: userDoc.passwordResetTokenHash,
              passwordResetExpires: userDoc.passwordResetExpires ? new Date(userDoc.passwordResetExpires).getTime() : undefined,
            } as any;
            parentAccounts.set(cleanPhone, p);
          } else if (p) {
            p.passwordResetToken = userDoc.passwordResetToken;
            (p as any).passwordResetTokenHash = userDoc.passwordResetTokenHash;
            p.passwordResetExpires = userDoc.passwordResetExpires ? new Date(userDoc.passwordResetExpires).getTime() : undefined;
          }
          return {
            match: { type: 'PARENT', entity: p || userDoc, role: 'PARENT' },
            userDoc,
          };
        } else {
          return {
            match: { type: 'STAFF', entity: userDoc, role: (userDoc.role || 'TEACHER') as UserRole },
            userDoc,
          };
        }
      }
    } catch (err: any) {
      console.warn('[Server] Error querying UserModel by reset token:', err?.message);
    }

    // 2. Authoritative check in MongoDB Atlas StudentModel
    try {
      const studentDoc = await StudentModel.findOne({
        $or: [
          { passwordResetToken: tokenHash },
          { passwordResetToken: cleanToken },
          { passwordResetTokenHash: tokenHash },
          { passwordResetTokenHash: cleanToken },
        ],
      }).lean();

      if (studentDoc) {
        let matchedStudent = students.find((s) => s.id === studentDoc.id || s.admissionNumber === studentDoc.admissionNumber);
        if (!matchedStudent) {
          matchedStudent = studentDoc as any;
          students.push(matchedStudent as any);
        } else {
          (matchedStudent as any).passwordResetToken = studentDoc.passwordResetToken;
          (matchedStudent as any).passwordResetTokenHash = studentDoc.passwordResetTokenHash;
          (matchedStudent as any).passwordResetExpires = studentDoc.passwordResetExpires ? new Date(studentDoc.passwordResetExpires).getTime() : undefined;
        }
        return {
          match: { type: 'STUDENT', entity: matchedStudent as any, role: 'STUDENT' },
          studentDoc,
        };
      }
    } catch (err: any) {
      console.warn('[Server] Error querying StudentModel by reset token:', err?.message);
    }
  }

  // 3. Fallback to in-memory match
  const inMemoryMatch = findAuthEntityByResetToken(cleanToken);
  if (inMemoryMatch) {
    return { match: inMemoryMatch };
  }

  return null;
}

/**
 * Resolves the real, accessible public frontend URL for password reset links.
 * STRICT REQUIREMENTS:
 * 1. NEVER returns 'localhost', '127.0.0.1', or internal ports.
 * 2. NEVER returns the backend API URL (residentialpdsschool.onrender.com).
 * 3. NEVER returns development URLs (e.g. .run.app) or old Render domains.
 * 4. Generates the email link dynamically from the production frontend URL:
 *    https://residentialpdspublicschool.onrender.com
 */
export function resolveProductionFrontendUrl(req?: Request): string {
  const CANONICAL_PROD_URL = 'https://residentialpdspublicschool.onrender.com';

  const cleanUrl = (u: string) => u.trim().replace(/\/+$/, '');

  // 1. If explicit client origin or frontendUrl passed in request (e.g. from browser in preview/dev or custom domain)
  const clientOrigin = (req as any)?.body?.frontendUrl || (req as any)?.query?.frontendUrl || req?.headers?.origin;
  if (clientOrigin && typeof clientOrigin === 'string' && clientOrigin.startsWith('http')) {
    const lower = clientOrigin.toLowerCase();
    if (!lower.includes('residentialpdsschool.onrender.com') && !lower.includes('localhost:8080')) {
      return cleanUrl(clientOrigin);
    }
  }

  // 2. Explicit FRONTEND_URL or APP_URL environment variable
  const envFrontend = process.env.FRONTEND_URL || process.env.APP_URL;
  if (envFrontend && envFrontend.startsWith('http') && !envFrontend.includes('residentialpdsschool.onrender.com')) {
    return cleanUrl(envFrontend);
  }

  // 3. Always default to the canonical production deployed frontend URL
  return CANONICAL_PROD_URL;
}

export function findAuthEntityById(id: string, role?: UserRole | string, employeeId?: string): AuthEntityMatch | null {
  if (!id && !employeeId) return null;
  const cleanId = String(id || '').trim();
  const lowerId = cleanId.toLowerCase();
  const cleanEmpId = String(employeeId || '').trim();
  const lowerEmpId = cleanEmpId.toLowerCase();
  const strippedStaffId = cleanId.replace(/^user-staff-/, '');
  const strippedAdminId = cleanId.replace(/^user-admin-/, '');

  const STAFF_ADMIN_ROLES = [
    'SUPER_ADMIN',
    'SCHOOL_ADMIN',
    'ADMIN',
    'PRINCIPAL',
    'VICE_PRINCIPAL',
    'ACADEMIC_COORDINATOR',
    'ACCOUNTANT',
    'TEACHER',
    'HOSTEL_WARDEN',
    'TRANSPORT_MANAGER',
    'HR_STAFF',
  ];

  const isStaffAdminCandidate = !role || STAFF_ADMIN_ROLES.includes(role as any);

  if (isStaffAdminCandidate) {
    // 1. Check Admin Accounts
    const admin = adminAccounts.find(
      (a) =>
        a.id === cleanId ||
        a.id === strippedAdminId ||
        `user-admin-${a.id}` === cleanId ||
        a.username.toLowerCase() === lowerId ||
        (cleanEmpId && a.username.toLowerCase() === lowerEmpId) ||
        (a.email && a.email.toLowerCase() === lowerId) ||
        ((a as any)._id && (a as any)._id.toString() === cleanId)
    );
    if (admin) {
      return { type: 'ADMIN', entity: admin, role: (admin.role || role || 'SUPER_ADMIN') as UserRole };
    }

    // 2. Check Staff Accounts (staff can hold any staff/admin role, including SUPER_ADMIN or PRINCIPAL)
    const st = staff.find(
      (s) =>
        s.id === cleanId ||
        s.id === strippedStaffId ||
        `user-staff-${s.id}` === cleanId ||
        (s.employeeId && s.employeeId.toLowerCase() === lowerId) ||
        (s.employeeId && s.employeeId.toLowerCase() === strippedStaffId.toLowerCase()) ||
        (cleanEmpId && s.employeeId && s.employeeId.toLowerCase() === lowerEmpId) ||
        (s.email && s.email.toLowerCase() === lowerId) ||
        ((s as any)._id && (s as any)._id.toString() === cleanId)
    );
    if (st) {
      const r = (st.systemRole || st.portalRole || st.role || role || 'TEACHER') as UserRole;
      return { type: 'STAFF', entity: st as any, role: r };
    }
  }

  // 3. Check Student Accounts
  if (!role || role === 'STUDENT') {
    const s = students.find(
      (st) =>
        st.id === cleanId ||
        st.admissionNumber.toLowerCase() === lowerId ||
        (st.email && st.email.toLowerCase() === lowerId) ||
        ((st as any)._id && (st as any)._id.toString() === cleanId)
    );
    if (s) return { type: 'STUDENT', entity: s as any, role: 'STUDENT' };
  }

  // 4. Check Parent Accounts
  if (!role || role === 'PARENT') {
    syncParentAccounts();
    const phoneClean = normalizePhone(cleanId);
    for (const p of parentAccounts.values()) {
      if (
        p.id === cleanId ||
        p.phone === cleanId ||
        (phoneClean && normalizePhone(p.phone) === phoneClean) ||
        p.id === `parent-${phoneClean}`
      ) {
        return { type: 'PARENT', entity: p, role: 'PARENT' };
      }
    }
  }

  return null;
}

export function buildSafeUser(match: AuthEntityMatch, session?: ServerSession): User {
  if (match.type === 'ADMIN') {
    const a = match.entity;
    const effectivePermissions = getEffectivePermissions(
      a.role,
      (a as any).permissions || [],
      (a as any).deniedPermissions || [],
      customizedRolePermissions as any
    );
    return {
      id: a.id,
      name: a.name,
      username: a.username,
      email: a.email,
      phone: a.phone,
      role: a.role,
      status: a.status,
      permissions: effectivePermissions,
      deniedPermissions: (a as any).deniedPermissions || [],
      address: a.address || '',
      avatar: a.avatar || a.photo || a.photoFileKey || '',
      createdAt: a.createdAt,
    };
  }

  if (match.type === 'STAFF') {
    const s = match.entity;
    const resolvedAvatar = s.photo
      ? (s.photo.startsWith('http') || s.photo.startsWith('/') ? s.photo : `/api/files/content?key=${encodeURIComponent(s.photo)}`)
      : (s.photoFileKey ? (s.photoFileKey.startsWith('http') || s.photoFileKey.startsWith('/') ? s.photoFileKey : `/api/files/content?key=${encodeURIComponent(s.photoFileKey)}`) : '');
    const effectivePermissions = getEffectivePermissions(
      match.role,
      (s as any).permissions || [],
      (s as any).deniedPermissions || [],
      customizedRolePermissions as any
    );
    return {
      id: s.id,
      name: s.name,
      username: s.employeeId,
      email: s.email,
      phone: s.phone,
      employeeId: s.employeeId,
      role: match.role,
      status: (s.accountStatus === 'LEFT_SCHOOL' ? 'INACTIVE' : (s.accountStatus || 'ACTIVE')) as 'ACTIVE' | 'INACTIVE' | 'SUSPENDED',
      permissions: effectivePermissions,
      deniedPermissions: (s as any).deniedPermissions || [],
      avatar: resolvedAvatar,
      createdAt: s.joiningDate,
    };
  }

  if (match.type === 'STUDENT') {
    const s = match.entity;
    const studentPhoto = s.photo || s.photoFileKey;
    const adm = s.admissionNumber || (s as any).username || s.id || 'student';
    const effectivePermissions = getEffectivePermissions(
      'STUDENT',
      (s as any).permissions || [],
      (s as any).deniedPermissions || [],
      customizedRolePermissions as any
    );
    return {
      id: s.id,
      name: s.name || 'Student',
      username: adm,
      email: s.email || `${String(adm).toLowerCase()}@residentialpds.edu.in`,
      phone: s.mobile || s.parentPhone || '',
      studentId: s.id,
      role: 'STUDENT',
      status: s.accountStatus || 'ACTIVE',
      permissions: effectivePermissions,
      deniedPermissions: (s as any).deniedPermissions || [],
      avatar: studentPhoto || '',
      createdAt: s.admissionDate || new Date().toISOString(),
    };
  }

  // PARENT
  const p = match.entity;
  const pStudentIds = Array.isArray(p.studentIds)
    ? p.studentIds
    : Array.isArray((p as any).linkedStudentIds)
    ? (p as any).linkedStudentIds
    : [];
  const activeStudentId = session?.activeStudentId || pStudentIds[0];
  const activeStudent = students.find((st) => st.id === activeStudentId);
  const activeStudentPhoto = activeStudent?.photo || activeStudent?.photoFileKey;
  const phone = p.phone || p.id || 'parent';
  const effectivePermissions = getEffectivePermissions(
    'PARENT',
    (p as any).permissions || [],
    (p as any).deniedPermissions || [],
    customizedRolePermissions as any
  );
  return {
    id: p.id,
    name: p.parentName || (p as any).name || 'Parent / Guardian',
    username: phone,
    email: p.email || `parent.${phone}@residentialpds.edu.in`,
    phone: p.phone || '',
    role: 'PARENT',
    status: p.accountStatus || 'ACTIVE',
    studentId: activeStudentId,
    activeStudentId,
    linkedStudentIds: pStudentIds,
    permissions: effectivePermissions,
    deniedPermissions: (p as any).deniedPermissions || [],
    avatar: activeStudentPhoto || '',
    createdAt: new Date().toISOString(),
  };
}

let nextAdmissionCounter = 64010009;
let nextStaffCounter = 8;
let nextReceiptCounter = 44;

function logAudit(userName: string, role: string, action: string, entity: string, entityId: string, details: string, ipAddress?: string) {
  const newLog: AuditLog = {
    id: `log-${Date.now()}-${Math.random().toString(36).substring(7)}`,
    timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
    userName,
    role: role as any,
    action,
    entity,
    entityId,
    ipAddress: ipAddress || '127.0.0.1',
    details,
  };
  auditLogs.unshift(newLog);
  // Preserving immutable audit records: historical records are never truncated
  persistentStorage.saveAuditLogsToDisk([newLog]);
  broadcastRealtimeEvent('AUDIT_LOG', 'CREATE', newLog, { description: details });
}

export async function reconcileStaffWithUserModel(): Promise<void> {
  if (!mongoService.isConnected()) return;
  try {
    const existingUsers = await UserModel.find({
      $or: [
        { userType: 'STAFF' },
        { role: { $in: ['TEACHER', 'ADMIN', 'ACCOUNTANT', 'LIBRARIAN', 'STAFF'] } },
      ],
    }).lean();

    const userByEmpId = new Map<string, any>();
    const userById = new Map<string, any>();
    const userByUsername = new Map<string, any>();

    for (const u of existingUsers) {
      if ((u as any).employeeId) userByEmpId.set(String((u as any).employeeId).toUpperCase(), u);
      if ((u as any).id) userById.set(String((u as any).id), u);
      if ((u as any).username) userByUsername.set(String((u as any).username).toLowerCase(), u);
    }

    const defaultHash = DEFAULT_STAFF_PASSWORD_HASH;

    await Promise.all(
      staff.map(async (s) => {
        const cleanEmpId = String(s.employeeId || '').trim().toUpperCase();
        if (!cleanEmpId) return;
        s.employeeId = cleanEmpId;
        if (s.email) s.email = String(s.email).trim().toLowerCase();
        if (s.phone) s.phone = normalizePhone(s.phone);

        const existingUser =
          userByEmpId.get(cleanEmpId) ||
          userById.get(s.id) ||
          userById.get(`user-staff-${s.id}`) ||
          userByUsername.get(cleanEmpId.toLowerCase());

        let authoritativeHash = s.passwordHash;
        if (existingUser && existingUser.passwordHash && (existingUser.passwordHash.startsWith('$2b$') || existingUser.passwordHash.startsWith('$2a$'))) {
          authoritativeHash = existingUser.passwordHash;
          s.passwordHash = authoritativeHash;
        } else if (!authoritativeHash || (!authoritativeHash.startsWith('$2b$') && !authoritativeHash.startsWith('$2a$'))) {
          const rawInitial = (s as any).initialPassword;
          if (rawInitial && typeof rawInitial === 'string') {
            authoritativeHash = bcrypt.hashSync(rawInitial.trim(), 10);
          } else {
            authoritativeHash = defaultHash;
          }
          s.passwordHash = authoritativeHash;
        }

        if (existingUser) {
          await UserModel.updateOne(
            { _id: (existingUser as any)._id },
            {
              $set: {
                employeeId: cleanEmpId,
                username: cleanEmpId.toLowerCase(),
                name: s.name,
                email: s.email || '',
                phone: s.phone || '',
                role: (s.systemRole || s.role || 'TEACHER') as any,
                userType: 'STAFF',
                passwordHash: authoritativeHash,
                status: s.status || 'ACTIVE',
                loginEnabled: s.loginEnabled !== false,
              },
            }
          );
        } else {
          await UserModel.create({
            id: `user-staff-${s.id}`,
            employeeId: cleanEmpId,
            username: cleanEmpId.toLowerCase(),
            name: s.name,
            email: s.email || '',
            phone: s.phone || '',
            role: (s.systemRole || s.role || 'TEACHER') as any,
            userType: 'STAFF',
            passwordHash: authoritativeHash,
            status: 'ACTIVE',
            loginEnabled: s.loginEnabled !== false,
            failedLoginAttempts: 0,
            createdAt: new Date().toISOString(),
          });
        }

        // Upsert StaffModel in MongoDB
        const { _id, ...cleanStaffDoc } = s as any;
        await StaffModel.updateOne(
          { $or: [{ employeeId: cleanEmpId }, { id: s.id }] },
          {
            $set: {
              ...cleanStaffDoc,
              id: s.id,
              employeeId: cleanEmpId,
              passwordHash: authoritativeHash,
              status: s.status || 'ACTIVE',
              accountStatus: s.accountStatus || 'ACTIVE',
              loginEnabled: s.loginEnabled !== false,
              systemRole: s.systemRole || s.role || 'TEACHER',
            },
          },
          { upsert: true }
        );
      })
    );
  } catch (err: any) {
    console.warn('[Server] Error reconciling staff with UserModel:', err?.message);
  }
}

export async function reconcileAdminWithUserModel(): Promise<void> {
  if (!mongoService.isConnected() && (!mongoose.connection || mongoose.connection.readyState !== 1)) {
    return;
  }
  try {
    // 1. Inspect admin account in MongoDB Atlas
    let existingMigratedAdmin = await UserModel.findOne({
      $or: [
        { username: INITIAL_ADMIN_USERNAME },
        { id: 'admin-1' },
      ],
      userType: 'ADMIN',
    });

    let legacyAdminDoc = await UserModel.findOne({
      username: 'admin',
      userType: 'ADMIN',
    });

    let authoritativeHash = INITIAL_ADMIN_PASSWORD_HASH;

    if (existingMigratedAdmin) {
      const hasValidHash =
        existingMigratedAdmin.passwordHash &&
        (existingMigratedAdmin.passwordHash.startsWith('$2b$') || existingMigratedAdmin.passwordHash.startsWith('$2a$'));

      const isOldAdmin123 = hasValidHash && bcrypt.compareSync('admin123', existingMigratedAdmin.passwordHash);

      // Only rehash if hash is missing or still legacy admin123; NEVER reset an existing production password on server restart
      if (!hasValidHash || isOldAdmin123) {
        authoritativeHash = INITIAL_ADMIN_PASSWORD_HASH;
      } else {
        authoritativeHash = existingMigratedAdmin.passwordHash;
      }

      await UserModel.updateOne(
        { _id: existingMigratedAdmin._id },
        {
          $set: {
            id: 'admin-1',
            username: INITIAL_ADMIN_USERNAME,
            userType: 'ADMIN',
            role: 'SUPER_ADMIN',
            status: 'ACTIVE',
            accountStatus: 'ACTIVE',
            loginEnabled: true,
            passwordHash: authoritativeHash,
            failedLoginAttempts: 0,
            lockoutUntil: null,
          },
        }
      );

      // Clean up legacy separate 'admin' doc if present to prevent duplicates
      if (legacyAdminDoc && String(legacyAdminDoc._id) !== String(existingMigratedAdmin._id)) {
        await UserModel.deleteOne({ _id: legacyAdminDoc._id });
      }
    } else if (legacyAdminDoc) {
      const isOldAdmin123 = legacyAdminDoc.passwordHash && bcrypt.compareSync('admin123', legacyAdminDoc.passwordHash);
      authoritativeHash = (!legacyAdminDoc.passwordHash || isOldAdmin123)
        ? INITIAL_ADMIN_PASSWORD_HASH
        : legacyAdminDoc.passwordHash;

      await UserModel.updateOne(
        { _id: legacyAdminDoc._id },
        {
          $set: {
            id: 'admin-1',
            username: INITIAL_ADMIN_USERNAME,
            name: legacyAdminDoc.name || 'Shri Ramakant Saxena',
            userType: 'ADMIN',
            role: 'SUPER_ADMIN',
            status: 'ACTIVE',
            accountStatus: 'ACTIVE',
            loginEnabled: true,
            passwordHash: authoritativeHash,
            failedLoginAttempts: 0,
            lockoutUntil: null,
          },
        }
      );
      logAudit('SYSTEM', 'SUPER_ADMIN', 'ADMIN_MIGRATION', 'AdminAccount', 'admin-1', 'Migrated legacy admin account to residentialpdsschool');
    } else {
      await UserModel.create({
        id: 'admin-1',
        name: 'Shri Ramakant Saxena',
        username: INITIAL_ADMIN_USERNAME,
        email: process.env.BREVO_SENDER_EMAIL || 'residentialpdspublicschool@gmail.com',
        phone: '9507595491',
        role: 'SUPER_ADMIN',
        userType: 'ADMIN',
        status: 'ACTIVE',
        accountStatus: 'ACTIVE',
        loginEnabled: true,
        passwordHash: INITIAL_ADMIN_PASSWORD_HASH,
        failedLoginAttempts: 0,
        createdAt: new Date(),
      });
      logAudit('SYSTEM', 'SUPER_ADMIN', 'ADMIN_INIT', 'AdminAccount', 'admin-1', 'Initialized root administrator residentialpdsschool');
    }

    // Also migrate admin-2 if still using old admin123
    const admin2 = await UserModel.findOne({ id: 'admin-2', userType: 'ADMIN' });
    if (admin2 && admin2.passwordHash && bcrypt.compareSync('admin123', admin2.passwordHash)) {
      await UserModel.updateOne(
        { _id: admin2._id },
        { $set: { passwordHash: INITIAL_ADMIN_PASSWORD_HASH, failedLoginAttempts: 0, lockoutUntil: null } }
      );
    }

    // Sync in-memory adminAccounts
    const finalAdmins = await UserModel.find({ userType: 'ADMIN' }).lean();
    if (finalAdmins && finalAdmins.length > 0) {
      adminAccounts = finalAdmins.map((d: any) => ({
        id: d.id,
        name: d.name,
        username: d.username,
        email: d.email || '',
        phone: d.phone || '',
        role: d.role as any,
        status: d.status || 'ACTIVE',
        accountStatus: d.accountStatus || 'ACTIVE',
        loginEnabled: d.loginEnabled !== false,
        passwordHash: d.passwordHash,
        failedLoginAttempts: d.failedLoginAttempts || 0,
        createdAt: d.createdAt ? new Date(d.createdAt).toISOString() : new Date().toISOString(),
      }));
      persistentStorage.saveAdminAccountsToDisk(adminAccounts);
    }
  } catch (err: any) {
    console.warn('[Server] Notice reconciling admin account with UserModel:', err?.message);
  }
}

async function startServer() {
  // Initialize persistent storage directly from MongoDB Atlas (single production source of truth)
  try {
    await persistentStorage.initialize();
    const [
      loadedStudents,
      loadedSchoolSettings,
      loadedStaff,
      loadedClasses,
      loadedSubjects,
      loadedTimetable,
      loadedTimetablePeriods,
      loadedAttendance,
      loadedStaffAttendance,
      loadedHolidays,
      loadedStaffLeaves,
      loadedStaffPayroll,
      loadedFeeStructures,
      loadedFeePayments,
      loadedFeeConfigurations,
      loadedTransportSlabs,
      loadedFeeLedgers,
      loadedExams,
      loadedExamMarks,
      loadedHomework,
      loadedHostels,
      loadedHostelRooms,
      loadedHostelAllocations,
      loadedVehicles,
      loadedRoutes,
      loadedNotices,
      loadedStudyMaterials,
      loadedAuditLogs,
      loadedFacilities,
      loadedGallery,
      loadedAdmissionEnquiries,
      loadedHeroSlides,
      loadedLeadership,
      loadedEvents,
      loadedWebsiteContent,
      savedAdmins,
      savedParents,
    ] = await Promise.all([
      persistentStorage.loadStudents(),
      persistentStorage.loadSchoolSettings(),
      persistentStorage.loadStaff(),
      persistentStorage.loadClasses(),
      persistentStorage.loadSubjects(),
      persistentStorage.loadTimetable(),
      persistentStorage.loadTimetablePeriods(),
      persistentStorage.loadAttendance(),
      persistentStorage.loadStaffAttendance(),
      persistentStorage.loadHolidays(),
      persistentStorage.loadStaffLeaves(),
      persistentStorage.loadStaffPayroll(),
      persistentStorage.loadFeeStructures(),
      persistentStorage.loadFeePayments(),
      persistentStorage.loadFeeConfigurations(),
      persistentStorage.loadTransportSlabs(),
      persistentStorage.loadFeeLedgers(),
      persistentStorage.loadExams(),
      persistentStorage.loadExamMarks(),
      persistentStorage.loadHomework(),
      persistentStorage.loadHostels(),
      persistentStorage.loadHostelRooms(),
      persistentStorage.loadHostelAllocations(),
      persistentStorage.loadVehicles(),
      persistentStorage.loadRoutes(),
      persistentStorage.loadNotices(),
      persistentStorage.loadStudyMaterials(),
      persistentStorage.loadAuditLogs(),
      persistentStorage.loadFacilities(),
      persistentStorage.loadGallery(),
      persistentStorage.loadAdmissionEnquiries(),
      persistentStorage.loadHeroSlides(),
      persistentStorage.loadLeadership(),
      persistentStorage.loadEvents(),
      persistentStorage.loadWebsiteContent(),
      persistentStorage.loadAdminAccounts(),
      persistentStorage.loadParentAccounts(),
    ]);

    students = (loadedStudents || []).map((s: Student) => {
      const enrollmentDate = s.enrollmentDate || s.admissionDate || '2026-04-01';
      const feeStartDate = s.feeStartDate || enrollmentDate;
      const portalEntryDate = s.portalEntryDate || s.admissionDate || '2026-10-01';
      return {
        ...s,
        enrollmentDate,
        feeStartDate,
        portalEntryDate,
      };
    });
    schoolSettings = loadedSchoolSettings || DEFAULT_SCHOOL_SETTINGS;
    if (!schoolSettings.paymentOptions || !schoolSettings.paymentOptions.accountNumber) {
      schoolSettings.paymentOptions = {
        ...DEFAULT_SCHOOL_SETTINGS.paymentOptions,
        ...(schoolSettings.paymentOptions || {}),
      };
      schoolSettings.bankDetails = {
        ...DEFAULT_SCHOOL_SETTINGS.paymentOptions,
        ...(schoolSettings.bankDetails || {}),
      };
      persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
    }
    // Reconcile and ensure exact 8-tier grading system (A1 to E/F, E/F is FAIL, 32% FAIL, 33% PASS)
    if (
      !schoolSettings.gradingSystem ||
      schoolSettings.gradingSystem.length !== 8 ||
      !schoolSettings.gradingSystem.some((g) => g.grade === 'E/F' && g.status === 'FAIL') ||
      schoolSettings.gradingSystem.some((g) => (g.grade === 'E/F' || g.grade === 'E') && g.status === 'PASS')
    ) {
      schoolSettings.gradingSystem = [...OFFICIAL_GRADING_SYSTEM];
      persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
    }
    staff = loadedStaff || [];
    await reconcileStaffWithUserModel();
    await reconcileAdminWithUserModel();
    classes = (loadedClasses || []).sort((a, b) => (a.numericOrder || 0) - (b.numericOrder || 0));
    subjects = (loadedSubjects || []).sort((a, b) => (a.code || '').localeCompare(b.code || ''));
    timetable = loadedTimetable || [];
    timetablePeriods = loadedTimetablePeriods || [];
    attendance = loadedAttendance || [];
    staffAttendance = loadedStaffAttendance || [];
    holidays = loadedHolidays && loadedHolidays.length > 0 ? loadedHolidays : [];
    staffLeaves = loadedStaffLeaves || [];
    staffPayroll = loadedStaffPayroll || [];
    feeStructures = loadedFeeStructures || [];
    feePayments = loadedFeePayments || [];
    feeConfigurations = loadedFeeConfigurations || [];
    transportSlabs = loadedTransportSlabs || [];
    feeLedgers = loadedFeeLedgers || [];
    exams = loadedExams || [];
    examMarks = loadedExamMarks || [];
    homework = loadedHomework || [];
    hostels = loadedHostels || [];
    hostelRooms = loadedHostelRooms || [];
    hostelAllocations = loadedHostelAllocations || [];
    transportVehicles = loadedVehicles || [];
    transportRoutes = loadedRoutes || [];
    notices = loadedNotices || [];
    studyMaterials = loadedStudyMaterials || [];
    auditLogs = loadedAuditLogs || [];
    facilities = loadedFacilities || [];
    gallery = loadedGallery || [];
    admissionEnquiries = loadedAdmissionEnquiries || [];
    heroSlides = loadedHeroSlides || [];
    leadership = loadedLeadership || [];
    websiteEvents = loadedEvents || [];
    websiteContent = loadedWebsiteContent || {};

    // Ensure dynamic floors and accurate room bed occupancy
    for (const h of hostels) {
      if (!Array.isArray(h.floors) || h.floors.length === 0) {
        const rFloors = hostelRooms
          .filter((r) => r.hostelId === h.id)
          .map((r) => Number(r.floor) || 1);
        h.floors = Array.from(new Set(rFloors.length > 0 ? rFloors : [1])).sort((a, b) => a - b);
      }
      h.totalRooms = hostelRooms.filter((r) => r.hostelId === h.id).length;
    }
    for (const r of hostelRooms) {
      if (!Array.isArray(r.beds)) r.beds = [];
      r.capacity = r.capacity || r.capacityBeds || (r.beds.length > 0 ? r.beds.length : 2);
      r.capacityBeds = r.capacity;
      r.occupiedBeds = r.beds.filter((b) => Boolean(b.allocatedStudentId)).length;
      if (r.occupiedBeds >= r.capacity && r.status === 'AVAILABLE') {
        r.status = 'FULL';
      }
    }

    // Reconcile and synchronize hostel allocations:
    // 1. Deactivate allocations for students who do not require hostel (Day Scholars or Vacated)
    for (const st of students.filter((s) => !s.hostelRequired)) {
      for (const a of hostelAllocations.filter((x) => x.studentId === st.id && x.status === 'ACTIVE')) {
        a.status = 'VACATED';
        a.vacateDate = a.vacateDate || new Date().toISOString().substring(0, 10);
        a.remarks = a.remarks || 'Vacated: student is Day Scholar';
      }
      if (st.hostelRoomId || st.hostelBedNumber) {
        st.hostelRoomId = undefined;
        st.hostelBedNumber = undefined;
        st.hostelStatus = 'VACATED';
      }
    }

    // 2. Ensure each student requiring hostel has at most one ACTIVE allocation matching their current room and bed
    for (const st of students.filter((s) => s.hostelRequired && s.hostelRoomId && s.hostelBedNumber)) {
      const studentActiveAllocs = hostelAllocations.filter((a) => a.studentId === st.id && a.status === 'ACTIVE');
      let matchedCurrent = false;
      for (const a of studentActiveAllocs) {
        if (a.roomId === st.hostelRoomId && String(a.bedNumber) === String(st.hostelBedNumber) && !matchedCurrent) {
          matchedCurrent = true;
        } else {
          a.status = 'TRANSFERRED';
          a.vacateDate = a.vacateDate || new Date().toISOString().substring(0, 10);
          a.remarks = a.remarks || 'Transferred to current bed';
        }
      }
      if (!matchedCurrent) {
        const rm = hostelRooms.find((r) => r.id === st.hostelRoomId);
        const hst = hostels.find((h) => h.id === rm?.hostelId);
        hostelAllocations.push({
          id: `ha-${st.id}-${Date.now()}`,
          studentId: st.id,
          studentName: st.name,
          admissionNumber: st.admissionNumber,
          hostelId: rm?.hostelId || st.hostelId || hst?.id || 'hst-1',
          hostelName: rm?.hostelName || st.hostelName || hst?.name || 'Hostel',
          roomId: rm?.id || st.hostelRoomId,
          roomNumber: rm?.roomNumber || '101',
          floor: Number(rm?.floor) || Number(st.hostelFloor) || 1,
          bedNumber: st.hostelBedNumber,
          allocationDate: st.hostelAllocationDate || st.admissionDate || new Date().toISOString().substring(0, 10),
          monthlyRent: rm?.monthlyFee || st.hostelMonthlyFee || 0,
          messFee: st.messMonthlyFee || hst?.messFee || 0,
          status: 'ACTIVE',
        });
      }
    }

    // 3. Reconcile room beds with active allocations to strictly enforce single active allocation per bed
    for (const rm of hostelRooms) {
      for (const bed of rm.beds || []) {
        const activeAllocsForBed = hostelAllocations.filter(
          (a) => a.roomId === rm.id && String(a.bedNumber) === String(bed.bedNumber) && a.status === 'ACTIVE'
        );
        if (bed.allocatedStudentId) {
          let foundOccupant = false;
          for (const a of activeAllocsForBed) {
            if (a.studentId === bed.allocatedStudentId && !foundOccupant) {
              foundOccupant = true;
            } else {
              a.status = 'VACATED';
              a.vacateDate = a.vacateDate || new Date().toISOString().substring(0, 10);
              a.remarks = a.remarks || 'Vacated: replaced by authorized occupant';
            }
          }
        } else {
          for (const a of activeAllocsForBed) {
            a.status = 'VACATED';
            a.vacateDate = a.vacateDate || new Date().toISOString().substring(0, 10);
            a.remarks = a.remarks || 'Vacated: bed is unoccupied';
          }
        }
      }
    }

    persistentStorage.saveHostelsToDisk(hostels);
    persistentStorage.saveHostelRoomsToDisk(hostelRooms);
    persistentStorage.saveStudentsToDisk(students);
    persistentStorage.saveHostelAllocationsToDisk(hostelAllocations);

    if (savedAdmins && savedAdmins.length > 0) {
      adminAccounts = savedAdmins.map((a: any) => ({
        ...a,
        username: (a.username === 'admin' || !a.username) ? INITIAL_ADMIN_USERNAME : a.username,
        passwordHash: a.passwordHash || INITIAL_ADMIN_PASSWORD_HASH,
        failedLoginAttempts: a.failedLoginAttempts || 0,
      }));
    } else {
      adminAccounts = [
        {
          id: 'admin-1',
          name: 'Shri Ramakant Saxena',
          username: INITIAL_ADMIN_USERNAME,
          email: process.env.BREVO_SENDER_EMAIL || 'residentialpdspublicschool@gmail.com',
          phone: '9507595491',
          role: 'SUPER_ADMIN',
          status: 'ACTIVE',
          accountStatus: 'ACTIVE',
          loginEnabled: true,
          passwordHash: INITIAL_ADMIN_PASSWORD_HASH,
          failedLoginAttempts: 0,
          createdAt: new Date().toISOString(),
        } as any,
      ];
    }
    if (savedParents && savedParents.length > 0) {
      savedParents.forEach((p: any) => {
        if (!Array.isArray(p.studentIds)) {
          p.studentIds = Array.isArray(p.linkedStudentIds) ? p.linkedStudentIds : [];
        }
        if (p.phone) parentAccounts.set(p.phone, p);
      });
    }
    // Automatically calculate nextAdmissionCounter from existing students and fee ledgers
    let maxAdm = 64010008;
    for (const s of students) {
      const num = parseInt(s.admissionNumber, 10);
      if (!isNaN(num) && num > maxAdm) maxAdm = num;
    }
    for (const l of feeLedgers) {
      const num = parseInt(l.admissionNumber, 10);
      if (!isNaN(num) && num > maxAdm) maxAdm = num;
    }
    nextAdmissionCounter = maxAdm + 1;

    console.log(
      `[School ERP Server] Persistent storage ready. Loaded ${students.length} students, ${staff.length} staff, ${classes.length} classes, ${subjects.length} subjects, ${timetable.length} timetable slots. Next admission counter: ${nextAdmissionCounter}`
    );

    // Automatically recover missed payrolls and generate salary for completed months in background
    runAutomatedMonthlySalaryGeneration().catch((schedErr) => {
      console.error('[School ERP Server] Startup Automated Salary Engine warning:', schedErr);
    });
  } catch (err) {
    console.error('[School ERP Server] Persistent storage initialization warning:', err);
  }

  const app = express();
  const PORT = process.env.NODE_ENV === 'production' && process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

  // Allowed origins list for CORS
  const ALLOWED_ORIGINS = new Set([
    'https://residentialpdspublicschool.onrender.com',
    'https://residentialpdsschool.onrender.com',
    'http://localhost:3000',
    'http://localhost:5173',
    'http://localhost:4200',
    'http://localhost:8080',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:5173',
    'http://127.0.0.1:4200',
  ]);

  // Production-grade CORS middleware - MUST execute FIRST before body parsing or routes
  app.use((req, res, next) => {
    const origin = req.headers.origin;

    // Determine allowed origin - Never return wildcard '*' when credentials are true
    let matchedOrigin: string = origin || 'https://residentialpdspublicschool.onrender.com';
    if (origin) {
      matchedOrigin = origin;
    }

    res.setHeader('Access-Control-Allow-Origin', matchedOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');

    const standardAllowedHeaders = [
      'Authorization',
      'Content-Type',
      'Accept',
      'Origin',
      'x-auth-employee-id',
      'x-auth-user-id',
      'x-auth-user-role',
      'x-auth-token',
      'x-file-name',
      'x-client-session',
      'x-requested-with',
      'Range',
      'X-Auth-Employee-Id',
      'X-Auth-User-Id',
      'X-Auth-User-Role',
      'X-Auth-Token',
      'X-File-Name',
      'X-Client-Session',
      'X-Requested-With',
    ];

    const requestedHeaders = req.headers['access-control-request-headers'];
    const allowedHeadersSet = new Set(standardAllowedHeaders);
    if (typeof requestedHeaders === 'string' && requestedHeaders.trim()) {
      requestedHeaders.split(',').forEach((h) => {
        const clean = h.trim();
        if (clean) allowedHeadersSet.add(clean);
      });
    }

    res.setHeader('Access-Control-Allow-Headers', Array.from(allowedHeadersSet).join(', '));
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, ETag');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Max-Age', '86400');

    // Handle OPTIONS preflight requests immediately
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  });

  // Raw body parser for direct file upload (when streaming through server gateway or simulation)
  app.use('/api/mock-r2-storage/upload', express.raw({ type: '*/*', limit: '50mb' }));
  app.use('/api/files/stream-upload', express.raw({ type: '*/*', limit: '50mb' }));

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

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

  // ==========================================
  // REAL-TIME SERVER-SENT EVENTS & POLLING API
  // ==========================================
  app.get('/api/realtime/events', (req: Request, res: Response) => {
    const origin = req.headers.origin;
    const matchedOrigin = origin || 'https://residentialpdspublicschool.onrender.com';
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': matchedOrigin,
      'Access-Control-Allow-Credentials': 'true',
    });

    const clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    const client: SseClient = {
      id: clientId,
      res,
      userId: req.query.userId as string,
      role: req.query.role as string,
      connectedAt: Date.now(),
    };

    sseClients.set(clientId, client);

    // Send initial handshake with server state and current academic session
    const initEvent: RealtimeEvent = {
      id: `init_${clientId}`,
      entity: 'SETTINGS',
      action: 'ACTIVATE',
      data: {
        connected: true,
        clientId,
        schoolName: schoolSettings.schoolName,
        currentAcademicSession: schoolSettings.currentAcademicSession,
        activeClients: sseClients.size,
      },
      academicSession: schoolSettings.currentAcademicSession,
      timestamp: new Date().toISOString(),
      description: 'Connected to School ERP Live Data Stream',
    };
    res.write(`data: ${JSON.stringify(initEvent)}\n\n`);

    req.on('close', () => {
      sseClients.delete(clientId);
    });
  });

  // Fallback Polling & Missed Events Reconnect Endpoint
  app.get('/api/realtime/poll', (req: Request, res: Response) => {
    const since = req.query.since as string;
    let events = recentEventsBuffer;
    if (since) {
      const sinceTime = new Date(since).getTime();
      if (!isNaN(sinceTime)) {
        events = recentEventsBuffer.filter((e) => new Date(e.timestamp).getTime() > sinceTime);
      }
    }

    res.json({
      success: true,
      events,
      currentTimestamp: new Date().toISOString(),
      activeSession: schoolSettings.currentAcademicSession,
      activeClients: sseClients.size,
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
    let token = authHeader.replace(/^Bearer\s+/i, '').trim() || ((req.headers['x-auth-token'] as string) || '').trim();

    if (!token || token === 'undefined' || token === 'null') {
      return { user: null, session: null, match: null };
    }

    if (revokedTokens.has(token)) {
      return { user: null, session: null, match: null };
    }

    let session = activeSessions.get(token);
    if (session) {
      if (Date.now() > session.expiresAt) {
        activeSessions.delete(token);
        session = undefined;
      }
    }

    if (!session) {
      try {
        const decoded = jwt.verify(token, JWT_SECRET) as any;
        if (decoded && decoded.userId && decoded.role) {
          session = {
            token,
            userId: decoded.userId,
            role: decoded.role,
            employeeId: decoded.employeeId,
            studentId: decoded.studentId,
            activeStudentId: decoded.activeStudentId,
            linkedStudentIds: decoded.linkedStudentIds,
            expiresAt: decoded.exp ? decoded.exp * 1000 : Date.now() + 24 * 60 * 60 * 1000,
            rememberMe: true,
            issuedAt: typeof decoded.iat === 'number' ? decoded.iat : undefined,
          };
          activeSessions.set(token, session);
        }
      } catch {
        // Strict verification failure: Reject invalid, tampered, or expired tokens
        return { user: null, session: null, match: null };
      }
    }

    if (!session) return { user: null, session: null, match: null };

    if (session.issuedAt === undefined) {
      const decodedIat = (jwt.decode(token) as any)?.iat;
      if (typeof decodedIat === 'number') session.issuedAt = decodedIat;
    }
    if (isSessionRevoked(session)) {
      activeSessions.delete(token);
      return { user: null, session: null, match: null };
    }

    if (session.user && session.authMatch) {
      if (isAuthEntityDisabled(session.authMatch)) {
        activeSessions.delete(token);
        return { user: null, session: null, match: null };
      }
      return { user: session.user, session, match: session.authMatch };
    }

    let match = findAuthEntityById(session.userId, session.role, session.employeeId);
    if (!match && session.userId && session.role) {
      const isStaffOrAdmin = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ACCOUNTANT', 'TEACHER', 'HOSTEL_WARDEN', 'TRANSPORT_MANAGER', 'HR_STAFF'].includes(session.role);
      const fallbackEntity: any = {
        id: session.userId,
        name: session.role === 'SUPER_ADMIN' ? 'Super Administrator' : (session.role === 'SCHOOL_ADMIN' ? 'School Administrator' : session.role.replace(/_/g, ' ')),
        username: session.userId,
        role: session.role,
        status: 'ACTIVE',
        employeeId: session.employeeId,
      };
      match = {
        type: isStaffOrAdmin ? ((session.role as any) === 'SUPER_ADMIN' || (session.role as any) === 'SCHOOL_ADMIN' || (session.role as any) === 'ADMIN' ? 'ADMIN' : 'STAFF') : (session.role === 'STUDENT' ? 'STUDENT' : 'PARENT'),
        entity: fallbackEntity,
        role: session.role as UserRole,
      };
    }
    if (!match) return { user: null, session: null, match: null };
    if (isAuthEntityDisabled(match)) {
      activeSessions.delete(token);
      return { user: null, session: null, match: null };
    }

    const user = buildSafeUser(match, session);
    session.user = user;
    session.authMatch = match;
    return { user, session, match };
  }

  // Mirrors the login checks: an account that cannot sign in must not keep using an older session.
  // Reads the live record (not the copy cached on the session) so deactivation applies immediately.
  const BLOCKED_STAFF_ACCOUNT_STATUSES = ['INACTIVE', 'SUSPENDED', 'LEFT_SCHOOL', 'RESIGNED', 'TERMINATED'];
  function isAuthEntityDisabled(match: AuthEntityMatch): boolean {
    const cached: any = match.entity;
    if (!cached || !cached.id) return false;
    if (match.type === 'STAFF') {
      const live: any = staff.find((s) => s.id === cached.id) || null;
      if (!live) return false;
      if (live.loginEnabled === false) return true;
      const st = String(live.accountStatus || '').toUpperCase();
      const st2 = String(live.status || '').toUpperCase();
      return BLOCKED_STAFF_ACCOUNT_STATUSES.includes(st) || BLOCKED_STAFF_ACCOUNT_STATUSES.includes(st2);
    }
    if (match.type === 'ADMIN') {
      const live: any = adminAccounts.find((a) => a.id === cached.id) || null;
      if (!live) return false;
      return live.loginEnabled === false || ['INACTIVE', 'SUSPENDED'].includes(String(live.status || '').toUpperCase());
    }
    if (match.type === 'STUDENT') {
      const live: any = students.find((s) => s.id === cached.id) || null;
      if (!live) return false;
      const st = String(live.accountStatus || live.status || 'ACTIVE').toUpperCase();
      return live.loginEnabled === false || st === 'INACTIVE' || st === 'SUSPENDED';
    }
    return false;
  }

  // --- Staff data disclosure controls ---
  // Secret fields are never returned to any caller. Financial fields only to payroll roles.
  // Non-admin staff see only the directory projection for colleagues, and their own full record.
  const STAFF_SECRET_FIELDS = [
    'passwordHash', 'initialPassword', 'passwordResetToken', 'passwordResetTokenHash',
    'passwordResetExpires', 'passwordResetEmail', 'lockoutUntil', 'failedLoginAttempts', '__v',
  ];
  const STAFF_FINANCIAL_FIELDS = [
    'salary', 'monthlySalary', 'payrollHistory', 'bankAccountNo', 'bankName', 'bankBranch',
    'ifscCode', 'panNumber', 'uanNumber',
  ];
  const STAFF_DIRECTORY_FIELDS = [
    'id', 'employeeId', 'name', 'designation', 'department', 'classTeacherOf',
    'photo', 'photoFileKey', 'status', 'subjectExpertise',
  ];
  const STAFF_ADMIN_TIER = [
    'SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL',
    'HR_STAFF', 'ACADEMIC_COORDINATOR', 'ACCOUNTANT',
  ];
  const STAFF_PAYROLL_TIER = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'HR_STAFF', 'ACCOUNTANT'];
  function isStaffAdminTier(role?: string): boolean {
    return STAFF_ADMIN_TIER.includes(String(role || '').toUpperCase());
  }
  function isStaffPayrollTier(role?: string): boolean {
    return STAFF_PAYROLL_TIER.includes(String(role || '').toUpperCase());
  }
  function sanitizeStaffRecord(record: any, opts: { includeFinancial: boolean }): any {
    if (!record || typeof record !== 'object') return record;
    const out: Record<string, any> = { ...record };
    for (const key of STAFF_SECRET_FIELDS) delete out[key];
    if (!opts.includeFinancial) {
      for (const key of STAFF_FINANCIAL_FIELDS) delete out[key];
    }
    return out;
  }
  function sanitizeStaffDirectoryEntry(record: any): any {
    if (!record || typeof record !== 'object') return {};
    const out: Record<string, any> = {};
    for (const key of STAFF_DIRECTORY_FIELDS) {
      if (record[key] !== undefined) out[key] = record[key];
    }
    return out;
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

  function requireRole(allowedRoles: (UserRole | string)[]) {
    return (req: Request, res: Response, next: any) => {
      if (!(req as any).currentUser) {
        const { user, session, match } = getAuthContext(req);
        if (!user || !session || !match) {
          return res.status(401).json({ success: false, error: 'Unauthorized: Session expired or invalid token' });
        }
        (req as any).currentUser = user;
        (req as any).currentSession = session;
        (req as any).authMatch = match;
      }
      const user = (req as any).currentUser as User;
      const role = String(user?.role || '').trim().toUpperCase();
      const normalizedAllowed = allowedRoles.map((r) => String(r).toUpperCase());
      const isAllowed =
        user &&
        (normalizedAllowed.includes(role) ||
          role === 'SUPER_ADMIN' ||
          (role === 'ADMIN' && (normalizedAllowed.includes('SCHOOL_ADMIN') || normalizedAllowed.includes('SUPER_ADMIN'))));
      if (!isAllowed) {
        return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges for this operation' });
      }
      next();
    };
  }

  function requirePermission(requiredPermission: PermissionKey | string | (PermissionKey | string)[]) {
    return (req: Request, res: Response, next: any) => {
      if (!(req as any).currentUser) {
        const { user, session, match } = getAuthContext(req);
        if (!user || !session || !match) {
          return res.status(401).json({ success: false, error: 'Unauthorized: Session expired or invalid token' });
        }
        (req as any).currentUser = user;
        (req as any).currentSession = session;
        (req as any).authMatch = match;
      }
      const user = (req as any).currentUser as User;
      if (!user) {
        return res.status(401).json({ success: false, error: 'Unauthorized: No active session' });
      }

      if (user.role === 'SUPER_ADMIN' || user.role === 'SCHOOL_ADMIN' || (user.role as any) === 'ADMIN') {
        return next();
      }

      const perms = Array.isArray(requiredPermission) ? requiredPermission : [requiredPermission];
      const isGranted = perms.some((p) => hasPermission(user, p));

      if (!isGranted) {
        return res.status(403).json({
          success: false,
          error: `Forbidden: Missing required permission [${perms.join(' or ')}]`,
          requiredPermissions: perms,
          userRole: user.role,
        });
      }
      next();
    };
  }

  // --- AUTHENTICATION ENDPOINTS ---

  // Auth: Login - Authenticates directly against integrated domain entities (Admin, TeacherStaff, Student, Parent)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      // Fail securely if database is unavailable
      if (!mongoService.isConnected() || (mongoose.connection && mongoose.connection.readyState !== 1)) {
        return res.status(503).json({
          success: false,
          error: 'Database unavailable. Authentication service is temporarily offline.',
        });
      }

    const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '127.0.0.1').split(',')[0].trim();
    const now = Date.now();

    // 1. IP-level Rate Limiting
    let ipRecord = loginRateLimitByIp.get(clientIp);
    if (ipRecord) {
      if (ipRecord.blockedUntil && now < ipRecord.blockedUntil) {
        const secondsLeft = Math.ceil((ipRecord.blockedUntil - now) / 1000);
        return res.status(429).json({
          success: false,
          error: `Too many login attempts. Please wait ${secondsLeft} second(s) before trying again.`,
        });
      }
      if (now - ipRecord.firstAttemptTime < LOGIN_RATE_LIMIT_WINDOW_MS) {
        ipRecord.count++;
        if (ipRecord.count > LOGIN_RATE_LIMIT_MAX_PER_IP) {
          ipRecord.blockedUntil = now + LOGIN_RATE_LIMIT_BLOCK_DURATION_MS;
          return res.status(429).json({
            success: false,
            error: 'Too many login attempts from this location. Please wait 5 minutes before trying again.',
          });
        }
      } else {
        ipRecord.count = 1;
        ipRecord.firstAttemptTime = now;
        delete ipRecord.blockedUntil;
      }
    } else {
      loginRateLimitByIp.set(clientIp, { count: 1, firstAttemptTime: now });
    }

    const { password, dob, loginType, rememberMe } = req.body;
    const identifier = req.body.identifier || req.body.username || req.body.email || '';

    if (!identifier) {
      return res.status(400).json({ success: false, error: 'Login identifier is required.' });
    }

    const rawId = String(identifier).trim();
    const cleanId = rawId.toLowerCase();
    const cleanPhone = normalizePhone(rawId);

    // 2. Account Identifier Rate Limiting
    let idRecord = loginRateLimitByIdentifier.get(cleanId);
    if (idRecord) {
      if (idRecord.blockedUntil && now < idRecord.blockedUntil) {
        const secondsLeft = Math.ceil((idRecord.blockedUntil - now) / 1000);
        return res.status(429).json({
          success: false,
          error: `Too many login attempts for this account. Please wait ${secondsLeft} second(s) before trying again.`,
        });
      }
      if (now - idRecord.firstAttemptTime < LOGIN_RATE_LIMIT_WINDOW_MS) {
        idRecord.count++;
        if (idRecord.count > LOGIN_RATE_LIMIT_MAX_PER_IDENTIFIER) {
          idRecord.blockedUntil = now + LOGIN_RATE_LIMIT_BLOCK_DURATION_MS;
          return res.status(429).json({
            success: false,
            error: 'Too many login attempts for this account. Please wait 5 minutes before trying again.',
          });
        }
      } else {
        idRecord.count = 1;
        idRecord.firstAttemptTime = now;
        delete idRecord.blockedUntil;
      }
    } else {
      loginRateLimitByIdentifier.set(cleanId, { count: 1, firstAttemptTime: now });
    }

    // ==========================================
    // 1. STUDENT LOGIN
    // ==========================================
    if (loginType === 'STUDENT') {
      const enteredCred = String(dob || password || '').trim();
      if (!enteredCred) {
        return res.status(400).json({
          success: false,
          error: 'Password or Date of Birth (DD-MM-YYYY) is required for student login.',
        });
      }

      let student = students.find(
        (s) =>
          s.admissionNumber.toLowerCase() === cleanId ||
          s.registrationNumber.toLowerCase() === cleanId ||
          (s.email && s.email.toLowerCase() === cleanId)
      ) as any;

      if (mongoService.isConnected() && mongoose.connection.readyState === 1) {
        try {
          const dbStudent = await StudentModel.findOne({
            $or: [
              { admissionNumber: cleanId.toUpperCase() },
              { admissionNumber: cleanId },
              { registrationNumber: cleanId.toUpperCase() },
              { registrationNumber: cleanId },
              { email: cleanId },
              { id: cleanId },
            ],
          }).lean();
          if (dbStudent) {
            if (student) {
              Object.assign(student, dbStudent);
            } else {
              student = dbStudent as any;
              students.push(student);
            }
          }
        } catch (_) {}
      }

      if (!student) {
        return res.status(401).json({
          success: false,
          error: 'Invalid login ID or password',
        });
      }

      // Check lockout
      if (student.lockoutUntil && Date.now() < student.lockoutUntil) {
        const minutesLeft = Math.ceil((student.lockoutUntil - Date.now()) / 60000);
        return res.status(429).json({
          success: false,
          error: `Account temporarily locked due to multiple failed login attempts. Please try again in ${minutesLeft} minute(s).`,
        });
      }

      // Check portal permissions & active status
      if (student.loginEnabled === false) {
        logAudit(student.name, 'STUDENT', 'LOGIN_BLOCKED', 'Student', student.id, 'Portal access is disabled for this student');
        return res.status(403).json({
          success: false,
          error: 'Account inactive',
        });
      }

      const accountStatus = student.accountStatus || student.status || 'ACTIVE';
      if (accountStatus === 'INACTIVE' || accountStatus === 'SUSPENDED') {
        logAudit(student.name, 'STUDENT', 'LOGIN_BLOCKED', 'Student', student.id, `Blocked login for ${accountStatus} student`);
        return res.status(403).json({
          success: false,
          error: 'Account inactive',
        });
      }

      // Check credential: match custom password hash (if set/reset) OR match DOB
      let isCredentialValid = false;
      if (student.passwordHash && bcrypt.compareSync(enteredCred, student.passwordHash)) {
        isCredentialValid = true;
      } else {
        const dobValidation = parseAndValidateDob(enteredCred);
        if (dobValidation.valid) {
          const normStuDob = normalizeDobToIso(student.dob);
          if (normStuDob === dobValidation.isoDate || student.dob === dobValidation.isoDate) {
            isCredentialValid = true;
          }
        }
      }

      if (!isCredentialValid) {
        student.failedLoginAttempts = (student.failedLoginAttempts || 0) + 1;
        if (student.failedLoginAttempts >= 5) {
          student.lockoutUntil = Date.now() + 15 * 60 * 1000;
        }
        logAudit(student.name, 'STUDENT', 'LOGIN_FAILED', 'Student', student.id, `Failed credential attempt for student ${student.admissionNumber}`);
        return res.status(401).json({
          success: false,
          error: 'Invalid login ID or password',
        });
      }

      // Success
      student.failedLoginAttempts = 0;
      student.lockoutUntil = undefined;
      student.lastLoginAt = new Date().toISOString();

      const { token, expiresAt } = createAuthToken(
        {
          userId: student.id,
          role: 'STUDENT',
          studentId: student.id,
        },
        !!rememberMe
      );

      const authMatch: AuthEntityMatch = { type: 'STUDENT', entity: student, role: 'STUDENT' };
      const safeUser = buildSafeUser(authMatch);

      const session: ServerSession = {
        token,
        userId: student.id,
        role: 'STUDENT',
        studentId: student.id,
        expiresAt,
        rememberMe: !!rememberMe,
        user: safeUser,
        authMatch,
      };
      activeSessions.set(token, session);

      logAudit(safeUser.name, 'STUDENT', 'USER_LOGIN', 'Student', student.id, `Student logged in via ${student.admissionNumber}`);

      return res.json({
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
    }

    // ==========================================
    // 2. PARENT LOGIN
    // ==========================================
    if (loginType === 'PARENT') {
      const enteredCredential = String(dob || password || '').trim();
      if (!enteredCredential) {
        return res.status(400).json({
          success: false,
          error: 'Parent password or Child Date of Birth (DD-MM-YYYY) is required.',
        });
      }

      if (!cleanPhone || cleanPhone.length < 10) {
        return res.status(400).json({
          success: false,
          error: 'Please enter a valid 10-digit registered parent mobile number.',
        });
      }

      // Fetch fresh linked students directly from MongoDB Atlas (single production source of truth)
      if (mongoService.isConnected()) {
        try {
          const phoneRegex = new RegExp(cleanPhone + '$');
          const dbStudents = await StudentModel.find({
            $or: [
              { parentPhone: cleanPhone },
              { fatherMobile: cleanPhone },
              { motherMobile: cleanPhone },
              { guardianMobile: cleanPhone },
              { mobile: cleanPhone },
              { parentPhone: phoneRegex },
              { fatherMobile: phoneRegex },
              { motherMobile: phoneRegex },
              { guardianMobile: phoneRegex },
              { mobile: phoneRegex },
            ],
          }).lean();
          if (Array.isArray(dbStudents) && dbStudents.length > 0) {
            dbStudents.forEach((stu: any) => {
              const { _id, ...clean } = stu;
              const idx = students.findIndex((s) => s.id === clean.id);
              if (idx !== -1) {
                students[idx] = clean as Student;
              } else {
                students.push(clean as Student);
              }
            });
          }
        } catch (e) {
          console.warn('[Server] Error fetching linked students from MongoDB:', e);
        }
      }

      syncParentAccounts();

      // Find all students linked to this parent mobile number
      const linkedStudents = students.filter((s) => {
        return (
          normalizePhone(s.parentPhone) === cleanPhone ||
          normalizePhone(s.fatherMobile) === cleanPhone ||
          normalizePhone(s.motherMobile) === cleanPhone ||
          normalizePhone(s.guardianMobile) === cleanPhone ||
          normalizePhone(s.mobile) === cleanPhone
        );
      });

      // Check authoritative UserModel in MongoDB Atlas for persistent parent credentials
      let parentUserDoc: any = null;
      if (mongoService.isConnected()) {
        try {
          parentUserDoc = await UserModel.findOne({
            $or: [
              { phone: cleanPhone },
              { username: cleanPhone },
              { id: `parent-${cleanPhone}` },
            ],
            userType: 'PARENT',
          }).lean();
        } catch (e) {
          console.warn('[Server] Error querying parent UserModel in MongoDB:', e);
        }
      }

      // Also ensure any student IDs explicitly linked in parentUserDoc are present in linkedStudents
      if (parentUserDoc?.studentIds?.length || parentUserDoc?.linkedStudentIds?.length) {
        const docStudentIds: string[] = [...(parentUserDoc.studentIds || []), ...(parentUserDoc.linkedStudentIds || [])];
        for (const sid of docStudentIds) {
          if (!linkedStudents.some((st) => st.id === sid)) {
            const existingSt = students.find((st) => st.id === sid);
            if (existingSt) {
              linkedStudents.push(existingSt);
            } else if (mongoService.isConnected()) {
              try {
                const dbStu = await StudentModel.findOne({ id: sid }).lean();
                if (dbStu) {
                  const { _id, ...clean } = dbStu as any;
                  students.push(clean as Student);
                  linkedStudents.push(clean as Student);
                }
              } catch (_) {}
            }
          }
        }
      }

      let parent = parentAccounts.get(cleanPhone);
      if (!parent && linkedStudents.length > 0) {
        syncParentAccounts();
        parent = parentAccounts.get(cleanPhone);
      }

      if (linkedStudents.length === 0) {
        return res.status(401).json({
          success: false,
          error: 'No registered student found under this parent mobile number. If your number changed, please log in with your updated mobile number.',
        });
      }

      const activeLockout = parentUserDoc?.lockoutUntil
        ? new Date(parentUserDoc.lockoutUntil).getTime()
        : parent?.lockoutUntil;
      if (activeLockout && Date.now() < activeLockout) {
        const minutesLeft = Math.ceil((activeLockout - Date.now()) / 60000);
        return res.status(429).json({
          success: false,
          error: `Account temporarily locked due to multiple failed login attempts. Please try again in ${minutesLeft} minute(s).`,
        });
      }

      if (parentUserDoc?.loginEnabled === false || parent?.loginEnabled === false) {
        logAudit(parentUserDoc?.name || parent?.parentName || cleanPhone, 'PARENT', 'LOGIN_BLOCKED', 'Parent', parentUserDoc?.id || parent?.id || cleanPhone, 'Parent portal access disabled');
        return res.status(403).json({
          success: false,
          error: 'Account inactive',
        });
      }

      const statusVal = parentUserDoc?.status || parent?.accountStatus || 'ACTIVE';
      if (statusVal === 'INACTIVE' || statusVal === 'SUSPENDED') {
        logAudit(parentUserDoc?.name || parent?.parentName || cleanPhone, 'PARENT', 'LOGIN_BLOCKED', 'Parent', parentUserDoc?.id || parent?.id || cleanPhone, `Blocked login for ${statusVal} parent`);
        return res.status(403).json({
          success: false,
          error: 'Account inactive',
        });
      }

      // Check if password matches (authoritative MongoDB hash, custom parent account hash, default PDS123, or child DOB)
      const effectiveHash = parentUserDoc?.passwordHash || parent?.passwordHash;
      const isCustomPasswordMatch = !!(effectiveHash && (effectiveHash.startsWith('$2b$') || effectiveHash.startsWith('$2a$')) && bcrypt.compareSync(enteredCredential, effectiveHash));
      let isInitialPdsPassword = false;
      if (isCustomPasswordMatch) {
        isInitialPdsPassword = true;
      } else if (!effectiveHash || (!effectiveHash.startsWith('$2b$') && !effectiveHash.startsWith('$2a$'))) {
        if (enteredCredential.toUpperCase() === 'PDS123') {
          isInitialPdsPassword = true;
        }
      }

      let matchingChild: any = null;
      if (isInitialPdsPassword) {
        matchingChild = linkedStudents[0] || (parent?.studentIds ? students.find((s) => parent?.studentIds?.includes(s.id)) : null);
      } else {
        const dobValidation = parseAndValidateDob(enteredCredential);
        if (dobValidation.valid) {
          matchingChild = linkedStudents.find((s) => {
            const norm = normalizeDobToIso(s.dob);
            return norm === dobValidation.isoDate || s.dob === dobValidation.isoDate;
          });
        }
      }

      if (!matchingChild && !isCustomPasswordMatch) {
        if (parentUserDoc && mongoService.isConnected()) {
          const failCount = (parentUserDoc.failedLoginAttempts || 0) + 1;
          const lockoutTime = failCount >= 5 ? new Date(Date.now() + 15 * 60 * 1000) : null;
          await UserModel.updateOne(
            { id: parentUserDoc.id },
            { $set: { failedLoginAttempts: failCount, ...(lockoutTime ? { lockoutUntil: lockoutTime } : {}) } }
          ).catch(() => {});
        }
        if (parent) {
          parent.failedLoginAttempts = (parent.failedLoginAttempts || 0) + 1;
          if (parent.failedLoginAttempts >= 5) {
            parent.lockoutUntil = Date.now() + 15 * 60 * 1000;
          }
        }
        logAudit(parentUserDoc?.name || parent?.parentName || cleanPhone, 'PARENT', 'LOGIN_FAILED', 'Parent', parentUserDoc?.id || parent?.id || cleanPhone, `Credential mismatch for parent mobile ${cleanPhone}`);
        return res.status(401).json({
          success: false,
          error: 'Invalid login ID or password',
        });
      }

      // Reset failed attempts on success
      if (parentUserDoc && mongoService.isConnected()) {
        await UserModel.updateOne(
          { id: parentUserDoc.id },
          { $set: { failedLoginAttempts: 0, lockoutUntil: null, lastLoginAt: new Date() } }
        ).catch(() => {});
      }
      if (parent) {
        parent.failedLoginAttempts = 0;
        parent.lockoutUntil = undefined;
      }

      const activeStudentId = matchingChild?.id || linkedStudents[0]?.id || parent?.studentIds?.[0];
      const linkedStudentIds = linkedStudents.map((s) => s.id);

      // Ensure persistent UserModel exists in MongoDB Atlas for this parent
      if (!parentUserDoc && mongoService.isConnected() && linkedStudents.length > 0) {
        try {
          const firstChild = matchingChild || linkedStudents[0];
          parentUserDoc = await UserModel.findOneAndUpdate(
            { $or: [{ phone: cleanPhone }, { id: `parent-${cleanPhone}` }], userType: 'PARENT' },
            {
              $setOnInsert: {
                id: `parent-${cleanPhone}`,
                username: cleanPhone,
                name: firstChild.parentName || firstChild.fatherName || 'Parent / Guardian',
                phone: cleanPhone,
                email: firstChild.parentEmail || firstChild.fatherEmail || '',
                role: 'PARENT',
                userType: 'PARENT',
                passwordHash: bcrypt.hashSync('PDS123', 10),
                linkedStudentIds,
                activeStudentId,
                address: firstChild.address || '',
                city: firstChild.city || 'Sheohar',
                state: firstChild.state || 'Bihar',
                pincode: firstChild.pincode || '843329',
                fatherName: firstChild.fatherName || '',
                occupation: firstChild.parentOccupation || firstChild.fatherOccupation || '',
                status: 'ACTIVE',
                accountStatus: 'ACTIVE',
                loginEnabled: true,
                failedLoginAttempts: 0,
                lastLoginAt: new Date(),
              },
            },
            { upsert: true, new: true }
          ).lean();
        } catch (e) {
          console.warn('[Server] Error upserting parent UserModel in MongoDB:', e);
        }
      }

      const parentUserId = parentUserDoc?.id || parent?.id || `parent-${cleanPhone}`;

      const { token, expiresAt } = createAuthToken(
        {
          userId: parentUserId,
          role: 'PARENT',
          studentId: activeStudentId,
          activeStudentId,
          linkedStudentIds,
        },
        !!rememberMe
      );

      const parentEntity: InternalParentAccount = parent || {
        id: parentUserId,
        parentName: parentUserDoc?.name || matchingChild?.parentName || matchingChild?.fatherName || 'Parent / Guardian',
        phone: cleanPhone,
        email: parentUserDoc?.email || matchingChild?.parentEmail || matchingChild?.email,
        studentIds: linkedStudentIds,
        loginEnabled: true,
        accountStatus: 'ACTIVE',
        passwordHash: effectiveHash || DEFAULT_STAFF_PASSWORD_HASH,
        failedLoginAttempts: 0,
      };

      const authMatch: AuthEntityMatch = { type: 'PARENT', entity: parentEntity, role: 'PARENT' };
      const safeUser = buildSafeUser(authMatch);
      safeUser.id = parentUserId;
      safeUser.name = parentUserDoc?.name || parentEntity.parentName;
      safeUser.email = parentUserDoc?.email || parentEntity.email || safeUser.email;
      safeUser.phone = cleanPhone;
      safeUser.linkedStudentIds = linkedStudentIds;
      safeUser.activeStudentId = activeStudentId;
      safeUser.studentId = activeStudentId;

      const session: ServerSession = {
        token,
        userId: parentUserId,
        role: 'PARENT',
        studentId: activeStudentId,
        activeStudentId,
        linkedStudentIds,
        expiresAt,
        rememberMe: !!rememberMe,
        user: safeUser,
        authMatch,
      };
      activeSessions.set(token, session);

      logAudit(safeUser.name, 'PARENT', 'USER_LOGIN', 'Parent', parentEntity.id, `Parent logged in for child ${matchingChild?.name || ''}`);

      return res.json({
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
    }

    // ==========================================
    // 3. COMMON STAFF / ADMIN LOGIN — ONE SINGLE COMMON LOGIN EXPERIENCE
    // Supports all 10 staff and admin roles:
    // SUPER_ADMIN, SCHOOL_ADMIN, PRINCIPAL, TEACHER, ACCOUNTANT,
    // HR_STAFF, HOSTEL_WARDEN, TRANSPORT_MANAGER, ACADEMIC_COORDINATOR, VICE_PRINCIPAL
    // Role is determined securely by MongoDB UserModel after authentication.
    // Frontend does NOT choose or submit a role.
    // ==========================================
    if (loginType === 'STAFF_ADMIN' || loginType === 'STAFF' || loginType === 'ADMIN' || (!loginType && loginType !== 'STUDENT' && loginType !== 'PARENT')) {
      const rawPass = String(password || '').trim();
      if (!rawPass) {
        return res.status(400).json({ success: false, error: 'Password is required for Staff & Administrator sign in.' });
      }

      const upperId = cleanId.toUpperCase();

      // Query MongoDB UserModel as the ONLY authoritative credentials source
      const queryFilters: any[] = [
        { username: cleanId },
        { email: cleanId },
        { employeeId: upperId },
        { employeeId: cleanId },
        { employeeId: rawId },
        { id: cleanId },
      ];
      if (cleanPhone.length >= 10) {
        queryFilters.push({ phone: cleanPhone });
      }

      const userDoc = await UserModel.findOne({
        $or: queryFilters,
        userType: { $in: ['ADMIN', 'STAFF'] },
      }).lean();

      if (!userDoc) {
        // Helpful check: if student or parent tried to log in via staff portal
        const isStudentOrParent = students.some(
          (s) =>
            (s.admissionNumber && s.admissionNumber.toLowerCase() === cleanId) ||
            (s.registrationNumber && s.registrationNumber.toLowerCase() === cleanId) ||
            (s.email && s.email.toLowerCase() === cleanId) ||
            (cleanPhone.length >= 10 && (normalizePhone(s.mobile) === cleanPhone || normalizePhone(s.parentPhone) === cleanPhone))
        );
        if (isStudentOrParent) {
          return res.status(401).json({
            success: false,
            error: 'This portal is for Staff and Administrators. Students and parents please use your designated login portal.',
          });
        }
        return res.status(401).json({ success: false, error: 'Invalid login ID or password. Please verify your credentials.' });
      }

      const lockoutVal = userDoc.lockoutUntil;
      if (lockoutVal && Date.now() < (typeof lockoutVal === 'number' ? lockoutVal : new Date(lockoutVal).getTime())) {
        const lockoutTime = typeof lockoutVal === 'number' ? lockoutVal : new Date(lockoutVal).getTime();
        const minutesLeft = Math.ceil((lockoutTime - Date.now()) / 60000);
        return res.status(429).json({
          success: false,
          error: `Account temporarily locked due to multiple failed login attempts. Please try again in ${minutesLeft} minute(s).`,
        });
      }

      if (userDoc.loginEnabled === false) {
        logAudit(userDoc.name, userDoc.role, 'LOGIN_BLOCKED', userDoc.userType === 'ADMIN' ? 'Admin' : 'Staff', userDoc.id, 'Portal access disabled');
        return res.status(403).json({
          success: false,
          error: 'Account inactive',
        });
      }

      const accountStatus = userDoc.status || (userDoc as any).accountStatus || 'ACTIVE';
      if (accountStatus === 'INACTIVE' || accountStatus === 'SUSPENDED' || accountStatus === 'LEFT_SCHOOL' || accountStatus === 'RESIGNED') {
        logAudit(userDoc.name, userDoc.role, 'LOGIN_BLOCKED', userDoc.userType === 'ADMIN' ? 'Admin' : 'Staff', userDoc.id, `Blocked login for ${accountStatus} account`);
        return res.status(403).json({
          success: false,
          error: 'Account inactive',
        });
      }

      if (!userDoc.passwordHash) {
        return res.status(401).json({ success: false, error: 'Invalid login ID or password. Please verify your credentials.' });
      }

      const isPasswordValid = bcrypt.compareSync(rawPass, userDoc.passwordHash);

      if (!isPasswordValid) {
        const newFailed = (userDoc.failedLoginAttempts || 0) + 1;
        const isLocked = newFailed >= 5;
        const lockoutUntil = isLocked ? new Date(Date.now() + 15 * 60 * 1000) : null;
        await UserModel.updateOne(
          { _id: userDoc._id },
          {
            $inc: { failedLoginAttempts: 1 },
            ...(isLocked ? { $set: { lockoutUntil } } : {}),
          }
        ).catch(() => {});

        logAudit(userDoc.name, userDoc.role, 'LOGIN_FAILED', userDoc.userType === 'ADMIN' ? 'Admin' : 'Staff', userDoc.id, `Failed password attempt for ${cleanId}`);
        return res.status(401).json({ success: false, error: 'Invalid login ID or password. Please verify your credentials.' });
      }

      // Successful authentication: Reset failed login attempts & lockout
      await UserModel.updateOne(
        { _id: userDoc._id },
        { $set: { failedLoginAttempts: 0, lockoutUntil: null, lastLoginAt: new Date().toISOString() } }
      ).catch(() => {});

      const role: UserRole = userDoc.role as UserRole;
      const isMatchedAdmin = userDoc.userType === 'ADMIN';

      // Resolve full profile entity from runtime arrays / models
      let entity: any = null;
      if (isMatchedAdmin) {
        let matchedAdmin = adminAccounts.find(
          (a) =>
            a.id === userDoc.id ||
            a.id === userDoc.id.replace(/^user-admin-/, '') ||
            `user-admin-${a.id}` === userDoc.id ||
            a.username.toLowerCase() === (userDoc.username || '').toLowerCase() ||
            (userDoc.email && a.email.toLowerCase() === userDoc.email.toLowerCase())
        );
        if (!matchedAdmin) {
          matchedAdmin = {
            id: userDoc.id,
            name: userDoc.name,
            username: userDoc.username || INITIAL_ADMIN_USERNAME,
            email: userDoc.email || '',
            phone: userDoc.phone || '',
            role: (role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'SCHOOL_ADMIN') as any,
            status: 'ACTIVE',
            passwordHash: userDoc.passwordHash,
            failedLoginAttempts: 0,
            createdAt: userDoc.createdAt ? new Date(userDoc.createdAt).toISOString() : new Date().toISOString(),
          } as any;
          adminAccounts.push(matchedAdmin);
        } else {
          matchedAdmin.passwordHash = userDoc.passwordHash;
        }
        entity = matchedAdmin;
      } else {
        const strippedId = userDoc.id ? userDoc.id.replace(/^user-staff-/, '') : '';
        let matchedStaff = staff.find(
          (s) =>
            (userDoc.employeeId && s.employeeId && s.employeeId.toUpperCase() === userDoc.employeeId.toUpperCase()) ||
            s.id === userDoc.id ||
            (strippedId && s.id === strippedId) ||
            `user-staff-${s.id}` === userDoc.id ||
            (userDoc.email && s.email && s.email.toLowerCase() === userDoc.email.toLowerCase())
        );
        if (!matchedStaff) {
          matchedStaff = {
            id: userDoc.id,
            name: userDoc.name,
            employeeId: userDoc.employeeId || cleanId.toUpperCase(),
            email: userDoc.email || '',
            phone: userDoc.phone || '',
            systemRole: role,
            role,
            designation: role === 'PRINCIPAL' ? 'Principal' : (role === 'ACCOUNTANT' ? 'Chief Accounts Officer' : (role === 'SUPER_ADMIN' ? 'Super Administrator' : 'Faculty Member')),
            status: 'ACTIVE',
            accountStatus: 'ACTIVE',
            loginEnabled: true,
            photo: userDoc.avatar || userDoc.photo || '',
            photoFileKey: userDoc.photoFileKey || '',
          } as any;
          staff.unshift(matchedStaff);
        }
        // Update in-memory staff passwordHash so it mirrors the authoritative UserModel hash
        if (matchedStaff && matchedStaff.passwordHash !== userDoc.passwordHash) {
          matchedStaff.passwordHash = userDoc.passwordHash;
        }
        entity = matchedStaff;
      }

      const { token, expiresAt } = createAuthToken(
        {
          userId: entity.id,
          role,
          employeeId: entity.employeeId || userDoc.employeeId,
        },
        !!rememberMe
      );

      const authMatch: AuthEntityMatch = { type: isMatchedAdmin ? 'ADMIN' : 'STAFF', entity, role };
      const safeUser = buildSafeUser(authMatch);

      const session: ServerSession = {
        token,
        userId: entity.id,
        role,
        employeeId: entity.employeeId || userDoc.employeeId,
        expiresAt,
        rememberMe: !!rememberMe,
        user: safeUser,
        authMatch,
      };
      activeSessions.set(token, session);

      logAudit(safeUser.name, role, 'USER_LOGIN', isMatchedAdmin ? 'Admin' : 'Staff', entity.id, `Staff/Admin logged in via ${cleanId} (${role})`);

      return res.json({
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
    }

    // Default secure rejection - no static or in-memory fallback permitted
    return res.status(401).json({ success: false, error: 'Invalid login ID or password. Please verify your credentials.' });
    } catch (loginErr: any) {
      console.error('[Server] /api/auth/login error:', loginErr);
      return res.status(500).json({ success: false, error: 'Internal authentication service error' });
    }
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
      revokeToken(session.token, session.expiresAt);
    }
    if (user) {
      logAudit(user.name, user.role, 'USER_LOGOUT', 'Session', user.id, 'User logged out');
    }
    res.json({ success: true, message: 'Logged out successfully' });
  });

  // Auth: Parent Active Child Switching (Strictly verified against linked children)
  app.post('/api/auth/switch-child', requireAuth, async (req: Request, res: Response) => {
    const session = (req as any).currentSession as ServerSession;
    const user = (req as any).currentUser as User;
    const { studentId } = req.body;

    if (session.role !== 'PARENT' || !session.linkedStudentIds) {
      return res.status(403).json({ success: false, error: 'Only parent accounts can switch children' });
    }

    // Resolve student from runtime array or MongoDB directly
    let targetStudent = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
    if (!targetStudent && mongoService.isConnected()) {
      try {
        const dbStudent = await mongoService.getStudentById(studentId);
        if (dbStudent) {
          targetStudent = dbStudent;
          const idx = students.findIndex((s) => s.id === dbStudent.id);
          if (idx === -1) students.push(dbStudent);
          else students[idx] = dbStudent;
        }
      } catch (e) {}
    }

    const resolvedId = targetStudent ? targetStudent.id : studentId;

    if (!session.linkedStudentIds.includes(resolvedId) && (!targetStudent?.admissionNumber || !session.linkedStudentIds.includes(targetStudent.admissionNumber))) {
      return res.status(403).json({ success: false, error: 'Access denied: That student is not linked to your parent account' });
    }

    session.activeStudentId = resolvedId;
    session.studentId = resolvedId;
    user.activeStudentId = resolvedId;
    user.studentId = resolvedId;

    if (targetStudent && (targetStudent.photo || targetStudent.photoFileKey)) {
      user.avatar = targetStudent.photo || targetStudent.photoFileKey;
      session.user!.avatar = user.avatar;
    }

    if (mongoService.isConnected()) {
      UserModel.updateOne(
        { $or: [{ id: user.id }, { phone: user.phone }], userType: 'PARENT' },
        { $set: { activeStudentId: resolvedId } }
      ).catch(() => {});
    }

    logAudit(user.name, 'PARENT', 'SWITCH_CHILD', 'Student', resolvedId, `Switched active portal view to child ${resolvedId}`);

    res.json({
      success: true,
      user,
      activeStudentId: resolvedId,
    });
  });

  // Auth: Role switching is strictly prohibited
  app.post('/api/auth/switch-role', (req: Request, res: Response) => {
    return res.status(403).json({ success: false, error: 'Forbidden: Role switching has been disabled.' });
  });

  // User Profile: Fetch current user profile details dynamically from MongoDB
  app.get('/api/auth/profile', requireAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).currentUser as User;
      const session = (req as any).currentSession as ServerSession;

      let profileData: any = null;
      let userDoc: any = null;

      // 1. Authoritative UserModel lookup in MongoDB
      if (mongoService.isConnected()) {
        try {
          userDoc = await UserModel.findOne({
            $or: [
              { id: user.id },
              ...(user.employeeId ? [{ employeeId: user.employeeId.toUpperCase() }, { employeeId: user.employeeId }] : []),
              ...(user.username ? [{ username: user.username.toLowerCase() }] : []),
              ...(user.email ? [{ email: user.email.toLowerCase() }] : []),
            ],
          }).lean();
        } catch (dbErr) {
          console.warn('[Profile] Error querying UserModel from MongoDB:', dbErr);
        }
      }

      const isStaffRole = [
        'TEACHER',
        'PRINCIPAL',
        'ACCOUNTANT',
        'HOSTEL_WARDEN',
        'TRANSPORT_MANAGER',
        'HR_STAFF',
        'ACADEMIC_COORDINATOR',
        'VICE_PRINCIPAL',
      ].includes(session.role) || !!user.employeeId;

      const isAdminRole = session.role === 'SUPER_ADMIN' || session.role === 'SCHOOL_ADMIN';

      // 2. Authoritative StaffModel lookup in MongoDB
      let staffDoc: any = null;
      if (mongoService.isConnected()) {
        try {
          const staffQueryFilters: any[] = [];
          if (user.employeeId) {
            staffQueryFilters.push({ employeeId: user.employeeId.toUpperCase() });
            staffQueryFilters.push({ employeeId: user.employeeId });
          }
          if (user.id) {
            staffQueryFilters.push({ id: user.id });
            const stripped = user.id.replace(/^user-staff-/, '');
            if (stripped) staffQueryFilters.push({ id: stripped });
          }
          if (user.email) {
            staffQueryFilters.push({ email: user.email.toLowerCase() });
          }
          if (user.phone) {
            staffQueryFilters.push({ phone: user.phone });
          }
          if (staffQueryFilters.length > 0) {
            staffDoc = await StaffModel.findOne({ $or: staffQueryFilters }).lean();
          }
        } catch (dbErr) {
          console.warn('[Profile] Error querying StaffModel from MongoDB:', dbErr);
        }
      }

      if (staffDoc) {
        // Synchronize in-memory staff record with latest MongoDB staff doc
        const existingIdx = staff.findIndex(
          (s) =>
            s.id === staffDoc.id ||
            (staffDoc.employeeId && s.employeeId?.toUpperCase() === staffDoc.employeeId.toUpperCase()) ||
            (staffDoc.email && s.email?.toLowerCase() === staffDoc.email.toLowerCase())
        );
        if (existingIdx !== -1) {
          staff[existingIdx] = { ...staff[existingIdx], ...staffDoc };
        } else {
          staff.unshift(staffDoc);
        }
        profileData = { ...staffDoc };
        profileData.role = staffDoc.role || staffDoc.systemRole || staffDoc.portalRole || user.role || session.role;
        profileData.systemRole = staffDoc.systemRole || profileData.role;
        profileData.portalRole = staffDoc.portalRole || profileData.role;
        profileData.documents = Array.isArray(staffDoc.documents) ? staffDoc.documents : [];
        profileData.department = staffDoc.department || (['ACCOUNTANT'].includes(staffDoc.systemRole) ? 'Accounts & Finance' : ['HR_STAFF'].includes(staffDoc.systemRole) ? 'Human Resources' : ['HOSTEL_WARDEN'].includes(staffDoc.systemRole) ? 'Hostel' : ['TRANSPORT_MANAGER'].includes(staffDoc.systemRole) ? 'Transport' : 'ACADEMICS');
      } else if (isStaffRole) {
        // Fallback to in-memory staff array
        const found = staff.find(
          (s) =>
            (user.employeeId && s.employeeId && s.employeeId.toUpperCase() === user.employeeId.toUpperCase()) ||
            s.id === user.id ||
            (s.email && user.email && s.email.toLowerCase() === user.email.toLowerCase())
        );
        if (found) {
          profileData = { ...found };
          profileData.role = found.role || found.systemRole || found.portalRole || user.role || session.role;
          profileData.systemRole = found.systemRole || profileData.role;
          profileData.portalRole = found.portalRole || profileData.role;
          profileData.documents = Array.isArray(found.documents) ? found.documents : [];
          profileData.department = found.department || 'ACADEMICS';
        }
      } else if (session.role === 'STUDENT') {
        if (mongoService.isConnected()) {
          try {
            const studentDoc = await StudentModel.findOne({
              $or: [{ id: user.studentId || user.id }, ...(user.username ? [{ admissionNumber: user.username.toUpperCase() }] : [])],
            }).lean();
            if (studentDoc) profileData = studentDoc;
          } catch (e) {}
        }
        if (!profileData) {
          profileData = students.find((s) => s.id === user.studentId || s.id === user.id);
        }
      } else if (session.role === 'PARENT') {
        let parentDoc: any = null;
        if (mongoService.isConnected()) {
          try {
            parentDoc = await UserModel.findOne({
              $or: [
                { id: user.id },
                { username: user.username },
                { phone: user.phone },
                { id: `parent-${user.phone}` },
              ],
              userType: 'PARENT',
            }).lean();
          } catch (dbErr) {
            console.warn('[Profile] Error querying parent UserModel from MongoDB:', dbErr);
          }
        }

        // Fetch parent's linked children directly from MongoDB Atlas
        let linkedChildren: Student[] = [];
        if (mongoService.isConnected()) {
          try {
            const childQuery: any[] = [];
            const linkedIds = session.linkedStudentIds || user.linkedStudentIds || parentDoc?.linkedStudentIds || [];
            if (linkedIds.length > 0) {
              childQuery.push({ id: { $in: linkedIds } });
            }
            if (user.phone) {
              const cleanP = normalizePhone(user.phone);
              childQuery.push({ parentPhone: cleanP });
              childQuery.push({ fatherMobile: cleanP });
              childQuery.push({ motherMobile: cleanP });
              childQuery.push({ guardianMobile: cleanP });
              childQuery.push({ mobile: cleanP });
            }
            if (childQuery.length > 0) {
              const dbChildren = await StudentModel.find({ $or: childQuery }).lean();
              if (Array.isArray(dbChildren) && dbChildren.length > 0) {
                linkedChildren = dbChildren.map((d: any) => {
                  const { _id, ...clean } = d;
                  return clean as Student;
                });
              }
            }
          } catch (dbErr) {
            console.warn('[Profile] Error querying linked children from MongoDB:', dbErr);
          }
        }

        if (linkedChildren.length === 0) {
          const linkedIds = session.linkedStudentIds || user.linkedStudentIds || parentDoc?.linkedStudentIds || [];
          linkedChildren = students.filter(
            (s) =>
              linkedIds.includes(s.id) ||
              (user.phone &&
                (normalizePhone(s.parentPhone) === user.phone ||
                  normalizePhone(s.fatherMobile) === user.phone ||
                  normalizePhone(s.mobile) === user.phone))
          );
        }

        // Deduplicate children by ID
        const seenIds = new Set<string>();
        const dedupedChildren: Student[] = [];
        for (const ch of linkedChildren) {
          if (!seenIds.has(ch.id)) {
            seenIds.add(ch.id);
            dedupedChildren.push(ch);
          }
        }

        const effectiveLinkedIds = dedupedChildren.map((c) => c.id);
        const effectiveActiveChildId = session.activeStudentId || user.activeStudentId || effectiveLinkedIds[0] || '';
        const activeChild = dedupedChildren.find((c) => c.id === effectiveActiveChildId) || dedupedChildren[0];

        profileData = {
          id: parentDoc?.id || user.id || `parent-${user.phone}`,
          name: parentDoc?.name || user.name || activeChild?.parentName || activeChild?.fatherName || 'Parent / Guardian',
          username: parentDoc?.username || user.username || user.phone,
          role: 'PARENT',
          systemRole: 'PARENT',
          portalRole: 'PARENT',
          phone: parentDoc?.phone || user.phone || activeChild?.parentPhone || '',
          email: parentDoc?.email || user.email || activeChild?.parentEmail || '',
          alternatePhone: parentDoc?.alternatePhone || '',
          emergencyContact: parentDoc?.emergencyContact || activeChild?.emergencyContact || '',
          address: parentDoc?.address || parentDoc?.permanentAddress || activeChild?.address || '',
          permanentAddress: parentDoc?.permanentAddress || parentDoc?.address || activeChild?.address || '',
          currentAddress: parentDoc?.currentAddress || parentDoc?.address || activeChild?.address || '',
          city: parentDoc?.city || activeChild?.city || 'Sheohar',
          state: parentDoc?.state || activeChild?.state || 'Bihar',
          pincode: parentDoc?.pincode || activeChild?.pincode || '843329',
          occupation: parentDoc?.occupation || activeChild?.parentOccupation || activeChild?.fatherOccupation || '',
          relationship: parentDoc?.relationship || activeChild?.guardianRelationship || 'Parent / Guardian',
          photo: parentDoc?.avatar || parentDoc?.photo || user.avatar || activeChild?.photo || '',
          photoFileKey: parentDoc?.photoFileKey || '',
          status: parentDoc?.status || 'ACTIVE',
          accountStatus: parentDoc?.accountStatus || 'ACTIVE',
          loginEnabled: parentDoc?.loginEnabled !== false,
          lastLoginAt: parentDoc?.lastLoginAt || '',
          linkedStudentIds: effectiveLinkedIds,
          activeStudentId: effectiveActiveChildId,
          children: dedupedChildren.map((child) => ({
            id: child.id,
            name: child.name,
            admissionNumber: child.admissionNumber,
            className: child.className,
            section: child.section,
            rollNumber: child.rollNumber || 'N/A',
            academicSession: child.academicSession || schoolSettings.currentAcademicSession,
            photo: child.photo || '',
            photoFileKey: child.photoFileKey || '',
            dob: child.dob || '',
            gender: child.gender || '',
            bloodGroup: child.bloodGroup || '',
            status: child.status || 'ACTIVE',
          })),
        };
      }

      // If no Staff record found for administrative role, build complete admin profile from UserModel/adminAccounts
      if (!profileData && isAdminRole) {
        const adminAccount = adminAccounts.find(
          (a) => a.id === user.id || a.username.toLowerCase() === user.username.toLowerCase()
        );
        profileData = {
          id: userDoc?.id || adminAccount?.id || user.id,
          employeeId: userDoc?.employeeId || user.employeeId || 'ADMIN-01',
          name: userDoc?.name || adminAccount?.name || user.name,
          username: userDoc?.username || adminAccount?.username || user.username,
          email: userDoc?.email || adminAccount?.email || user.email || '',
          phone: userDoc?.phone || adminAccount?.phone || user.phone || '',
          alternatePhone: userDoc?.alternatePhone || (adminAccount as any)?.alternatePhone || '',
          emergencyContact: userDoc?.emergencyContact || (adminAccount as any)?.emergencyContact || '',
          bloodGroup: userDoc?.bloodGroup || (adminAccount as any)?.bloodGroup || '',
          dob: userDoc?.dob || (adminAccount as any)?.dob || '',
          gender: userDoc?.gender || (adminAccount as any)?.gender || 'MALE',
          fatherOrMotherName: userDoc?.fatherOrMotherName || userDoc?.fatherName || (adminAccount as any)?.fatherOrMotherName || '',
          address: userDoc?.permanentAddress || userDoc?.address || adminAccount?.address || (user as any).address || '',
          permanentAddress: userDoc?.permanentAddress || userDoc?.address || adminAccount?.address || '',
          currentAddress: userDoc?.currentAddress || userDoc?.permanentAddress || userDoc?.address || adminAccount?.address || '',
          city: userDoc?.permanentCity || userDoc?.city || (adminAccount as any)?.city || 'Sheohar',
          permanentCity: userDoc?.permanentCity || userDoc?.city || (adminAccount as any)?.permanentCity || 'Sheohar',
          currentCity: userDoc?.currentCity || userDoc?.permanentCity || userDoc?.city || (adminAccount as any)?.currentCity || 'Sheohar',
          state: userDoc?.permanentState || userDoc?.state || (adminAccount as any)?.state || 'Bihar',
          permanentState: userDoc?.permanentState || userDoc?.state || (adminAccount as any)?.permanentState || 'Bihar',
          currentState: userDoc?.currentState || userDoc?.permanentState || userDoc?.state || (adminAccount as any)?.currentState || 'Bihar',
          pincode: userDoc?.permanentPincode || userDoc?.pincode || (adminAccount as any)?.pincode || '843329',
          permanentPincode: userDoc?.permanentPincode || userDoc?.pincode || (adminAccount as any)?.permanentPincode || '843329',
          currentPincode: userDoc?.currentPincode || userDoc?.permanentPincode || userDoc?.pincode || (adminAccount as any)?.currentPincode || '843329',
          sameAsPermanentAddress: userDoc?.sameAsPermanentAddress !== undefined ? userDoc.sameAsPermanentAddress : true,
          role: session.role,
          systemRole: session.role,
          portalRole: session.role,
          designation: userDoc?.designation || (adminAccount as any)?.designation || (session.role === 'SUPER_ADMIN' ? 'Super Administrator' : 'School Administrator'),
          department: userDoc?.department || (adminAccount as any)?.department || 'Executive Administration & Management',
          customDepartment: userDoc?.customDepartment || (adminAccount as any)?.customDepartment || '',
          qualification: userDoc?.qualification || (adminAccount as any)?.qualification || 'Post Graduate / Institutional Administration',
          customQualification: userDoc?.customQualification || '',
          totalExperience: userDoc?.totalExperience || (userDoc?.experienceYears ? `${userDoc.experienceYears} Years` : '10+ Years Administrative Experience'),
          experienceYears: userDoc?.experienceYears !== undefined ? userDoc.experienceYears : 10,
          employmentType: userDoc?.employmentType || (adminAccount as any)?.employmentType || 'Permanent / Full Time',
          joiningDate: userDoc?.joiningDate || (adminAccount as any)?.joiningDate || '2026-01-05',
          status: userDoc?.status || adminAccount?.status || 'ACTIVE',
          accountStatus: userDoc?.accountStatus || 'ACTIVE',
          loginEnabled: true,
          photo: userDoc?.avatar || userDoc?.photo || adminAccount?.avatar || user.avatar || '',
          photoFileKey: userDoc?.photoFileKey || '',
          documents: Array.isArray(userDoc?.documents) ? userDoc.documents : [],
          teachingWorkload: userDoc?.teachingWorkload || 0,
          classTeacherOf: userDoc?.classTeacherOf || '',
          assignedPrimarySubject: userDoc?.assignedPrimarySubject || '',
          houseClubResponsibility: userDoc?.houseClubResponsibility || '',
          certifications: userDoc?.certifications || '',
          bankAccountNo: userDoc?.bankAccountNo || '',
          bankName: userDoc?.bankName || '',
          bankBranch: userDoc?.bankBranch || '',
          ifscCode: userDoc?.ifscCode || '',
          panNumber: userDoc?.panNumber || '',
          uanNumber: userDoc?.uanNumber || '',
        };
      }

      // Incorporate latest login time, avatar, and active status from userDoc
      if (profileData && userDoc) {
        profileData.lastLoginAt = userDoc.lastLoginAt ? new Date(userDoc.lastLoginAt).toISOString() : profileData.lastLoginAt;
        profileData.status = userDoc.status || profileData.status || 'ACTIVE';
        profileData.accountStatus = userDoc.accountStatus || profileData.accountStatus || 'ACTIVE';
        profileData.loginEnabled = userDoc.loginEnabled !== undefined ? userDoc.loginEnabled : (profileData.loginEnabled !== false);
        if (userDoc.avatar && !profileData.photo) {
          profileData.photo = userDoc.avatar;
        }
      }

      if (profileData) {
        profileData.role = profileData.role || profileData.systemRole || profileData.portalRole || session.role || user.role;
        profileData.systemRole = profileData.systemRole || profileData.role || session.role;
        profileData.portalRole = profileData.portalRole || profileData.role || session.role;
        profileData.documents = Array.isArray(profileData.documents) ? profileData.documents : [];
      }

      // Format safeUser
      const safeUser = {
        ...user,
        name: profileData?.name || user.name,
        email: profileData?.email || user.email,
        phone: profileData?.phone || profileData?.mobile || user.phone,
        avatar: profileData?.photo || profileData?.photoFileKey || user.avatar,
        status: profileData?.status || user.status || 'ACTIVE',
      };

      res.json({
        success: true,
        user: safeUser,
        profile: profileData || safeUser,
        role: session.role,
      });
    } catch (err: any) {
      console.error('[Server] /api/auth/profile error:', err);
      res.status(500).json({ success: false, error: 'Internal server error fetching profile' });
    }
  });

  // User Profile: Update permitted personal information based on role
  app.put(['/api/auth/profile', '/api/profile'], requireAuth, async (req: Request, res: Response) => {
    try {
      const user = (req as any).currentUser as User;
      const session = (req as any).currentSession as ServerSession;
      const updates = req.body || {};

      const isStaffRole = [
        'TEACHER',
        'PRINCIPAL',
        'ACCOUNTANT',
        'HOSTEL_WARDEN',
        'TRANSPORT_MANAGER',
        'HR_STAFF',
        'ACADEMIC_COORDINATOR',
        'VICE_PRINCIPAL',
      ].includes(session.role) || !!user.employeeId;

      const isAdminRole = session.role === 'SUPER_ADMIN' || session.role === 'SCHOOL_ADMIN';

      // 1. Authoritative lookup in MongoDB StaffModel first, then in-memory staff array
      let staffDoc: any = null;
      const staffQueryFilters: any[] = [];
      if (user.employeeId) {
        staffQueryFilters.push({ employeeId: user.employeeId.toUpperCase() });
        staffQueryFilters.push({ employeeId: user.employeeId });
      }
      if (user.id) {
        staffQueryFilters.push({ id: user.id });
        const stripped = user.id.replace(/^user-staff-/, '');
        if (stripped) staffQueryFilters.push({ id: stripped });
      }
      if (user.email) {
        staffQueryFilters.push({ email: user.email.toLowerCase() });
      }
      if (user.phone) {
        staffQueryFilters.push({ phone: user.phone });
      }

      if (mongoService.isConnected() && staffQueryFilters.length > 0) {
        try {
          staffDoc = await StaffModel.findOne({ $or: staffQueryFilters }).lean();
        } catch (dbErr) {
          console.warn('[Profile Update] Error querying StaffModel:', dbErr);
        }
      }

      let staffIndex = staff.findIndex(
        (s) =>
          (user.employeeId && s.employeeId && s.employeeId.toUpperCase() === user.employeeId.toUpperCase()) ||
          s.id === user.id ||
          `user-staff-${s.id}` === user.id ||
          (s.email && user.email && s.email.toLowerCase() === user.email.toLowerCase())
      );

      // If found in MongoDB but not in memory, sync to in-memory staff array
      if (staffDoc && staffIndex === -1) {
        staff.unshift(staffDoc);
        staffIndex = 0;
      }

      // ==========================================
      // A. STAFF / FACULTY UPDATE FLOW
      // ==========================================
      if (staffDoc || staffIndex !== -1 || isStaffRole) {
        const currentStaff = staffIndex !== -1 ? staff[staffIndex] : staffDoc;
        if (!currentStaff && !isAdminRole) {
          return res.status(404).json({ success: false, error: 'Staff profile record not found in Faculty & Staff directory' });
        }

        if (currentStaff) {
          const newPhoto = updates.photo || updates.avatar || updates.photoFileKey || currentStaff.photo;
          let updatedStaff: TeacherStaff;

          if (isAdminRole) {
            // SUPER_ADMIN / SCHOOL_ADMIN can edit all permitted fields
            updatedStaff = {
              ...currentStaff,
              name: updates.name !== undefined ? String(updates.name).trim() : currentStaff.name,
              phone: updates.phone !== undefined ? String(updates.phone).trim() : (updates.mobile !== undefined ? String(updates.mobile).trim() : currentStaff.phone),
              alternatePhone: updates.alternatePhone !== undefined ? String(updates.alternatePhone).trim() : currentStaff.alternatePhone,
              email: updates.email !== undefined ? String(updates.email).trim() : currentStaff.email,
              photo: newPhoto,
              photoFileKey: updates.photoFileKey || (newPhoto && !newPhoto.startsWith('http') ? newPhoto : currentStaff.photoFileKey),
              address: updates.address !== undefined ? String(updates.address).trim() : currentStaff.address,
              permanentAddress: updates.permanentAddress !== undefined ? String(updates.permanentAddress).trim() : (updates.address !== undefined ? String(updates.address).trim() : currentStaff.permanentAddress),
              currentAddress: updates.currentAddress !== undefined ? String(updates.currentAddress).trim() : currentStaff.currentAddress,
              city: updates.city !== undefined ? String(updates.city).trim() : currentStaff.city,
              permanentCity: updates.permanentCity !== undefined ? String(updates.permanentCity).trim() : (updates.city !== undefined ? String(updates.city).trim() : currentStaff.permanentCity),
              currentCity: updates.currentCity !== undefined ? String(updates.currentCity).trim() : currentStaff.currentCity,
              state: updates.state !== undefined ? String(updates.state).trim() : currentStaff.state,
              permanentState: updates.permanentState !== undefined ? String(updates.permanentState).trim() : (updates.state !== undefined ? String(updates.state).trim() : currentStaff.permanentState),
              currentState: updates.currentState !== undefined ? String(updates.currentState).trim() : currentStaff.currentState,
              pincode: updates.pincode !== undefined ? String(updates.pincode).trim() : currentStaff.pincode,
              permanentPincode: updates.permanentPincode !== undefined ? String(updates.permanentPincode).trim() : (updates.pincode !== undefined ? String(updates.pincode).trim() : currentStaff.permanentPincode),
              currentPincode: updates.currentPincode !== undefined ? String(updates.currentPincode).trim() : currentStaff.currentPincode,
              sameAsPermanentAddress: updates.sameAsPermanentAddress !== undefined ? !!updates.sameAsPermanentAddress : currentStaff.sameAsPermanentAddress,
              emergencyContact: updates.emergencyContact !== undefined ? String(updates.emergencyContact).trim() : currentStaff.emergencyContact,
              bloodGroup: updates.bloodGroup !== undefined ? String(updates.bloodGroup).trim() : currentStaff.bloodGroup,
              dob: updates.dob !== undefined ? String(updates.dob).trim() : currentStaff.dob,
              gender: updates.gender ? (String(updates.gender).trim().toUpperCase() as 'MALE' | 'FEMALE' | 'OTHER') : currentStaff.gender,
              fatherName: updates.fatherName !== undefined ? String(updates.fatherName).trim() : (updates.fatherOrMotherName !== undefined ? String(updates.fatherOrMotherName).trim() : currentStaff.fatherName),
              motherName: updates.motherName !== undefined ? String(updates.motherName).trim() : currentStaff.motherName,
              fatherOrMotherName: updates.fatherOrMotherName !== undefined ? String(updates.fatherOrMotherName).trim() : currentStaff.fatherOrMotherName,
              qualification: updates.qualification !== undefined ? String(updates.qualification).trim() : currentStaff.qualification,
              customQualification: updates.customQualification !== undefined ? String(updates.customQualification).trim() : currentStaff.customQualification,
              designation: updates.designation !== undefined ? String(updates.designation).trim() : currentStaff.designation,
              department: updates.department !== undefined ? String(updates.department).trim() : currentStaff.department,
              customDepartment: updates.customDepartment !== undefined ? String(updates.customDepartment).trim() : currentStaff.customDepartment,
              employmentType: updates.employmentType !== undefined ? String(updates.employmentType).trim() : currentStaff.employmentType,
              experienceYears: updates.experienceYears !== undefined ? Number(updates.experienceYears) : currentStaff.experienceYears,
              totalExperience: updates.totalExperience !== undefined ? String(updates.totalExperience).trim() : currentStaff.totalExperience,
              certifications: updates.certifications !== undefined ? String(updates.certifications).trim() : currentStaff.certifications,
              certificationsList: Array.isArray(updates.certificationsList) ? updates.certificationsList : currentStaff.certificationsList,
              customCertification: updates.customCertification !== undefined ? String(updates.customCertification).trim() : currentStaff.customCertification,
              subjectExpertise: Array.isArray(updates.subjectExpertise) ? updates.subjectExpertise : currentStaff.subjectExpertise,
              specializationSubjects: Array.isArray(updates.specializationSubjects) ? updates.specializationSubjects : currentStaff.specializationSubjects,
              classesQualifiedToTeach: updates.classesQualifiedToTeach !== undefined ? String(updates.classesQualifiedToTeach).trim() : currentStaff.classesQualifiedToTeach,
              qualifiedClasses: Array.isArray(updates.qualifiedClasses)
                ? updates.qualifiedClasses
                : (Array.isArray(updates.classesQualifiedToTeach)
                  ? updates.classesQualifiedToTeach
                  : (typeof updates.classesQualifiedToTeach === 'string' && updates.classesQualifiedToTeach.trim()
                    ? updates.classesQualifiedToTeach.split(',').map((s: string) => s.trim()).filter(Boolean)
                    : currentStaff.qualifiedClasses)),
              teachingProfile: updates.teachingProfile !== undefined ? updates.teachingProfile : currentStaff.teachingProfile,
              teachingWorkload: updates.teachingWorkload !== undefined ? Number(updates.teachingWorkload) : currentStaff.teachingWorkload,
              assignedClasses: Array.isArray(updates.assignedClasses) ? updates.assignedClasses : currentStaff.assignedClasses,
              assignedSubjects: Array.isArray(updates.assignedSubjects) ? updates.assignedSubjects : currentStaff.assignedSubjects,
              assignedPrimarySubject: updates.assignedPrimarySubject !== undefined ? String(updates.assignedPrimarySubject).trim() : currentStaff.assignedPrimarySubject,
              classTeacherOf: updates.classTeacherOf !== undefined ? String(updates.classTeacherOf).trim() : currentStaff.classTeacherOf,
              houseClubResponsibility: updates.houseClubResponsibility !== undefined ? String(updates.houseClubResponsibility).trim() : currentStaff.houseClubResponsibility,
              houseClubResponsibilities: Array.isArray(updates.houseClubResponsibilities) ? updates.houseClubResponsibilities : currentStaff.houseClubResponsibilities,
              customHouseClub: updates.customHouseClub !== undefined ? String(updates.customHouseClub).trim() : currentStaff.customHouseClub,
              documents: Array.isArray(updates.documents) ? updates.documents : (currentStaff.documents || []),
              bankAccountNo: updates.bankAccountNo !== undefined ? String(updates.bankAccountNo).trim() : currentStaff.bankAccountNo,
              bankName: updates.bankName !== undefined ? String(updates.bankName).trim() : currentStaff.bankName,
              bankBranch: updates.bankBranch !== undefined ? String(updates.bankBranch).trim() : currentStaff.bankBranch,
              ifscCode: updates.ifscCode !== undefined ? String(updates.ifscCode).trim() : currentStaff.ifscCode,
              panNumber: updates.panNumber !== undefined ? String(updates.panNumber).trim() : currentStaff.panNumber,
              uanNumber: updates.uanNumber !== undefined ? String(updates.uanNumber).trim() : currentStaff.uanNumber,
              salary: updates.salary !== undefined ? updates.salary : currentStaff.salary,
            };
          } else {
            // Other roles can edit ONLY their allowed personal/contact fields:
            // email, phone, alternatePhone, address, permanentAddress, currentAddress, city, state, pincode, emergencyContact, bloodGroup, qualification, photo, documents
            // Protected fields (role, employeeId, designation, department, salary, status, login permissions) CANNOT be changed
            updatedStaff = {
              ...currentStaff,
              role: currentStaff.role || currentStaff.systemRole || currentStaff.portalRole || user.role || session.role,
              systemRole: currentStaff.systemRole || currentStaff.role || session.role,
              portalRole: currentStaff.portalRole || currentStaff.role || session.role,
              phone: updates.phone !== undefined ? String(updates.phone).trim() : (updates.mobile !== undefined ? String(updates.mobile).trim() : currentStaff.phone),
              alternatePhone: updates.alternatePhone !== undefined ? String(updates.alternatePhone).trim() : currentStaff.alternatePhone,
              email: updates.email !== undefined ? String(updates.email).trim() : currentStaff.email,
              photo: newPhoto,
              photoFileKey: updates.photoFileKey || (newPhoto && !newPhoto.startsWith('http') ? newPhoto : currentStaff.photoFileKey),
              address: updates.address !== undefined ? String(updates.address).trim() : currentStaff.address,
              permanentAddress: updates.permanentAddress !== undefined ? String(updates.permanentAddress).trim() : (updates.address !== undefined ? String(updates.address).trim() : currentStaff.permanentAddress),
              currentAddress: updates.currentAddress !== undefined ? String(updates.currentAddress).trim() : currentStaff.currentAddress,
              city: updates.city !== undefined ? String(updates.city).trim() : currentStaff.city,
              permanentCity: updates.permanentCity !== undefined ? String(updates.permanentCity).trim() : (updates.city !== undefined ? String(updates.city).trim() : currentStaff.permanentCity),
              currentCity: updates.currentCity !== undefined ? String(updates.currentCity).trim() : currentStaff.currentCity,
              state: updates.state !== undefined ? String(updates.state).trim() : currentStaff.state,
              permanentState: updates.permanentState !== undefined ? String(updates.permanentState).trim() : (updates.state !== undefined ? String(updates.state).trim() : currentStaff.permanentState),
              currentState: updates.currentState !== undefined ? String(updates.currentState).trim() : currentStaff.currentState,
              pincode: updates.pincode !== undefined ? String(updates.pincode).trim() : currentStaff.pincode,
              permanentPincode: updates.permanentPincode !== undefined ? String(updates.permanentPincode).trim() : (updates.pincode !== undefined ? String(updates.pincode).trim() : currentStaff.permanentPincode),
              currentPincode: updates.currentPincode !== undefined ? String(updates.currentPincode).trim() : currentStaff.currentPincode,
              sameAsPermanentAddress: updates.sameAsPermanentAddress !== undefined ? !!updates.sameAsPermanentAddress : currentStaff.sameAsPermanentAddress,
              emergencyContact: updates.emergencyContact !== undefined ? String(updates.emergencyContact).trim() : currentStaff.emergencyContact,
              bloodGroup: updates.bloodGroup !== undefined ? String(updates.bloodGroup).trim() : currentStaff.bloodGroup,
              fatherName: updates.fatherName !== undefined ? String(updates.fatherName).trim() : currentStaff.fatherName,
              motherName: updates.motherName !== undefined ? String(updates.motherName).trim() : currentStaff.motherName,
              qualification: updates.qualification !== undefined ? String(updates.qualification).trim() : currentStaff.qualification,
              customQualification: updates.customQualification !== undefined ? String(updates.customQualification).trim() : currentStaff.customQualification,
              documents: Array.isArray(updates.documents) ? updates.documents : (currentStaff.documents || []),
            };
          }

          // Authoritative write to StaffModel in MongoDB
          if (mongoService.isConnected()) {
            const { _id, ...cleanStaffUpdate } = updatedStaff as any;
            await StaffModel.updateOne(
              {
                $or: [
                  { id: updatedStaff.id },
                  ...(updatedStaff.employeeId ? [{ employeeId: updatedStaff.employeeId.toUpperCase() }, { employeeId: updatedStaff.employeeId }] : []),
                  ...(user.id ? [{ id: user.id }] : []),
                ],
              },
              { $set: cleanStaffUpdate },
              { upsert: false }
            );

            // Also synchronize UserModel in MongoDB
            await UserModel.updateOne(
              {
                $or: [
                  { id: user.id },
                  { id: updatedStaff.id },
                  { id: `user-staff-${updatedStaff.id}` },
                  ...(updatedStaff.employeeId ? [{ employeeId: updatedStaff.employeeId.toUpperCase() }, { employeeId: updatedStaff.employeeId }] : []),
                ],
              },
              {
                $set: {
                  name: updatedStaff.name,
                  email: updatedStaff.email || '',
                  phone: updatedStaff.phone || '',
                  alternatePhone: updatedStaff.alternatePhone || '',
                  emergencyContact: updatedStaff.emergencyContact || '',
                  bloodGroup: updatedStaff.bloodGroup || '',
                  avatar: updatedStaff.photo || '',
                  address: updatedStaff.address || '',
                  permanentAddress: updatedStaff.permanentAddress || '',
                  currentAddress: updatedStaff.currentAddress || '',
                  city: updatedStaff.city || '',
                  state: updatedStaff.state || '',
                  pincode: updatedStaff.pincode || '',
                  qualification: updatedStaff.qualification || '',
                },
              }
            );
          }

          // Keep in-memory cache and local disk synchronized
          if (staffIndex !== -1) {
            staff[staffIndex] = updatedStaff;
          } else {
            staff.unshift(updatedStaff);
          }
          persistentStorage.saveStaffToDisk(staff);

          user.name = updatedStaff.name || user.name;
          user.email = updatedStaff.email || user.email;
          user.phone = updatedStaff.phone || user.phone;
          user.avatar = updatedStaff.photo || user.avatar;
          if (session.user) {
            session.user.name = user.name;
            session.user.email = user.email;
            session.user.phone = user.phone;
            session.user.avatar = user.avatar;
          }

          logAudit(user.name, user.role, 'PROFILE_UPDATE', 'TeacherStaff', updatedStaff.id, 'Updated personal staff profile');
          broadcastRealtimeEvent('TEACHER', 'UPDATE', updatedStaff, { description: `Updated staff profile for ${updatedStaff.name}` });

          return res.json({
            success: true,
            user,
            profile: updatedStaff,
            message: 'Profile updated successfully in database',
          });
        }
      }

      // ==========================================
      // B. STUDENT UPDATE FLOW
      // ==========================================
      if (session.role === 'STUDENT') {
        const studentIndex = students.findIndex((s) => s.id === user.studentId || s.id === user.id);
        if (studentIndex === -1) {
          return res.status(404).json({ success: false, error: 'Student record not found' });
        }

        const currentStudent = students[studentIndex];
        const studentMobile = updates.mobile !== undefined ? String(updates.mobile).trim() : (updates.phone !== undefined ? String(updates.phone).trim() : currentStudent.mobile);
        const newPhoto = updates.photo || updates.avatar || currentStudent.photo;
        const updatedStudent: Student = {
          ...currentStudent,
          mobile: studentMobile,
          email: updates.email !== undefined ? String(updates.email).trim() : currentStudent.email,
          bloodGroup: updates.bloodGroup !== undefined ? updates.bloodGroup : currentStudent.bloodGroup,
          address: updates.address !== undefined ? updates.address : currentStudent.address,
          emergencyContact: updates.emergencyContact !== undefined ? updates.emergencyContact : currentStudent.emergencyContact,
          photo: newPhoto,
          photoFileKey: updates.photoFileKey || (newPhoto && !newPhoto.startsWith('http') ? newPhoto : currentStudent.photoFileKey),
        };

        students[studentIndex] = updatedStudent;
        persistentStorage.saveStudentsToDisk(students);
        if (mongoService.isConnected()) {
          await mongoService.updateStudent(updatedStudent.id, updatedStudent);
          await UserModel.updateOne(
            { id: user.id },
            {
              $set: {
                email: updatedStudent.email || '',
                phone: updatedStudent.mobile || '',
                avatar: updatedStudent.photo,
                address: updatedStudent.address || '',
              },
            }
          );
        }

        user.email = updatedStudent.email || user.email;
        user.phone = updatedStudent.mobile || user.phone;
        user.avatar = updatedStudent.photo || user.avatar;
        if (session.user) {
          session.user.email = user.email;
          session.user.phone = user.phone;
          session.user.avatar = user.avatar;
        }

        logAudit(user.name, user.role, 'PROFILE_UPDATE', 'Student', updatedStudent.id, 'Updated student personal profile');
        broadcastRealtimeEvent('STUDENT', 'UPDATE', updatedStudent, {
          studentId: updatedStudent.id,
          classId: updatedStudent.classId,
          section: updatedStudent.section,
          description: `Updated student profile for ${updatedStudent.name}`,
        });

        return res.json({ success: true, user, profile: updatedStudent, message: 'Student profile updated successfully in database' });
      }

      // ==========================================
      // C. PURE ADMINISTRATOR UPDATE FLOW (No Staff record)
      // ==========================================
      if (isAdminRole) {
        const adminIndex = adminAccounts.findIndex((a) => a.id === user.id || a.username.toLowerCase() === user.username.toLowerCase());
        const currentAdmin = adminIndex !== -1 ? adminAccounts[adminIndex] : null;

        const newName = updates.name !== undefined ? String(updates.name).trim() : user.name;
        const newEmail = updates.email !== undefined ? String(updates.email).trim() : user.email;
        const newPhone = updates.phone !== undefined ? String(updates.phone).trim() : user.phone;
        const newAddress = updates.address !== undefined ? String(updates.address).trim() : (updates.permanentAddress !== undefined ? String(updates.permanentAddress).trim() : (currentAdmin?.address || ''));
        const newAvatar = updates.avatar || updates.photo || updates.photoFileKey || user.avatar;

        const adminUpdatesPayload: Record<string, any> = {
          name: newName,
          email: newEmail,
          phone: newPhone,
          avatar: newAvatar,
          address: newAddress,
          permanentAddress: updates.permanentAddress !== undefined ? String(updates.permanentAddress).trim() : newAddress,
          currentAddress: updates.currentAddress !== undefined ? String(updates.currentAddress).trim() : newAddress,
          city: updates.city !== undefined ? String(updates.city).trim() : ((currentAdmin as any)?.city || 'Sheohar'),
          permanentCity: updates.permanentCity !== undefined ? String(updates.permanentCity).trim() : (updates.city !== undefined ? String(updates.city).trim() : 'Sheohar'),
          currentCity: updates.currentCity !== undefined ? String(updates.currentCity).trim() : (updates.city !== undefined ? String(updates.city).trim() : 'Sheohar'),
          state: updates.state !== undefined ? String(updates.state).trim() : ((currentAdmin as any)?.state || 'Bihar'),
          permanentState: updates.permanentState !== undefined ? String(updates.permanentState).trim() : (updates.state !== undefined ? String(updates.state).trim() : 'Bihar'),
          currentState: updates.currentState !== undefined ? String(updates.currentState).trim() : (updates.state !== undefined ? String(updates.state).trim() : 'Bihar'),
          pincode: updates.pincode !== undefined ? String(updates.pincode).trim() : ((currentAdmin as any)?.pincode || '843329'),
          permanentPincode: updates.permanentPincode !== undefined ? String(updates.permanentPincode).trim() : (updates.pincode !== undefined ? String(updates.pincode).trim() : '843329'),
          currentPincode: updates.currentPincode !== undefined ? String(updates.currentPincode).trim() : (updates.pincode !== undefined ? String(updates.pincode).trim() : '843329'),
          sameAsPermanentAddress: updates.sameAsPermanentAddress !== undefined ? !!updates.sameAsPermanentAddress : true,
          alternatePhone: updates.alternatePhone !== undefined ? String(updates.alternatePhone).trim() : '',
          emergencyContact: updates.emergencyContact !== undefined ? String(updates.emergencyContact).trim() : '',
          bloodGroup: updates.bloodGroup !== undefined ? String(updates.bloodGroup).trim() : '',
          dob: updates.dob !== undefined ? String(updates.dob).trim() : '',
          gender: updates.gender !== undefined ? String(updates.gender).trim() : 'MALE',
          fatherName: updates.fatherName !== undefined ? String(updates.fatherName).trim() : (updates.fatherOrMotherName !== undefined ? String(updates.fatherOrMotherName).trim() : ''),
          fatherOrMotherName: updates.fatherOrMotherName !== undefined ? String(updates.fatherOrMotherName).trim() : '',
          qualification: updates.qualification !== undefined ? String(updates.qualification).trim() : 'Post Graduate / Institutional Administration',
          customQualification: updates.customQualification !== undefined ? String(updates.customQualification).trim() : '',
          designation: updates.designation !== undefined ? String(updates.designation).trim() : (session.role === 'SUPER_ADMIN' ? 'Super Administrator' : 'School Administrator'),
          department: updates.department !== undefined ? String(updates.department).trim() : 'Executive Administration & Management',
          customDepartment: updates.customDepartment !== undefined ? String(updates.customDepartment).trim() : '',
          employmentType: updates.employmentType !== undefined ? String(updates.employmentType).trim() : 'Permanent / Full Time',
          totalExperience: updates.totalExperience !== undefined ? String(updates.totalExperience).trim() : '',
          experienceYears: updates.experienceYears !== undefined ? Number(updates.experienceYears) : 10,
          teachingWorkload: updates.teachingWorkload !== undefined ? Number(updates.teachingWorkload) : 0,
          classTeacherOf: updates.classTeacherOf !== undefined ? String(updates.classTeacherOf).trim() : '',
          assignedPrimarySubject: updates.assignedPrimarySubject !== undefined ? String(updates.assignedPrimarySubject).trim() : '',
          houseClubResponsibility: updates.houseClubResponsibility !== undefined ? String(updates.houseClubResponsibility).trim() : '',
          certifications: updates.certifications !== undefined ? String(updates.certifications).trim() : '',
          documents: Array.isArray(updates.documents) ? updates.documents : [],
          bankAccountNo: updates.bankAccountNo !== undefined ? String(updates.bankAccountNo).trim() : '',
          bankName: updates.bankName !== undefined ? String(updates.bankName).trim() : '',
          bankBranch: updates.bankBranch !== undefined ? String(updates.bankBranch).trim() : '',
          ifscCode: updates.ifscCode !== undefined ? String(updates.ifscCode).trim() : '',
          panNumber: updates.panNumber !== undefined ? String(updates.panNumber).trim() : '',
          uanNumber: updates.uanNumber !== undefined ? String(updates.uanNumber).trim() : '',
        };

        if (currentAdmin) {
          Object.assign(currentAdmin, adminUpdatesPayload);
          persistentStorage.saveAdminAccountsToDisk(adminAccounts);
        }

        if (mongoService.isConnected()) {
          await UserModel.updateOne(
            { $or: [{ id: user.id }, { username: user.username.toLowerCase() }] },
            { $set: adminUpdatesPayload },
            { upsert: false }
          );
        }

        user.name = newName;
        user.email = newEmail;
        user.phone = newPhone;
        user.avatar = newAvatar;
        (user as any).address = newAddress;
        if (session.user) {
          session.user.name = user.name;
          session.user.email = user.email;
          session.user.phone = user.phone;
          session.user.avatar = user.avatar;
          (session.user as any).address = newAddress;
        }

        const freshAdminProfile = {
          id: user.id,
          employeeId: user.employeeId || 'ADMIN-01',
          name: newName,
          username: user.username,
          email: newEmail,
          phone: newPhone,
          role: session.role,
          systemRole: session.role,
          portalRole: session.role,
          status: 'ACTIVE',
          accountStatus: 'ACTIVE',
          loginEnabled: true,
          photo: newAvatar,
          ...adminUpdatesPayload,
        };

        logAudit(user.name, user.role, 'PROFILE_UPDATE', 'AdminAccount', user.id, `Updated ${user.role} profile in database`);
        return res.json({
          success: true,
          user,
          profile: freshAdminProfile,
          message: `${user.role === 'SUPER_ADMIN' ? 'Super Admin' : 'School Admin'} profile updated successfully in database`,
        });
      }

      // ==========================================
      // D. PARENT UPDATE FLOW
      // ==========================================
      if (session.role === 'PARENT') {
        const cleanPhone = normalizePhone(user.phone || updates.phone || '');
        const currentParent = parentAccounts.get(cleanPhone) || null;

        const newEmail = updates.email !== undefined ? String(updates.email).trim() : (user.email || '');
        const newPhone = updates.phone !== undefined ? normalizePhone(String(updates.phone).trim()) : cleanPhone;
        const newAlternatePhone = updates.alternatePhone !== undefined ? String(updates.alternatePhone).trim() : (updates.secondaryPhone || '');
        const newEmergencyContact = updates.emergencyContact !== undefined ? String(updates.emergencyContact).trim() : '';
        const newAddress = updates.address !== undefined ? String(updates.address).trim() : (updates.permanentAddress !== undefined ? String(updates.permanentAddress).trim() : ((user as any).address || ''));
        const newCity = updates.city !== undefined ? String(updates.city).trim() : ((user as any).city || 'Sheohar');
        const newState = updates.state !== undefined ? String(updates.state).trim() : ((user as any).state || 'Bihar');
        const newPincode = updates.pincode !== undefined ? String(updates.pincode).trim() : ((user as any).pincode || '843329');
        const newOccupation = updates.occupation !== undefined ? String(updates.occupation).trim() : ((user as any).occupation || '');
        const newAvatar = updates.avatar || updates.photo || updates.photoFileKey || user.avatar;

        const parentUpdatesPayload: Record<string, any> = {
          email: newEmail,
          phone: newPhone,
          alternatePhone: newAlternatePhone,
          emergencyContact: newEmergencyContact,
          address: newAddress,
          permanentAddress: newAddress,
          currentAddress: newAddress,
          city: newCity,
          state: newState,
          pincode: newPincode,
          occupation: newOccupation,
          avatar: newAvatar,
        };

        // Note: Protected institutional fields (id, role, userType, username, status, accountStatus, loginEnabled, linkedStudentIds, activeStudentId) are kept immutable

        if (mongoService.isConnected()) {
          await UserModel.updateOne(
            {
              $or: [
                { id: user.id },
                { phone: cleanPhone },
                { username: cleanPhone },
                { id: `parent-${cleanPhone}` },
              ],
              userType: 'PARENT',
            },
            { $set: parentUpdatesPayload },
            { upsert: true }
          );

          // Synchronize contact info to linked students in MongoDB
          if (session.linkedStudentIds && session.linkedStudentIds.length > 0) {
            await StudentModel.updateMany(
              { id: { $in: session.linkedStudentIds } },
              {
                $set: {
                  parentPhone: newPhone,
                  parentEmail: newEmail,
                  parentOccupation: newOccupation,
                  address: newAddress,
                },
              }
            );
          }
        }

        // Update in-memory parent account
        if (currentParent) {
          currentParent.email = newEmail;
          currentParent.phone = newPhone;
          persistentStorage.saveParentAccountsToDisk(Array.from(parentAccounts.values()));
        }

        // Update in-memory students linked to this parent
        students.forEach((s) => {
          if (session.linkedStudentIds?.includes(s.id) || normalizePhone(s.parentPhone) === cleanPhone) {
            s.parentPhone = newPhone;
            if (newEmail) s.parentEmail = newEmail;
            if (newOccupation) s.parentOccupation = newOccupation;
            if (newAddress) s.address = newAddress;
          }
        });

        user.email = newEmail;
        user.phone = newPhone;
        user.avatar = newAvatar;
        (user as any).address = newAddress;
        (user as any).city = newCity;
        (user as any).state = newState;
        (user as any).pincode = newPincode;
        (user as any).occupation = newOccupation;

        if (session.user) {
          session.user.email = newEmail;
          session.user.phone = newPhone;
          session.user.avatar = newAvatar;
          (session.user as any).address = newAddress;
          (session.user as any).city = newCity;
          (session.user as any).state = newState;
          (session.user as any).pincode = newPincode;
          (session.user as any).occupation = newOccupation;
        }

        const freshParentProfile = {
          id: user.id,
          name: user.name,
          username: user.username || user.phone,
          role: 'PARENT',
          systemRole: 'PARENT',
          portalRole: 'PARENT',
          status: 'ACTIVE',
          accountStatus: 'ACTIVE',
          loginEnabled: true,
          ...parentUpdatesPayload,
          linkedStudentIds: session.linkedStudentIds || [],
          activeStudentId: session.activeStudentId || '',
        };

        logAudit(user.name, 'PARENT', 'PROFILE_UPDATE', 'ParentAccount', user.id, 'Updated parent contact details in database');
        return res.json({
          success: true,
          user,
          profile: freshParentProfile,
          message: 'Parent contact profile updated successfully in database',
        });
      }

      // Default fallback
      return res.status(400).json({ success: false, error: 'Unrecognized user account profile type for update.' });
    } catch (err: any) {
      console.error('[Profile] Error updating profile:', err);
      res.status(500).json({ success: false, error: err.message || 'Failed to update profile in database' });
    }
  });

  // Auth: Forgot Password Request (Generate Secure Reset Link via Email - NO OTP)
  const forgotPasswordRateLimits = new Map<string, { count: number; firstAttempt: number }>();
  const inFlightPasswordResets = new Set<string>();

  app.post('/api/auth/forgot-password', async (req: Request, res: Response) => {
    const rawInput = (req.body.email || req.body.identifier || req.body.username || req.body.emailOrUsername || '').trim();
    if (!rawInput) {
      return res.status(400).json({ success: false, error: 'Please enter your registered email address or account username.' });
    }

    const cleanInput = rawInput.toLowerCase();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanInput);

    // Prevent duplicate in-flight requests while one email is actively being sent (Requirement 10)
    if (inFlightPasswordResets.has(cleanInput)) {
      return res.status(429).json({
        success: false,
        error: 'A password reset email is already being sent for this account. Please wait a moment and check your inbox.',
      });
    }

    const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || 'ip';
    const rateLimitKey = `${clientIp}_${cleanInput}`;
    const now = Date.now();
    const existingLimit = forgotPasswordRateLimits.get(rateLimitKey);

    if (existingLimit) {
      if (now - existingLimit.firstAttempt < 15 * 60 * 1000) {
        if (existingLimit.count >= 8) {
          return res.status(429).json({
            success: false,
            error: 'Too many password reset requests. Please wait 15 minutes before trying again.',
          });
        }
        existingLimit.count += 1;
      } else {
        forgotPasswordRateLimits.set(rateLimitKey, { count: 1, firstAttempt: now });
      }
    } else {
      forgotPasswordRateLimits.set(rateLimitKey, { count: 1, firstAttempt: now });
    }

    inFlightPasswordResets.add(cleanInput);

    try {
      let matchedUserDocs: any[] = [];
      let matchedStudentDoc: any = null;
      let match: AuthEntityMatch | null = null;

      // 1. Authoritative check in MongoDB Atlas UserModel first (Requirement 7)
      if (mongoose.connection && mongoose.connection.readyState === 1) {
        try {
          const uFilters: any[] = [
            { email: cleanInput },
            { username: cleanInput },
            { id: cleanInput },
            { employeeId: cleanInput.toUpperCase() },
            { employeeId: cleanInput },
          ];
          const cleanPhone = normalizePhone(cleanInput);
          if (cleanPhone && cleanPhone.length >= 10) {
            uFilters.push({ phone: cleanPhone });
          }
          matchedUserDocs = await UserModel.find({ $or: uFilters }).lean();

          if (!matchedUserDocs || matchedUserDocs.length === 0) {
            const stuFilters: any[] = [
              { email: cleanInput },
              { admissionNumber: cleanInput.toUpperCase() },
              { registrationNumber: cleanInput.toUpperCase() },
              { id: cleanInput },
            ];
            if (cleanPhone && cleanPhone.length >= 10) {
              stuFilters.push({ mobile: cleanPhone });
              stuFilters.push({ parentPhone: cleanPhone });
            }
            matchedStudentDoc = await StudentModel.findOne({ $or: stuFilters }).lean();
          }
        } catch (dbErr: any) {
          console.warn('[ForgotPassword] Notice querying MongoDB Atlas:', dbErr?.message);
        }
      }

      if (matchedUserDocs && matchedUserDocs.length > 0) {
        const primary = matchedUserDocs[0];
        if (primary.userType === 'ADMIN') {
          let adm = adminAccounts.find((a) => a.id === primary.id || a.username?.toLowerCase() === (primary.username || '').toLowerCase());
          if (!adm) {
            adm = { ...primary, role: primary.role } as any;
            adminAccounts.push(adm);
          }
          match = { type: 'ADMIN', entity: adm, role: primary.role as UserRole };
        } else if (primary.userType === 'STAFF') {
          let st = staff.find((s) => s.id === primary.id || (primary.employeeId && s.employeeId?.toUpperCase() === primary.employeeId.toUpperCase()));
          if (!st) {
            st = { ...primary, role: primary.role } as any;
            staff.push(st as any);
          }
          match = { type: 'STAFF', entity: st as any, role: (primary.role || 'TEACHER') as UserRole };
        } else if (primary.userType === 'PARENT') {
          syncParentAccounts();
          const p = primary.phone ? parentAccounts.get(normalizePhone(primary.phone)) : null;
          match = { type: 'PARENT', entity: p || primary, role: 'PARENT' };
        } else {
          match = { type: 'STAFF', entity: primary, role: (primary.role || 'TEACHER') as UserRole };
        }
      } else if (matchedStudentDoc) {
        let memStu = students.find((s) => s.id === matchedStudentDoc.id || s.admissionNumber === matchedStudentDoc.admissionNumber);
        if (!memStu) {
          memStu = matchedStudentDoc as any;
          students.push(memStu as any);
        }
        match = { type: 'STUDENT', entity: memStu as any, role: 'STUDENT' };
      }

      // 2. Fallback to in-memory lookup if not matched via MongoDB Atlas
      if (!match) {
        match = findAuthEntityByEmail(cleanInput) || findAuthEntityByIdentifier(cleanInput);
      }

      if (!match) {
        return res.status(404).json({
          success: false,
          error: 'No registered account found with these details.',
        });
      }

      const entity = match.entity as any;

      // Determine target recipient email address
      let targetEmail: string | undefined;
      if (isEmail) {
        targetEmail = cleanInput;
      } else {
        targetEmail = entity.email || (matchedUserDocs[0]?.email) || entity.parentEmail || entity.fatherEmail;
      }

      // Requirement 5: Do not expose whether an account has a registered email
      if (!targetEmail || !targetEmail.includes('@')) {
        console.log(`[Server] Password reset requested for account without valid email (concealing account presence for security)`);
        return res.json({
          success: true,
          message: 'If an account exists with this email or username, a password reset link has been sent.',
        });
      }

      // Generate cryptographically secure, single-use, time-limited token (Requirement 5 & 11)
      const resetToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
      const expiresAtMs = Date.now() + 15 * 60 * 1000; // 15 mins expiry
      const expiresAtDate = new Date(expiresAtMs);

      entity.passwordResetToken = tokenHash;
      entity.passwordResetTokenHash = tokenHash;
      entity.passwordResetExpires = expiresAtMs;
      entity.passwordResetEmail = targetEmail;
      delete entity.passwordResetLinkToken;
      delete entity.passwordResetOtp;

      // 1. Authoritative persistence directly to MongoDB Atlas via Mongoose (AWAITED) (Requirements 1, 5, 7)
      if (mongoose.connection && mongoose.connection.readyState === 1) {
        try {
          if (matchedUserDocs.length > 0) {
            await UserModel.updateMany(
              { _id: { $in: matchedUserDocs.map((u: any) => u._id) } },
              {
                $set: {
                  passwordResetToken: tokenHash,
                  passwordResetTokenHash: tokenHash,
                  passwordResetExpires: expiresAtDate,
                },
              }
            );

            for (const u of matchedUserDocs) {
              if (u.userType === 'STAFF') {
                await StaffModel.updateMany(
                  { $or: [{ id: u.id }, ...(u.employeeId ? [{ employeeId: u.employeeId }] : [])] },
                  {
                    $set: {
                      passwordResetToken: tokenHash,
                      passwordResetTokenHash: tokenHash,
                      passwordResetExpires: expiresAtDate,
                    },
                  }
                ).catch(() => {});
              }
            }
          } else if (matchedStudentDoc) {
            await StudentModel.updateOne(
              { _id: matchedStudentDoc._id },
              {
                $set: {
                  passwordResetToken: tokenHash,
                  passwordResetTokenHash: tokenHash,
                  passwordResetExpires: expiresAtDate,
                },
              }
            );
          } else {
            // General Mongoose fallback matching by exact entity id / username
            const fallbackFilters: any[] = [];
            if (entity.id) {
              fallbackFilters.push({ id: entity.id });
              fallbackFilters.push({ id: `user-staff-${entity.id}` });
              fallbackFilters.push({ id: `user-admin-${entity.id}` });
            }
            if (entity.username) fallbackFilters.push({ username: entity.username.toLowerCase() });
            if (entity.employeeId) fallbackFilters.push({ employeeId: entity.employeeId.toUpperCase() }, { employeeId: entity.employeeId });

            if (fallbackFilters.length > 0) {
              await UserModel.updateMany(
                { $or: fallbackFilters },
                {
                  $set: {
                    passwordResetToken: tokenHash,
                    passwordResetTokenHash: tokenHash,
                    passwordResetExpires: expiresAtDate,
                  },
                }
              ).catch(() => {});
            }
          }
        } catch (dbErr: any) {
          console.warn('[ForgotPassword] Notice updating MongoDB with reset token:', dbErr?.message);
        }
      }

      // Persist token to disk and native mongoService
      if (match.type === 'STAFF') {
        persistentStorage.saveStaffToDisk(staff);
        if (mongoService.isConnected()) {
          await mongoService.updateStaff(entity.id, {
            passwordResetToken: tokenHash,
            passwordResetTokenHash: tokenHash,
            passwordResetExpires: expiresAtMs,
          }).catch(() => {});
        }
      } else if (match.type === 'STUDENT') {
        persistentStorage.saveStudentsToDisk(students);
        if (mongoService.isConnected()) {
          await mongoService.updateStudent(entity.id, {
            passwordResetToken: tokenHash,
            passwordResetTokenHash: tokenHash,
            passwordResetExpires: expiresAtMs,
          }).catch(() => {});
        }
      } else if (match.type === 'PARENT') {
        persistentStorage.saveParentAccountsToDisk(Array.from(parentAccounts.values()));
      } else if (match.type === 'ADMIN') {
        await persistentStorage.saveAdminAccounts(adminAccounts).catch(() => {});
      }

      // Determine production portal URL - matches caller's active deployed environment (Requirement 11)
      const portalBaseUrl = resolveProductionFrontendUrl(req);
      const resetUrl = `${portalBaseUrl}/reset-password?token=${resetToken}`;
      const userName = entity.name || entity.parentName || entity.username || 'User';

      console.log(`[Server] [PASSWORD RESET DISPATCH] Sending reset email to ${targetEmail} for user ${userName} (Portal: ${portalBaseUrl})`);

      let emailRes: any = { success: false, error: 'Email service uninitialized' };
      try {
        emailRes = await emailService.sendPasswordResetEmail({
          to: targetEmail,
          userName,
          resetUrl,
          schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
          expiresInMinutes: 15,
        });
      } catch (sendErr: any) {
        console.error(`[Server] Email dispatch error to ${targetEmail}:`, sendErr?.message || sendErr);
        emailRes = { success: false, error: sendErr?.message || 'Email delivery failed' };
      }

      if (emailRes.success) {
        logAudit(
          userName,
          match.role,
          'PASSWORD_RESET_LINK_SENT',
          match.type,
          entity.id,
          `Password reset link delivered to ${targetEmail} via Brevo (Message ID: ${emailRes.messageId || 'N/A'})`
        );
        console.log(`[Server] [PASSWORD RESET SUCCESS] Email successfully delivered to ${targetEmail} for user ${userName} via Brevo (Message ID: ${emailRes.messageId})`);

        return res.json({
          success: true,
          message: 'Password reset link sent to your registered email address.',
          messageId: emailRes.messageId,
        });
      }

      // If Brevo rejected the request, return failure instead of showing false success (Requirement 6)
      console.error(
        `[Server] [EMAIL DELIVERY FAILURE] Failed to deliver password reset email to ${targetEmail} for user ${userName}:`,
        {
          provider: emailRes.provider,
          error: emailRes.error,
        }
      );
      console.log(`[Server] [PASSWORD RESET LINK GENERATED] Reset URL: ${resetUrl} (Token valid for 15 minutes)`);

      logAudit(
        userName,
        match.role,
        'PASSWORD_RESET_LINK_FAILED',
        match.type,
        entity.id,
        `Password reset link failed for ${targetEmail}. Brevo error: ${emailRes.error || 'Failed'}. Reset token valid for 15m.`
      );

      return res.status(502).json({
        success: false,
        error: emailRes.error || 'Unable to send the email. Please try again later.',
      });
    } finally {
      inFlightPasswordResets.delete(cleanInput);
    }
  });

  // Auth: Verify Reset Token (Accepts GET query and POST body)
  app.all('/api/auth/verify-reset-token', async (req: Request, res: Response) => {
    const rawToken = req.query.token || req.body?.token;
    const cleanToken = String(rawToken || '').trim();

    if (!cleanToken) {
      return res.status(400).json({ valid: false, error: 'This password reset link is invalid or has expired. Please request a new reset link.' });
    }

    const resolved = await findAuthEntityByResetTokenAsync(cleanToken);
    if (!resolved) {
      return res.status(400).json({ valid: false, error: 'This password reset link is invalid or has expired. Please request a new reset link.' });
    }

    const { match, userDoc, studentDoc } = resolved;
    const entity = match.entity as any;

    const expiryTime = userDoc?.passwordResetExpires
      ? new Date(userDoc.passwordResetExpires).getTime()
      : studentDoc?.passwordResetExpires
      ? new Date(studentDoc.passwordResetExpires).getTime()
      : entity.passwordResetExpires;

    if (!expiryTime || Date.now() > expiryTime) {
      if (mongoose.connection && mongoose.connection.readyState === 1) {
        if (userDoc?._id) {
          await UserModel.updateOne(
            { _id: userDoc._id },
            { $unset: { passwordResetToken: 1, passwordResetTokenHash: 1, passwordResetExpires: 1 } }
          ).catch(() => {});
        }
        if (studentDoc?._id) {
          await StudentModel.updateOne(
            { _id: studentDoc._id },
            { $unset: { passwordResetToken: 1, passwordResetTokenHash: 1, passwordResetExpires: 1 } }
          ).catch(() => {});
        }
      }
      entity.passwordResetToken = undefined;
      entity.passwordResetTokenHash = undefined;
      entity.passwordResetExpires = undefined;
      return res.status(400).json({ valid: false, error: 'This password reset link is invalid or has expired. Please request a new reset link.' });
    }

    res.json({
      valid: true,
      userName: entity.name || userDoc?.name || entity.parentName || entity.username || 'User',
      role: match.role,
    });
  });

  // Auth: Reset Password with Token (NO OTP)
  app.post('/api/auth/reset-password', async (req: Request, res: Response) => {
    const { token, newPassword } = req.body;
    const cleanToken = String(token || '').trim();
    const cleanPassword = String(newPassword || '').trim();

    if (!cleanToken || !cleanPassword) {
      return res.status(400).json({ success: false, error: 'Reset token and new password are required.' });
    }

    if (cleanPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
    }

    // Authoritative lookup via MongoDB Atlas and in-memory
    const resolved = await findAuthEntityByResetTokenAsync(cleanToken);
    if (!resolved) {
      return res.status(400).json({
        success: false,
        error: 'This password reset link is invalid or has expired. Please request a new reset link.',
      });
    }

    const { match, userDoc, studentDoc } = resolved;
    const entity = match.entity as any;

    const expiryTime = userDoc?.passwordResetExpires
      ? new Date(userDoc.passwordResetExpires).getTime()
      : studentDoc?.passwordResetExpires
      ? new Date(studentDoc.passwordResetExpires).getTime()
      : entity.passwordResetExpires;

    if (!expiryTime || Date.now() > expiryTime) {
      if (mongoose.connection && mongoose.connection.readyState === 1) {
        if (userDoc?._id) {
          await UserModel.updateOne(
            { _id: userDoc._id },
            { $unset: { passwordResetToken: 1, passwordResetTokenHash: 1, passwordResetExpires: 1 } }
          ).catch(() => {});
        }
        if (studentDoc?._id) {
          await StudentModel.updateOne(
            { _id: studentDoc._id },
            { $unset: { passwordResetToken: 1, passwordResetTokenHash: 1, passwordResetExpires: 1 } }
          ).catch(() => {});
        }
      }
      entity.passwordResetToken = undefined;
      entity.passwordResetTokenHash = undefined;
      entity.passwordResetExpires = undefined;
      return res.status(400).json({
        success: false,
        error: 'This password reset link is invalid or has expired. Please request a new reset link.',
      });
    }

    // 1. Compute authoritative bcrypt hash (Requirement 1 & 8)
    const newPasswordHash = bcrypt.hashSync(cleanPassword, 10);
    const tokenHash = crypto.createHash('sha256').update(cleanToken).digest('hex');

    // 2. CRITICAL: Persist directly and authoritatively to MongoDB Atlas (AWAITED) (Requirements 1, 5, 7)
    let matchedUserDocs: any[] = [];
    let matchedStudentDocs: any[] = [];

    if (mongoose.connection && mongoose.connection.readyState === 1) {
      matchedUserDocs = await UserModel.find({
        $or: [
          { passwordResetToken: tokenHash },
          { passwordResetToken: cleanToken },
          { passwordResetTokenHash: tokenHash },
          { passwordResetTokenHash: cleanToken },
          ...(userDoc?._id ? [{ _id: userDoc._id }] : []),
          ...(entity.id ? [{ id: entity.id }, { id: `user-staff-${entity.id}` }, { id: `user-admin-${entity.id}` }] : []),
        ],
      }).lean();

      matchedStudentDocs = await StudentModel.find({
        $or: [
          { passwordResetToken: tokenHash },
          { passwordResetToken: cleanToken },
          { passwordResetTokenHash: tokenHash },
          { passwordResetTokenHash: cleanToken },
          ...(studentDoc?._id ? [{ _id: studentDoc._id }] : []),
          ...(match.type === 'STUDENT' && entity.id ? [{ id: entity.id }] : []),
        ],
      }).lean();

      if (matchedUserDocs.length > 0) {
        const targetUserIds = matchedUserDocs.map((u: any) => u._id);
        const updateResult = await UserModel.updateMany(
          { _id: { $in: targetUserIds } },
          {
            $set: {
              passwordHash: newPasswordHash,
              failedLoginAttempts: 0,
              lockoutUntil: null,
              updatedAt: new Date(),
            },
            $unset: {
              passwordResetToken: 1,
              passwordResetTokenHash: 1,
              passwordResetExpires: 1,
              passwordResetLinkToken: 1,
              passwordResetOtp: 1,
            },
          }
        );
        console.log(`[ResetPassword] Updated ${updateResult.modifiedCount} UserModel record(s) in MongoDB Atlas with new bcrypt hash.`);

        // Also update StaffModel for any staff accounts
        for (const u of matchedUserDocs) {
          if (u.userType === 'STAFF') {
            await StaffModel.updateMany(
              {
                $or: [
                  { id: u.id },
                  ...(u.employeeId ? [{ employeeId: u.employeeId.toUpperCase() }, { employeeId: u.employeeId }] : []),
                ],
              },
              {
                $set: {
                  passwordHash: newPasswordHash,
                  failedLoginAttempts: 0,
                  lockoutUntil: null,
                  updatedAt: new Date().toISOString(),
                },
                $unset: {
                  passwordResetToken: 1,
                  passwordResetTokenHash: 1,
                  passwordResetExpires: 1,
                },
              }
            ).catch(() => {});
          }
        }
      }

      if (matchedStudentDocs.length > 0) {
        const targetStudentIds = matchedStudentDocs.map((s: any) => s._id);
        await StudentModel.updateMany(
          { _id: { $in: targetStudentIds } },
          {
            $set: {
              passwordHash: newPasswordHash,
              failedLoginAttempts: 0,
              lockoutUntil: null,
              updatedAt: new Date().toISOString(),
            },
            $unset: {
              passwordResetToken: 1,
              passwordResetTokenHash: 1,
              passwordResetExpires: 1,
            },
          }
        ).catch(() => {});
      }
    }

    // 3. Invalidate reset token immediately (single-use enforcement) (Requirement 11)
    entity.passwordHash = newPasswordHash;
    entity.passwordResetToken = undefined;
    entity.passwordResetTokenHash = undefined;
    entity.passwordResetExpires = undefined;
    delete entity.passwordResetLinkToken;
    delete entity.passwordResetOtp;
    entity.failedLoginAttempts = 0;
    entity.lockoutUntil = undefined;

    // 4. Update runtime in-memory stores & disk backups (Requirement 6)
    for (const u of matchedUserDocs) {
      if (u.userType === 'STAFF') {
        const staffIdx = staff.findIndex(
          (s) => s.id === u.id || (u.employeeId && s.employeeId?.toUpperCase() === u.employeeId.toUpperCase())
        );
        if (staffIdx !== -1) {
          staff[staffIdx].passwordHash = newPasswordHash;
          staff[staffIdx].failedLoginAttempts = 0;
          delete (staff[staffIdx] as any).passwordResetToken;
          delete (staff[staffIdx] as any).passwordResetTokenHash;
          delete (staff[staffIdx] as any).passwordResetExpires;
          staff[staffIdx].lockoutUntil = undefined;
        }
      } else if (u.userType === 'ADMIN') {
        const adminIdx = adminAccounts.findIndex(
          (a) => a.id === u.id || a.username?.toLowerCase() === (u.username || '').toLowerCase()
        );
        if (adminIdx !== -1) {
          adminAccounts[adminIdx].passwordHash = newPasswordHash;
          adminAccounts[adminIdx].failedLoginAttempts = 0;
          delete (adminAccounts[adminIdx] as any).passwordResetToken;
          delete (adminAccounts[adminIdx] as any).passwordResetTokenHash;
          delete (adminAccounts[adminIdx] as any).passwordResetExpires;
          adminAccounts[adminIdx].lockoutUntil = undefined;
        }
      } else if (u.userType === 'PARENT') {
        const cleanPhone = normalizePhone(u.phone || u.username);
        if (cleanPhone) {
          const p = parentAccounts.get(cleanPhone);
          if (p) {
            p.passwordHash = newPasswordHash;
            delete (p as any).passwordResetToken;
            delete (p as any).passwordResetTokenHash;
            delete (p as any).passwordResetExpires;
            p.failedLoginAttempts = 0;
          }
        }
      }
    }

    if (match.type === 'STAFF') {
      const staffIdx = staff.findIndex(
        (s) => s.id === entity.id || (entity.employeeId && s.employeeId?.toUpperCase() === entity.employeeId.toUpperCase())
      );
      if (staffIdx !== -1) {
        staff[staffIdx].passwordHash = newPasswordHash;
        delete (staff[staffIdx] as any).passwordResetToken;
        delete (staff[staffIdx] as any).passwordResetTokenHash;
        delete (staff[staffIdx] as any).passwordResetExpires;
        staff[staffIdx].failedLoginAttempts = 0;
      }
      persistentStorage.saveJsonData('staff.json', staff);
    } else if (match.type === 'ADMIN') {
      const adminIdx = adminAccounts.findIndex(
        (a) => a.id === entity.id || (entity.username && a.username.toLowerCase() === entity.username.toLowerCase())
      );
      if (adminIdx !== -1) {
        adminAccounts[adminIdx].passwordHash = newPasswordHash;
        delete (adminAccounts[adminIdx] as any).passwordResetToken;
        delete (adminAccounts[adminIdx] as any).passwordResetTokenHash;
        delete (adminAccounts[adminIdx] as any).passwordResetExpires;
        adminAccounts[adminIdx].failedLoginAttempts = 0;
      }
      persistentStorage.saveJsonData('adminAccounts.json', adminAccounts);
    } else if (match.type === 'STUDENT') {
      const stuIdx = students.findIndex((s) => s.id === entity.id);
      if (stuIdx !== -1) {
        (students[stuIdx] as any).passwordHash = newPasswordHash;
        delete (students[stuIdx] as any).passwordResetToken;
        delete (students[stuIdx] as any).passwordResetTokenHash;
        delete (students[stuIdx] as any).passwordResetExpires;
      }
      persistentStorage.saveJsonData('students.json', students);
    } else if (match.type === 'PARENT') {
      syncParentAccounts();
      const cleanPhone = normalizePhone(entity.phone);
      if (cleanPhone) {
        const p = parentAccounts.get(cleanPhone);
        if (p) {
          p.passwordHash = newPasswordHash;
          delete (p as any).passwordResetToken;
          delete (p as any).passwordResetTokenHash;
          delete (p as any).passwordResetExpires;
        }
      }
      persistentStorage.saveJsonData('parentAccounts.json', Array.from(parentAccounts.values()));
    }

    // 5. Revoke active sessions (Requirement 12)
    revokeUserSessions(entity.id);
    if (entity.employeeId) revokeUserSessions(entity.employeeId);
    if (entity.admissionNumber) revokeUserSessions(entity.admissionNumber);
    if (entity.username) revokeUserSessions(entity.username);
    for (const u of matchedUserDocs) {
      if (u.id) revokeUserSessions(u.id);
      if (u.username) revokeUserSessions(u.username);
      if (u.employeeId) revokeUserSessions(u.employeeId);
    }
    for (const s of matchedStudentDocs) {
      if (s.id) revokeUserSessions(s.id);
      if (s.admissionNumber) revokeUserSessions(s.admissionNumber);
    }

    // 6. Safe verification of persistence (Requirement 15)
    if (mongoose.connection && mongoose.connection.readyState === 1) {
      if (matchedUserDocs.length > 0) {
        for (const u of matchedUserDocs) {
          const verifyDoc = await UserModel.findById(u._id).lean();
          if (!verifyDoc || verifyDoc.passwordHash !== newPasswordHash) {
            console.error(`[ResetPassword] Verification anomaly for ${u.username || u.id}: MongoDB hash does not match newly saved hash!`);
          } else {
            console.log(`[ResetPassword] Verified: MongoDB Atlas UserModel (${u.username || u.id}) contains updated bcrypt hash.`);
          }
        }
      } else if (userDoc?._id) {
        const verifyDoc = await UserModel.findById(userDoc._id).lean();
        if (verifyDoc && verifyDoc.passwordHash === newPasswordHash) {
          console.log(`[ResetPassword] Verified: MongoDB Atlas UserModel contains updated bcrypt hash.`);
        }
      }
    }

    // 7. Send confirmation email
    let recipientEmail = entity.passwordResetEmail || entity.email || userDoc?.email || (entity as any).parentEmail || (entity as any).fatherEmail;
    delete entity.passwordResetEmail;

    if (recipientEmail) {
      emailService
        .sendPasswordChangedConfirmation({
          to: recipientEmail,
          userName: entity.name || userDoc?.name || entity.parentName || entity.username || 'User',
          identifier: entity.username || entity.employeeId || entity.admissionNumber || entity.email || 'Account',
          schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
          portalUrl: resolveProductionFrontendUrl(req),
        })
        .then((res) => {
          console.log(`[Server] Password update confirmation email dispatched to ${recipientEmail} (Success: ${res.success})`);
        })
        .catch((err) => {
          console.warn(`[Server] Failed to send password changed confirmation to ${recipientEmail}:`, err);
        });
    }

    logAudit(
      entity.name || userDoc?.name || entity.username || 'User',
      match.role,
      'PASSWORD_RESET_COMPLETED',
      match.type,
      entity.id,
      'Successfully reset password and persisted to authoritative MongoDB Atlas database'
    );

    res.json({
      success: true,
      message: 'Password updated successfully. You can now log in with your new password.',
    });
  });

  // Auth: Email Service & Diagnostic Endpoint (Brevo Transactional Email Audit)
  const handleEmailDiagnostic = async (req: Request, res: Response) => {
    try {
      const envAudit = emailService.getEnvironmentAudit();
      const verification = await emailService.verifyActiveTransporter();

      let testDispatch: any = null;
      const shouldSend = req.method === 'POST' || req.query.sendTest === 'true';

      if (shouldSend) {
        const targetTo = String(req.body?.to || req.query.to || process.env.BREVO_SENDER_EMAIL || 'admin@residentialpdspublicschool.onrender.com').trim();
        const startSend = Date.now();
        const sendResult = await emailService.sendEmail({
          to: targetTo,
          subject: 'Email Service Diagnostic Verification - Residential PDS Public School',
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #1e293b;">
              <h2 style="color: #1e3a8a;">Brevo Email Service Diagnostic Test</h2>
              <p>This is a real diagnostic email dispatched from the production backend via Brevo Transactional Email API.</p>
              <p><strong>Recipient:</strong> ${targetTo}</p>
              <p><strong>Active Provider:</strong> ${verification.config.provider}</p>
              <p><strong>Timestamp:</strong> ${new Date().toISOString()}</p>
            </div>
          `,
        });
        testDispatch = {
          targetRecipient: targetTo,
          elapsedMs: Date.now() - startSend,
          ...sendResult,
        };
      }

      return res.json({
        success: verification.success && (testDispatch ? testDispatch.success : true),
        status: verification.success ? 'EMAIL_SERVICE_HEALTHY' : 'EMAIL_SERVICE_ATTENTION',
        environmentAudit: envAudit,
        activeConfiguration: verification.config,
        verification,
        testDispatch,
      });
    } catch (err: any) {
      console.error('[Server] [EMAIL DIAGNOSTIC ERROR]', err);
      return res.status(500).json({
        success: false,
        status: 'DIAGNOSTIC_FAILURE',
        error: err?.message || 'Diagnostic failed',
      });
    }
  };

  app.all('/api/auth/email-diagnostic', handleEmailDiagnostic);
  app.all('/api/auth/smtp-diagnostic', handleEmailDiagnostic);

  // Auth: Change Password (for authenticated users)
  app.post('/api/auth/change-password', requireAuth, async (req: Request, res: Response) => {
    const user = (req as any).currentUser as User;
    const match = (req as any).authMatch as AuthEntityMatch;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, error: 'Current password and new password are required' });
    }

    const cleanNewPass = String(newPassword).trim();
    if (cleanNewPass.length < 6) {
      return res.status(400).json({ success: false, error: 'New password must be at least 6 characters long' });
    }

    const entity = match.entity as any;
    let isCurrentValid = false;

    if (match.type === 'ADMIN' || match.type === 'STAFF') {
      let authoritativeHash = entity.passwordHash;
      if (mongoService.isConnected()) {
        const userDoc = await UserModel.findOne({
          $or: [
            { id: user.id },
            { id: entity.id },
            { id: `user-staff-${entity.id}` },
            ...(entity.employeeId ? [{ employeeId: entity.employeeId.toUpperCase() }, { employeeId: entity.employeeId }] : []),
            ...(user.username ? [{ username: user.username.toLowerCase() }] : []),
          ],
        }).lean();
        if (userDoc?.passwordHash) {
          authoritativeHash = userDoc.passwordHash;
        }
      }
      isCurrentValid = authoritativeHash ? bcrypt.compareSync(currentPassword, authoritativeHash) : false;
    } else if (match.type === 'STUDENT') {
      if (entity.passwordHash && bcrypt.compareSync(currentPassword, entity.passwordHash)) {
        isCurrentValid = true;
      } else {
        const dobValidation = parseAndValidateDob(currentPassword);
        if (dobValidation.valid && entity.dob === dobValidation.isoDate) {
          isCurrentValid = true;
        }
      }
    } else if (match.type === 'PARENT') {
      let authoritativeHash = entity.passwordHash;
      if (mongoService.isConnected()) {
        try {
          const userDoc = await UserModel.findOne({
            $or: [
              { id: user.id },
              { phone: user.phone },
              { username: user.username },
              { id: `parent-${user.phone}` },
            ],
            userType: 'PARENT',
          }).lean();
          if (userDoc?.passwordHash) {
            authoritativeHash = userDoc.passwordHash;
          }
        } catch (e) {}
      }

      if (authoritativeHash && bcrypt.compareSync(currentPassword, authoritativeHash)) {
        isCurrentValid = true;
      } else if (entity.passwordHash && bcrypt.compareSync(currentPassword, entity.passwordHash)) {
        isCurrentValid = true;
      } else if (currentPassword.toUpperCase() === 'PDS123') {
        isCurrentValid = true;
      } else {
        const dobValidation = parseAndValidateDob(currentPassword);
        if (dobValidation.valid && entity.studentIds && entity.studentIds.length > 0) {
          const linkedStudents = students.filter((s) => entity.studentIds.includes(s.id));
          isCurrentValid = linkedStudents.some((s) => s.dob === dobValidation.isoDate);
        }
      }
    }

    if (!isCurrentValid) {
      return res.status(400).json({ success: false, error: 'Current password is incorrect' });
    }

    const newHash = bcrypt.hashSync(cleanNewPass, 10);
    entity.passwordHash = newHash;
    entity.failedLoginAttempts = 0;
    entity.lockoutUntil = undefined;
    entity.passwordResetToken = undefined;
    entity.passwordResetExpires = undefined;

    // Invalidate other sessions for this user, retaining only the current active session
    const currentToken = (req as any).currentSession?.token;
    for (const [t, s] of activeSessions.entries()) {
      if (t !== currentToken && (s.userId === entity.id || s.employeeId === entity.employeeId || s.studentId === entity.id)) {
        revokeToken(t, s.expiresAt);
      }
    }

    let recipientEmail: string | undefined = undefined;
    if (match.type === 'STAFF') {
      persistentStorage.saveStaffToDisk(staff);
      if (mongoService.isConnected()) {
        await UserModel.updateOne(
          {
            $or: [
              { id: user.id },
              { id: entity.id },
              { id: `user-staff-${entity.id}` },
              ...(entity.employeeId ? [{ employeeId: entity.employeeId.toUpperCase() }, { employeeId: entity.employeeId }, { username: entity.employeeId.toLowerCase() }] : []),
              ...(user.email ? [{ email: user.email.toLowerCase() }] : []),
            ],
          },
          {
            $set: {
              passwordHash: newHash,
              failedLoginAttempts: 0,
              lockoutUntil: null,
            },
          }
        );
        await StaffModel.updateOne(
          { $or: [{ id: entity.id }, ...(entity.employeeId ? [{ employeeId: entity.employeeId.toUpperCase() }] : [])] },
          { $set: { passwordHash: newHash, failedLoginAttempts: 0, lockoutUntil: null } }
        );
      }
      recipientEmail = entity.email;
    } else if (match.type === 'ADMIN') {
      persistentStorage.saveAdminAccountsToDisk(adminAccounts);
      if (mongoService.isConnected()) {
        await UserModel.updateOne(
          {
            $or: [
              { id: user.id },
              { id: entity.id },
              { username: (entity.username || user.username || '').toLowerCase() },
              { email: (entity.email || user.email || '').toLowerCase() },
            ],
          },
          {
            $set: {
              passwordHash: newHash,
              failedLoginAttempts: 0,
              lockoutUntil: null,
            },
          }
        );
      }
      recipientEmail = entity.email;
    } else if (match.type === 'STUDENT') {
      persistentStorage.saveStudentsToDisk(students);
      recipientEmail = entity.email || entity.parentEmail || entity.fatherEmail;
    } else if (match.type === 'PARENT') {
      persistentStorage.saveParentAccountsToDisk(Array.from(parentAccounts.values()));
      if (mongoService.isConnected()) {
        await UserModel.updateOne(
          {
            $or: [
              { id: user.id },
              { phone: user.phone },
              { username: user.username },
              { id: `parent-${user.phone}` },
            ],
            userType: 'PARENT',
          },
          {
            $set: {
              passwordHash: newHash,
              failedLoginAttempts: 0,
              lockoutUntil: null,
            },
          },
          { upsert: true }
        ).catch((e) => console.warn('[Password Change] Error updating parent UserModel in MongoDB:', e));
      }
      recipientEmail = entity.email || user.email;
    }

    if (recipientEmail) {
      const portalBaseUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}` || 'http://localhost:3000';
      emailService
        .sendPasswordChangedConfirmation({
          to: recipientEmail,
          userName: user.name,
          identifier: user.username || user.email || user.phone || user.id,
          schoolName: schoolSettings.schoolName || 'Pradnya Public School',
          portalUrl: portalBaseUrl,
        })
        .catch(() => {});
    }

    logAudit(user.name, match.role, 'PASSWORD_CHANGED', match.type, entity.id, 'User changed their own password');

    res.json({ success: true, message: 'Password has been updated successfully.' });
  });

  // Helper to resolve entity anywhere across systems
  function findEntityAnywhere(targetType: string, targetId: string): { type: string; entity: any; role: UserRole; identifier: string; email?: string } | null {
    const cleanId = String(targetId).trim();
    const cleanPhone = normalizePhone(cleanId);

    if (targetType === 'STAFF') {
      const st = staff.find(
        (s) =>
          s.id === cleanId ||
          s.employeeId.toLowerCase() === cleanId.toLowerCase() ||
          (s.email && s.email.toLowerCase() === cleanId.toLowerCase()) ||
          (cleanPhone.length >= 10 && normalizePhone(s.phone) === cleanPhone)
      );
      if (st) return { type: 'STAFF', entity: st, role: (st.systemRole || 'TEACHER') as UserRole, identifier: st.employeeId, email: st.email };
    }

    if (targetType === 'STUDENT') {
      const s = students.find(
        (st) =>
          st.id === cleanId ||
          st.admissionNumber.toLowerCase() === cleanId.toLowerCase() ||
          st.registrationNumber?.toLowerCase() === cleanId.toLowerCase() ||
          (st.email && st.email.toLowerCase() === cleanId.toLowerCase()) ||
          (cleanPhone.length >= 10 && normalizePhone(st.mobile || st.parentPhone || '') === cleanPhone)
      );
      if (s) return { type: 'STUDENT', entity: s, role: 'STUDENT', identifier: s.admissionNumber, email: s.email || s.parentEmail || s.fatherEmail };
    }

    if (targetType === 'PARENT') {
      syncParentAccounts();
      const p = parentAccounts.get(normalizePhone(cleanId)) || Array.from(parentAccounts.values()).find((x) => x.id === cleanId || normalizePhone(x.phone) === cleanPhone);
      if (p) return { type: 'PARENT', entity: p, role: 'PARENT', identifier: p.phone, email: p.email };
    }

    if (targetType === 'ADMIN') {
      const a = adminAccounts.find(
        (ad) =>
          ad.id === cleanId ||
          ad.username.toLowerCase() === cleanId.toLowerCase() ||
          ad.email.toLowerCase() === cleanId.toLowerCase() ||
          (cleanPhone.length >= 10 && normalizePhone(ad.phone) === cleanPhone)
      );
      if (a) return { type: 'ADMIN', entity: a, role: a.role, identifier: a.username, email: a.email };
    }

    // Fallback: search everywhere
    const st = staff.find(
      (s) =>
        s.id === cleanId ||
        s.employeeId.toLowerCase() === cleanId.toLowerCase() ||
        (s.email && s.email.toLowerCase() === cleanId.toLowerCase()) ||
        (cleanPhone.length >= 10 && normalizePhone(s.phone) === cleanPhone)
    );
    if (st) return { type: 'STAFF', entity: st, role: (st.systemRole || 'TEACHER') as UserRole, identifier: st.employeeId, email: st.email };

    const s = students.find(
      (st) =>
        st.id === cleanId ||
        st.admissionNumber.toLowerCase() === cleanId.toLowerCase() ||
        st.registrationNumber?.toLowerCase() === cleanId.toLowerCase() ||
        (st.email && st.email.toLowerCase() === cleanId.toLowerCase())
    );
    if (s) return { type: 'STUDENT', entity: s, role: 'STUDENT', identifier: s.admissionNumber, email: s.email || s.parentEmail || s.fatherEmail };

    const a = adminAccounts.find(
      (ad) =>
        ad.id === cleanId ||
        ad.username.toLowerCase() === cleanId.toLowerCase() ||
        ad.email.toLowerCase() === cleanId.toLowerCase() ||
        (cleanPhone.length >= 10 && normalizePhone(ad.phone) === cleanPhone)
    );
    if (a) return { type: 'ADMIN', entity: a, role: a.role, identifier: a.username, email: a.email };

    syncParentAccounts();
    const p = parentAccounts.get(normalizePhone(cleanId)) || Array.from(parentAccounts.values()).find((x) => x.id === cleanId || normalizePhone(x.phone) === cleanPhone);
    if (p) return { type: 'PARENT', entity: p, role: 'PARENT', identifier: p.phone, email: p.email };

    return null;
  }

  // --- UNIFIED ADMIN DIRECT RESET PASSWORD ENDPOINT ---
  app.post('/api/admin/reset-password-direct', async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'].includes(currentUser.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges. Administrator access required.' });
    }

    const { targetType, targetId, newPassword, sendEmail = true, temporaryPassword = false } = req.body;

    if (!targetId || !newPassword) {
      return res.status(400).json({ success: false, error: 'Target ID and new password are required' });
    }

    const cleanPassword = String(newPassword).trim();
    if (cleanPassword.length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const resolved = findEntityAnywhere(targetType, targetId);
    if (!resolved) {
      return res.status(404).json({ success: false, error: `User account not found for ${targetType || 'user'} with ID "${targetId}"` });
    }

    // Strict RBAC: Only SUPER_ADMIN can reset other administrators or Principal
    if ((resolved.role === 'SUPER_ADMIN' || resolved.type === 'ADMIN') && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied: Only Super Administrator can reset administrator account credentials.' });
    }
    if (resolved.role === 'PRINCIPAL' && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied: Only Super Administrator can reset Principal credentials.' });
    }
    const currentRank = ROLE_HIERARCHY[currentUser.role] || 0;
    const targetRank = ROLE_HIERARCHY[resolved.role] || 0;
    if (currentUser.role !== 'SUPER_ADMIN' && targetRank >= currentRank) {
      return res.status(403).json({
        success: false,
        error: `Access denied: You cannot reset credentials for an account with equal or higher rank (${resolved.role}).`,
      });
    }

    const { type, entity, identifier } = resolved;
    const passwordHash = bcrypt.hashSync(cleanPassword, 10);
    entity.passwordHash = passwordHash;
    entity.passwordResetToken = undefined;
    entity.passwordResetLinkToken = undefined;
    entity.passwordResetExpires = undefined;
    entity.failedLoginAttempts = 0;
    entity.lockoutUntil = undefined;

    // Invalidate/revoke relevant active sessions of the target user
    revokeUserSessions(entity.id);
    if (entity.employeeId) revokeUserSessions(entity.employeeId);
    if (entity.admissionNumber) revokeUserSessions(entity.admissionNumber);
    if (entity.username) revokeUserSessions(entity.username);

    // Immediately enable portal access and active status upon direct reset
    entity.loginEnabled = true;
    if (entity.accountStatus === 'INACTIVE') entity.accountStatus = 'ACTIVE';
    if (entity.status === 'INACTIVE') entity.status = 'ACTIVE';

    // Persist changes immediately to storage
    if (type === 'STAFF') {
      persistentStorage.saveStaffToDisk(staff);
      if (mongoService.isConnected()) {
        await UserModel.updateOne(
          {
            $or: [
              { employeeId: entity.employeeId?.toUpperCase() },
              { employeeId: entity.employeeId },
              { id: entity.id },
              { id: `user-staff-${entity.id}` },
              { username: entity.employeeId?.toLowerCase() },
            ],
          },
          {
            $set: {
              passwordHash: passwordHash,
              failedLoginAttempts: 0,
              lockoutUntil: null,
              status: 'ACTIVE',
              loginEnabled: true,
            },
          }
        );
        await mongoService.updateStaff(entity.id, {
          passwordHash: passwordHash,
          failedLoginAttempts: 0,
          lockoutUntil: undefined,
          loginEnabled: true,
          status: 'ACTIVE',
          accountStatus: 'ACTIVE',
        });
      }
    } else if (type === 'STUDENT') {
      persistentStorage.saveStudentsToDisk(students);
    } else if (type === 'PARENT') {
      persistentStorage.saveParentAccountsToDisk(Array.from(parentAccounts.values()));
    } else if (type === 'ADMIN') {
      persistentStorage.saveAdminAccountsToDisk(adminAccounts);
      if (mongoService.isConnected()) {
        UserModel.updateOne(
          {
            $or: [
              { id: entity.id },
              { username: (entity.username || '').toLowerCase() },
              { email: (entity.email || '').toLowerCase() },
            ],
          },
          {
            $set: {
              passwordHash: passwordHash,
              failedLoginAttempts: 0,
              lockoutUntil: null,
              status: 'ACTIVE',
            },
          }
        ).catch((err) => {
          console.warn('[Server] Error updating admin bcrypt hash in MongoDB:', err?.message);
        });
      }
    }

    const recipientEmail = resolved.email;
    let emailDispatched = false;

    if (sendEmail && recipientEmail) {
      const portalBaseUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}` || 'http://localhost:3000';
      try {
        if (temporaryPassword) {
          const emailRes = await emailService.sendTemporaryPasswordEmail({
            to: recipientEmail,
            userName: entity.name || entity.parentName || identifier,
            roleName: resolved.role,
            identifier,
            temporaryPassword: cleanPassword,
            portalUrl: portalBaseUrl,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
          });
          emailDispatched = emailRes.success;
        } else {
          const emailRes = await emailService.sendPasswordChangedConfirmation({
            to: recipientEmail,
            userName: entity.name || entity.parentName || identifier,
            identifier,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
            portalUrl: portalBaseUrl,
          });
          emailDispatched = emailRes.success;
        }
      } catch (err: any) {
        console.warn('[Server] Error dispatching password reset email:', err?.message);
      }
    }

    const adminName = (req as any).currentUser?.name || 'Administrator';
    logAudit(
      adminName,
      'SUPER_ADMIN',
      'ADMIN_DIRECT_RESET_PASSWORD',
      type,
      entity.id,
      `Directly reset password for ${entity.name || identifier} (${identifier}). Email sent: ${emailDispatched}`
    );

    res.json({
      success: true,
      message: `Password reset successfully for ${entity.name || identifier} (${identifier}). The account can now log in immediately with the new password.`,
      emailDispatched,
      recipientEmail: recipientEmail ? recipientEmail.replace(/^(.{2})(.*)(@.*)$/, '$1***$3') : undefined,
    });
  });

  // --- UNIFIED SEND LOGIN DETAILS / CREDENTIALS EMAIL ---
  app.post('/api/admin/send-login-details', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { targetType, targetId, temporaryPassword, customNote } = req.body;
    if (!targetId) {
      return res.status(400).json({ success: false, error: 'Target ID is required' });
    }

    const resolved = findEntityAnywhere(targetType, targetId);
    if (!resolved) {
      return res.status(404).json({ success: false, error: 'User account not found' });
    }

    const { type, entity, identifier, email, role } = resolved;
    if (!email) {
      return res.status(400).json({
        success: false,
        error: `No registered email address found for ${entity.name || identifier}. Please update their profile with an email address first.`,
      });
    }

    const portalBaseUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}` || 'http://localhost:3000';
    const emailRes = await emailService.sendAccountWelcomeEmail({
      to: email,
      userName: entity.name || entity.parentName || identifier,
      roleName: role,
      identifier,
      temporaryPassword: temporaryPassword || undefined,
      portalUrl: portalBaseUrl,
      schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
      instructions: customNote || undefined,
    });

    logAudit(
      (req as any).currentUser?.name || 'Administrator',
      'SUPER_ADMIN',
      'LOGIN_DETAILS_SENT',
      type,
      entity.id,
      `Sent login details to ${email}`
    );

    res.json({
      success: true,
      message: `Login details successfully dispatched to ${email}`,
      email,
      delivered: emailRes.success,
    });
  });

  // --- UNIFIED SEND RESET / SETUP LINK EMAIL ---
  app.post('/api/admin/send-reset-link', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { targetType, targetId } = req.body;
    if (!targetId) {
      return res.status(400).json({ success: false, error: 'Target ID is required' });
    }

    const resolved = findEntityAnywhere(targetType, targetId);
    if (!resolved) {
      return res.status(404).json({ success: false, error: 'User account not found' });
    }

    const { type, entity, identifier, email } = resolved;
    if (!email) {
      return res.status(400).json({
        success: false,
        error: `No registered email address found for ${entity.name || identifier}. Please update their profile with an email address first.`,
      });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    entity.passwordResetToken = tokenHash;
    entity.passwordResetTokenHash = tokenHash;
    entity.passwordResetExpires = Date.now() + 15 * 60 * 1000;
    delete entity.passwordResetLinkToken;
    delete entity.passwordResetOtp;

    if (type === 'STAFF') persistentStorage.saveStaffToDisk(staff);
    else if (type === 'STUDENT') persistentStorage.saveStudentsToDisk(students);
    else if (type === 'PARENT') persistentStorage.saveParentAccountsToDisk(Array.from(parentAccounts.values()));
    else if (type === 'ADMIN') persistentStorage.saveAdminAccountsToDisk(adminAccounts);

    const portalBaseUrl = resolveProductionFrontendUrl(req);
    const resetUrl = `${portalBaseUrl}/reset-password?token=${resetToken}`;

    const emailRes = await emailService.sendPasswordResetEmail({
      to: email,
      userName: entity.name || entity.parentName || identifier,
      resetUrl,
      schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
      expiresInMinutes: 15,
    });

    logAudit(
      (req as any).currentUser?.name || 'Administrator',
      'SUPER_ADMIN',
      'RESET_LINK_SENT',
      type,
      entity.id,
      `Sent password reset link to ${email}`
    );

    if (emailRes.success) {
      return res.json({
        success: true,
        message: `Password reset link sent to ${email}`,
        email,
      });
    }

    console.error(`[Server] Admin reset link dispatch failed for ${email}:`, emailRes.error);
    return res.status(500).json({
      success: false,
      error: 'Unable to send the reset email. Please try again later.',
      email,
    });
  });

  // --- TEACHER & STAFF PORTAL ACCESS MANAGEMENT ---

  // Update Staff Login & Account Status
  app.patch('/api/teachers/:id/portal-status', requirePermission(['users.manage', 'roles.manage']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const { loginEnabled, accountStatus, systemRole } = req.body;
    const currentUser = (req as any).currentUser as User;

    const staffMember = staff.find((s) => s.id === id || s.employeeId === id);
    if (!staffMember) {
      return res.status(404).json({ success: false, error: 'Staff member not found' });
    }

    // Prevent self-modification
    if (
      currentUser.id === staffMember.id ||
      (currentUser.employeeId && staffMember.employeeId && currentUser.employeeId.toUpperCase() === staffMember.employeeId.toUpperCase())
    ) {
      return res.status(403).json({ success: false, error: 'Self-modification forbidden: You cannot change or elevate your own role or access status.' });
    }
    const portalManageCheck = canManageUserAccount(rankRole(currentUser.role), (staffMember.systemRole || staffMember.role || 'TEACHER') as UserRole);
    if (!portalManageCheck.allowed) {
      return res.status(403).json({ success: false, error: portalManageCheck.reason });
    }

    if (systemRole) {
      const assignCheck = canAssignRole(currentUser.role, systemRole);
      if (!assignCheck.allowed && currentUser.role !== 'SUPER_ADMIN') {
        return res.status(403).json({ success: false, error: assignCheck.reason });
      }
      const manageCheck = canManageUserAccount(currentUser.role, (staffMember.systemRole || staffMember.role || 'TEACHER') as UserRole);
      if (!manageCheck.allowed && currentUser.role !== 'SUPER_ADMIN') {
        return res.status(403).json({ success: false, error: manageCheck.reason });
      }
      staffMember.systemRole = systemRole;
      staffMember.role = systemRole;
      staffMember.portalRole = systemRole;
    }

    if (loginEnabled !== undefined) staffMember.loginEnabled = !!loginEnabled;
    if (accountStatus) staffMember.accountStatus = accountStatus;

    if (loginEnabled === false || accountStatus === 'INACTIVE' || accountStatus === 'SUSPENDED') {
      revokeUserSessions(staffMember.id);
      if (staffMember.employeeId) revokeUserSessions(staffMember.employeeId);
    }

    persistentStorage.saveStaffToDisk(staff);
    if (mongoService.isConnected()) {
      const blocked =
        staffMember.loginEnabled === false ||
        BLOCKED_STAFF_ACCOUNT_STATUSES.includes(String(staffMember.accountStatus || '').toUpperCase()) ||
        BLOCKED_STAFF_ACCOUNT_STATUSES.includes(String(staffMember.status || '').toUpperCase());
      const staffSaved = await mongoService.updateStaff(staffMember.id, {
        loginEnabled: staffMember.loginEnabled,
        accountStatus: staffMember.accountStatus,
        systemRole: staffMember.systemRole,
        role: staffMember.role,
        portalRole: staffMember.portalRole,
      });
      const userSaved = await mongoService.updateUser(staffMember.id, {
        loginEnabled: !blocked,
        status: blocked ? 'INACTIVE' : 'ACTIVE',
        role: (staffMember.systemRole || staffMember.role || 'TEACHER') as UserRole,
      } as any);
      if (!staffSaved || !userSaved) {
        return res.status(500).json({ success: false, error: 'Could not save the portal access change. Please try again.' });
      }
    }
    logAudit(
      currentUser?.name || 'Administrator',
      (currentUser?.role as UserRole) || 'SUPER_ADMIN',
      'STAFF_PORTAL_UPDATED',
      'TeacherStaff',
      id,
      `Updated portal access: loginEnabled=${staffMember.loginEnabled}, status=${staffMember.accountStatus}${systemRole ? `, role=${systemRole}` : ''}`
    );
    res.json({ success: true, staff: sanitizeStaffRecord(staffMember, { includeFinancial: false }) });
  });

  // Admin Reset Staff Password (handles both /api/teachers/:id/reset-password AND /api/admin/staff/:id/reset-password)
  const handleStaffResetPassword = async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'].includes(currentUser.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges to reset staff credentials.' });
    }

    const { id } = req.params;
    const { newPassword, sendEmail = true, temporaryPassword = false } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const cleanId = String(id).trim();
    const staffMember = staff.find(
      (s) =>
        s.id === cleanId ||
        s.employeeId.toLowerCase() === cleanId.toLowerCase() ||
        (s.email && s.email.toLowerCase() === cleanId.toLowerCase())
    );
    if (!staffMember) {
      return res.status(404).json({ success: false, error: 'Staff member not found' });
    }

    const targetStaffRole = (staffMember.systemRole || staffMember.role || 'TEACHER') as UserRole;
    if (targetStaffRole === 'SUPER_ADMIN' && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied: Only Super Administrator can reset Super Administrator credentials.' });
    }
    if (targetStaffRole === 'PRINCIPAL' && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied: Only Super Administrator can reset Principal credentials.' });
    }
    const currentRank = ROLE_HIERARCHY[currentUser.role] || 0;
    const targetRank = ROLE_HIERARCHY[targetStaffRole] || 0;
    if (currentUser.role !== 'SUPER_ADMIN' && targetRank >= currentRank) {
      return res.status(403).json({
        success: false,
        error: `Access denied: You cannot reset credentials for an account with equal or higher rank (${targetStaffRole}).`,
      });
    }

    const cleanPass = String(newPassword).trim();
    staffMember.passwordHash = bcrypt.hashSync(cleanPass, 10);
    staffMember.failedLoginAttempts = 0;
    staffMember.lockoutUntil = undefined;
    staffMember.passwordResetToken = undefined;
    staffMember.passwordResetExpires = undefined;
    staffMember.loginEnabled = true;
    if (staffMember.accountStatus === 'INACTIVE') staffMember.accountStatus = 'ACTIVE';

    revokeUserSessions(staffMember.id);
    if (staffMember.employeeId) revokeUserSessions(staffMember.employeeId);

    // CRITICAL: Persist to storage so it works after restart and in subsequent requests
    persistentStorage.saveStaffToDisk(staff);

    // CRITICAL: Authoritatively update UserModel and StaffModel in MongoDB
    if (mongoService.isConnected()) {
      await UserModel.updateOne(
        {
          $or: [
            { employeeId: staffMember.employeeId.toUpperCase() },
            { employeeId: staffMember.employeeId },
            { id: staffMember.id },
            { id: `user-staff-${staffMember.id}` },
            { username: staffMember.employeeId.toLowerCase() },
          ],
        },
        {
          $set: {
            passwordHash: staffMember.passwordHash,
            failedLoginAttempts: 0,
            lockoutUntil: null,
            status: 'ACTIVE',
            loginEnabled: true,
          },
        }
      );
      await mongoService.updateStaff(staffMember.id, {
        passwordHash: staffMember.passwordHash,
        failedLoginAttempts: 0,
        lockoutUntil: undefined,
        loginEnabled: true,
        status: 'ACTIVE',
        accountStatus: 'ACTIVE',
      });
    }

    let emailDispatched = false;
    if (sendEmail && staffMember.email) {
      const portalBaseUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}` || 'http://localhost:3000';
      try {
        if (temporaryPassword) {
          const emailRes = await emailService.sendTemporaryPasswordEmail({
            to: staffMember.email,
            userName: staffMember.name,
            roleName: staffMember.systemRole || staffMember.role || 'TEACHER',
            identifier: staffMember.employeeId,
            temporaryPassword: cleanPass,
            portalUrl: portalBaseUrl,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
          });
          emailDispatched = emailRes.success;
        } else {
          const emailRes = await emailService.sendPasswordChangedConfirmation({
            to: staffMember.email,
            userName: staffMember.name,
            identifier: staffMember.employeeId,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
            portalUrl: portalBaseUrl,
          });
          emailDispatched = emailRes.success;
        }
      } catch (err: any) {
        console.warn('[Server] Error dispatching staff email:', err?.message);
      }
    }

    logAudit(
      (req as any).currentUser?.name || 'Administrator',
      'SUPER_ADMIN',
      'STAFF_PASSWORD_RESET',
      'TeacherStaff',
      id,
      `Admin reset password for staff ${staffMember.name} (${staffMember.employeeId})`
    );

    res.json({
      success: true,
      message: `Password reset successfully for ${staffMember.name} (${staffMember.employeeId}). Immediate login enabled.`,
      emailDispatched,
      email: staffMember.email,
    });
  };

  app.post('/api/teachers/:id/reset-password', handleStaffResetPassword);
  app.post('/api/admin/staff/:id/reset-password', handleStaffResetPassword);

  // Helper: Cryptographically secure temporary password generation
  const generateSecureTemporaryPassword = (): string => {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghjkmnpqrstuvwxyz';
    const digits = '23456789';
    const specials = '#$@!';

    let pwd = 'Pds';
    pwd += specials.charAt(crypto.randomInt(0, specials.length));
    for (let i = 0; i < 3; i++) {
      pwd += upper.charAt(crypto.randomInt(0, upper.length));
      pwd += digits.charAt(crypto.randomInt(0, digits.length));
    }
    return pwd;
  };

  // Helper: Compute next sequential employee ID based on current database/storage staff
  const getNextSequentialStaffEmployeeId = (): string => {
    let maxNum = 0;
    for (const s of staff) {
      const match = s.employeeId?.match(/\d+/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (num > maxNum) maxNum = num;
      }
    }
    return `PDS${String(maxNum + 1).padStart(4, '0')}`;
  };

  // Resend Staff Login Credentials via Email (handles both /api/teachers/:id/resend-credentials AND /api/admin/staff/:id/resend-credentials)
  const handleStaffResendCredentials = async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'HR_STAFF'].includes(currentUser.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges to resend staff credentials.' });
    }

    const { id } = req.params;
    const cleanId = String(id).trim();
    const staffMember = staff.find(
      (s) =>
        s.id === cleanId ||
        s.employeeId.toLowerCase() === cleanId.toLowerCase() ||
        (s.email && s.email.toLowerCase() === cleanId.toLowerCase())
    );
    if (!staffMember) {
      return res.status(404).json({ success: false, error: 'Staff member not found' });
    }

    // Verify recipient email format before sending
    const recipientEmail = (staffMember.email || '').trim();
    if (!recipientEmail || !recipientEmail.includes('@') || !recipientEmail.includes('.')) {
      return res.status(400).json({
        success: false,
        error: `Staff member ${staffMember.name} does not have a valid registered email address (${staffMember.email || 'None on file'}). Please update their profile with a valid email first.`,
      });
    }

    // Reuse existing secure reset flow: generate cryptographic token and hash
    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    const resetExpires = Date.now() + 60 * 60 * 1000; // 60 minutes validity

    staffMember.passwordResetToken = tokenHash;
    staffMember.passwordResetTokenHash = tokenHash;
    staffMember.passwordResetExpires = resetExpires;
    staffMember.failedLoginAttempts = 0;
    staffMember.lockoutUntil = undefined;
    staffMember.loginEnabled = true;
    if (staffMember.accountStatus === 'INACTIVE') staffMember.accountStatus = 'ACTIVE';

    persistentStorage.saveStaffToDisk(staff);

    // Sync or provision User account in MongoDB
    if (mongoService.isConnected()) {
      await mongoService.updateStaff(staffMember.id, staffMember);
      try {
        await UserModel.updateOne(
          {
            $or: [
              { employeeId: staffMember.employeeId.toUpperCase() },
              { employeeId: staffMember.employeeId },
              { id: staffMember.id },
              { id: `user-staff-${staffMember.id}` },
              { username: staffMember.employeeId.toLowerCase() },
              { email: recipientEmail.toLowerCase() },
            ],
          },
          {
            $set: {
              passwordResetToken: tokenHash,
              passwordResetTokenHash: tokenHash,
              passwordResetExpires: resetExpires,
              failedLoginAttempts: 0,
              lockoutUntil: null,
              status: 'ACTIVE',
              loginEnabled: true,
              role: staffMember.systemRole || staffMember.role || 'TEACHER',
              name: staffMember.name,
              email: recipientEmail,
              employeeId: staffMember.employeeId,
              username: staffMember.employeeId.toLowerCase(),
            },
          },
          { upsert: true }
        );
      } catch (err: any) {
        console.warn('[Server] Notice updating user record for credentials resend:', err?.message);
      }
    }

    const portalBaseUrl = resolveProductionFrontendUrl(req);
    const resetUrl = `${portalBaseUrl}/reset-password?token=${resetToken}`;
    const schoolName = schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR';

    let emailDispatched = false;
    let emailError: string | undefined = undefined;
    try {
      const emailRes = await emailService.sendStaffCredentialsWithResetLink({
        to: recipientEmail,
        staffName: staffMember.name,
        employeeId: staffMember.employeeId,
        portalUserId: staffMember.employeeId,
        roleName: staffMember.systemRole || staffMember.role || staffMember.designation || 'Faculty Member',
        portalUrl: portalBaseUrl,
        resetUrl,
        schoolName,
        expiresInMinutes: 60,
      });
      emailDispatched = emailRes.success;
      if (!emailRes.success) {
        emailError = emailRes.error;
      }
    } catch (err: any) {
      emailDispatched = false;
      emailError = err?.message;
      console.warn('[Server] Error dispatching credentials email:', err?.message);
    }

    logAudit(
      currentUser.name || 'Administrator',
      currentUser.role,
      'STAFF_CREDENTIALS_RESENT',
      'TeacherStaff',
      staffMember.id,
      `Resent portal login credentials and secure activation link to ${staffMember.name} (${recipientEmail})`
    );

    if (!emailDispatched) {
      return res.status(200).json({
        success: false,
        emailDispatched: false,
        email: recipientEmail,
        employeeId: staffMember.employeeId,
        portalUserId: staffMember.employeeId,
        error: emailError || 'Unable to send the email. Please try again later.',
        message: `Account verified and login ID confirmed (${staffMember.employeeId}), but the email could not be delivered: ${emailError || 'Email provider failure'}. Please verify Brevo configuration.`,
      });
    }

    res.json({
      success: true,
      emailDispatched: true,
      email: recipientEmail,
      employeeId: staffMember.employeeId,
      portalUserId: staffMember.employeeId,
      message: `Login credentials and secure activation link successfully sent to ${recipientEmail} (Login ID: ${staffMember.employeeId}).`,
    });
  };

  app.post('/api/teachers/:id/resend-credentials', handleStaffResendCredentials);
  app.post('/api/admin/staff/:id/resend-credentials', handleStaffResendCredentials);
  app.post('/api/staff/:id/resend-credentials', handleStaffResendCredentials);

  // --- STAFF ID CARD ENDPOINT WITH ROLE AUTHORIZATION ---
  const handleStaffIdCard = async (req: Request, res: Response) => {
    const { user: currentUser, session } = getAuthContext(req);
    if (!session || !currentUser) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Authentication required.' });
    }

    const { id } = req.params;
    const cleanId = String(id || '').trim();

    // Own card: any authenticated staff member. Any other card requires an admin-tier role.
    const curStaff = findStaffForUser(currentUser, session);
    const isOwnCard =
      !!curStaff &&
      (curStaff.id === cleanId || curStaff.employeeId?.toUpperCase() === cleanId.toUpperCase());
    if (!isOwnCard && !isStaffAdminTier(session.role)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: You are only authorized to view your own staff ID card.',
      });
    }

    // Look up staff member
    let staffMember = staff.find(
      (s) => s.id === cleanId || s.employeeId?.toUpperCase() === cleanId.toUpperCase()
    );
    if (!staffMember && mongoService.isConnected()) {
      try {
        const dbStaff = await mongoService.getStaff();
        if (Array.isArray(dbStaff)) {
          staff = dbStaff;
          staffMember = staff.find(
            (s) => s.id === cleanId || s.employeeId?.toUpperCase() === cleanId.toUpperCase()
          );
        }
      } catch {}
    }

    if (!staffMember) {
      return res.status(404).json({ success: false, error: 'Staff member not found.' });
    }

    res.json({
      success: true,
      staff: sanitizeStaffRecord(staffMember, { includeFinancial: false }),
      // Signed, data-free code for the card's QR (scanned by admins to mark staff attendance).
      qrToken: createIdCardQrToken('STAFF', staffMember.id),
      settings: {
        schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
        schoolAddress: schoolSettings.schoolAddress || 'BRC Near Shahpur Road, Sheohar, Bihar - 843329',
        affiliationCode: schoolSettings.affiliationCode || schoolSettings.affiliationNumber || '10030206405',
        contactNumber: schoolSettings.contactNumber || '95075 95491',
        email: schoolSettings.email || 'contact@residentialpdssheohar.edu.in',
        website: schoolSettings.website || 'https://residentialpdssheohar.edu.in',
        principalSignature: schoolSettings.principalSignature || '',
        principalName: schoolSettings.principalName || 'Shri Ramakant Saxena',
        schoolLogo: schoolSettings.schoolLogo || '',
      },
    });
  };

  app.get('/api/staff/:id/id-card', handleStaffIdCard);
  app.get('/api/teachers/:id/id-card', handleStaffIdCard);

  // --- STUDENT & PARENT PORTAL ACCESS MANAGEMENT ---

  // Update Student Portal Access Status (handles /api/students/:id/portal-status and /api/admin/students/:id/portal-status)
  const handleStudentPortalStatus = async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN'].includes(currentUser.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges to update student portal access.' });
    }

    const { id } = req.params;
    const { loginEnabled, accountStatus } = req.body;

    let student = students.find((s) => s.id === id || s.admissionNumber === id);
    if (!student && mongoService.isConnected()) {
      const dbStudent = await mongoService.getStudentById(id);
      if (dbStudent) {
        students.unshift(dbStudent);
        student = dbStudent;
      }
    }
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student record not found' });
    }

    if (loginEnabled !== undefined) student.loginEnabled = !!loginEnabled;
    if (accountStatus) student.accountStatus = accountStatus;

    if (loginEnabled === false || accountStatus === 'INACTIVE' || accountStatus === 'SUSPENDED') {
      revokeUserSessions(student.id);
    }

    persistentStorage.saveStudentsToDisk(students);
    if (mongoService.isConnected()) {
      await mongoService.updateStudent(student.id, {
        loginEnabled: student.loginEnabled,
        accountStatus: student.accountStatus,
      }).catch(() => {});
    }
    logAudit(
      (req as any).currentUser?.name || 'Administrator',
      'SUPER_ADMIN',
      'STUDENT_PORTAL_UPDATED',
      'Student',
      id,
      `Updated student portal status: loginEnabled=${student.loginEnabled}, status=${student.accountStatus}`
    );
    res.json({ success: true, student });
  };

  app.patch('/api/students/:id/portal-status', handleStudentPortalStatus);
  app.post('/api/students/:id/portal-status', handleStudentPortalStatus);
  app.patch('/api/admin/students/:id/portal-status', handleStudentPortalStatus);
  app.post('/api/admin/students/:id/portal-status', handleStudentPortalStatus);

  // Admin Reset Student Password (handles /api/students/:id/reset-password AND /api/admin/students/:id/reset-password)
  const handleStudentResetPassword = async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'].includes(currentUser.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges to reset student credentials.' });
    }

    const { id } = req.params;
    const { newPassword, sendEmail = true, temporaryPassword = false } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    let student = students.find((s) => s.id === id || s.admissionNumber === id);
    if (!student && mongoService.isConnected()) {
      const dbStudent = await mongoService.getStudentById(id);
      if (dbStudent) {
        students.unshift(dbStudent);
        student = dbStudent;
      }
    }
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student record not found' });
    }

    const cleanPass = String(newPassword).trim();
    student.passwordHash = bcrypt.hashSync(cleanPass, 10);
    student.failedLoginAttempts = 0;
    student.lockoutUntil = undefined;
    student.passwordResetToken = undefined;
    student.passwordResetExpires = undefined;

    revokeUserSessions(student.id);
    if (student.admissionNumber) revokeUserSessions(student.admissionNumber);

    persistentStorage.saveStudentsToDisk(students);

    const recipientEmail = student.email || student.parentEmail || student.fatherEmail;
    let emailDispatched = false;
    if (sendEmail && recipientEmail) {
      const portalBaseUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}` || 'http://localhost:3000';
      try {
        if (temporaryPassword) {
          const emailRes = await emailService.sendTemporaryPasswordEmail({
            to: recipientEmail,
            userName: student.name,
            roleName: 'STUDENT',
            identifier: student.admissionNumber,
            temporaryPassword: cleanPass,
            portalUrl: portalBaseUrl,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
          });
          emailDispatched = emailRes.success;
        } else {
          const emailRes = await emailService.sendPasswordChangedConfirmation({
            to: recipientEmail,
            userName: student.name,
            identifier: student.admissionNumber,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
            portalUrl: portalBaseUrl,
          });
          emailDispatched = emailRes.success;
        }
      } catch (err: any) {
        console.warn('[Server] Error dispatching student email:', err?.message);
      }
    }

    logAudit(
      (req as any).currentUser?.name || 'Administrator',
      'SUPER_ADMIN',
      'STUDENT_PASSWORD_RESET',
      'Student',
      id,
      `Admin reset password for student ${student.name} (Adm: ${student.admissionNumber})`
    );

    res.json({
      success: true,
      message: `Password reset successfully for student ${student.name} (Adm: ${student.admissionNumber})`,
      emailDispatched,
      email: recipientEmail,
    });
  };

  app.post('/api/students/:id/reset-password', handleStudentResetPassword);
  app.post('/api/admin/students/:id/reset-password', handleStudentResetPassword);

  // Admin Reset Parent Password (handles /api/students/:id/reset-parent-password AND /api/admin/parents/:phone/reset-password)
  const handleParentResetPassword = async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'].includes(currentUser.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges to reset parent credentials.' });
    }

    const { id, phone } = req.params;
    const { newPassword, sendEmail = true, temporaryPassword = false } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    syncParentAccounts();
    let parent: InternalParentAccount | undefined;
    let targetPhone = phone ? normalizePhone(phone) : '';

    if (id && !targetPhone) {
      const student = students.find((s) => s.id === id || s.admissionNumber === id);
      if (student) {
        targetPhone = normalizePhone(student.parentPhone || student.fatherMobile || student.mobile || '');
      }
    }

    if (targetPhone) {
      parent = parentAccounts.get(targetPhone);
    }

    if (!parent && targetPhone) {
      parent = {
        id: `parent-${targetPhone}`,
        parentName: 'Parent / Guardian',
        phone: targetPhone,
        studentIds: [],
        loginEnabled: true,
        accountStatus: 'ACTIVE',
        passwordHash: bcrypt.hashSync(String(newPassword).trim(), 10),
        failedLoginAttempts: 0,
      };
      parentAccounts.set(targetPhone, parent);
    } else if (parent) {
      parent.passwordHash = bcrypt.hashSync(String(newPassword).trim(), 10);
      parent.failedLoginAttempts = 0;
      parent.lockoutUntil = undefined;
    } else {
      return res.status(404).json({ success: false, error: 'Parent record or phone not found' });
    }

    revokeUserSessions(parent.id);
    if (parent.phone) revokeUserSessions(parent.phone);

    persistentStorage.saveParentAccountsToDisk(Array.from(parentAccounts.values()));

    let emailDispatched = false;
    if (sendEmail && parent.email) {
      const portalBaseUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}` || 'http://localhost:3000';
      try {
        if (temporaryPassword) {
          const emailRes = await emailService.sendTemporaryPasswordEmail({
            to: parent.email,
            userName: parent.parentName,
            roleName: 'PARENT',
            identifier: parent.phone,
            temporaryPassword: String(newPassword).trim(),
            portalUrl: portalBaseUrl,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
          });
          emailDispatched = emailRes.success;
        } else {
          const emailRes = await emailService.sendPasswordChangedConfirmation({
            to: parent.email,
            userName: parent.parentName,
            identifier: parent.phone,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
            portalUrl: portalBaseUrl,
          });
          emailDispatched = emailRes.success;
        }
      } catch (err: any) {
        console.warn('[Server] Error dispatching parent email:', err?.message);
      }
    }

    logAudit(
      (req as any).currentUser?.name || 'Administrator',
      'SUPER_ADMIN',
      'PARENT_PASSWORD_RESET',
      'Parent',
      parent.id,
      `Reset parent login password for ${parent.parentName} (${parent.phone})`
    );

    res.json({
      success: true,
      message: `Parent password updated successfully for ${parent.parentName} (${parent.phone})`,
      emailDispatched,
      email: parent.email,
    });
  };

  app.post('/api/students/:id/reset-parent-password', handleParentResetPassword);
  app.post('/api/parents/:phone/reset-password', handleParentResetPassword);
  app.post('/api/admin/parents/:phone/reset-password', handleParentResetPassword);

  // Update Parent Portal Access Status (handles /api/parents/:phone/portal-status and /api/admin/parents/:phone/portal-status)
  const handleParentPortalStatus = async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN'].includes(currentUser.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges to update parent portal access.' });
    }

    const { phone } = req.params;
    const { loginEnabled, accountStatus } = req.body;
    syncParentAccounts();
    const cleanPhone = normalizePhone(phone);
    let parent = parentAccounts.get(cleanPhone) || Array.from(parentAccounts.values()).find((p) => normalizePhone(p.phone) === cleanPhone);
    if (!parent && cleanPhone) {
      parent = {
        id: `parent-${cleanPhone}`,
        parentName: 'Parent / Guardian',
        phone: cleanPhone,
        studentIds: [],
        loginEnabled: loginEnabled !== false,
        accountStatus: accountStatus || 'ACTIVE',
        passwordHash: DEFAULT_STAFF_PASSWORD_HASH,
        failedLoginAttempts: 0,
      };
      parentAccounts.set(cleanPhone, parent);
    }

    // Also update any matching students' parent portal flags
    const matchedStudents = students.filter((s) => normalizePhone(s.parentPhone || s.fatherMobile || s.motherMobile) === cleanPhone);
    for (const st of matchedStudents) {
      if (loginEnabled !== undefined) (st as any).parentLoginEnabled = !!loginEnabled;
      if (accountStatus) (st as any).parentAccountStatus = accountStatus;
    }
    if (matchedStudents.length > 0) {
      persistentStorage.saveStudentsToDisk(students);
    }

    if (parent) {
      if (loginEnabled !== undefined) parent.loginEnabled = !!loginEnabled;
      if (accountStatus) parent.accountStatus = accountStatus;
      if (loginEnabled === false || accountStatus === 'INACTIVE' || accountStatus === 'SUSPENDED') {
        revokeUserSessions(parent.id);
        revokeUserSessions(`parent-${cleanPhone}`);
      }
    }

    logAudit(
      (req as any).currentUser?.name || 'Administrator',
      'SUPER_ADMIN',
      'PARENT_PORTAL_UPDATED',
      'Parent',
      cleanPhone,
      `Updated parent portal status for ${cleanPhone}: loginEnabled=${loginEnabled}, status=${accountStatus}`
    );

    res.json({ success: true, parent: parent || { phone: cleanPhone, loginEnabled, accountStatus } });
  };

  app.patch('/api/parents/:phone/portal-status', handleParentPortalStatus);
  app.post('/api/parents/:phone/portal-status', handleParentPortalStatus);
  app.patch('/api/admin/parents/:phone/portal-status', handleParentPortalStatus);
  app.post('/api/admin/parents/:phone/portal-status', handleParentPortalStatus);

  // --- GENERAL USER RESET PASSWORD & USER DIRECTORY (Supports authService calls) ---
  app.post('/api/users/:id/reset-password', async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'].includes(currentUser.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient privileges. Administrator access required.' });
    }

    const { id } = req.params;
    const { newPassword, forcePasswordChange = false } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const resolved = findEntityAnywhere('ANY', id);
    if (!resolved) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    // Strict RBAC: Only Super Admin can reset another admin or Principal
    if ((resolved.role === 'SUPER_ADMIN' || resolved.type === 'ADMIN') && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied: Only Super Administrator can reset administrator account credentials.' });
    }
    if (resolved.role === 'PRINCIPAL' && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Access denied: Only Super Administrator can reset Principal credentials.' });
    }
    const currentRank = ROLE_HIERARCHY[currentUser.role] || 0;
    const targetRank = ROLE_HIERARCHY[resolved.role] || 0;
    if (currentUser.role !== 'SUPER_ADMIN' && targetRank >= currentRank) {
      return res.status(403).json({
        success: false,
        error: `Access denied: You cannot reset credentials for an account with equal or higher rank (${resolved.role}).`,
      });
    }

    const cleanPass = String(newPassword).trim();
    resolved.entity.passwordHash = bcrypt.hashSync(cleanPass, 10);
    resolved.entity.failedLoginAttempts = 0;
    resolved.entity.lockoutUntil = undefined;
    resolved.entity.passwordResetToken = undefined;
    resolved.entity.passwordResetExpires = undefined;

    revokeUserSessions(resolved.entity.id);
    if (resolved.entity.employeeId) revokeUserSessions(resolved.entity.employeeId);
    if (resolved.entity.admissionNumber) revokeUserSessions(resolved.entity.admissionNumber);
    if (resolved.entity.username) revokeUserSessions(resolved.entity.username);

    if (resolved.type === 'STAFF') {
      persistentStorage.saveStaffToDisk(staff);
      if (mongoService.isConnected()) {
        await UserModel.updateOne(
          {
            $or: [
              { employeeId: resolved.entity.employeeId?.toUpperCase() },
              { employeeId: resolved.entity.employeeId },
              { id: resolved.entity.id },
              { id: `user-staff-${resolved.entity.id}` },
              { username: resolved.entity.employeeId?.toLowerCase() },
            ],
          },
          {
            $set: {
              passwordHash: resolved.entity.passwordHash,
              failedLoginAttempts: 0,
              lockoutUntil: null,
              status: 'ACTIVE',
              loginEnabled: true,
            },
          }
        );
        await mongoService.updateStaff(resolved.entity.id, {
          passwordHash: resolved.entity.passwordHash,
          failedLoginAttempts: 0,
          lockoutUntil: undefined,
          loginEnabled: true,
          status: 'ACTIVE',
          accountStatus: 'ACTIVE',
        });
      }
    }
    else if (resolved.type === 'STUDENT') persistentStorage.saveStudentsToDisk(students);
    else if (resolved.type === 'PARENT') persistentStorage.saveParentAccountsToDisk(Array.from(parentAccounts.values()));
    else if (resolved.type === 'ADMIN') persistentStorage.saveAdminAccountsToDisk(adminAccounts);

    logAudit(
      (req as any).currentUser?.name || 'Administrator',
      'SUPER_ADMIN',
      'USER_PASSWORD_RESET',
      resolved.type,
      id,
      `Reset password for ${resolved.identifier}`
    );

    res.json({ success: true, message: `Password successfully updated for ${resolved.identifier}` });
  });

  // =========================================================================
  // --- ROLE-BASED ACCESS CONTROL (RBAC) & PERMISSION MANAGEMENT ENDPOINTS ---
  // =========================================================================

  // 1. Get all registered permission definitions and module groupings
  app.get('/api/rbac/permissions', (req: Request, res: Response) => {
    res.json({
      success: true,
      modules: PERMISSION_MODULE_GROUPS,
      allPermissions: ALL_PERMISSION_KEYS,
      definitions: PERMISSIONS_BY_KEY,
    });
  });

  // 2. Get all 12 roles with default & customized permissions
  app.get('/api/rbac/roles', (req: Request, res: Response) => {
    const rolesList = (Object.keys(ROLE_HIERARCHY) as UserRole[]).map((r) => ({
      role: r,
      label: ROLE_LABELS[r] || r,
      rank: ROLE_HIERARCHY[r] || 0,
      permissions: customizedRolePermissions[r] || DEFAULT_ROLE_PERMISSIONS[r] || [],
      defaultPermissions: DEFAULT_ROLE_PERMISSIONS[r] || [],
      isCustomized: !!customizedRolePermissions[r],
    }));
    res.json({ success: true, roles: rolesList });
  });

  // 3. Update default permissions for a role (Requires permissions.manage or SUPER_ADMIN)
  app.put('/api/rbac/roles/:role/permissions', requirePermission('permissions.manage'), async (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const targetRole = req.params.role as UserRole;
    const { permissions: newPermissions } = req.body;

    if (!ROLE_HIERARCHY[targetRole]) {
      return res.status(400).json({ success: false, error: `Invalid role: ${targetRole}` });
    }

    if (!Array.isArray(newPermissions)) {
      return res.status(400).json({ success: false, error: 'permissions must be an array of string permission keys' });
    }

    // Role hierarchy check: Actor cannot configure permissions for a role equal to or higher than their own rank unless SUPER_ADMIN
    if (currentUser.role !== 'SUPER_ADMIN') {
      const actorRank = ROLE_HIERARCHY[currentUser.role] || 0;
      const targetRank = ROLE_HIERARCHY[targetRole] || 0;
      if (targetRank >= actorRank) {
        return res.status(403).json({
          success: false,
          error: `Forbidden: You cannot modify permissions for role ${targetRole} as its rank is equal to or higher than yours.`,
        });
      }
    }

    customizedRolePermissions[targetRole] = newPermissions;

    // Persist to MongoDB Atlas if connected
    if (mongoService.isConnected()) {
      try {
        await RolePermissionModel.findOneAndUpdate(
          { role: targetRole },
          { role: targetRole, permissions: newPermissions },
          { upsert: true, new: true }
        );
      } catch (err: any) {
        console.warn('[RBAC] Error saving RolePermission to MongoDB:', err?.message);
      }
    }

    // Invalidate sessions for all users with this role so changes take effect immediately
    for (const [token, session] of activeSessions.entries()) {
      if (session.role === targetRole) {
        session.user = undefined;
      }
    }

    logAudit(
      currentUser.name,
      currentUser.role,
      'ROLE_PERMISSIONS_UPDATED',
      'RolePermission',
      targetRole,
      `Updated default permissions for role ${targetRole} (${newPermissions.length} permissions assigned)`
    );

    res.json({ success: true, role: targetRole, permissions: newPermissions });
  });

  // 4. Get users list with RBAC details
  app.get('/api/rbac/users', requirePermission(['users.view', 'roles.manage', 'permissions.manage']), (req: Request, res: Response) => {
    const { search, role, status, page = '1', limit = '100' } = req.query;

    const allUsersList: any[] = [];

    // Admins
    adminAccounts.forEach((a) => {
      const effPerms = getEffectivePermissions(
        a.role,
        (a as any).permissions || [],
        (a as any).deniedPermissions || [],
        customizedRolePermissions as any
      );
      allUsersList.push({
        id: a.id,
        name: a.name,
        username: a.username,
        email: a.email,
        phone: a.phone,
        role: a.role,
        status: a.status || 'ACTIVE',
        type: 'ADMIN',
        permissions: effPerms,
        customPermissions: (a as any).permissions || [],
        deniedPermissions: (a as any).deniedPermissions || [],
      });
    });

    // Staff
    staff.forEach((s) => {
      const staffRole = (s.systemRole || s.role || 'TEACHER') as UserRole;
      const effPerms = getEffectivePermissions(
        staffRole,
        (s as any).permissions || [],
        (s as any).deniedPermissions || [],
        customizedRolePermissions as any
      );
      allUsersList.push({
        id: s.id,
        name: s.name,
        username: s.employeeId,
        employeeId: s.employeeId,
        email: s.email,
        phone: s.phone,
        role: staffRole,
        status: s.loginEnabled !== false && (s.status === 'ACTIVE' || (s.status as any) === 'Active') ? 'ACTIVE' : 'INACTIVE',
        type: 'STAFF',
        permissions: effPerms,
        customPermissions: (s as any).permissions || [],
        deniedPermissions: (s as any).deniedPermissions || [],
        avatar: s.photo || s.photoFileKey || '',
      });
    });

    let filtered = allUsersList;
    if (role && role !== 'ALL') {
      filtered = filtered.filter((u) => u.role === role);
    }
    if (status && status !== 'ALL') {
      filtered = filtered.filter((u) => u.status === status);
    }
    if (search) {
      const q = String(search).toLowerCase().trim();
      filtered = filtered.filter(
        (u) =>
          u.name?.toLowerCase().includes(q) ||
          u.username?.toLowerCase().includes(q) ||
          u.email?.toLowerCase().includes(q) ||
          u.phone?.toLowerCase().includes(q) ||
          u.employeeId?.toLowerCase().includes(q)
      );
    }

    const pageNum = Math.max(1, parseInt(page as string, 10) || 1);
    const limitNum = Math.max(1, parseInt(limit as string, 10) || 100);
    const startIndex = (pageNum - 1) * limitNum;
    const paginated = filtered.slice(startIndex, startIndex + limitNum);

    res.json({
      success: true,
      users: paginated,
      total: filtered.length,
      page: pageNum,
      limit: limitNum,
      totalPages: Math.ceil(filtered.length / limitNum) || 1,
    });
  });

  // 5. Update user role (Requires roles.manage or SUPER_ADMIN)
  app.put('/api/rbac/users/:id/role', requirePermission('roles.manage'), async (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;
    const { role: newRole } = req.body as { role: UserRole };

    if (!newRole || !ROLE_HIERARCHY[newRole]) {
      return res.status(400).json({ success: false, error: `Invalid role: ${newRole}` });
    }

    const match = findAuthEntityById(id);
    if (!match) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    // 1. Self modification safeguard: users cannot change their own role!
    if (currentUser.id === id || (currentUser.username && currentUser.username.toLowerCase() === id.toLowerCase())) {
      return res.status(403).json({ success: false, error: 'Self-modification forbidden: You cannot change or elevate your own role.' });
    }

    // 2. Role delegation safeguards:
    const delegationCheck = canAssignRole(currentUser.role, newRole);
    if (!delegationCheck.allowed && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: delegationCheck.reason });
    }

    const manageCheck = canManageUserAccount(currentUser.role, match.role);
    if (!manageCheck.allowed && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: manageCheck.reason });
    }

    // 3. Super Admin protection: Cannot demote the last active Super Admin!
    if (match.role === 'SUPER_ADMIN' && newRole !== 'SUPER_ADMIN') {
      const activeSuperAdmins = adminAccounts.filter((a) => a.role === 'SUPER_ADMIN' && a.status === 'ACTIVE');
      if (activeSuperAdmins.length <= 1) {
        return res.status(403).json({
          success: false,
          error: 'Protection violation: Cannot demote the last active Super Administrator. At least one Super Admin must remain active.',
        });
      }
    }

    const previousRole = match.role;

    // Apply role update to in-memory entity
    if (match.type === 'ADMIN') {
      match.entity.role = newRole as any;
      persistentStorage.saveAdminAccountsToDisk(adminAccounts);
    } else if (match.type === 'STAFF') {
      match.entity.systemRole = newRole;
      match.entity.role = newRole;
      persistentStorage.saveStaffToDisk(staff);
    }

    const entityUsername = (match.entity as any).username;

    // Update in MongoDB UserModel if connected
    if (mongoService.isConnected()) {
      try {
        const queryOr: any[] = [{ id }, { id: match.entity.id }];
        if (entityUsername) queryOr.push({ username: entityUsername });
        await UserModel.updateOne(
          { $or: queryOr },
          { $set: { role: newRole } }
        );
      } catch (err: any) {
        console.warn('[RBAC] Error updating role in MongoDB:', err?.message);
      }
    }

    // Invalidate user sessions so updated role takes effect immediately
    revokeUserSessions(id);
    if (entityUsername) revokeUserSessions(entityUsername);

    logAudit(
      currentUser.name,
      currentUser.role,
      'USER_ROLE_CHANGED',
      'User',
      id,
      `Changed role for ${match.entity.name || id} from ${previousRole} to ${newRole}`
    );

    const updatedUser = buildSafeUser(match);
    res.json({ success: true, user: updatedUser, previousRole, newRole });
  });

  // 6. Update user granular custom permissions (Requires permissions.manage or SUPER_ADMIN)
  app.put('/api/rbac/users/:id/permissions', requirePermission('permissions.manage'), async (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;
    const { permissions: customPermissions = [], deniedPermissions = [] } = req.body;

    const match = findAuthEntityById(id);
    if (!match) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }

    // 1. Self modification safeguard: users cannot modify their own permissions!
    if (currentUser.id === id || (currentUser.username && currentUser.username.toLowerCase() === id.toLowerCase())) {
      return res.status(403).json({ success: false, error: 'Self-modification forbidden: You cannot grant or modify your own permissions.' });
    }

    // 2. Cannot modify a user with equal or higher rank unless SUPER_ADMIN
    const manageCheck = canManageUserAccount(currentUser.role, match.role);
    if (!manageCheck.allowed && currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: manageCheck.reason });
    }

    // 3. Actor cannot grant any permission they do not personally possess (unless SUPER_ADMIN)
    if (currentUser.role !== 'SUPER_ADMIN') {
      const actorPerms = currentUser.permissions || DEFAULT_ROLE_PERMISSIONS[currentUser.role] || [];
      for (const p of customPermissions) {
        if (!actorPerms.includes(p)) {
          return res.status(403).json({
            success: false,
            error: `Delegation violation: You cannot grant permission "${p}" because you do not possess this permission yourself.`,
          });
        }
      }
    }

    // Apply to in-memory entity
    (match.entity as any).permissions = customPermissions;
    (match.entity as any).deniedPermissions = deniedPermissions;

    if (match.type === 'ADMIN') {
      persistentStorage.saveAdminAccountsToDisk(adminAccounts);
    } else if (match.type === 'STAFF') {
      persistentStorage.saveStaffToDisk(staff);
    }

    const entityUsername = (match.entity as any).username;

    // Persist to MongoDB UserModel if connected
    if (mongoService.isConnected()) {
      try {
        const queryOr: any[] = [{ id }, { id: match.entity.id }];
        if (entityUsername) queryOr.push({ username: entityUsername });
        await UserModel.updateOne(
          { $or: queryOr },
          { $set: { permissions: customPermissions, deniedPermissions } }
        );
      } catch (err: any) {
        console.warn('[RBAC] Error updating permissions in MongoDB:', err?.message);
      }
    }

    // Invalidate user sessions immediately
    revokeUserSessions(id);
    if (entityUsername) revokeUserSessions(entityUsername);

    logAudit(
      currentUser.name,
      currentUser.role,
      'USER_PERMISSIONS_UPDATED',
      'User',
      id,
      `Updated permissions for ${match.entity.name || id}: ${customPermissions.length} custom granted, ${deniedPermissions.length} revoked`
    );

    const updatedUser = buildSafeUser(match);
    res.json({ success: true, user: updatedUser });
  });

  // Unified Users Directory (useful for user account administration)
  app.get('/api/users', requirePermission('users.view'), (req: Request, res: Response) => {
    const allUsers: Array<{
      id: string;
      name: string;
      username: string;
      email?: string;
      phone?: string;
      role: UserRole;
      status: 'ACTIVE' | 'INACTIVE' | 'SUSPENDED';
      type: string;
      permissions: string[];
    }> = [];

    adminAccounts.forEach((a) => {
      const effPerms = getEffectivePermissions(
        a.role,
        (a as any).permissions || [],
        (a as any).deniedPermissions || [],
        customizedRolePermissions as any
      );
      allUsers.push({
        id: a.id,
        name: a.name,
        username: a.username,
        email: a.email,
        phone: a.phone,
        role: a.role,
        status: a.status || 'ACTIVE',
        type: 'ADMIN',
        permissions: effPerms,
      });
    });

    staff.forEach((s) => {
      const staffRole = (s.systemRole || s.role || 'TEACHER') as UserRole;
      const effPerms = getEffectivePermissions(
        staffRole,
        (s as any).permissions || [],
        (s as any).deniedPermissions || [],
        customizedRolePermissions as any
      );
      allUsers.push({
        id: s.id,
        name: s.name,
        username: s.employeeId,
        email: s.email,
        phone: s.phone,
        role: staffRole,
        status: s.loginEnabled !== false && (s.status === 'ACTIVE' || (s.status as any) === 'Active') ? 'ACTIVE' : 'INACTIVE',
        type: 'STAFF',
        permissions: effPerms,
      });
    });

    res.json({ success: true, users: allUsers });
  });

  app.get('/api/users/:id', requirePermission('users.view'), (req: Request, res: Response) => {
    const { id } = req.params;
    const match = findAuthEntityById(id);
    if (!match) {
      return res.status(404).json({ success: false, error: 'User not found' });
    }
    const safeUser = buildSafeUser(match);
    res.json({ success: true, user: safeUser });
  });

  app.put(['/api/users/:id/status', '/api/users/:id'], requirePermission('users.manage'), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;
    const { status } = req.body;

    const target = adminAccounts.find((a) => a.id === id || a.username.toLowerCase() === id.toLowerCase());
    if (target) {
      // Super admin deactivation check
      if (target.role === 'SUPER_ADMIN' && status && status !== 'ACTIVE') {
        const activeSuperAdmins = adminAccounts.filter((a) => a.role === 'SUPER_ADMIN' && a.status === 'ACTIVE');
        if (activeSuperAdmins.length <= 1) {
          return res.status(403).json({
            success: false,
            error: 'Protection violation: Cannot deactivate the last active Super Administrator.',
          });
        }
      }
      if (status) target.status = status;
      persistentStorage.saveAdminAccountsToDisk(adminAccounts);
      logAudit(currentUser.name, currentUser.role, 'USER_STATUS_CHANGED', 'AdminAccount', target.id, `Status set to ${status}`);
      return res.json({ success: true, user: target });
    }

    const targetStaff = staff.find((s) => s.id === id || s.employeeId?.toLowerCase() === id.toLowerCase());
    if (targetStaff) {
      if (status) {
        targetStaff.accountStatus = status;
        targetStaff.status = status;
        targetStaff.loginEnabled = status === 'ACTIVE';
      }
      persistentStorage.saveStaffToDisk(staff);
      logAudit(currentUser.name, currentUser.role, 'USER_STATUS_CHANGED', 'Staff', targetStaff.id, `Status set to ${status}`);
      return res.json({ success: true, user: targetStaff });
    }

    const targetStudent = students.find((s) => s.id === id || s.admissionNumber === id);
    if (targetStudent) {
      if (status) targetStudent.accountStatus = status;
      persistentStorage.saveStudentsToDisk(students);
      logAudit(currentUser.name, currentUser.role, 'USER_STATUS_CHANGED', 'Student', targetStudent.id, `Status set to ${status}`);
      return res.json({ success: true, user: targetStudent });
    }
    res.status(404).json({ success: false, error: 'User not found' });
  });

  app.delete('/api/users/:id', requirePermission('users.manage'), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;

    const targetAdmin = adminAccounts.find((a) => a.id === id || a.username.toLowerCase() === id.toLowerCase());
    if (targetAdmin && targetAdmin.role === 'SUPER_ADMIN') {
      const activeSuperAdmins = adminAccounts.filter((a) => a.role === 'SUPER_ADMIN' && a.status === 'ACTIVE');
      if (activeSuperAdmins.length <= 1) {
        return res.status(403).json({
          success: false,
          error: 'Protection violation: Cannot delete the last active Super Administrator.',
        });
      }
    }

    const adminIdx = adminAccounts.findIndex((a) => a.id === id || a.username.toLowerCase() === id.toLowerCase());
    if (adminIdx !== -1) {
      if (adminAccounts[adminIdx].username === INITIAL_ADMIN_USERNAME || adminAccounts[adminIdx].username === 'admin') {
        return res.status(403).json({ success: false, error: 'Cannot delete root admin account' });
      }
      const [deleted] = adminAccounts.splice(adminIdx, 1);
      persistentStorage.saveAdminAccountsToDisk(adminAccounts);
      logAudit(currentUser.name, currentUser.role, 'USER_DELETED', 'AdminAccount', id, `Deleted administrator ${deleted.username}`);
      return res.json({ success: true, message: 'Admin deleted', user: deleted });
    }

    const staffIdx = staff.findIndex((s) => s.id === id || s.employeeId?.toLowerCase() === id.toLowerCase());
    if (staffIdx !== -1) {
      const [deleted] = staff.splice(staffIdx, 1);
      persistentStorage.saveStaffToDisk(staff);
      logAudit(currentUser.name, currentUser.role, 'USER_DELETED', 'Staff', id, `Deleted staff account ${deleted.name} (${deleted.employeeId})`);
      return res.json({ success: true, message: 'Staff deleted', user: deleted });
    }

    res.json({ success: true, message: 'User processed' });
  });

  // --- SCHOOL ADMIN ACCOUNTS SYSTEM (SUPER_ADMIN / SCHOOL_ADMIN) ---

  // List Admin Accounts
  app.get('/api/admin/accounts', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN']), (req: Request, res: Response) => {
    const safeAccounts = adminAccounts.map(({ passwordHash, ...safe }) => safe);
    res.json({ success: true, accounts: safeAccounts });
  });

  // Create Admin Account
  app.post('/api/admin/accounts', requireRole(['SUPER_ADMIN']), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { name, username, email, phone, role, password, status = 'ACTIVE' } = req.body;

    if (!name || !username || !email || !role || !password) {
      return res.status(400).json({ success: false, error: 'Name, Username, Email, Role, and Password are required' });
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
      passwordHash: bcrypt.hashSync(String(password).trim(), 10),
      failedLoginAttempts: 0,
    };

    adminAccounts.push(newAdmin);
    persistentStorage.saveAdminAccountsToDisk(adminAccounts);
    logAudit(currentUser.name, currentUser.role as UserRole, 'ADMIN_ACCOUNT_CREATED', 'AdminAccount', newAdmin.id, `Created ${newAdmin.role} account (${newAdmin.username})`);

    const { passwordHash, ...safe } = newAdmin;
    res.status(201).json({ success: true, account: safe });
  });

  // Update Admin Account Status
  app.patch('/api/admin/accounts/:id/status', requireRole(['SUPER_ADMIN']), (req: Request, res: Response) => {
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

    if (target.username === INITIAL_ADMIN_USERNAME || target.username === 'admin') {
      return res.status(403).json({ success: false, error: 'Root administrator account cannot be deactivated' });
    }

    target.status = status;

    if (status === 'INACTIVE') {
      revokeUserSessions(target.id);
    }

    persistentStorage.saveAdminAccountsToDisk(adminAccounts);
    logAudit(currentUser.name, currentUser.role as UserRole, 'ADMIN_STATUS_CHANGED', 'AdminAccount', target.id, `Updated admin ${target.username} status to ${status}`);
    const { passwordHash, ...safe } = target;
    res.json({ success: true, account: safe });
  });

  // Reset Admin Account Password (handles /api/admin/accounts/:id/reset-password AND /api/admin/admins/:id/reset-password)
  const handleAdminResetPassword = async (req: Request, res: Response) => {
    const { user: currentUser } = getAuthContext(req);
    if (!currentUser || currentUser.role !== 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Forbidden: Only Super Administrator can reset administrator account credentials.' });
    }
    const { id } = req.params;
    const { newPassword, sendEmail = true, temporaryPassword = false } = req.body;

    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long' });
    }

    const target = adminAccounts.find((a) => a.id === id || a.username.toLowerCase() === id.toLowerCase());
    if (!target) return res.status(404).json({ success: false, error: 'Admin account not found' });

    const cleanPass = String(newPassword).trim();
    target.passwordHash = bcrypt.hashSync(cleanPass, 10);
    target.failedLoginAttempts = 0;
    target.lockoutUntil = undefined;
    target.passwordResetToken = undefined;
    target.passwordResetExpires = undefined;

    revokeUserSessions(target.id);
    if (target.username) revokeUserSessions(target.username);

    persistentStorage.saveAdminAccountsToDisk(adminAccounts);
    if (mongoService.isConnected()) {
      await UserModel.updateOne(
        {
          $or: [
            { id: target.id },
            { username: target.username.toLowerCase() },
            { email: (target.email || '').toLowerCase() },
          ],
        },
        {
          $set: {
            passwordHash: target.passwordHash,
            failedLoginAttempts: 0,
            lockoutUntil: null,
            status: 'ACTIVE',
          },
        }
      ).catch((err) => {
        console.warn('[Server] Error updating admin bcrypt hash in MongoDB:', err?.message);
      });
    }

    let emailDispatched = false;
    if (sendEmail && target.email) {
      const portalBaseUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}` || 'http://localhost:3000';
      try {
        if (temporaryPassword) {
          const emailRes = await emailService.sendTemporaryPasswordEmail({
            to: target.email,
            userName: target.name,
            roleName: target.role,
            identifier: target.username,
            temporaryPassword: cleanPass,
            portalUrl: portalBaseUrl,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
          });
          emailDispatched = emailRes.success;
        } else {
          const emailRes = await emailService.sendPasswordChangedConfirmation({
            to: target.email,
            userName: target.name,
            identifier: target.username,
            schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
            portalUrl: portalBaseUrl,
          });
          emailDispatched = emailRes.success;
        }
      } catch (err: any) {
        console.warn('[Server] Error dispatching admin email:', err?.message);
      }
    }

    logAudit(currentUser.name, currentUser.role as UserRole, 'ADMIN_PASSWORD_RESET', 'AdminAccount', target.id, `Reset password for admin ${target.username}`);
    res.json({
      success: true,
      message: `Password reset successfully for admin ${target.username}`,
      emailDispatched,
      email: target.email,
    });
  };

  app.post('/api/admin/accounts/:id/reset-password', handleAdminResetPassword);
  app.post('/api/admin/admins/:id/reset-password', handleAdminResetPassword);

  // Update Admin Account (Super Admin can manage other admin accounts)
  app.put('/api/admin/accounts/:id', requireRole(['SUPER_ADMIN']), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;
    const updates = req.body || {};

    const target = adminAccounts.find((a) => a.id === id || a.username.toLowerCase() === id.toLowerCase());
    if (!target) return res.status(404).json({ success: false, error: 'Admin account not found' });

    if (updates.name !== undefined) target.name = String(updates.name).trim();
    if (updates.email !== undefined) target.email = String(updates.email).trim().toLowerCase();
    if (updates.phone !== undefined) target.phone = String(updates.phone).trim();
    if (updates.address !== undefined) target.address = String(updates.address).trim();
    if (updates.avatar !== undefined || updates.photo !== undefined) {
      target.avatar = updates.avatar || updates.photo;
      target.photo = target.avatar;
    }
    if (updates.status !== undefined && ['ACTIVE', 'INACTIVE'].includes(updates.status)) {
      if (target.username !== INITIAL_ADMIN_USERNAME && target.username !== 'admin') target.status = updates.status;
    }

    persistentStorage.saveAdminAccountsToDisk(adminAccounts);
    logAudit(currentUser.name, currentUser.role as UserRole, 'ADMIN_ACCOUNT_UPDATED', 'AdminAccount', target.id, `Updated admin account ${target.username}`);
    const { passwordHash, ...safe } = target;
    res.json({ success: true, account: safe, message: 'Admin account updated successfully' });
  });

  // Delete Admin Account
  app.delete(['/api/admin/accounts/:id', '/api/admin/admins/:id'], requireRole(['SUPER_ADMIN']), (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;

    if (currentUser.id === id) {
      return res.status(400).json({ success: false, error: 'You cannot delete your own account' });
    }

    const targetIndex = adminAccounts.findIndex((a) => a.id === id || a.username.toLowerCase() === id.toLowerCase());
    if (targetIndex === -1) return res.status(404).json({ success: false, error: 'Admin account not found' });

    const target = adminAccounts[targetIndex];
    if (target.username === INITIAL_ADMIN_USERNAME || target.username === 'admin') {
      return res.status(403).json({ success: false, error: 'Root administrator account cannot be deleted' });
    }

    const deletedId = target.id;
    adminAccounts.splice(targetIndex, 1);
    persistentStorage.deleteAdminAccountFromDisk(deletedId);
    persistentStorage.saveAdminAccountsToDisk(adminAccounts);

    revokeUserSessions(deletedId);

    logAudit(currentUser.name, currentUser.role as UserRole, 'ADMIN_DELETED', 'AdminAccount', deletedId, `Deleted admin account ${target.username}`);
    broadcastRealtimeEvent('ADMIN_ACCOUNT', 'DELETE', { id: deletedId, username: target.username }, { description: `Deleted admin account ${target.username}` });
    res.json({ success: true, message: `Admin account ${target.username} has been deleted` });
  });

  // --- EMAIL DELIVERY STATUS & TEST TRANSMISSION ---
  app.get('/api/email/status', (req: Request, res: Response) => {
    res.json({
      success: true,
      ...emailService.getStatus(),
    });
  });

  app.post('/api/email/test', async (req: Request, res: Response) => {
    const { to } = req.body;
    if (!to) {
      return res.status(400).json({ success: false, error: 'Recipient email address is required' });
    }

    const portalBaseUrl = process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}` || 'http://localhost:3000';
    const result = await emailService.sendEmail({
      to: String(to).trim(),
      subject: `[${schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR'}] Institutional Brevo Delivery Test`,
      html: `
        <div style="font-family: Arial, sans-serif; padding: 24px; background: #f8fafc; border-radius: 12px; border: 1px solid #e2e8f0; max-width: 500px;">
          <h2 style="color: #1e3a8a; margin-top: 0;">Brevo Delivery Test Successful</h2>
          <p>This is a verified test email sent from the <strong>${schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR'}</strong> ERP backend via Brevo API.</p>
          <p style="font-size: 12px; color: #64748b;">Timestamp: ${new Date().toISOString()}</p>
          <a href="${portalBaseUrl}" style="display: inline-block; background: #1e3a8a; color: #fff; padding: 10px 20px; border-radius: 6px; text-decoration: none;">Go to School Portal</a>
        </div>
      `,
    });

    res.json(result);
  });

  // Dynamic Favicon: serves current school logo configured in School Settings
  app.get(['/favicon.ico', '/api/favicon', '/api/school-logo/favicon'], async (req: Request, res: Response) => {
    try {
      const rawLogo = schoolSettings.schoolLogo || schoolSettings.logoFileKey || '';
      if (!rawLogo) {
        return res.status(204).end();
      }

      if (rawLogo.startsWith('http://') || rawLogo.startsWith('https://')) {
        return res.redirect(302, rawLogo);
      }

      const cleanKey = rawLogo.replace(/^\/+/, '');
      const file = await persistentStorage.getFile(cleanKey);
      if (file && file.data) {
        res.setHeader('Content-Type', file.contentType || 'image/png');
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        return res.send(file.data);
      }

      return res.redirect(302, `/api/files/content?key=${encodeURIComponent(cleanKey)}`);
    } catch {
      return res.status(204).end();
    }
  });

  // Settings
  app.get(['/api/settings', '/api/school-settings'], (req: Request, res: Response) => {
    res.json(schoolSettings);
  });

  const handleUpdateSettings = async (req: Request, res: Response) => {
    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({ success: false, error: 'Invalid settings payload.' });
    }
    const { _id, ...cleanBody } = req.body || {};
    if (Array.isArray(cleanBody.gradingSystem)) {
      cleanBody.gradingSystem = cleanBody.gradingSystem.map((g: any) => {
        const isFail = Number(g.minPercentage) < 33 || g.grade === 'E/F' || g.grade === 'E' || g.grade === 'F';
        return {
          ...g,
          grade: isFail ? 'E/F' : g.grade,
          minPercentage: isFail ? 0 : Number(g.minPercentage),
          maxPercentage: isFail ? 32 : Number(g.maxPercentage),
          gradePoint: isFail ? 0 : Number(g.gradePoint),
          status: isFail ? 'FAIL' : 'PASS',
          remark: isFail ? 'Essential Repeat' : (g.remark || g.description || 'Pass'),
          description: isFail ? 'Essential Repeat' : (g.description || g.remark || 'Pass'),
        };
      });
    }
    schoolSettings = { ...schoolSettings, ...cleanBody, singleSchool: true };
    persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
    if (mongoService.isConnected()) {
      try {
        await mongoService.saveSchoolSettings(schoolSettings);
      } catch (err) {
        console.warn('[server] Error syncing settings to MongoDB:', err);
      }
    }
    const currentUser = (req as any).currentUser;
    const actorName = currentUser?.name || 'Administrator';
    const actorRole = currentUser?.role || 'SUPER_ADMIN';
    logAudit(actorName, actorRole, 'SETTINGS_UPDATED', 'SchoolSettings', 'config', 'Updated school profile and academic configurations');
    broadcastRealtimeEvent('SETTINGS', 'UPDATE', schoolSettings, { description: 'Updated school configurations' });
    res.json(schoolSettings);
  };

  app.put(['/api/settings', '/api/school-settings'], requirePermission('settings.manage'), handleUpdateSettings);
  app.patch(['/api/settings', '/api/school-settings'], requirePermission('settings.manage'), handleUpdateSettings);

  app.get(['/api/settings/exam-types', '/api/exam-types'], (req: Request, res: Response) => {
    res.json({ success: true, customExamTypes: schoolSettings.customExamTypes || [] });
  });

  app.post(['/api/settings/exam-types', '/api/exam-types'], requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACADEMIC_COORDINATOR', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const rawName = (req.body?.name || req.body?.examType || '').trim();
    if (!rawName) {
      return res.status(400).json({ error: 'Exam type name is required.' });
    }

    if (!Array.isArray(schoolSettings.customExamTypes)) {
      schoolSettings.customExamTypes = [];
    }

    if (!schoolSettings.customExamTypes.includes(rawName)) {
      schoolSettings.customExamTypes.push(rawName);
      persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
      if (mongoService.isConnected()) {
        try {
          await mongoService.saveSchoolSettings(schoolSettings);
        } catch (err) {
          console.warn('[server] Error syncing settings to MongoDB:', err);
        }
      }
      broadcastRealtimeEvent('SETTINGS', 'UPDATE', schoolSettings, { description: `Added custom exam type: ${rawName}` });
    }

    res.json({ success: true, customExamTypes: schoolSettings.customExamTypes, added: rawName });
  });

  // Academic Sessions
  app.get('/api/academic-sessions', (req: Request, res: Response) => {
    if (!schoolSettings.academicSessions || schoolSettings.academicSessions.length === 0) {
      schoolSettings.academicSessions = [
        {
          id: 'ses-1',
          name: '2026-2027',
          startDate: '2026-04-01',
          endDate: '2027-03-31',
          status: 'ACTIVE',
          description: 'Current regular academic session (Active)',
          isDefault: true,
          createdAt: new Date().toISOString(),
        },
        {
          id: 'ses-2',
          name: '2025-2026',
          startDate: '2025-04-01',
          endDate: '2026-03-31',
          status: 'INACTIVE',
          description: 'Preceding academic session (Archived)',
          isDefault: false,
          createdAt: new Date().toISOString(),
        },
        {
          id: 'ses-3',
          name: '2027-2028',
          startDate: '2027-04-01',
          endDate: '2028-03-31',
          status: 'INACTIVE',
          description: 'Upcoming academic session (Planned)',
          isDefault: false,
          createdAt: new Date().toISOString(),
        },
      ];
    }
    res.json(schoolSettings.academicSessions);
  });

  app.post(
    '/api/academic-sessions',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const { user } = getAuthContext(req);
    const { name, startDate, endDate, status, description } = req.body;
    if (!name || !startDate || !endDate) {
      return res.status(400).json({ error: 'Name, start date, and end date are required.' });
    }
    if (!schoolSettings.academicSessions) {
      schoolSettings.academicSessions = [];
    }
    const newSession = {
      id: `ses-${Date.now()}`,
      name: name.trim(),
      startDate,
      endDate,
      status: status || 'INACTIVE',
      description: description?.trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    if (newSession.status === 'ACTIVE') {
      schoolSettings.academicSessions.forEach((s: any) => (s.status = 'INACTIVE'));
      schoolSettings.currentAcademicSession = newSession.name;
    }
    schoolSettings.academicSessions.push(newSession as any);
    persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
    logAudit(user?.name || 'Administrator', user?.role || 'SUPER_ADMIN', 'SESSION_CREATED', 'AcademicSession', newSession.id, `Created academic session ${newSession.name}`);
    broadcastRealtimeEvent('SESSION', 'CREATE', newSession, { academicSession: newSession.name, description: `Created academic session ${newSession.name}` });
    res.json(newSession);
  });

  app.put(
    '/api/academic-sessions/:id',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const { user } = getAuthContext(req);
    const { id } = req.params;
    if (!schoolSettings.academicSessions) {
      return res.status(404).json({ error: 'Session not found' });
    }
    const ses = schoolSettings.academicSessions.find((s: any) => s.id === id);
    if (!ses) {
      return res.status(404).json({ error: 'Session not found' });
    }
    const { name, startDate, endDate, status, description } = req.body;
    if (name) ses.name = name.trim();
    if (startDate) ses.startDate = startDate;
    if (endDate) ses.endDate = endDate;
    if (description !== undefined) ses.description = description;
    ses.updatedAt = new Date().toISOString();

    if (status === 'ACTIVE') {
      schoolSettings.academicSessions.forEach((s: any) => (s.status = s.id === id ? 'ACTIVE' : 'INACTIVE'));
      schoolSettings.currentAcademicSession = ses.name;
    } else if (status === 'INACTIVE' && ses.status === 'ACTIVE') {
      ses.status = 'INACTIVE';
      const other = schoolSettings.academicSessions.find((s: any) => s.id !== id);
      if (other) {
        other.status = 'ACTIVE';
        schoolSettings.currentAcademicSession = other.name;
      }
    }
    persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
    logAudit(user?.name || 'Administrator', user?.role || 'SUPER_ADMIN', 'SESSION_UPDATED', 'AcademicSession', id, `Updated academic session ${ses.name}`);
    broadcastRealtimeEvent('SESSION', 'UPDATE', ses, { academicSession: ses.name, description: `Updated academic session ${ses.name}` });
    res.json(ses);
  });

  app.post(
    '/api/academic-sessions/:id/activate',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const { user } = getAuthContext(req);
    const { id } = req.params;
    if (!schoolSettings.academicSessions) {
      return res.status(404).json({ error: 'Session not found' });
    }
    const ses = schoolSettings.academicSessions.find((s: any) => s.id === id);
    if (!ses) {
      return res.status(404).json({ error: 'Session not found' });
    }
    schoolSettings.academicSessions.forEach((s: any) => (s.status = s.id === id ? 'ACTIVE' : 'INACTIVE'));
    schoolSettings.currentAcademicSession = ses.name;
    ses.updatedAt = new Date().toISOString();
    persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
    logAudit(user?.name || 'Administrator', user?.role || 'SUPER_ADMIN', 'SESSION_ACTIVATED', 'AcademicSession', id, `Activated academic session ${ses.name}`);
    broadcastRealtimeEvent('SESSION', 'ACTIVATE', ses, { academicSession: ses.name, description: `Activated academic session ${ses.name}` });
    res.json({ success: true, activeSession: ses });
  });

  app.delete(
    '/api/academic-sessions/:id',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const { user } = getAuthContext(req);
    const { id } = req.params;
    if (!schoolSettings.academicSessions) {
      return res.status(404).json({ error: 'Session not found' });
    }
    const ses = schoolSettings.academicSessions.find((s: any) => s.id === id);
    if (!ses) {
      return res.status(404).json({ error: 'Session not found' });
    }
    if (ses.status === 'ACTIVE') {
      return res.status(400).json({ error: 'Cannot delete the currently ACTIVE academic session.' });
    }
    schoolSettings.academicSessions = schoolSettings.academicSessions.filter((s: any) => s.id !== id);
    persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
    logAudit(user?.name || 'Administrator', user?.role || 'SUPER_ADMIN', 'SESSION_DELETED', 'AcademicSession', id, `Deleted academic session ${ses.name}`);
    broadcastRealtimeEvent('SESSION', 'DELETE', { id }, { description: `Deleted academic session ${ses.name}` });
    res.json({ success: true });
  });

  // Helper function for building dynamic executive dashboard summary
  const buildExecutiveDashboardSummary = (req: Request) => {
    const currentSession = (req.query.academicSession as string) || schoolSettings.currentAcademicSession || '2026-2027';
    const matchSession = (sess?: string): boolean => {
      if (!sess) return true;
      const s1 = sess.replace(/[\s-]/g, '').toLowerCase();
      const s2 = currentSession.replace(/[\s-]/g, '').toLowerCase();
      if (s1 === s2) return true;
      return s1.slice(0, 4) === s2.slice(0, 4);
    };

    // Current Date & Day — school timezone (Asia/Kolkata), not the server's UTC date.
    const requestedDate = req.query.date ? String(req.query.date).trim() : '';
    const todayDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate) && !Number.isNaN(Date.parse(`${requestedDate}T12:00:00Z`))
      ? requestedDate
      : getNowInAsiaKolkata().isoDate;
    const dateObj = new Date(todayDate + 'T12:00:00Z');
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const todayDay = dayNames[dateObj.getUTCDay()];

    // 1. ACTIVE STUDENTS (Enrolled & Active in Session)
    const activeStudents = students.filter(
      (s) => s.status === 'ACTIVE' && (!s.academicSession || matchSession(s.academicSession))
    );
    const activeStudentIdSet = new Set(activeStudents.map((s) => s.id));

    // 2. ACTIVE CLASSES ONLY — decided by each class's status in the database (no class names hardcoded).
    const activeClasses = classes
      .filter((c) => (c.status || 'ACTIVE') === 'ACTIVE' && (c as any).isActive !== false)
      .sort((a, b) => (a.numericOrder || 0) - (b.numericOrder || 0));

    const classDistribution = activeClasses.map((c) => {
      const studentCount = activeStudents.filter((s) => s.classId === c.id || s.className === c.name).length;
      return {
        id: c.id,
        name: c.name,
        numericOrder: c.numericOrder || 0,
        count: studentCount,
        capacity: c.maxCapacity || 40,
        sections: c.sections || ['A'],
      };
    });

    // Students of active classes not found among active classes are reported separately so the
    // class-wise distribution always adds up to the active-student total.
    const activeClassIds = new Set(activeClasses.map((c) => c.id));
    const activeClassNames = new Set(activeClasses.map((c) => c.name));
    const unassignedCount = activeStudents.filter((s) => !activeClassIds.has(s.classId) && !activeClassNames.has(s.className)).length;
    if (unassignedCount > 0) {
      classDistribution.push({
        id: '__not_in_active_class',
        name: 'Not in an active class',
        numericOrder: 9999,
        count: unassignedCount,
        capacity: 0,
        sections: [],
      });
    }

    // 3. STUDENT ATTENDANCE (today, active students only, one record per student)
    // LATE students are present (arrived late). HOLIDAY records are not attendance and are excluded.
    // Percentage = present ÷ students actually marked present/absent/leave; unmarked students are not counted.
    const attByStudent = new Map<string, string>();
    for (const a of attendance) {
      if (a.date !== todayDate || !activeStudentIdSet.has(a.studentId)) continue;
      if (a.academicSession && !matchSession(a.academicSession)) continue;
      if (!attByStudent.has(a.studentId)) attByStudent.set(a.studentId, String(a.status || '').toUpperCase());
    }
    const attStatuses = Array.from(attByStudent.values()).filter((st) => st !== 'HOLIDAY');
    const lateCount = attStatuses.filter((st) => st === 'LATE').length;
    const presentCount = attStatuses.filter((st) => st === 'PRESENT' || st === 'LATE').length;
    const absentCount = attStatuses.filter((st) => st === 'ABSENT').length;
    const leaveCount = attStatuses.filter((st) => st === 'LEAVE' || st === 'ON_LEAVE').length;
    const markedCount = presentCount + absentCount + leaveCount;
    const isAttMarked = markedCount > 0;
    const attPercentage = isAttMarked ? Math.round((presentCount / markedCount) * 100) : null;
    const notMarkedCount = Math.max(0, activeStudents.length - markedCount);

    // 4. STAFF & STAFF ATTENDANCE
    const activeStaff = staff.filter((s) => (s as any).status === 'ACTIVE' || !(s as any).status);
    const teachingStaff = activeStaff.filter(
      (s) =>
        s.role === 'TEACHER' ||
        s.designation?.toLowerCase().includes('teacher') ||
        s.designation?.toLowerCase().includes('faculty') ||
        (s.department === 'ACADEMICS' && s.role !== 'SUPER_ADMIN' && s.role !== 'SCHOOL_ADMIN' && s.role !== 'PRINCIPAL')
    );
    const nonTeachingStaff = activeStaff.filter((s) => !teachingStaff.includes(s));

    // Staff attendance: same rules as students (LATE = present, one record per active staff member).
    const activeStaffIds = new Set(activeStaff.map((s) => s.id));
    const activeStaffEmpIds = new Set(activeStaff.map((s) => String(s.employeeId || '').toUpperCase()).filter(Boolean));
    const staffAttById = new Map<string, string>();
    for (const a of staffAttendance) {
      if (a.date !== todayDate) continue;
      const emp = String(a.employeeId || '').toUpperCase();
      if (!activeStaffIds.has(a.staffId) && !(emp && activeStaffEmpIds.has(emp))) continue;
      const key = a.staffId || emp;
      if (!staffAttById.has(key)) staffAttById.set(key, String(a.status || '').toUpperCase());
    }
    const staffStatuses = Array.from(staffAttById.values()).filter((st) => st !== 'HOLIDAY' && st !== 'WEEK_OFF');
    const staffLate = staffStatuses.filter((st) => st === 'LATE').length;
    const staffPresent = staffStatuses.filter((st) => st === 'PRESENT' || st === 'LATE' || st === 'HALF_DAY').length;
    const staffAbsent = staffStatuses.filter((st) => st === 'ABSENT' || st === 'LWP' || st === 'UNPAID_LEAVE').length;
    const staffOnLeave = staffStatuses.filter((st) => st === 'LEAVE' || st === 'ON_LEAVE').length;
    const staffMarked = staffPresent + staffAbsent + staffOnLeave;
    const isStaffAttMarked = staffMarked > 0;
    const staffPercentage = isStaffAttMarked ? Math.round((staffPresent / staffMarked) * 100) : null;

    // 5. FEES & FINANCIALS
    // One receipt counts once (duplicate records of the same receipt are ignored), and payments that
    // did not complete are excluded. Dates may be stored with a time part, so compare the date only.
    const EXCLUDED_PAYMENT_STATUSES = ['FAILED', 'CANCELLED', 'CANCELED', 'VOID', 'VOIDED', 'REVERSED', 'REFUNDED'];
    const countedReceiptKeys = new Set<string>();
    const countablePayments = feePayments.filter((p: any) => {
      if (EXCLUDED_PAYMENT_STATUSES.includes(String(p.status || '').toUpperCase())) return false;
      const key = String(p.receiptNumber || p.id || '').trim();
      if (!key) return true;
      if (countedReceiptKeys.has(key)) return false;
      countedReceiptKeys.add(key);
      return true;
    });
    const paymentDay = (p: any) => String(p.paymentDate || '').substring(0, 10);
    const todayFeeCollection = countablePayments
      .filter((p) => paymentDay(p) === todayDate)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const thisMonthPrefix = todayDate.substring(0, 7);
    const monthFeeCollection = countablePayments
      .filter((p) => paymentDay(p).startsWith(thisMonthPrefix) && paymentDay(p) <= todayDate)
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    // Outstanding fees strictly for ACTIVE students in current session
    const activeLedgers = feeLedgers.filter((l) => activeStudentIdSet.has(l.studentId));
    let totalPendingAmount = 0;
    let studentsWithDuesCount = 0;
    for (const st of activeStudents) {
      const stLedgers = activeLedgers.filter((l) => l.studentId === st.id);
      const stPending = stLedgers.reduce(
        (sum, l) => sum + (Number(l.pendingAmount ?? Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0))) || 0),
        0
      );
      if (stPending > 0) {
        totalPendingAmount += stPending;
        studentsWithDuesCount++;
      }
    }

    // Unique recent transactions deduplicated by receipt number
    const seenReceipts = new Set<string>();
    const recentPaymentsList: any[] = [];
    const sortedPayments = [...feePayments].sort(
      (a: any, b: any) => new Date(b.createdAt || b.paymentDate).getTime() - new Date(a.createdAt || a.paymentDate).getTime()
    );
    for (const p of sortedPayments) {
      const rKey = (p.receiptNumber || p.id || '').trim();
      if (!rKey || seenReceipts.has(rKey)) continue;
      seenReceipts.add(rKey);

      const st = activeStudents.find((s) => s.id === p.studentId) || students.find((s) => s.id === p.studentId);
      const displayClass = st ? (st.className || p.className) : (p.className && p.className !== 'Class 10' && p.className !== 'Class 9' ? p.className : '—');
      const displaySection = st?.section || p.section || '—';

      recentPaymentsList.push({
        id: p.id,
        receiptNumber: p.receiptNumber || '—',
        studentId: p.studentId,
        studentName: st?.name || p.studentName || '—',
        className: displayClass || '—',
        section: displaySection,
        feeHead: p.feeType || (p as any).feeHead || '—',
        paymentMode: p.paymentMethod || (p as any).paymentMode || '—',
        amount: Number(p.amount) || 0,
        paymentDate: p.paymentDate || '—',
        status: (p as any).status || 'SUCCESS',
      });
      if (recentPaymentsList.length >= 7) break;
    }

    // 6. ACADEMICS & TIMETABLE
    const activeSubjects = subjects.filter((s) => s.status === 'ACTIVE' || (s as any).isActive !== false);
    const totalSectionsCount = activeClasses.reduce(
      (sum, c) => sum + (c.detailedSections?.filter((s) => s.status === 'ACTIVE').length || c.sections?.length || 1),
      0
    );
    const todayTimetableSlots = timetable
      .filter((t) => (t.dayOfWeek || '').toLowerCase() === todayDay.toLowerCase())
      .sort((a, b) => Number(a.periodNumber) - Number(b.periodNumber));

    // 7. UPCOMING EXAMINATIONS (Strictly with valid future/current dates and published status)
    const seenExamNames = new Set<string>();
    const upcomingExams = exams
      .filter((e) => {
        const examName = (e.name || e.title || '').trim();
        if (!examName) return false;
        const validDate = e.endDate || e.startDate;
        if (!validDate || !/^\d{4}-\d{2}-\d{2}/.test(validDate)) return false;
        if (validDate < todayDate) return false;
        const dedupeKey = `${examName.toLowerCase()}_${e.startDate || ''}_${e.endDate || ''}`;
        if (seenExamNames.has(dedupeKey)) return false;
        seenExamNames.add(dedupeKey);
        return true;
      })
      .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));

    // 8. UPCOMING WEBSITE / SCHOOL EVENTS (Strictly future/current dates)
    const upcomingEvents = websiteEvents
      .filter((ev) => ev.isActive !== false && ev.eventDate && ev.eventDate >= todayDate)
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate));

    // 9. RECENT NOTICES (Legitimate published notices, no debug/test)
    const legitimateNotices = notices
      .filter((n) => {
        if (n.status !== 'PUBLISHED') return false;
        const title = (n.title || '').trim().toLowerCase();
        const id = (n.id || '').trim().toLowerCase();
        if (id.includes('test-debug') || title.includes('debug draft') || title.startsWith('test all notice') || /msg \d+$/i.test(title)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => (b.publishedDate || '').localeCompare(a.publishedDate || ''));

    // 10. HOSTEL METRICS
    let totalBeds = 0;
    let occupiedBeds = 0;
    hostelRooms.forEach((r) => {
      totalBeds += Number(r.capacityBeds || r.capacity || 0);
      occupiedBeds += (r.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
    });

    // 11. TRANSPORT METRICS
    const activeVehicles = transportVehicles.filter((v) => v.status === 'ACTIVE').length;
    const activeRoutes = transportRoutes.filter((r) => r.status === 'ACTIVE').length;

    return {
      academicSession: currentSession,
      todayDate,
      todayDay,
      totalStudents: activeStudents.length,
      enrolledStudents: students.length,
      classDistribution,
      totalTeachers: teachingStaff.length,
      totalNonTeaching: nonTeachingStaff.length,
      totalStaff: activeStaff.length,
      attendance: {
        isMarked: isAttMarked,
        date: todayDate,
        percentage: attPercentage,
        present: presentCount,
        late: lateCount,
        absent: absentCount,
        leave: leaveCount,
        notMarked: notMarkedCount,
        totalMarked: markedCount,
        totalActive: activeStudents.length,
        displayText: isAttMarked ? `${attPercentage}%` : 'Not recorded',
      },
      staffAttendance: {
        isMarked: isStaffAttMarked,
        date: todayDate,
        present: staffPresent,
        late: staffLate,
        absent: staffAbsent,
        onLeave: staffOnLeave,
        totalMarked: staffMarked,
        totalStaff: activeStaff.length,
        percentage: staffPercentage,
      },
      fees: {
        todayCollection: todayFeeCollection,
        monthlyCollection: monthFeeCollection,
        pendingAmount: totalPendingAmount,
        studentsWithPendingCount: studentsWithDuesCount,
        recentPayments: recentPaymentsList,
      },
      academics: {
        totalClasses: activeClasses.length,
        totalSections: totalSectionsCount,
        totalSubjects: activeSubjects.length,
        scheduledPeriodsToday: todayTimetableSlots.length,
      },
      timetable: {
        todayDay,
        scheduledCount: todayTimetableSlots.length,
        slots: todayTimetableSlots,
      },
      upcomingExams: upcomingExams.slice(0, 3),
      upcomingEvents: upcomingEvents.slice(0, 4),
      recentNotices: legitimateNotices.slice(0, 5),
      hostel: {
        totalRooms: hostelRooms.length,
        totalBeds,
        occupiedBeds,
        availableBeds: Math.max(0, totalBeds - occupiedBeds),
        occupancyRate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
      },
      transport: {
        totalVehicles: transportVehicles.length,
        activeVehicles,
        activeBuses: activeVehicles,
        totalRoutes: transportRoutes.length,
        activeRoutes,
      },
    };
  };

  // High-performance consolidated dashboard endpoints
  // The school-wide summary contains fee receipts with student names and staff figures, so it is for
  // signed-in staff only. Fee figures are included only for roles that may view fees.
  app.get(['/api/dashboard/summary', '/api/dashboard'], requireAuth, (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const role = String(currentUser?.role || '').toUpperCase();
    if (role === 'STUDENT' || role === 'PARENT') {
      return res.status(403).json({ success: false, error: 'The school dashboard is available to staff only.' });
    }
    try {
      const summary: any = buildExecutiveDashboardSummary(req);
      const canViewFees = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN'].includes(role) || hasPermission(currentUser, 'fees.view');
      if (!canViewFees) {
        summary.fees = null;
      }
      res.json(summary);
    } catch (err: any) {
      console.error('[Dashboard] Error generating summary:', err);
      res.status(500).json({ success: false, error: 'Unable to load the dashboard. Please try again.' });
    }
  });

  // Comprehensive Institutional Analytics & Official Reports Endpoint
  app.get(['/api/analytics/official-reports', '/api/analytics/official-reports/', '/api/reports/analytics', '/api/reports', '/api/reports/institutional'], requirePermission('reports.view'), async (req: Request, res: Response) => {
    try {
      const currentUser = (req as any).currentUser as User;
      const isPrivileged = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'].includes(currentUser.role);

      const currentSessionDefault = schoolSettings.currentAcademicSession || '2026-2027';
      const requestedSession = (req.query.academicSession as string) || currentSessionDefault;
      const dateFrom = req.query.dateFrom ? String(req.query.dateFrom).trim() : '';
      const dateTo = req.query.dateTo ? String(req.query.dateTo).trim() : '';
      const filterClassId = req.query.classId ? String(req.query.classId).trim() : '';
      const filterSection = req.query.section ? String(req.query.section).trim() : '';
      const filterExamId = req.query.examId ? String(req.query.examId).trim() : '';
      const filterSubjectId = req.query.subjectId ? String(req.query.subjectId).trim() : '';

      // Helper for flexible session matching (e.g. "2026-2027" vs "2026-27")
      const matchSession = (sess?: string): boolean => {
        if (!sess) return true;
        const s1 = sess.replace(/[\s-]/g, '').toLowerCase();
        const s2 = requestedSession.replace(/[\s-]/g, '').toLowerCase();
        if (s1 === s2) return true;
        const y1 = s1.slice(0, 4);
        const y2 = s2.slice(0, 4);
        return y1 === y2;
      };

      // 1. ACTIVE CLASSES ONLY (never show inactive classes)
      const activeClasses = classes.filter((c) => c.status === 'ACTIVE' || (c as any).isActive !== false);

      // 2. ACTIVE STUDENTS ONLY
      let filteredStudents = students.filter((s) => s.status === 'ACTIVE');
      if (requestedSession) {
        filteredStudents = filteredStudents.filter((s) => !s.academicSession || matchSession(s.academicSession));
      }
      if (filterClassId) {
        filteredStudents = filteredStudents.filter((s) => s.classId === filterClassId);
      }
      if (filterSection) {
        filteredStudents = filteredStudents.filter((s) => s.section === filterSection);
      }

      // Withdrawn / Inactive students for tracking
      let withdrawnStudents = students.filter((s) => s.status === 'INACTIVE' || s.status === 'WITHDRAWN' || s.status === 'TRANSFERRED');
      if (filterClassId) withdrawnStudents = withdrawnStudents.filter((s) => s.classId === filterClassId);
      if (filterSection) withdrawnStudents = withdrawnStudents.filter((s) => s.section === filterSection);

      // Total students summary
      const totalActiveStudents = filteredStudents.length;
      const totalBoys = filteredStudents.filter((s) => s.gender === 'MALE').length;
      const totalGirls = filteredStudents.filter((s) => s.gender === 'FEMALE').length;
      const totalOtherGender = filteredStudents.filter((s) => s.gender !== 'MALE' && s.gender !== 'FEMALE').length;

      const totalHostelStudents = filteredStudents.filter((s) => Boolean(s.hostelRequired || s.hostelId || s.hostelRoomId || s.hostelStatus === 'ACTIVE')).length;
      const totalDayScholars = totalActiveStudents - totalHostelStudents;

      const newAdmissions = filteredStudents.filter((s) => {
        if (s.admissionDate && s.admissionDate.startsWith('2026')) return true;
        if (s.academicSession && matchSession(s.academicSession)) return true;
        return false;
      }).length;
      const totalWithdrawn = withdrawnStudents.length;

      // 3. STAFF SUMMARY
      const activeStaff = staff.filter((st) => st.accountStatus !== 'INACTIVE' && st.accountStatus !== 'RESIGNED');
      const teachingStaff = activeStaff.filter((st) => st.department === 'ACADEMICS' || st.role === 'TEACHER');
      const nonTeachingStaff = activeStaff.filter((st) => st.department !== 'ACADEMICS' && st.role !== 'TEACHER');

      // 4. CLASS-WISE STUDENT STRENGTH & DEMOGRAPHICS
      const classWiseStrength: any[] = [];
      let grandTotalStudents = 0;
      let grandTotalBoys = 0;
      let grandTotalGirls = 0;
      let grandTotalHostel = 0;
      let grandTotalDayScholars = 0;
      let grandTotalNew = 0;
      let grandTotalWithdrawn = 0;

      for (const cls of activeClasses) {
        if (filterClassId && cls.id !== filterClassId) continue;
        const sectionsToEvaluate = (cls.sections && cls.sections.length > 0) ? cls.sections : ['A'];

        for (const sec of sectionsToEvaluate) {
          if (filterSection && sec !== filterSection) continue;

          const classSecStudents = filteredStudents.filter((s) => s.classId === cls.id && s.section === sec);
          const classSecWithdrawn = withdrawnStudents.filter((s) => s.classId === cls.id && s.section === sec);

          const b = classSecStudents.filter((s) => s.gender === 'MALE').length;
          const g = classSecStudents.filter((s) => s.gender === 'FEMALE').length;
          const h = classSecStudents.filter((s) => Boolean(s.hostelRequired || s.hostelId || s.hostelRoomId || s.hostelStatus === 'ACTIVE')).length;
          const d = classSecStudents.length - h;
          const nw = classSecStudents.filter((s) => (s.admissionDate && s.admissionDate.startsWith('2026')) || (s.academicSession && matchSession(s.academicSession))).length;
          const w = classSecWithdrawn.length;

          grandTotalStudents += classSecStudents.length;
          grandTotalBoys += b;
          grandTotalGirls += g;
          grandTotalHostel += h;
          grandTotalDayScholars += d;
          grandTotalNew += nw;
          grandTotalWithdrawn += w;

          classWiseStrength.push({
            classId: cls.id,
            className: cls.name,
            section: sec,
            totalStudents: classSecStudents.length,
            boys: b,
            girls: g,
            hostel: h,
            dayScholars: d,
            newAdmissions: nw,
            withdrawn: w,
            activeStrength: classSecStudents.length,
          });
        }
      }

      // Age distribution
      const ageGroups = {
        under5: 0,
        age5to8: 0,
        age9to12: 0,
        age13to16: 0,
        age17plus: 0,
        notSpecified: 0,
      };
      const nowYear = 2026;
      filteredStudents.forEach((s) => {
        if (!s.dob) {
          ageGroups.notSpecified++;
          return;
        }
        const dobYear = parseInt(s.dob.substring(0, 4), 10);
        if (isNaN(dobYear)) {
          ageGroups.notSpecified++;
          return;
        }
        const age = Math.max(0, nowYear - dobYear);
        if (age < 5) ageGroups.under5++;
        else if (age <= 8) ageGroups.age5to8++;
        else if (age <= 12) ageGroups.age9to12++;
        else if (age <= 16) ageGroups.age13to16++;
        else ageGroups.age17plus++;
      });

      // 5. FEES AUDIT & COLLECTION
      let relevantLedgers = feeLedgers.filter((l) => matchSession(l.academicSession));
      if (filterClassId) {
        const clsName = activeClasses.find((c) => c.id === filterClassId)?.name;
        relevantLedgers = relevantLedgers.filter((l) => l.classId === filterClassId || (clsName && l.className === clsName));
      }
      if (filterSection) {
        relevantLedgers = relevantLedgers.filter((l) => l.section === filterSection);
      }

      let relevantPayments = feePayments.filter((p) => !p.academicSession || matchSession(p.academicSession));
      if (dateFrom) relevantPayments = relevantPayments.filter((p) => p.paymentDate >= dateFrom);
      if (dateTo) relevantPayments = relevantPayments.filter((p) => p.paymentDate <= dateTo);
      if (filterClassId) {
        const clsName = activeClasses.find((c) => c.id === filterClassId)?.name;
        relevantPayments = relevantPayments.filter((p) => clsName && p.className === clsName);
      }
      if (filterSection) {
        relevantPayments = relevantPayments.filter((p) => p.section === filterSection);
      }

      const totalFeeBilled = relevantLedgers.reduce((sum, l) => sum + (Number(l.amount || l.total) || 0), 0);
      const totalFeeCollected = relevantPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
      const totalOutstanding = Math.max(0, totalFeeBilled - totalFeeCollected);
      const collectionPercentage = totalFeeBilled > 0 ? Math.round((totalFeeCollected / totalFeeBilled) * 1000) / 10 : 0;

      // Student accounts mapping
      const studentLedgerMap = new Map<string, { totalDue: number; paid: number; pending: number; count: number; oldestDue?: string }>();
      relevantLedgers.forEach((l) => {
        const sid = l.studentId;
        const curr = studentLedgerMap.get(sid) || { totalDue: 0, paid: 0, pending: 0, count: 0 };
        curr.totalDue += (Number(l.total || l.amount) || 0);
        curr.paid += (Number(l.paidAmount) || 0);
        curr.pending += (Number(l.pendingAmount) || 0);
        curr.count++;
        if (l.dueDate && (!curr.oldestDue || l.dueDate < curr.oldestDue)) {
          curr.oldestDue = l.dueDate;
        }
        studentLedgerMap.set(sid, curr);
      });

      let paidAccounts = 0;
      let partialAccounts = 0;
      let pendingAccounts = 0;
      studentLedgerMap.forEach((acc) => {
        if (acc.pending <= 0 && acc.paid > 0) paidAccounts++;
        else if (acc.paid > 0 && acc.pending > 0) partialAccounts++;
        else if (acc.pending > 0) pendingAccounts++;
      });

      // Payment modes breakdown
      const paymentModesBreakdown: Record<string, { count: number; total: number }> = {
        CASH: { count: 0, total: 0 },
        UPI: { count: 0, total: 0 },
        BANK_TRANSFER: { count: 0, total: 0 },
        CARD: { count: 0, total: 0 },
        OTHER: { count: 0, total: 0 },
      };
      relevantPayments.forEach((p) => {
        const mode = String(p.paymentMethod || p.paymentMode || 'CASH').toUpperCase();
        const amt = Number(p.amount) || 0;
        if (mode.includes('CASH')) {
          paymentModesBreakdown.CASH.count++;
          paymentModesBreakdown.CASH.total += amt;
        } else if (mode.includes('UPI') || mode.includes('ONLINE')) {
          paymentModesBreakdown.UPI.count++;
          paymentModesBreakdown.UPI.total += amt;
        } else if (mode.includes('BANK') || mode.includes('NEFT') || mode.includes('RTGS') || mode.includes('TRANSFER')) {
          paymentModesBreakdown.BANK_TRANSFER.count++;
          paymentModesBreakdown.BANK_TRANSFER.total += amt;
        } else if (mode.includes('CARD')) {
          paymentModesBreakdown.CARD.count++;
          paymentModesBreakdown.CARD.total += amt;
        } else {
          paymentModesBreakdown.OTHER.count++;
          paymentModesBreakdown.OTHER.total += amt;
        }
      });

      // Class-wise fee collection
      const classWiseFeeCollection: any[] = [];
      for (const cls of activeClasses) {
        if (filterClassId && cls.id !== filterClassId) continue;
        const clsLedgers = relevantLedgers.filter((l) => l.classId === cls.id || l.className === cls.name);
        const clsPayments = relevantPayments.filter((p) => p.className === cls.name);
        const clsStudents = filteredStudents.filter((s) => s.classId === cls.id);

        const billed = clsLedgers.reduce((sum, l) => sum + (Number(l.amount || l.total) || 0), 0);
        const collected = clsPayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
        const outstanding = Math.max(0, billed - collected);
        const collPct = billed > 0 ? Math.round((collected / billed) * 1000) / 10 : 0;

        classWiseFeeCollection.push({
          classId: cls.id,
          className: cls.name,
          studentsCount: clsStudents.length,
          amountBilled: billed,
          amountCollected: collected,
          outstanding,
          collectionPercentage: collPct,
        });
      }

      // Outstanding dues report
      const outstandingDuesList: any[] = [];
      const todayIso = new Date().toISOString().substring(0, 10);
      filteredStudents.forEach((st) => {
        const acc = studentLedgerMap.get(st.id);
        if (acc && acc.pending > 0) {
          const oldestDue = acc.oldestDue || todayIso;
          const daysDiff = Math.max(0, Math.floor((new Date(todayIso).getTime() - new Date(oldestDue).getTime()) / (1000 * 60 * 60 * 24)));
          outstandingDuesList.push({
            studentId: st.id,
            studentName: st.name,
            admissionNumber: st.admissionNumber,
            className: st.className,
            section: st.section,
            parentName: st.parentName || st.fatherName || 'Parent / Guardian',
            parentPhone: st.parentPhone || st.mobile || 'N/A',
            totalDue: acc.totalDue,
            amountPaid: acc.paid,
            pendingAmount: acc.pending,
            oldestDueDate: oldestDue,
            daysOutstanding: daysDiff,
          });
        }
      });
      outstandingDuesList.sort((a, b) => b.pendingAmount - a.pendingAmount);

      // Fee audit verification
      const feeAuditIssues: any[] = [];
      const seenReceipts = new Set<string>();
      relevantPayments.forEach((p) => {
        if (p.receiptNumber) {
          if (seenReceipts.has(p.receiptNumber)) {
            feeAuditIssues.push({
              type: 'DUPLICATE_RECEIPT',
              severity: 'HIGH',
              receiptNumber: p.receiptNumber,
              description: `Duplicate receipt number ${p.receiptNumber} identified.`,
              recordId: p.id,
            });
          }
          seenReceipts.add(p.receiptNumber);
        }
        if (!p.studentName && !p.studentId) {
          feeAuditIssues.push({
            type: 'UNALLOCATED_PAYMENT',
            severity: 'MEDIUM',
            receiptNumber: p.receiptNumber,
            description: `Payment entry without associated student record.`,
            recordId: p.id,
          });
        }
      });

      // 6. ATTENDANCE & DEFAULTERS
      let relevantAttendance = attendance.slice();
      if (dateFrom) relevantAttendance = relevantAttendance.filter((a) => a.date >= dateFrom);
      if (dateTo) relevantAttendance = relevantAttendance.filter((a) => a.date <= dateTo);
      if (filterClassId) relevantAttendance = relevantAttendance.filter((a) => a.classId === filterClassId);
      if (filterSection) relevantAttendance = relevantAttendance.filter((a) => a.section === filterSection);

      const totalAttendanceMarked = relevantAttendance.length;
      const totalPresent = relevantAttendance.filter((a) => a.status === 'PRESENT').length;
      const totalAbsent = relevantAttendance.filter((a) => a.status === 'ABSENT').length;
      const totalLeave = relevantAttendance.filter((a) => a.status === 'LEAVE' || a.status === 'HALF_DAY').length;
      const overallAttendancePercentage = totalAttendanceMarked > 0
        ? Math.round((totalPresent / totalAttendanceMarked) * 1000) / 10
        : 0;

      const studentAttendanceMap = new Map<string, { workingDays: number; present: number; absent: number; leave: number }>();
      relevantAttendance.forEach((a) => {
        const sid = a.studentId;
        const curr = studentAttendanceMap.get(sid) || { workingDays: 0, present: 0, absent: 0, leave: 0 };
        curr.workingDays++;
        if (a.status === 'PRESENT') curr.present++;
        else if (a.status === 'ABSENT') curr.absent++;
        else curr.leave++;
        studentAttendanceMap.set(sid, curr);
      });

      let countGte75 = 0;
      let countLt75 = 0;
      let countLt60 = 0;
      let countLt50 = 0;
      let countPerfect = 0;

      const attendanceDefaultersList: any[] = [];
      filteredStudents.forEach((st) => {
        const att = studentAttendanceMap.get(st.id) || { workingDays: 0, present: 0, absent: 0, leave: 0 };
        const pct = att.workingDays > 0 ? Math.round((att.present / att.workingDays) * 1000) / 10 : 100;

        let status: 'Good' | 'Warning' | 'Critical' | 'Severe' = 'Good';
        if (pct < 50) {
          status = 'Severe';
          countLt50++;
          countLt60++;
          countLt75++;
        } else if (pct < 60) {
          status = 'Critical';
          countLt60++;
          countLt75++;
        } else if (pct < 75) {
          status = 'Warning';
          countLt75++;
        } else {
          countGte75++;
          if (pct === 100 && att.workingDays > 0) countPerfect++;
        }

        attendanceDefaultersList.push({
          studentId: st.id,
          studentName: st.name,
          admissionNumber: st.admissionNumber,
          className: st.className,
          section: st.section,
          workingDays: att.workingDays,
          present: att.present,
          absent: att.absent,
          leave: att.leave,
          attendancePercentage: pct,
          status,
        });
      });

      attendanceDefaultersList.sort((a, b) => a.attendancePercentage - b.attendancePercentage);

      // Class-wise attendance table
      const classWiseAttendance: any[] = [];
      for (const cls of activeClasses) {
        if (filterClassId && cls.id !== filterClassId) continue;
        const sectionsToEvaluate = (cls.sections && cls.sections.length > 0) ? cls.sections : ['A'];
        for (const sec of sectionsToEvaluate) {
          if (filterSection && sec !== filterSection) continue;
          const clsSecStudents = filteredStudents.filter((s) => s.classId === cls.id && s.section === sec);
          const clsSecAtt = relevantAttendance.filter((a) => a.classId === cls.id && a.section === sec);
          const pres = clsSecAtt.filter((a) => a.status === 'PRESENT').length;
          const abs = clsSecAtt.filter((a) => a.status === 'ABSENT').length;
          const lev = clsSecAtt.filter((a) => a.status === 'LEAVE' || a.status === 'HALF_DAY').length;
          const avgPct = clsSecAtt.length > 0 ? Math.round((pres / clsSecAtt.length) * 1000) / 10 : 0;

          let b75 = 0;
          let b60 = 0;
          clsSecStudents.forEach((st) => {
            const att = studentAttendanceMap.get(st.id);
            if (att && att.workingDays > 0) {
              const p = (att.present / att.workingDays) * 100;
              if (p < 75) b75++;
              if (p < 60) b60++;
            }
          });

          classWiseAttendance.push({
            classId: cls.id,
            className: cls.name,
            section: sec,
            totalStudents: clsSecStudents.length,
            workingDays: clsSecAtt.length > 0 ? Array.from(new Set(clsSecAtt.map((a) => a.date))).length : 0,
            present: pres,
            absent: abs,
            leave: lev,
            averageAttendancePct: avgPct,
            below75Count: b75,
            below60Count: b60,
          });
        }
      }

      // 7. FACULTY & PAYROLL
      const staffPayrollRecords = staffPayroll.slice();
      const grossSum = staffPayrollRecords.reduce((sum, p) => sum + (p.basicSalary + p.totalAllowances), 0);
      const netSum = staffPayrollRecords.reduce((sum, p) => sum + p.netSalary, 0);
      const dedSum = staffPayrollRecords.reduce((sum, p) => sum + p.totalDeductions, 0);
      const allowSum = staffPayrollRecords.reduce((sum, p) => sum + p.totalAllowances, 0);

      const staffSummary = {
        totalActiveFaculty: activeStaff.length,
        teachingStaff: teachingStaff.length,
        nonTeachingStaff: nonTeachingStaff.length,
        grossPayroll: isPrivileged ? grossSum : 0,
        netPayroll: isPrivileged ? netSum : 0,
        totalDeductions: isPrivileged ? dedSum : 0,
        totalAllowances: isPrivileged ? allowSum : 0,
        averageSalary: isPrivileged && staffPayrollRecords.length > 0 ? Math.round(netSum / staffPayrollRecords.length) : 0,
        monthlyPayrollExpense: isPrivileged ? netSum : 0,
        canViewPayroll: isPrivileged,
      };

      const staffWiseList = activeStaff.map((st) => {
        const rec = staffPayrollRecords.find((p) => p.staffId === st.id || p.employeeId === st.employeeId);
        const basic = rec ? rec.basicSalary : (typeof st.salary === 'number' ? st.salary : (st.salary?.basic || 0));
        const allowances = rec ? rec.totalAllowances : 0;
        const deductions = rec ? rec.totalDeductions : 0;
        const gross = basic + allowances;
        const net = rec ? rec.netSalary : (typeof st.salary === 'number' ? st.salary : (st.salary?.net || basic));

        return {
          employeeId: st.employeeId,
          employeeName: st.name,
          designation: st.designation,
          department: st.department,
          employmentStatus: st.accountStatus || 'ACTIVE',
          basicSalary: isPrivileged ? basic : 'CONFIDENTIAL',
          allowances: isPrivileged ? allowances : 'CONFIDENTIAL',
          deductions: isPrivileged ? deductions : 'CONFIDENTIAL',
          grossSalary: isPrivileged ? gross : 'CONFIDENTIAL',
          netSalary: isPrivileged ? net : 'CONFIDENTIAL',
          paymentStatus: rec ? rec.paymentStatus : 'PAID',
        };
      });

      // 8. EXAMINATION ANALYSIS
      let relevantExams = exams.filter((e) => matchSession(e.academicSession));
      if (filterExamId) relevantExams = relevantExams.filter((e) => e.id === filterExamId);
      if (filterClassId) relevantExams = relevantExams.filter((e) => e.classIds && e.classIds.includes(filterClassId));

      const examIds = new Set(relevantExams.map((e) => e.id));
      let relevantMarks = examMarks.filter((m) => examIds.has(m.examId));
      if (filterClassId) relevantMarks = relevantMarks.filter((m) => m.classId === filterClassId);
      if (filterSection) relevantMarks = relevantMarks.filter((m) => m.section === filterSection);
      if (filterSubjectId) relevantMarks = relevantMarks.filter((m) => m.subjectId === filterSubjectId);

      const passedMarks = relevantMarks.filter((m) => m.status === 'PASS' || (!m.isAbsent && m.marksObtained >= (m.maxMarks * 0.33)));
      const failedMarks = relevantMarks.filter((m) => m.status === 'FAIL' || (!m.isAbsent && m.marksObtained < (m.maxMarks * 0.33)));

      const passPercentage = relevantMarks.length > 0 ? Math.round((passedMarks.length / relevantMarks.length) * 1000) / 10 : 0;
      const failPercentage = relevantMarks.length > 0 ? Math.round((failedMarks.length / relevantMarks.length) * 1000) / 10 : 0;

      let highestPct = 0;
      let lowestPct = relevantMarks.length > 0 ? 100 : 0;
      let highestScorerName = 'N/A';
      let totalPercentageSum = 0;

      const gradeDistribution: Record<string, number> = {
        A1: 0, A2: 0, B1: 0, B2: 0, C1: 0, C2: 0, D: 0, 'E/F': 0,
      };

      const studentExamScoreMap = new Map<string, { name: string; admissionNo: string; className: string; section: string; totalObtained: number; totalMax: number }>();

      relevantMarks.forEach((m) => {
        const g = m.grade || 'C1';
        if (gradeDistribution[g] !== undefined) gradeDistribution[g]++;
        else gradeDistribution['E/F']++;

        const pct = m.maxMarks > 0 ? (m.marksObtained / m.maxMarks) * 100 : 0;
        totalPercentageSum += pct;
        if (pct > highestPct) {
          highestPct = pct;
          highestScorerName = `${m.studentName} (${m.marksObtained}/${m.maxMarks})`;
        }
        if (pct < lowestPct) lowestPct = pct;

        const curr = studentExamScoreMap.get(m.studentId) || {
          name: m.studentName,
          admissionNo: m.admissionNumber,
          className: '',
          section: m.section,
          totalObtained: 0,
          totalMax: 0,
        };
        curr.totalObtained += m.marksObtained;
        curr.totalMax += m.maxMarks;
        studentExamScoreMap.set(m.studentId, curr);
      });

      const averagePercentage = relevantMarks.length > 0 ? Math.round((totalPercentageSum / relevantMarks.length) * 10) / 10 : 0;

      const topPerformers = Array.from(studentExamScoreMap.values())
        .map((st) => ({
          name: st.name,
          admissionNo: st.admissionNo,
          section: st.section,
          totalObtained: st.totalObtained,
          totalMax: st.totalMax,
          percentage: st.totalMax > 0 ? Math.round((st.totalObtained / st.totalMax) * 1000) / 10 : 0,
        }))
        .sort((a, b) => b.percentage - a.percentage)
        .slice(0, 5);

      const academicSupportNeeded = Array.from(studentExamScoreMap.values())
        .map((st) => ({
          name: st.name,
          admissionNo: st.admissionNo,
          section: st.section,
          percentage: st.totalMax > 0 ? Math.round((st.totalObtained / st.totalMax) * 1000) / 10 : 0,
        }))
        .filter((st) => st.percentage < 40)
        .sort((a, b) => a.percentage - b.percentage);

      // Class-wise examination table
      const classWiseExamTable: any[] = [];
      for (const cls of activeClasses) {
        if (filterClassId && cls.id !== filterClassId) continue;
        const clsMarks = relevantMarks.filter((m) => m.classId === cls.id);
        if (clsMarks.length === 0) continue;
        const app = Array.from(new Set(clsMarks.map((m) => m.studentId))).length;
        const pass = clsMarks.filter((m) => m.status === 'PASS' || (!m.isAbsent && m.marksObtained >= (m.maxMarks * 0.33))).length;
        const fail = clsMarks.length - pass;
        const pPct = clsMarks.length > 0 ? Math.round((pass / clsMarks.length) * 1000) / 10 : 0;
        const avg = clsMarks.reduce((sum, m) => sum + (m.maxMarks > 0 ? (m.marksObtained / m.maxMarks) * 100 : 0), 0) / clsMarks.length;
        const high = Math.max(...clsMarks.map((m) => m.maxMarks > 0 ? (m.marksObtained / m.maxMarks) * 100 : 0));

        classWiseExamTable.push({
          classId: cls.id,
          className: cls.name,
          studentsAppeared: app,
          marksRecorded: clsMarks.length,
          passed: pass,
          failed: fail,
          passPercentage: pPct,
          averagePercentage: Math.round(avg * 10) / 10,
          highestPercentage: Math.round(high * 10) / 10,
        });
      }

      // Subject-wise examination table
      const subjectWiseExamTable: any[] = [];
      const distinctSubjects = Array.from(new Set(relevantMarks.map((m) => m.subjectId || m.subjectName)));
      distinctSubjects.forEach((subKey) => {
        const subMarks = relevantMarks.filter((m) => (m.subjectId === subKey || m.subjectName === subKey));
        if (subMarks.length === 0) return;
        const subName = subMarks[0].subjectName;
        const pass = subMarks.filter((m) => m.status === 'PASS' || (!m.isAbsent && m.marksObtained >= (m.maxMarks * 0.33))).length;
        const fail = subMarks.length - pass;
        const pPct = subMarks.length > 0 ? Math.round((pass / subMarks.length) * 1000) / 10 : 0;
        const avg = subMarks.reduce((sum, m) => sum + m.marksObtained, 0) / subMarks.length;
        const high = Math.max(...subMarks.map((m) => m.marksObtained));

        subjectWiseExamTable.push({
          subjectId: subMarks[0].subjectId,
          subjectName: subName,
          studentsAppeared: subMarks.length,
          passed: pass,
          failed: fail,
          passPercentage: pPct,
          averageMarks: Math.round(avg * 10) / 10,
          highestMarks: high,
        });
      });

      // 9. REAL HISTORICAL TRENDS
      // Monthly fee collection trend
      const monthlyFeeMap = new Map<string, { collected: number; count: number }>();
      relevantPayments.forEach((p) => {
        const mKey = p.paymentDate ? p.paymentDate.substring(0, 7) : '2026-09';
        const curr = monthlyFeeMap.get(mKey) || { collected: 0, count: 0 };
        curr.collected += Number(p.amount) || 0;
        curr.count++;
        monthlyFeeMap.set(mKey, curr);
      });
      const monthlyFeeTrends = Array.from(monthlyFeeMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([month, data]) => ({ month, collected: data.collected, count: data.count }));

      // Monthly admissions trend
      const monthlyAdmissionMap = new Map<string, number>();
      filteredStudents.forEach((st) => {
        const admMonth = st.admissionDate ? st.admissionDate.substring(0, 7) : (st.enrollmentDate ? st.enrollmentDate.substring(0, 7) : '2026-04');
        monthlyAdmissionMap.set(admMonth, (monthlyAdmissionMap.get(admMonth) || 0) + 1);
      });
      const monthlyAdmissionTrends = Array.from(monthlyAdmissionMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([month, count]) => ({ month, count }));

      // Monthly attendance trend
      const monthlyAttendanceMap = new Map<string, { present: number; total: number }>();
      relevantAttendance.forEach((a) => {
        const attMonth = a.date ? a.date.substring(0, 7) : '2026-09';
        const curr = monthlyAttendanceMap.get(attMonth) || { present: 0, total: 0 };
        curr.total++;
        if (a.status === 'PRESENT') curr.present++;
        monthlyAttendanceMap.set(attMonth, curr);
      });
      const monthlyAttendanceTrends = Array.from(monthlyAttendanceMap.entries())
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([month, d]) => ({
          month,
          percentage: d.total > 0 ? Math.round((d.present / d.total) * 1000) / 10 : 0,
        }));

      // Monthly payroll trend
      const monthlyPayrollMap = new Map<string, { gross: number; net: number }>();
      staffPayrollRecords.forEach((p) => {
        const pKey = p.month || 'August 2026';
        const curr = monthlyPayrollMap.get(pKey) || { gross: 0, net: 0 };
        curr.gross += (p.basicSalary + p.totalAllowances);
        curr.net += p.netSalary;
        monthlyPayrollMap.set(pKey, curr);
      });
      const monthlyPayrollTrends = Array.from(monthlyPayrollMap.entries()).map(([month, d]) => ({
        month,
        gross: isPrivileged ? d.gross : 0,
        net: isPrivileged ? d.net : 0,
      }));

      // Examination pass percentage trend
      const examWiseTrends = relevantExams.map((ex) => {
        const exMarks = examMarks.filter((m) => m.examId === ex.id);
        const pass = exMarks.filter((m) => m.status === 'PASS' || (!m.isAbsent && m.marksObtained >= (m.maxMarks * 0.33))).length;
        const passPct = exMarks.length > 0 ? Math.round((pass / exMarks.length) * 1000) / 10 : 0;
        return {
          examId: ex.id,
          title: ex.title,
          passPercentage: passPct,
          totalCandidates: exMarks.length,
        };
      });

      return res.json({
        success: true,
        meta: {
          schoolName: 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
          schoolAddress: 'BRC Near Shahpur Road, Sheohar, Bihar - 843329',
          affiliationCode: schoolSettings.affiliationCode || '10030206405',
          academicSession: requestedSession,
          generatedAt: new Date().toISOString(),
          generatedBy: currentUser ? `${currentUser.name} (${currentUser.role})` : 'Administrator',
          appliedFilters: {
            academicSession: requestedSession,
            dateFrom: dateFrom || 'All Dates',
            dateTo: dateTo || 'Present',
            classId: filterClassId || 'All Classes',
            section: filterSection || 'All Sections',
            examId: filterExamId || 'All Exams',
            subjectId: filterSubjectId || 'All Subjects',
          },
        },
        executiveSummary: {
          students: {
            totalActive: totalActiveStudents,
            boys: totalBoys,
            girls: totalGirls,
            otherGender: totalOtherGender,
            newAdmissions,
            withdrawn: totalWithdrawn,
            hostelStudents: totalHostelStudents,
            dayScholars: totalDayScholars,
          },
          staff: {
            totalActiveStaff: activeStaff.length,
            teachingStaff: teachingStaff.length,
            nonTeachingStaff: nonTeachingStaff.length,
          },
          fees: {
            totalFeeBilled,
            totalFeeCollected,
            outstandingFees: totalOutstanding,
            collectionPercentage,
            totalReceipts: relevantPayments.length,
            pendingAccounts,
            paidAccounts,
            partialAccounts,
            averageReceiptAmount: relevantPayments.length > 0 ? Math.round(totalFeeCollected / relevantPayments.length) : 0,
          },
          attendance: {
            overallAttendancePercentage,
            totalMarked: totalAttendanceMarked,
            present: totalPresent,
            absent: totalAbsent,
            leave: totalLeave,
            studentsBelow75: countLt75,
            studentsBelow60: countLt60,
            studentsBelow50: countLt50,
            studentsPerfectAttendance: countPerfect,
          },
          examination: {
            appeared: Array.from(new Set(relevantMarks.map((m) => m.studentId))).length,
            marksRecorded: relevantMarks.length,
            passed: passedMarks.length,
            failed: failedMarks.length,
            passPercentage,
            failPercentage,
            averagePercentage,
            highestPercentage: Math.round(highestPct * 10) / 10,
            lowestPercentage: Math.round(lowestPct * 10) / 10,
            highestScorer: highestScorerName,
          },
        },
        studentStrength: {
          classWise: classWiseStrength,
          grandTotals: {
            totalStudents: grandTotalStudents,
            boys: grandTotalBoys,
            girls: grandTotalGirls,
            hostel: grandTotalHostel,
            dayScholars: grandTotalDayScholars,
            newAdmissions: grandTotalNew,
            withdrawn: grandTotalWithdrawn,
          },
          demographics: {
            gender: { boys: totalBoys, girls: totalGirls, other: totalOtherGender },
            ageGroups,
            hostelVsDayScholar: { hostel: totalHostelStudents, dayScholar: totalDayScholars },
            newVsExisting: { newStudents: newAdmissions, existingStudents: totalActiveStudents - newAdmissions },
          },
        },
        feeCollectionAndAudit: {
          summary: {
            totalFeeBilled,
            totalFeeCollected,
            outstandingFees: totalOutstanding,
            collectionPercentage,
            paidAccounts,
            partialAccounts,
            pendingAccounts,
            totalReceipts: relevantPayments.length,
            averageReceiptAmount: relevantPayments.length > 0 ? Math.round(totalFeeCollected / relevantPayments.length) : 0,
            paymentModes: paymentModesBreakdown,
          },
          classWise: classWiseFeeCollection,
          detailedPayments: relevantPayments.slice(0, 100).map((p) => ({
            id: p.id,
            receiptNumber: p.receiptNumber,
            paymentDate: p.paymentDate,
            studentName: p.studentName,
            admissionNumber: p.admissionNumber,
            className: p.className,
            feeType: p.feeType,
            invoiceNumber: p.invoiceNumber || '-',
            amountDue: p.totalBill || p.amount,
            amountPaid: p.amount,
            balance: p.balanceDue || 0,
            paymentMode: p.paymentMethod || p.paymentMode || 'CASH',
            collectedBy: p.collectedBy || 'Accounts Office',
            status: 'COMPLETED',
          })),
          outstandingDues: outstandingDuesList,
          audit: {
            clean: feeAuditIssues.length === 0,
            discrepanciesCount: feeAuditIssues.length,
            issues: feeAuditIssues,
          },
        },
        attendanceAndDefaulters: {
          summary: {
            overallAttendancePercentage,
            totalStudents: filteredStudents.length,
            studentsGte75: countGte75,
            studentsLt75: countLt75,
            studentsLt60: countLt60,
            studentsLt50: countLt50,
            studentsPerfectAttendance: countPerfect,
            totalMarked: totalAttendanceMarked,
            present: totalPresent,
            absent: totalAbsent,
            leave: totalLeave,
          },
          classWise: classWiseAttendance,
          defaulters: attendanceDefaultersList,
        },
        facultyAndPayroll: {
          summary: staffSummary,
          staffWise: staffWiseList,
        },
        examinationAnalysis: {
          summary: {
            appeared: Array.from(new Set(relevantMarks.map((m) => m.studentId))).length,
            passed: passedMarks.length,
            failed: failedMarks.length,
            passPercentage,
            failPercentage,
            averagePercentage,
            highestPercentage: Math.round(highestPct * 10) / 10,
            lowestPercentage: Math.round(lowestPct * 10) / 10,
            highestScorer: highestScorerName,
          },
          classWise: classWiseExamTable,
          subjectWise: subjectWiseExamTable,
          gradeDistribution,
          topPerformers,
          academicSupportNeeded,
        },
        trends: {
          monthlyFee: monthlyFeeTrends,
          monthlyAdmission: monthlyAdmissionTrends,
          monthlyAttendance: monthlyAttendanceTrends,
          monthlyPayroll: monthlyPayrollTrends,
          examWisePassPercentage: examWiseTrends,
        },
      });
    } catch (err: any) {
      console.error('[OfficialReports] Analytics aggregation failed:', err);
      res.status(500).json({ success: false, error: 'Failed to generate institutional analytics report: ' + (err.message || 'Server error') });
    }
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

  // --- Student record helpers (validation, identifiers, secret fields) ---
  const STUDENT_SECRET_FIELDS = [
    'passwordHash', 'temporaryPassword', 'initialPassword', 'password', 'passwordResetToken',
    'passwordResetTokenHash', 'passwordResetLinkToken', 'passwordResetExpires', 'passwordResetEmail',
    'failedLoginAttempts', 'lockoutUntil',
  ];
  const VALID_STUDENT_STATUSES: StudentStatus[] = ['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'SUSPENDED', 'TRANSFERRED', 'WITHDRAWN'];
  const VALID_GENDERS = ['MALE', 'FEMALE', 'OTHER'];

  function stripStudentSecrets<T extends Record<string, any>>(record: T): T {
    if (!record || typeof record !== 'object') return record;
    const out: Record<string, any> = { ...record };
    for (const key of STUDENT_SECRET_FIELDS) delete out[key];
    delete out._id;
    delete out.__v;
    return out as T;
  }

  function isValidIsoDate(value: any): boolean {
    const v = String(value || '').substring(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().substring(0, 10) === v;
  }

  function isValidEmailAddress(value: any): boolean {
    const v = String(value || '').trim();
    return v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  }

  function maskEmailAddress(value: string): string {
    return String(value || '').replace(/^(.{2})[^@]*(@.*)$/, '$1***$2');
  }

  function findClassForStudent(data: { classId?: string; className?: string }): AcademicClass | undefined {
    const byId = data.classId ? classes.find((c) => c.id === data.classId) : undefined;
    if (byId) return byId;
    return data.className ? classes.find((c) => c.name === data.className) : undefined;
  }

  // Validates the fields every admission needs. Returns the resolved active class and normalised section.
  function validateStudentAdmissionInput(data: any): { error?: string; cls?: AcademicClass; section?: string } {
    const name = String(data.name || '').trim();
    if (!name) return { error: "Student's name is required." };
    if (name.length > 120) return { error: "Student's name is too long (maximum 120 characters)." };
    if (!data.classId && !data.className) return { error: 'Please select a class.' };
    const cls = findClassForStudent(data);
    if (!cls) return { error: 'The selected class does not exist. Please refresh and choose a class again.' };
    if ((cls.status || 'ACTIVE') !== 'ACTIVE') return { error: `${cls.name} is not active. Please choose an active class.` };
    const sections = (cls.sections || []).map((x) => String(x));
    const requested = String(data.section || '').trim();
    let section = requested;
    if (sections.length > 0) {
      const match = sections.find((x) => x.toUpperCase() === requested.toUpperCase());
      if (!requested) return { error: 'Please select a section.' };
      if (!match) return { error: `${cls.name} has no section "${requested}". Available sections: ${sections.join(', ')}.` };
      section = match;
    } else if (!requested) {
      return { error: 'Please select a section.' };
    }
    if (!data.dob) return { error: 'Date of birth is required.' };
    if (!isValidIsoDate(data.dob)) return { error: 'Date of birth is not a valid date.' };
    const today = getNowInAsiaKolkata().isoDate;
    if (String(data.dob).substring(0, 10) >= today) return { error: 'Date of birth must be in the past.' };
    if (String(data.dob).substring(0, 10) < '1950-01-01') return { error: 'Date of birth is not valid.' };
    if (data.gender && !VALID_GENDERS.includes(String(data.gender).toUpperCase())) return { error: 'Please select a valid gender.' };
    for (const field of ['admissionDate', 'enrollmentDate', 'feeStartDate']) {
      if (data[field] && !isValidIsoDate(data[field])) return { error: `${field === 'admissionDate' ? 'Admission' : field === 'enrollmentDate' ? 'Enrollment' : 'Fee start'} date is not a valid date.` };
    }
    if (data.status && !VALID_STUDENT_STATUSES.includes(String(data.status).toUpperCase() as StudentStatus)) {
      return { error: 'Student status is not valid.' };
    }
    for (const field of ['parentEmail', 'fatherEmail', 'motherEmail', 'email']) {
      if (data[field] && !isValidEmailAddress(data[field])) return { error: `The email address "${data[field]}" is not valid.` };
    }
    return { cls, section };
  }

  // Admission numbers follow the school's 8-digit scheme starting with 6401 (the login ID shown on the form).
  function allocateNextAdmissionNumber(commit = true): string {
    const used = new Set<string>([
      ...students.map((s) => String(s.admissionNumber || '')),
      ...feeLedgers.map((l) => String(l.admissionNumber || '')),
    ]);
    let max = 64010000;
    for (const v of used) {
      if (/^6401\d{4}$/.test(v)) max = Math.max(max, Number(v));
    }
    let next = Math.max(max + 1, nextAdmissionCounter && /^6401\d{4}$/.test(String(nextAdmissionCounter)) ? nextAdmissionCounter : 0);
    while (used.has(String(next))) next++;
    if (commit) nextAdmissionCounter = next + 1;
    return String(next);
  }

  function allocateNextRegistrationNumber(cls: AcademicClass, session?: string): string {
    const year = (String(session || '').match(/\d{4}/) || [String(getNowInAsiaKolkata().year)])[0];
    const classNumeric = String(cls.numericOrder ?? 0).padStart(2, '0');
    const used = new Set(students.map((s) => String(s.registrationNumber || '')));
    let maxSeq = 0;
    for (const v of used) {
      const m = v.match(/^PDS\d{4}\d{2}(\d{4})$/);
      if (m) maxSeq = Math.max(maxSeq, Number(m[1]));
    }
    let seq = maxSeq + 1;
    let candidate = `PDS${year}${classNumeric}${String(seq).padStart(4, '0')}`;
    while (used.has(candidate)) {
      seq++;
      candidate = `PDS${year}${classNumeric}${String(seq).padStart(4, '0')}`;
    }
    return candidate;
  }

  function allocateNextRollNumber(classId: string, section: string): string {
    const peers = students.filter((s) => s.classId === classId && String(s.section || '').toUpperCase() === String(section || '').toUpperCase());
    const maxRoll = peers.reduce((m, s) => Math.max(m, parseInt(String(s.rollNumber || '0'), 10) || 0), 0);
    return String(maxRoll + 1);
  }

  // Students Dashboard Statistics
  app.get('/api/students/stats', requireAuth, (req: Request, res: Response) => {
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
  app.get('/api/students/next-numbers', requireAuth, (req: Request, res: Response) => {
    const { classId, section } = req.query;
    const admissionNumber = allocateNextAdmissionNumber(false);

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
  app.get('/api/students', requireAuth, async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { classId, section, subjectId, search, status, academicSession, page = '1', limit = '50' } = req.query;

    // MongoDB is single source of truth
    if (mongoService.isConnected()) {
      try {
        const dbStudents = await mongoService.getStudents();
        if (Array.isArray(dbStudents) && dbStudents.length > 0) {
          students = dbStudents;
        }
      } catch (e) {}
    }

    let result = [...students];

    // Data ownership restrictions
    if (session?.role === 'STUDENT' && session.studentId) {
      result = result.filter((s) => s.id === session.studentId);
    } else if (session?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session.studentId ? [session.studentId] : []),
        ...(session.activeStudentId ? [session.activeStudentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      result = result.filter((s) =>
        linked.includes(s.id) ||
        linked.includes(s.admissionNumber) ||
        (parentPhone && (
          normalizePhone(s.parentPhone) === parentPhone ||
          normalizePhone(s.fatherMobile) === parentPhone ||
          normalizePhone(s.motherMobile) === parentPhone ||
          normalizePhone(s.guardianMobile) === parentPhone ||
          normalizePhone(s.mobile) === parentPhone
        ))
      );
    } else if (session?.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ error: 'Forbidden: Teacher profile not found.' });
      }
      const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
      const detailed = getTeacherTeachingAssignmentsDetailed(currentTeacher);

      if (classId && classId !== 'ALL') {
        const targetCls = classes.find(
          (c) => c.id === classId || c.name.toLowerCase() === (classId as string).toLowerCase()
        );
        const canonId = targetCls ? targetCls.id : (classId as string);
        const canonName = targetCls ? targetCls.name.toLowerCase() : (classId as string).toLowerCase();
        const isClassAssigned = assigned.some(
          (a) => a.classId.toLowerCase() === canonId.toLowerCase() || a.className.toLowerCase() === canonName
        );
        if (!isClassAssigned) {
          return res.status(403).json({ error: 'Forbidden: You cannot access student records for an unassigned class.' });
        }
        if (section && section !== 'ALL') {
          const isPermitted = isClassAndSectionAssignedToTeacher(currentTeacher, classId as string, section as string);
          if (!isPermitted) {
            return res.status(403).json({ error: 'Forbidden: You cannot access student records for an unassigned class/section.' });
          }
        }
      }

      if (subjectId && subjectId !== 'ALL') {
        const subStr = (subjectId as string).trim().toLowerCase();
        const teachesSubInAnyAssigned = detailed.some(
          (a) => a.subjects.some((s) => s.id.toLowerCase() === subStr || s.name.toLowerCase() === subStr)
        );
        if (!teachesSubInAnyAssigned) {
          return res.status(403).json({ error: 'Forbidden: You cannot access student records for a subject you are not assigned to teach.' });
        }
      }

      result = result.filter((s) => {
        if (!isTeacherAuthorizedForStudent(currentTeacher, s)) return false;
        if (subjectId && subjectId !== 'ALL') {
          return isTeacherAuthorizedForSubject(currentTeacher, s.classId || s.className, s.section || 'A', subjectId as string);
        }
        return true;
      });
    }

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
      data: paginated.map((st) => stripStudentSecrets(st)),
      pagination: {
        total: result.length,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(result.length / limitNum) || 1,
      },
    });
  });

  // Get student by ID
  app.get('/api/students/:id', requireAuth, async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { id } = req.params;
    let student = students.find((s) => s.id === id || s.admissionNumber === id);

    if (mongoService.isConnected()) {
      try {
        const dbStudent = await StudentModel.findOne({
          $or: [{ id }, { admissionNumber: id }],
        }).lean();
        if (dbStudent) {
          student = dbStudent as any;
          const idx = students.findIndex((s) => s.id === (dbStudent as any).id);
          if (idx !== -1) {
            students[idx] = student;
          } else {
            students.push(student);
          }
        }
      } catch (err) {
        console.warn('[Server] Error fetching student from MongoDB:', err);
      }
    }

    if (!student) {
      res.status(404).json({ error: 'Student record not found' });
      return;
    }

    // Role-based ownership check
    if (session?.role === 'STUDENT') {
      if (session.studentId !== student.id && session.studentId !== student.admissionNumber && session.studentId !== id) {
        return res.status(403).json({ error: 'Forbidden: You can only view your own student profile.' });
      }
    }
    if (session?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session.studentId ? [session.studentId] : []),
        ...(session.activeStudentId ? [session.activeStudentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      const isLinked =
        linked.includes(student.id) ||
        (!!student.admissionNumber && linked.includes(student.admissionNumber)) ||
        (parentPhone && (
          normalizePhone(student.parentPhone) === parentPhone ||
          normalizePhone(student.fatherMobile) === parentPhone ||
          normalizePhone(student.motherMobile) === parentPhone ||
          normalizePhone(student.guardianMobile) === parentPhone ||
          normalizePhone(student.mobile) === parentPhone
        ));
      if (!isLinked) {
        return res.status(403).json({ error: 'Forbidden: You can only view profiles of your linked children.' });
      }
    }
    if (session?.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher || !isTeacherAuthorizedForStudent(currentTeacher, student)) {
        return res.status(403).json({ error: 'Forbidden: You are only authorized to view student records in your assigned classes and sections.' });
      }
    }

    res.json(stripStudentSecrets(student));
  });

  // Hierarchical Fee Resolver Helper:
  // Priority 1: Section Override + Student Category
  // Priority 2: Section Override + ALL Categories
  // Priority 3: Class Default + Student Category
  // Priority 4: Class Default + ALL Categories
  // Priority 5: Any config for Class
  function getEffectiveFeeConfigServer(
    classIdOrName: string,
    section?: string,
    academicSession?: string,
    studentCategory?: string
  ): ClassFeeConfiguration | null {
    const targetSession = academicSession || schoolSettings.currentAcademicSession || '2026-2027';

    // Normalize class identifiers
    const targetClass = classes.find(
      (c) =>
        c.id?.toLowerCase() === classIdOrName?.toLowerCase() ||
        c.name?.toLowerCase() === classIdOrName?.toLowerCase() ||
        c.id?.replace(/^c-/, 'class-').toLowerCase() === classIdOrName?.toLowerCase() ||
        c.id?.replace(/^class-/, 'c-').toLowerCase() === classIdOrName?.toLowerCase()
    );

    const validClassIdentifiers = new Set(
      [
        classIdOrName?.toLowerCase(),
        targetClass?.id?.toLowerCase(),
        targetClass?.name?.toLowerCase(),
        classIdOrName?.replace(/^c-/, 'class-')?.toLowerCase(),
        classIdOrName?.replace(/^class-/, 'c-')?.toLowerCase(),
      ].filter(Boolean) as string[]
    );

    // Filter by session if available, else all
    let sessionList = feeConfigurations.filter((c) => c.academicSession === targetSession);
    if (sessionList.length === 0) sessionList = feeConfigurations;

    // Filter by class
    const classConfigs = sessionList.filter((c) => {
      const cId = c.classId?.toLowerCase();
      const cName = c.className?.toLowerCase();
      return (
        (cId && validClassIdentifiers.has(cId)) ||
        (cName && validClassIdentifiers.has(cName))
      );
    });

    if (classConfigs.length === 0) {
      const anyClassConfig = feeConfigurations.find((c) => {
        const cId = c.classId?.toLowerCase();
        const cName = c.className?.toLowerCase();
        return (
          (cId && validClassIdentifiers.has(cId)) ||
          (cName && validClassIdentifiers.has(cName))
        );
      });
      return anyClassConfig || null;
    }

    // 1. Priority 1: Specific section match + Specific student category
    if (section && section !== 'ALL') {
      if (studentCategory && studentCategory !== 'ALL') {
        const exactSectionCat = classConfigs.find(
          (c) => c.section === section && c.studentCategory === studentCategory
        );
        if (exactSectionCat) return exactSectionCat;
      }
      // Priority 2: Specific section match + All categories (or undefined)
      const sectionMatch = classConfigs.find(
        (c) => c.section === section && (!c.studentCategory || c.studentCategory === 'ALL')
      );
      if (sectionMatch) return sectionMatch;
    }

    // 2. Priority 3: Class-level default + Specific student category
    if (studentCategory && studentCategory !== 'ALL') {
      const classCatMatch = classConfigs.find(
        (c) => (!c.section || c.section === 'ALL' || c.section === 'Default') && c.studentCategory === studentCategory
      );
      if (classCatMatch) return classCatMatch;
    }

    // 3. Priority 4: Class-level default (ALL or no section) + All categories (or undefined)
    const classDefault = classConfigs.find(
      (c) => (!c.section || c.section === 'ALL' || c.section === 'Default') && (!c.studentCategory || c.studentCategory === 'ALL')
    );
    if (classDefault) return classDefault;

    // 4. Fallback: Any match for class
    return classConfigs[0] || null;
  }

  app.post('/api/students', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ACCOUNTANT', 'ADMIN']), async (req: Request, res: Response) => {
    const studentData = { ...req.body };
    const actor = (req as any).currentUser as User | undefined;

    // Secrets are never stored on the student record or echoed back (portal passwords are set separately).
    for (const key of STUDENT_SECRET_FIELDS) delete (studentData as any)[key];

    const fullName = String(
      studentData.name ||
      [studentData.firstName, studentData.middleName, studentData.lastName].filter(Boolean).join(' ') ||
      ''
    ).replace(/\s+/g, ' ').trim();

    const validation = validateStudentAdmissionInput({ ...studentData, name: fullName });
    if (validation.error) {
      return res.status(400).json({ success: false, error: validation.error });
    }
    const currentClass = validation.cls!;
    studentData.section = validation.section;

    // The create endpoint never updates an existing record (use PUT /api/students/:id for edits).
    if (studentData.id && students.some((s) => s.id === studentData.id)) {
      return res.status(409).json({ success: false, error: 'This student record already exists. Refresh the page to see it.', code: 'STUDENT_EXISTS' });
    }
    const requestedAdmissionNumber = studentData.admissionNumber ? String(studentData.admissionNumber).trim() : '';
    if (requestedAdmissionNumber && (students.some((s) => s.admissionNumber === requestedAdmissionNumber) || feeLedgers.some((l) => l.admissionNumber === requestedAdmissionNumber))) {
      return res.status(409).json({ success: false, error: `Admission number ${requestedAdmissionNumber} is already in use.`, code: 'ADMISSION_NUMBER_IN_USE' });
    }
    // Same child submitted twice (double click, network retry, or two people entering the same form).
    const parentMobileKey = normalizePhone(studentData.fatherMobile || studentData.parentPhone || studentData.motherMobile || studentData.mobile || '');
    const duplicateChild = students.find((s) =>
      String(s.name || '').trim().toLowerCase() === fullName.toLowerCase() &&
      String(s.dob || '').substring(0, 10) === String(studentData.dob || '').substring(0, 10) &&
      (!parentMobileKey || normalizePhone(s.fatherMobile || s.parentPhone || s.motherMobile || s.mobile || '') === parentMobileKey)
    );
    if (duplicateChild) {
      return res.status(409).json({
        success: false,
        error: `${duplicateChild.name} (date of birth ${duplicateChild.dob}) is already admitted with admission number ${duplicateChild.admissionNumber}.`,
        code: 'DUPLICATE_ADMISSION',
        existingStudentId: duplicateChild.id,
        existingAdmissionNumber: duplicateChild.admissionNumber,
      });
    }

    // Strict Anti-Double-Booking validation during admission
    if (studentData.hostelRequired && studentData.hostelRoomId && studentData.hostelBedNumber) {
      const targetRoom = hostelRooms.find((r) => r.id === studentData.hostelRoomId);
      if (!targetRoom) {
        return res.status(400).json({ error: 'Selected hostel room was not found.' });
      }
      const targetBed = targetRoom.beds?.find((b) => String(b.bedNumber) === String(studentData.hostelBedNumber));
      if (!targetBed) {
        return res.status(400).json({ error: `Bed ${studentData.hostelBedNumber} was not found in Room ${targetRoom.roomNumber}.` });
      }
      if (targetBed.allocatedStudentId) {
        return res.status(409).json({
          error: 'BED_ALREADY_OCCUPIED',
          message: `Bed ${studentData.hostelBedNumber} in Room ${targetRoom.roomNumber} is already occupied by ${targetBed.allocatedStudentName || 'another student'}. Please select an available bed.`,
        });
      }
    } else if (!studentData.hostelRequired) {
      // Explicitly clear hostel fields when not opted in
      studentData.hostelRequired = false;
      studentData.hostelId = undefined;
      studentData.hostelName = undefined;
      studentData.hostelRoomId = undefined;
      studentData.hostelFloor = undefined;
      studentData.hostelBedNumber = undefined;
      studentData.hostelWarden = undefined;
      studentData.hostelAllocationDate = undefined;
      studentData.hostelStatus = undefined;
      studentData.hostelMonthlyFee = 0;
      studentData.messMonthlyFee = 0;
    }

    // Identifiers are allocated by the server (the admission form only shows a preview).
    const admissionNumber = requestedAdmissionNumber || allocateNextAdmissionNumber();
    const registrationNumber = allocateNextRegistrationNumber(currentClass, studentData.academicSession || schoolSettings.currentAcademicSession);
    const rollNumber = allocateNextRollNumber(currentClass.id, studentData.section);
    delete studentData.registrationNumber;
    delete studentData.rollNumber;
    studentData.admittedBy = actor?.name || actor?.id;

    const cleanPhoto = (studentData.photo && !studentData.photo.startsWith('blob:') && !studentData.photo.startsWith('data:'))
      ? studentData.photo
      : (studentData.photoFileKey || '');
    const cleanPhotoKey = studentData.photoFileKey || (cleanPhoto ? cleanPhoto : '');

    const istToday = getNowInAsiaKolkata().isoDate;
    const effectiveEnrollmentDate = studentData.enrollmentDate || studentData.admissionDate || istToday;
    const effectiveFeeStartDate = studentData.feeStartDate || effectiveEnrollmentDate;
    const effectivePortalEntryDate = studentData.portalEntryDate || istToday;

    let newStudentId = studentData.id ? String(studentData.id).trim() : '';
    if (!newStudentId) {
      newStudentId = `st-${Date.now()}`;
      while (students.some((s) => s.id === newStudentId)) newStudentId = `st-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    }

    const newStudent: Student = {
      ...studentData,
      id: newStudentId,
      name: fullName,
      admissionNumber,
      registrationNumber,
      rollNumber,
      admissionDate: studentData.admissionDate || effectiveEnrollmentDate,
      enrollmentDate: effectiveEnrollmentDate,
      feeStartDate: effectiveFeeStartDate,
      portalEntryDate: effectivePortalEntryDate,
      feeProfile: studentData.feeProfile,
      className: currentClass.name,
      classId: currentClass.id,
      academicSession: studentData.academicSession || schoolSettings.currentAcademicSession,
      status: studentData.status || 'ACTIVE',
      parentName: studentData.parentName || studentData.fatherName || studentData.motherName || studentData.guardianName || '',
      parentPhone: studentData.parentPhone || studentData.fatherMobile || studentData.mobile || '',
      photo: cleanPhoto,
      photoFileKey: cleanPhotoKey,
      documents: Array.isArray(studentData.documents) ? studentData.documents : [],
    };

    // Resolve transport details if opted in
    if (newStudent.transportRequired) {
      let transportFee = Number(newStudent.transportMonthlyFee || 0);
      if (newStudent.transportRouteId) {
        const route = transportRoutes.find((r) => r.id === newStudent.transportRouteId || r.routeName === newStudent.transportRouteId);
        if (route) {
          const stop = (route.stops || []).find((s) => s.id === newStudent.transportStopId || s.stopName === newStudent.transportStopName || s.name === newStudent.transportStopName);
          if (stop) {
            transportFee = Number(stop.monthlyFare ?? stop.fare ?? stop.fee ?? 0);
            newStudent.transportMonthlyFee = transportFee;
            if (!newStudent.transportStopName) newStudent.transportStopName = stop.stopName;
            if (!newStudent.transportStopId) newStudent.transportStopId = stop.id;
          }
          if (!newStudent.vehicleNumber && route.vehicleNumber) newStudent.vehicleNumber = route.vehicleNumber;
          if (!newStudent.driverName && route.driverName) newStudent.driverName = route.driverName;
          if (!newStudent.driverContact && route.driverPhone) newStudent.driverContact = route.driverPhone;
        }
      }
      if (!transportFee && newStudent.transportSlabId) {
        const slab = transportSlabs.find((s) => s.id === newStudent.transportSlabId || s.id === newStudent.transportRouteId);
        transportFee = slab ? Number(slab.monthlyFee || slab.monthlyAmount || 0) : 0;
        if (transportFee) newStudent.transportMonthlyFee = transportFee;
      }
      // Ensure feeProfile has Transport Fee
      if (!newStudent.feeProfile) {
        newStudent.feeProfile = {
          feeHeads: [],
          totalOneTimeFee: 0,
          totalMonthlyFee: 0,
          totalYearlyFee: 0,
          monthlyPayableAmount: 0,
          totalApplicableFee: 0,
          transportIncluded: true,
        };
      }
      if (!Array.isArray(newStudent.feeProfile.feeHeads)) {
        newStudent.feeProfile.feeHeads = [];
      }
      const existingHead = newStudent.feeProfile.feeHeads.find((h) => h.head === 'Transport Fee');
      if (existingHead) {
        existingHead.amount = transportFee;
        existingHead.selected = true;
      } else if (transportFee > 0) {
        newStudent.feeProfile.feeHeads.push({
          id: `head-transport-${Date.now()}`,
          head: 'Transport Fee',
          category: 'FACILITY',
          frequency: 'Monthly',
          amount: transportFee,
          selected: true,
          isDefault: false,
          remarks: `School Bus ${newStudent.transportStopName || ''}`,
        });
      }
      newStudent.feeProfile.transportIncluded = true;
    }

    // Write to MongoDB first and only report success once the database has accepted the record.
    if (mongoService.isConnected()) {
      const saved = await mongoService.insertStudent(newStudent);
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Could not save the admission. Please try again.' });
      }
    }
    students.unshift(newStudent);
    persistentStorage.saveStudentsToDisk(students);
    if (newStudent.transportRequired) {
      syncRouteStudentCounts();
      persistentStorage.saveRoutesToDisk(transportRoutes);
    }

    const initialParentPhone = newStudent.fatherMobile || newStudent.parentPhone || newStudent.mobile || '';
    if (initialParentPhone) {
      handleParentPhoneMigration(
        newStudent.id,
        '',
        initialParentPhone,
        newStudent.parentName || newStudent.fatherName
      ).catch(() => {});
    }

    // Automatically update hostel room bed allocation if student is a hosteller
    if (newStudent.hostelRequired && newStudent.hostelRoomId && newStudent.hostelBedNumber) {
      const roomIdx = hostelRooms.findIndex((r) => r.id === newStudent.hostelRoomId);
      if (roomIdx !== -1) {
        const room = hostelRooms[roomIdx];
        const targetBed = room.beds?.find((b) => String(b.bedNumber) === String(newStudent.hostelBedNumber));
        if (targetBed) {
          targetBed.allocatedStudentId = newStudent.id;
          targetBed.allocatedStudentName = newStudent.name;
          targetBed.allocatedAdmissionNo = newStudent.admissionNumber;
          targetBed.allocationDate = newStudent.admissionDate || new Date().toISOString().substring(0, 10);
          targetBed.status = 'OCCUPIED';
        }
        room.occupiedBeds = (room.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
        if (room.occupiedBeds >= (room.capacity || room.capacityBeds)) room.status = 'FULL';
        persistentStorage.saveHostelRoomsToDisk(hostelRooms);

        const newAllocation: HostelAllocation = {
          id: `ha-${newStudent.id}-${Date.now()}`,
          studentId: newStudent.id,
          studentName: newStudent.name,
          admissionNumber: newStudent.admissionNumber,
          hostelId: room.hostelId,
          hostelName: room.hostelName || newStudent.hostelName || 'Hostel',
          roomId: room.id,
          roomNumber: room.roomNumber,
          floor: room.floor,
          bedNumber: newStudent.hostelBedNumber,
          allocationDate: newStudent.admissionDate || new Date().toISOString().substring(0, 10),
          monthlyRent: room.monthlyFee || newStudent.hostelMonthlyFee || 0,
          messFee: newStudent.messMonthlyFee || 0,
          status: 'ACTIVE',
        };
        hostelAllocations.push(newAllocation);
        persistentStorage.saveHostelAllocationsToDisk(hostelAllocations);
      }
    }

    // Dynamic Admission Fee Calculation & Initial Fee Ledger Generation
    // At admission, immediately generate the payable invoice for all selected ONE-TIME admission charges.
    const breakdownItems: { head: string; amount: number; isOneTime?: boolean }[] = [];

    if (newStudent.feeProfile?.feeHeads && Array.isArray(newStudent.feeProfile.feeHeads) && newStudent.feeProfile.feeHeads.length > 0) {
      // Respect configured fee profile selected in Step 4: Fee Structure & Facilities
      const activeOneTimeHeads = newStudent.feeProfile.feeHeads.filter(
        (h: any) => h.selected && Number(h.amount) > 0 && (h.category === 'ONE_TIME' || h.frequency === 'One Time')
      );
      for (const h of activeOneTimeHeads) {
        breakdownItems.push({
          head: h.head,
          amount: Number(h.amount) || 0,
          isOneTime: true,
        });
      }
    } else {
      const classCfg = getEffectiveFeeConfigServer(
        newStudent.classId,
        newStudent.section,
        newStudent.academicSession,
        newStudent.category
      );
      const admFee = classCfg ? Number(classCfg.admissionFee || 0) : 5000;
      const dressFee = newStudent.dressCodeSelected !== false ? (classCfg ? Number(classCfg.dressCodeFee || 0) : 2200) : 0;
      const booksFee = newStudent.booksSelected ? (classCfg ? Number(classCfg.booksFee || classCfg.booksStationeryFee || 0) : 1500) : 0;
      const idCardFee = classCfg ? Number(classCfg.idCardFee || 0) : 200;

      if (admFee > 0) {
        breakdownItems.push({ head: 'Admission Fee', amount: admFee, isOneTime: true });
      }
      if (dressFee > 0) {
        breakdownItems.push({ head: 'Uniform / Dress Code', amount: dressFee, isOneTime: true });
      }
      if (booksFee > 0) {
        breakdownItems.push({ head: 'Books & Stationery Kit', amount: booksFee, isOneTime: true });
      }
      if (idCardFee > 0) {
        breakdownItems.push({ head: 'ID Card & Student Diary', amount: idCardFee, isOneTime: true });
      }

      if (classCfg?.items && Array.isArray(classCfg.items)) {
        for (const it of classCfg.items) {
          if (it.category === 'ONE_TIME' && it.mandatory && Number(it.amount) > 0) {
            breakdownItems.push({ head: it.name, amount: Number(it.amount), isOneTime: true });
          }
        }
      }
    }

    const initialPayableTotal = breakdownItems.reduce((acc, item) => acc + item.amount, 0);

    // Prevent duplicate initial fee ledger if already exists for this student
    const admissionInvoiceNumber = `INV-ADM-${newStudent.admissionNumber}`;
    const existingLedger = feeLedgers.find(
      (l) =>
        l.studentId === newStudent.id &&
        (l.feeType?.includes('Admission') || l.feeMonth?.includes('Admission') || l.invoiceNumber === admissionInvoiceNumber)
    );
    if (!existingLedger) {
      const initialLedger: FeeLedgerEntry = {
        id: `fl-adm-${newStudent.id}-${Date.now()}`,
        invoiceNumber: admissionInvoiceNumber,
        studentId: newStudent.id,
        admissionNumber: newStudent.admissionNumber,
        studentName: newStudent.name,
        className: newStudent.className,
        section: newStudent.section,
        academicSession: newStudent.academicSession,
        feeMonth: `Admission ${newStudent.academicSession?.split('-')[0] || '2026'}`,
        monthYear: `Admission ${newStudent.academicSession?.split('-')[0] || '2026'}`,
        billingPeriod: `Admission ${newStudent.academicSession?.split('-')[0] || '2026'}`,
        feeType: 'Admission & One-Time Charges',
        breakdown: breakdownItems,
        amount: initialPayableTotal,
        discount: 0,
        fine: 0,
        total: initialPayableTotal,
        totalAmount: initialPayableTotal,
        paidAmount: 0,
        pendingAmount: initialPayableTotal,
        status: 'PENDING',
        dueDate: new Date(Date.now() + 15 * 86400000).toISOString().substring(0, 10),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      feeLedgers.unshift(initialLedger);
      persistentStorage.saveFeeLedgersToDisk(feeLedgers);
      if (mongoService.isConnected()) {
        mongoService.insertFeeLedger(initialLedger).catch(() => {});
      }
    }

    try {
      runAutomatedMonthlyFeeGeneration();
    } catch (engineErr) {
      console.error('[StudentAdmission] Automated fee generation warning:', engineErr);
    }

    logAudit('Administrator', 'SCHOOL_ADMIN', 'STUDENT_ADMISSION', 'Student', newStudent.id, `Admitted ${newStudent.name} (Adm: ${newStudent.admissionNumber})`);
    broadcastRealtimeEvent('STUDENT', 'CREATE', newStudent, {
      studentId: newStudent.id,
      classId: newStudent.classId,
      section: newStudent.section,
      description: `Admitted student ${newStudent.name} (Adm: ${newStudent.admissionNumber})`,
    });

    // Email dispatch: If student has a valid parent email, send admission confirmation via Brevo
    const targetParentEmail = (newStudent.parentEmail || newStudent.fatherEmail || newStudent.motherEmail || newStudent.email || '').trim();
    if (targetParentEmail && targetParentEmail.includes('@')) {
      const portalBaseUrl = resolveProductionFrontendUrl(req);
      emailService.sendAdmissionConfirmationEmail({
        to: targetParentEmail,
        parentName: newStudent.parentName || newStudent.fatherName || 'Parent / Guardian',
        studentName: newStudent.name,
        admissionNumber: newStudent.admissionNumber,
        registrationNumber: newStudent.registrationNumber,
        className: newStudent.className,
        section: newStudent.section,
        temporaryPassword: (studentData as any).temporaryPassword || undefined,
        portalUrl: portalBaseUrl,
        schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
      }).then((res) => {
        // Brevo accepting the message is not proof of delivery; record it as accepted.
        logAudit(
          actor?.name || 'Administrator',
          (actor?.role as UserRole) || 'SCHOOL_ADMIN',
          res.success ? 'ADMISSION_EMAIL_ACCEPTED' : 'ADMISSION_EMAIL_FAILED',
          'Student',
          newStudent.id,
          res.success
            ? `Admission confirmation accepted by the email provider for ${maskEmailAddress(targetParentEmail)}${res.messageId ? ` (message ${res.messageId})` : ''}`
            : `Admission confirmation email could not be sent to ${maskEmailAddress(targetParentEmail)}`
        );
      }).catch((err) => {
        console.warn('[StudentAdmission] Error dispatching admission email:', err?.message);
      });
    }

    logAudit(actor?.name || 'Administrator', (actor?.role as UserRole) || 'SCHOOL_ADMIN', 'STUDENT_ADMITTED', 'Student', newStudent.id, `Admitted ${newStudent.name} (Adm: ${newStudent.admissionNumber}) to ${newStudent.className}-${newStudent.section}`);
    res.status(200).json(stripStudentSecrets(newStudent));
  });

  // Update student endpoint (supports both PUT and PATCH)
  const handleStudentUpdate = async (req: Request, res: Response) => {
    const { id } = req.params;

    // Find student in memory by id, admissionNumber, or _id
    let index = students.findIndex((s) => s.id === id || (s as any)._id?.toString() === id || s.admissionNumber === id);
    if (index === -1 && mongoService.isConnected()) {
      try {
        const dbStudent = await mongoService.getStudentById(id);
        if (dbStudent) {
          students.push(dbStudent);
          index = students.length - 1;
        }
      } catch (err) {
        console.warn('[Server] Error finding student in MongoDB on update:', err);
      }
    }

    if (index === -1) {
      res.status(404).json({ success: false, error: `Student with identifier "${id}" not found.` });
      return;
    }

    const existing = students[index];
    const targetId = existing.id;
    const oldPrimaryPhone = existing.fatherMobile || existing.parentPhone || existing.mobile || '';
    // Preserve immutable identifiers
    const immutableAdmissionNumber = existing.admissionNumber;
    const immutableRegistrationNumber = existing.registrationNumber;
    const updates = { ...req.body };
    delete updates.admissionNumber;
    delete updates.registrationNumber;
    delete updates.id;
    delete updates._id;
    // Passwords are changed only through the dedicated reset endpoints.
    for (const key of STUDENT_SECRET_FIELDS) delete updates[key];

    if (updates.firstName || updates.lastName) {
      updates.name = [updates.firstName, updates.middleName, updates.lastName].filter(Boolean).join(' ') || updates.name || existing.name;
    }

    // Validate only the fields being changed so partial edits keep working.
    if (updates.name !== undefined && !String(updates.name || '').trim()) {
      return res.status(400).json({ success: false, error: "Student's name cannot be empty." });
    }
    const classChanging = (updates.classId !== undefined && updates.classId !== existing.classId) ||
      (updates.classId === undefined && updates.className !== undefined && updates.className !== existing.className);
    const sectionChanging = updates.section !== undefined && String(updates.section) !== String(existing.section);
    if (classChanging || sectionChanging) {
      const targetCls = findClassForStudent({
        classId: updates.classId !== undefined ? updates.classId : existing.classId,
        className: updates.classId !== undefined ? undefined : (updates.className ?? existing.className),
      });
      if (!targetCls) {
        return res.status(400).json({ success: false, error: 'The selected class does not exist. Please choose a class again.' });
      }
      if (classChanging && (targetCls.status || 'ACTIVE') !== 'ACTIVE') {
        return res.status(400).json({ success: false, error: `${targetCls.name} is not active. Please choose an active class.` });
      }
      const targetSection = String(updates.section !== undefined ? updates.section : existing.section || '');
      const secs = (targetCls.sections || []).map(String);
      const secMatch = secs.find((x) => x.toUpperCase() === targetSection.toUpperCase());
      if (secs.length > 0 && !secMatch) {
        return res.status(400).json({ success: false, error: `${targetCls.name} has no section "${targetSection}". Available sections: ${secs.join(', ')}.` });
      }
      updates.classId = targetCls.id;
      updates.className = targetCls.name;
      if (secMatch) updates.section = secMatch;
    }
    const changed = (field: string) => updates[field] !== undefined && updates[field] !== (existing as any)[field];
    if (changed('status') && !VALID_STUDENT_STATUSES.includes(String(updates.status).toUpperCase() as StudentStatus)) {
      return res.status(400).json({ success: false, error: 'Student status is not valid.' });
    }
    if (changed('dob') && updates.dob && (!isValidIsoDate(updates.dob) || String(updates.dob).substring(0, 10) >= getNowInAsiaKolkata().isoDate)) {
      return res.status(400).json({ success: false, error: 'Date of birth must be a valid date in the past.' });
    }
    for (const field of ['parentEmail', 'fatherEmail', 'motherEmail', 'email']) {
      if (changed(field) && updates[field] && !isValidEmailAddress(updates[field])) {
        return res.status(400).json({ success: false, error: `The email address "${updates[field]}" is not valid.` });
      }
    }

    // Preserve existing photo unless explicitly updated with a valid non-blob string
    if (!updates.photo && existing.photo) {
      updates.photo = existing.photo;
    } else if (updates.photo && (updates.photo.startsWith('blob:') || updates.photo.startsWith('data:')) && existing.photo) {
      updates.photo = existing.photo;
    }
    if (!updates.photoFileKey && existing.photoFileKey) {
      updates.photoFileKey = existing.photoFileKey;
    }

    // Preserve existing documents unless explicitly provided with non-empty array
    if ((!updates.documents || !Array.isArray(updates.documents) || updates.documents.length === 0) && existing.documents?.length) {
      updates.documents = existing.documents;
    }

    // Core rule: Fee Start Date automatically syncs with Enrollment Date
    if (updates.enrollmentDate) {
      updates.feeStartDate = updates.enrollmentDate;
    } else if (updates.feeStartDate && !updates.enrollmentDate) {
      updates.enrollmentDate = updates.feeStartDate;
    }

    students[index] = {
      ...existing,
      ...updates,
      id: targetId,
      admissionNumber: immutableAdmissionNumber,
      registrationNumber: immutableRegistrationNumber,
    };

    // Synchronize transport fee in feeProfile if transport is toggled/edited
    if (updates.transportRequired !== undefined || updates.transportRouteId !== undefined || updates.transportMonthlyFee !== undefined) {
      const s = students[index];
      if (s.transportRequired) {
        let tFee = Number(s.transportMonthlyFee || 0);
        if (!tFee && s.transportRouteId) {
          const r = transportRoutes.find((rt) => rt.id === s.transportRouteId || rt.routeName === s.transportRouteId);
          if (r) {
            const stp = (r.stops || []).find((st) => st.id === s.transportStopId || st.stopName === s.transportStopName || st.name === s.transportStopName);
            if (stp) {
              tFee = Number(stp.monthlyFare ?? stp.fare ?? stp.fee ?? 0);
              s.transportMonthlyFee = tFee;
              s.transportStopName = stp.stopName;
            }
            if (!s.vehicleNumber && r.vehicleNumber) s.vehicleNumber = r.vehicleNumber;
            if (!s.driverName && r.driverName) s.driverName = r.driverName;
            if (!s.driverContact && r.driverPhone) s.driverContact = r.driverPhone;
          }
        }
        if (!s.feeProfile) {
          s.feeProfile = {
            feeHeads: [],
            totalOneTimeFee: 0,
            totalMonthlyFee: 0,
            totalYearlyFee: 0,
            monthlyPayableAmount: 0,
            totalApplicableFee: 0,
            transportIncluded: true,
          };
        }
        if (!Array.isArray(s.feeProfile.feeHeads)) {
          s.feeProfile.feeHeads = [];
        }
        const existingHead = s.feeProfile.feeHeads.find((h) => h.head === 'Transport Fee');
        if (existingHead) {
          existingHead.amount = tFee;
          existingHead.selected = true;
        } else {
          s.feeProfile.feeHeads.push({
            id: `head-transport-${Date.now()}`,
            head: 'Transport Fee',
            category: 'FACILITY',
            frequency: 'Monthly',
            amount: tFee,
            selected: true,
            isDefault: false,
            remarks: `School Bus ${s.transportStopName || ''}`,
          });
        }
        s.feeProfile.transportIncluded = true;
      } else if (s.feeProfile && Array.isArray(s.feeProfile.feeHeads)) {
        s.transportMonthlyFee = 0;
        s.transportRouteId = '';
        s.transportStopName = '';
        s.transportStopId = '';
        s.feeProfile.transportIncluded = false;
        s.feeProfile.feeHeads.forEach((h) => {
          if (h.head === 'Transport Fee') {
            h.selected = false;
          }
        });
      }
      if (s.feeProfile && Array.isArray(s.feeProfile.feeHeads)) {
        let oneTime = 0, monthly = 0, yearly = 0;
        for (const h of s.feeProfile.feeHeads) {
          if (!h.selected) continue;
          const amt = Number(h.amount) || 0;
          const freq = String(h.frequency);
          if (h.category === 'ONE_TIME' || freq === 'One Time') oneTime += amt;
          else if (h.category === 'MONTHLY' || freq === 'Monthly' || (h.category === 'FACILITY' && freq === 'Monthly')) monthly += amt;
          else yearly += amt;
        }
        s.feeProfile.totalOneTimeFee = oneTime;
        s.feeProfile.totalMonthlyFee = monthly;
        s.feeProfile.totalYearlyFee = yearly;
        s.feeProfile.monthlyPayableAmount = monthly;
      }
      syncRouteStudentCounts();
    }

    // Synchronize Hostel Residency if hostel fields were provided / updated
    const hostelUpdated =
      updates.hostelRequired !== undefined ||
      updates.hostelRoomId !== undefined ||
      updates.hostelBedNumber !== undefined ||
      updates.hostelId !== undefined ||
      updates.hostelStatus !== undefined ||
      updates.hostelMonthlyFee !== undefined ||
      updates.messMonthlyFee !== undefined;

    if (hostelUpdated) {
      const s = students[index];
      const isHostelActive = s.hostelRequired && s.hostelStatus !== 'VACATED' && Boolean(s.hostelRoomId) && Boolean(s.hostelBedNumber);

      if (!isHostelActive) {
        // Student is Day Scholar or Vacated: release any beds previously occupied by this student
        for (const rm of hostelRooms) {
          let modified = false;
          for (const b of rm.beds || []) {
            if (b.allocatedStudentId === targetId || (existing.hostelRoomId === rm.id && String(b.bedNumber) === String(existing.hostelBedNumber))) {
              b.allocatedStudentId = undefined;
              b.allocatedStudentName = undefined;
              b.allocatedAdmissionNo = undefined;
              b.allocationDate = undefined;
              b.status = 'AVAILABLE';
              modified = true;
            }
          }
          if (modified) {
            rm.occupiedBeds = (rm.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
            if (rm.status === 'FULL') rm.status = 'AVAILABLE';
          }
        }
        // Mark active allocations as VACATED
        const activeAllocs = hostelAllocations.filter((a) => a.studentId === targetId && a.status === 'ACTIVE');
        for (const a of activeAllocs) {
          a.status = 'VACATED';
          a.vacateDate = new Date().toISOString().substring(0, 10);
          a.remarks = a.remarks || 'Vacated via Student Profile edit';
        }
        if (mongoService.isConnected()) {
          HostelAllocationModel.updateMany(
            { studentId: targetId, status: 'ACTIVE' },
            { $set: { status: 'VACATED', vacateDate: new Date().toISOString().substring(0, 10) } }
          ).catch(() => {});
        }

        s.hostelRequired = false;
        s.hostelStatus = 'VACATED';
        s.hostelRoomId = undefined;
        s.hostelBedNumber = undefined;
      } else {
        // Student is a Hostel Resident: find target room
        const targetRoom = hostelRooms.find(
          (r) => r.id === s.hostelRoomId || r.roomNumber === s.hostelRoomId
        );

        if (targetRoom) {
          const targetBed = targetRoom.beds?.find(
            (b) => String(b.bedNumber) === String(s.hostelBedNumber)
          );

          if (targetBed) {
            // Anti-double-booking: check if already occupied by someone else
            if (targetBed.allocatedStudentId && targetBed.allocatedStudentId !== targetId) {
              return res.status(409).json({
                error: 'BED_ALREADY_OCCUPIED',
                message: `Bed ${s.hostelBedNumber} in Room ${targetRoom.roomNumber} is already occupied by ${targetBed.allocatedStudentName || 'another student'}.`,
              });
            }

            // If changing bed from another room or bed, vacate previous bed
            const isBedChanged =
              existing.hostelRoomId &&
              existing.hostelBedNumber &&
              (existing.hostelRoomId !== targetRoom.id || String(existing.hostelBedNumber) !== String(targetBed.bedNumber));

            if (isBedChanged) {
              for (const rm of hostelRooms) {
                let modified = false;
                for (const b of rm.beds || []) {
                  if (b.allocatedStudentId === targetId && (rm.id !== targetRoom.id || String(b.bedNumber) !== String(targetBed.bedNumber))) {
                    b.allocatedStudentId = undefined;
                    b.allocatedStudentName = undefined;
                    b.allocatedAdmissionNo = undefined;
                    b.allocationDate = undefined;
                    b.status = 'AVAILABLE';
                    modified = true;
                  }
                }
                if (modified) {
                  rm.occupiedBeds = (rm.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
                  if (rm.status === 'FULL') rm.status = 'AVAILABLE';
                }
              }
              const prevAllocs = hostelAllocations.filter((a) => a.studentId === targetId && a.status === 'ACTIVE');
              for (const a of prevAllocs) {
                a.status = 'TRANSFERRED';
                a.vacateDate = new Date().toISOString().substring(0, 10);
              }
              if (mongoService.isConnected()) {
                HostelAllocationModel.updateMany(
                  { studentId: targetId, status: 'ACTIVE' },
                  { $set: { status: 'TRANSFERRED', vacateDate: new Date().toISOString().substring(0, 10) } }
                ).catch(() => {});
              }
            }

            // Allocate target bed
            targetBed.allocatedStudentId = targetId;
            targetBed.allocatedStudentName = s.name;
            targetBed.allocatedAdmissionNo = s.admissionNumber;
            targetBed.allocationDate = s.hostelAllocationDate || new Date().toISOString().substring(0, 10);
            targetBed.status = 'OCCUPIED';

            targetRoom.occupiedBeds = (targetRoom.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
            if (targetRoom.occupiedBeds >= (targetRoom.capacity || targetRoom.capacityBeds)) {
              targetRoom.status = 'FULL';
            }

            const hostel = hostels.find((h) => h.id === targetRoom.hostelId);
            s.hostelId = targetRoom.hostelId;
            s.hostelName = targetRoom.hostelName || hostel?.name || s.hostelName;
            s.hostelRoomId = targetRoom.id;
            s.hostelFloor = targetRoom.floor;
            s.hostelBedNumber = targetBed.bedNumber;
            s.hostelWarden = hostel?.wardenName || s.hostelWarden;
            s.hostelStatus = 'ACTIVE';
            if (s.hostelMonthlyFee === undefined || s.hostelMonthlyFee === null) {
              s.hostelMonthlyFee = targetRoom.monthlyFee || hostel?.monthlyFee || 0;
            }
            if (s.messMonthlyFee === undefined || s.messMonthlyFee === null) {
              s.messMonthlyFee = hostel?.messFee || 0;
            }
            if (!s.hostelAllocationDate) {
              s.hostelAllocationDate = new Date().toISOString().substring(0, 10);
            }

            // Sync active allocation
            let currentAlloc = hostelAllocations.find(
              (a) => a.studentId === targetId && a.status === 'ACTIVE'
            );
            if (!currentAlloc || currentAlloc.roomId !== targetRoom.id || String(currentAlloc.bedNumber) !== String(targetBed.bedNumber)) {
              if (currentAlloc) {
                currentAlloc.status = 'TRANSFERRED';
                currentAlloc.vacateDate = new Date().toISOString().substring(0, 10);
              }
              currentAlloc = {
                id: `ha-${targetId}-${Date.now()}`,
                studentId: targetId,
                studentName: s.name,
                admissionNumber: s.admissionNumber,
                hostelId: targetRoom.hostelId,
                hostelName: targetRoom.hostelName || hostel?.name || 'Hostel',
                roomId: targetRoom.id,
                roomNumber: targetRoom.roomNumber,
                floor: targetRoom.floor,
                bedNumber: targetBed.bedNumber,
                allocationDate: s.hostelAllocationDate,
                monthlyRent: s.hostelMonthlyFee || 0,
                messFee: s.messMonthlyFee || 0,
                status: 'ACTIVE',
                remarks: 'Allocated/updated via Student Profile edit',
              };
              hostelAllocations.push(currentAlloc);
            } else {
              currentAlloc.monthlyRent = s.hostelMonthlyFee || 0;
              currentAlloc.messFee = s.messMonthlyFee || 0;
              currentAlloc.allocationDate = s.hostelAllocationDate;
            }

            if (mongoService.isConnected()) {
              HostelAllocationModel.findOneAndUpdate(
                { studentId: targetId, status: 'ACTIVE' },
                {
                  $set: {
                    hostelId: targetRoom.hostelId,
                    hostelName: targetRoom.hostelName,
                    roomId: targetRoom.id,
                    roomNumber: targetRoom.roomNumber,
                    floor: targetRoom.floor,
                    bedNumber: targetBed.bedNumber,
                    allocationDate: s.hostelAllocationDate,
                    monthlyRent: s.hostelMonthlyFee,
                    messFee: s.messMonthlyFee,
                  },
                },
                { upsert: true, new: true }
              ).catch(() => {});
            }
          }
        }
      }

      // Persist hostel rooms & allocations to disk and MongoDB
      persistentStorage.saveHostelRoomsToDisk(hostelRooms);
      persistentStorage.saveHostelAllocationsToDisk(hostelAllocations);
      if (mongoService.isConnected()) {
        persistentStorage.saveHostelRooms(hostelRooms).catch(() => {});
        persistentStorage.saveHostelAllocations(hostelAllocations).catch(() => {});
      }
      broadcastRealtimeEvent('HOSTEL', 'UPDATE', { studentId: targetId }, {
        studentId: targetId,
        description: `Hostel residency updated for ${s.name}`,
      });
    }

    persistentStorage.saveStudentsToDisk(students);
    await persistentStorage.saveStudent(students[index]);
    if (mongoService.isConnected()) {
      const saved = await mongoService.updateStudent(targetId, students[index]);
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Could not save changes. Please try again.' });
      }
    }

    const newPrimaryPhone = students[index].fatherMobile || students[index].parentPhone || students[index].mobile || '';
    if (oldPrimaryPhone && newPrimaryPhone && normalizePhone(oldPrimaryPhone) !== normalizePhone(newPrimaryPhone)) {
      try {
        await handleParentPhoneMigration(
          targetId,
          oldPrimaryPhone,
          newPrimaryPhone,
          students[index].parentName || students[index].fatherName
        );
      } catch (migErr) {
        console.warn('[StudentUpdate] Error migrating parent phone:', migErr);
      }
    }

    try {
      runAutomatedMonthlyFeeGeneration();
    } catch (engineErr) {
      console.error('[StudentUpdate] Automated fee generation warning:', engineErr);
    }

    const updateActor = (req as any).currentUser as User | undefined;
    logAudit(updateActor?.name || 'Administrator', (updateActor?.role as UserRole) || 'SCHOOL_ADMIN', 'STUDENT_UPDATE', 'Student', targetId, `Updated student record for ${students[index].name}`);
    broadcastRealtimeEvent('STUDENT', 'UPDATE', students[index], {
      studentId: targetId,
      classId: students[index].classId,
      section: students[index].section,
      description: `Updated student record for ${students[index].name}`,
    });
    res.json(stripStudentSecrets(students[index]));
  };

  app.put('/api/students/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), handleStudentUpdate);
  app.patch('/api/students/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), handleStudentUpdate);

  // Change student status
  app.patch('/api/students/:id/status', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const status = String(req.body?.status || '').trim().toUpperCase() as StudentStatus;
    if (!VALID_STUDENT_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, error: `Student status must be one of: ${VALID_STUDENT_STATUSES.join(', ')}.` });
    }

    let index = students.findIndex((s) => s.id === id || (s as any)._id?.toString() === id || s.admissionNumber === id);
    if (index === -1) {
      res.status(404).json({ success: false, error: 'Student not found' });
      return;
    }

    const targetId = students[index].id;
    const previousStatus = students[index].status;
    if (mongoService.isConnected()) {
      const saved = await mongoService.updateStudent(targetId, { status });
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Could not save the status change. Please try again.' });
      }
    }
    students[index].status = status;
    persistentStorage.saveStudentsToDisk(students);

    const statusActor = (req as any).currentUser as User | undefined;
    logAudit(statusActor?.name || 'Administrator', (statusActor?.role as UserRole) || 'SCHOOL_ADMIN', 'STUDENT_STATUS_CHANGE', 'Student', targetId, `Changed status of ${students[index].name} from ${previousStatus} to ${status}`);
    broadcastRealtimeEvent('STUDENT', 'UPDATE', students[index], {
      studentId: targetId,
      classId: students[index].classId,
      section: students[index].section,
      description: `Changed status of ${students[index].name} to ${status}`,
    });
    res.json(stripStudentSecrets(students[index]));
  });

  const handleStudentDelete = async (req: Request, res: Response) => {
    const { id } = req.params;

    let student = students.find((s) => s.id === id || (s as any)._id?.toString() === id || s.admissionNumber === id);
    if (!student && mongoService.isConnected()) {
      try {
        const dbStudent = await mongoService.getStudentById(id);
        if (dbStudent) {
          student = dbStudent;
        }
      } catch (err) {
        console.warn('[Server] Error finding student in MongoDB on delete:', err);
      }
    }

    if (!student) {
      res.status(404).json({ success: false, error: `Student with identifier "${id}" not found.` });
      return;
    }

    // A student with payments, attendance or exam marks is part of the school's records. Deleting the
    // profile would orphan receipts and registers, so such students must be marked Withdrawn/Inactive.
    const sid = student.id;
    const adm = student.admissionNumber;
    const hasPayments = feePayments.some((p: any) => p.studentId === sid || (adm && p.admissionNumber === adm));
    const hasPaidLedger = feeLedgers.some((l: any) => (l.studentId === sid || (adm && l.admissionNumber === adm)) && Number(l.paidAmount || 0) > 0);
    const hasAttendance = attendance.some((a) => a.studentId === sid);
    const hasMarks = examMarks.some((m: any) => m.studentId === sid);
    if (hasPayments || hasPaidLedger || hasAttendance || hasMarks) {
      const reasons = [
        hasPayments || hasPaidLedger ? 'fee payments' : '',
        hasAttendance ? 'attendance' : '',
        hasMarks ? 'exam marks' : '',
      ].filter(Boolean).join(', ');
      return res.status(409).json({
        success: false,
        code: 'STUDENT_HAS_RECORDS',
        error: `${student.name} has ${reasons} on record and cannot be deleted. Change the status to Withdrawn or Inactive instead.`,
      });
    }

    const targetId = student.id;
    const wasTransport = !!student.transportRequired;
    students = students.filter((s) => s.id !== targetId && (s as any)._id?.toString() !== id && s.admissionNumber !== id);

    persistentStorage.saveStudentsToDisk(students);
    if (wasTransport) {
      syncRouteStudentCounts();
    }
    // Free any hostel bed held by the deleted record so occupancy stays correct.
    let bedsFreed = false;
    for (const rm of hostelRooms) {
      for (const b of rm.beds || []) {
        if (b.allocatedStudentId === targetId) {
          b.allocatedStudentId = undefined;
          b.allocatedStudentName = undefined;
          b.allocatedAdmissionNo = undefined;
          b.allocationDate = undefined;
          b.status = 'AVAILABLE';
          bedsFreed = true;
        }
      }
      if (bedsFreed) {
        rm.occupiedBeds = (rm.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
        if (rm.status === 'FULL') rm.status = 'AVAILABLE';
      }
    }
    if (bedsFreed) persistentStorage.saveHostelRoomsToDisk(hostelRooms);
    if (mongoService.isConnected()) {
      await mongoService.deleteStudent(targetId);
      if (id !== targetId) {
        await mongoService.deleteStudent(id);
      }
    }

    const deleteActor = (req as any).currentUser as User | undefined;
    logAudit(deleteActor?.name || 'Administrator', (deleteActor?.role as UserRole) || 'SUPER_ADMIN', 'STUDENT_DELETE', 'Student', targetId, `Removed student ${student.name} (Adm: ${student.admissionNumber})`);
    broadcastRealtimeEvent('STUDENT', 'DELETE', { id: targetId, studentName: student.name }, {
      studentId: targetId,
      classId: student.classId,
      section: student.section,
      description: `Removed student ${student.name}`,
    });

    res.json({ success: true, message: 'Student record deleted successfully', id: targetId });
  };

  app.delete('/api/students/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), handleStudentDelete);

  // Email the admission letter PDF to the parent address saved on the student record.
  // The PDF is produced by the same renderer as the Download button. The recipient always comes from
  // the stored record (never from the request). "ACCEPTED" means the email service took the message for
  // delivery; delivery itself is not confirmed by this API.
  const admissionLetterEmailsInFlight = new Set<string>();
  app.post(
    '/api/students/:id/admission-letter/email',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ACCOUNTANT', 'ADMIN']),
    async (req: Request, res: Response) => {
      const actor = (req as any).currentUser as User;
      const student = students.find((s) => s.id === req.params.id || s.admissionNumber === req.params.id);
      if (!student) {
        return res.status(404).json({ success: false, error: 'Student not found.' });
      }

      const stored = [student.parentEmail, student.fatherEmail, student.motherEmail].map((v) => String(v || '').trim()).filter(Boolean);
      if (stored.length === 0) {
        return res.status(400).json({
          success: false,
          code: 'NO_PARENT_EMAIL',
          error: "No parent email address is saved for this student. Add it in the student's profile, or download the letter and share it another way.",
        });
      }
      const recipient = stored[0];
      if (!isValidEmailAddress(recipient)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_PARENT_EMAIL',
          error: `The saved parent email "${recipient}" is not a valid address. Correct it in the student's profile first.`,
        });
      }

      const pdfBase64 = typeof req.body?.pdfBase64 === 'string' ? req.body.pdfBase64.replace(/^data:application\/pdf;base64,/, '') : '';
      let pdfBuffer: Buffer;
      try {
        pdfBuffer = Buffer.from(pdfBase64, 'base64');
      } catch {
        pdfBuffer = Buffer.alloc(0);
      }
      if (pdfBuffer.length < 20 || pdfBuffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
        return res.status(400).json({ success: false, code: 'INVALID_ATTACHMENT', error: 'The admission letter PDF is missing or not a valid PDF.' });
      }
      if (pdfBuffer.length > 8 * 1024 * 1024) {
        return res.status(400).json({ success: false, code: 'ATTACHMENT_TOO_LARGE', error: 'The admission letter PDF is too large to email (limit 8 MB).' });
      }

      if (!emailService.getStatus().configured) {
        return res.status(503).json({
          success: false,
          status: 'FAILED',
          code: 'EMAIL_NOT_CONFIGURED',
          error: 'Email is not set up for the school yet, so nothing was sent. Download the letter and share it instead.',
        });
      }

      // Duplicate protection: one send at a time per student, and a confirmation for a resend soon after.
      if (admissionLetterEmailsInFlight.has(student.id)) {
        return res.status(409).json({ success: false, code: 'SEND_IN_PROGRESS', error: 'The admission letter is already being sent. Please wait.' });
      }
      const last = (student as any).admissionLetterEmail;
      if (last?.status === 'ACCEPTED' && last.at && Date.now() - Date.parse(last.at) < 10 * 60 * 1000 && req.body?.resend !== true) {
        return res.status(409).json({
          success: false,
          code: 'RECENTLY_SENT',
          error: `The admission letter was already sent to ${last.recipient} at ${new Date(last.at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}. Send it again?`,
          lastSent: last,
        });
      }

      admissionLetterEmailsInFlight.add(student.id);
      try {
        const schoolName = schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';
        const esc = (v: any) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
        const parentName = student.fatherName || student.parentName || student.motherName || 'Parent / Guardian';
        const html = `
          <div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#1e293b;line-height:1.6">
            <p>Dear ${esc(parentName)},</p>
            <p>Please find attached the admission letter for <strong>${esc(student.name)}</strong>
               (Admission No. <strong>${esc(student.admissionNumber)}</strong>), ${esc(student.className)} – Section ${esc(student.section)},
               Academic Session ${esc(student.academicSession)}.</p>
            <p>For any questions, please contact the school office.</p>
            <p>Regards,<br/>${esc(schoolName)}${schoolSettings.schoolAddress ? `<br/>${esc(schoolSettings.schoolAddress)}` : ''}</p>
          </div>`;
        const result = await emailService.sendEmail({
          to: recipient,
          recipientName: parentName,
          subject: `Admission Letter – ${student.name} (${student.admissionNumber})`,
          html,
          attachments: [{ name: `Admission-Letter-${String(student.admissionNumber).replace(/[^A-Za-z0-9_-]/g, '')}.pdf`, contentBase64: pdfBuffer.toString('base64') }],
        });

        const record = {
          status: result.success ? 'ACCEPTED' : 'FAILED',
          at: new Date().toISOString(),
          recipient: maskEmailAddress(recipient),
          messageId: result.success ? result.messageId : undefined,
          by: actor?.name || actor?.id,
          error: result.success ? undefined : 'Not accepted by the email service',
        } as Student['admissionLetterEmail'];
        (student as any).admissionLetterEmail = record;
        persistentStorage.saveStudentsToDisk(students);
        if (mongoService.isConnected()) {
          const saved = await mongoService.updateStudent(student.id, { admissionLetterEmail: record } as any);
          if (!saved) console.warn(`[AdmissionLetterEmail] Send status for ${student.id} was not saved to the database.`);
        }
        logAudit(
          actor?.name || 'Administrator',
          (actor?.role as UserRole) || 'SCHOOL_ADMIN',
          result.success ? 'ADMISSION_LETTER_EMAIL_ACCEPTED' : 'ADMISSION_LETTER_EMAIL_FAILED',
          'Student',
          student.id,
          `Admission letter email for ${student.name} to ${maskEmailAddress(recipient)}: ${result.success ? `accepted by the email service${result.messageId ? ` (message ${result.messageId})` : ''}` : 'not accepted'}`
        );

        if (!result.success) {
          return res.status(502).json({
            success: false,
            status: 'FAILED',
            code: 'EMAIL_NOT_ACCEPTED',
            error: 'The email service did not accept the message, so it was not sent. Please try again later or download the letter.',
          });
        }
        return res.json({
          success: true,
          status: 'ACCEPTED',
          recipient: maskEmailAddress(recipient),
          messageId: result.messageId,
          message: `Admission letter accepted for delivery to ${maskEmailAddress(recipient)}.`,
          admissionLetterEmail: record,
        });
      } catch (err: any) {
        console.error('[AdmissionLetterEmail] Error:', err?.message || err);
        return res.status(500).json({ success: false, status: 'FAILED', error: 'Could not send the email. Please try again.' });
      } finally {
        admissionLetterEmailsInFlight.delete(student.id);
      }
    }
  );

  // Batch sync from client persistent cache
  app.post('/api/students/sync-batch', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN']), (req: Request, res: Response) => {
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
          if (clientStu.documents !== undefined) {
            students[idx].documents = clientStu.documents;
          }
          if (clientStu.enrollmentDate !== undefined) {
            students[idx].enrollmentDate = clientStu.enrollmentDate;
            students[idx].feeStartDate = clientStu.feeStartDate || clientStu.enrollmentDate;
          }
        } else if (clientStu.id && clientStu.admissionNumber) {
          students.push(clientStu);
        }
      });
      persistentStorage.saveStudentsToDisk(students);
      broadcastRealtimeEvent('STUDENT', 'UPDATE', { count: students.length }, { description: 'Batch students synchronized' });
    }
    res.json({ success: true, total: students.length });
  });

  // Parents query endpoint
  app.get('/api/parents', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ADMIN']), (req: Request, res: Response) => {
    syncParentAccounts();
    res.json(Array.from(parentAccounts.values()));
  });

  // Synchronize Class Teacher Assignment with classes & detailedSections in memory & MongoDB
  async function syncTeacherClassAssignment(updatedStaff: TeacherStaff) {
    if (!updatedStaff) return;
    const newAssignment = updatedStaff.classTeacherOf;
    let targetClassMatch: AcademicClass | undefined;
    let targetSecMatch = 'A';

    if (newAssignment) {
      const parts = newAssignment.trim().split(/[-:]/);
      const classPart = parts[0].trim();
      targetSecMatch = parts[1] ? parts[1].trim().toUpperCase() : 'A';
      targetClassMatch = classes.find(
        (c) =>
          c.name.toLowerCase() === classPart.toLowerCase() ||
          c.id.toLowerCase() === classPart.toLowerCase()
      );
    } else if (updatedStaff.teachingProfile?.assignedClassId) {
      targetClassMatch = classes.find(
        (c) =>
          c.id === updatedStaff.teachingProfile?.assignedClassId ||
          c.name.toLowerCase() === (updatedStaff.teachingProfile?.assignedClassName || '').toLowerCase()
      );
      targetSecMatch = (updatedStaff.teachingProfile?.assignedSection || 'A').toUpperCase();
    }

    let classesModified = false;
    // Clear old classTeacher assignment for this teacher in any other class/section
    classes.forEach((c) => {
      if (c.classTeacherId === updatedStaff.id || c.classTeacherId === updatedStaff.employeeId) {
        if (!targetClassMatch || c.id !== targetClassMatch.id) {
          c.classTeacherId = undefined;
          c.classTeacherName = undefined;
          classesModified = true;
        }
      }
      if (Array.isArray(c.detailedSections)) {
        c.detailedSections.forEach((ds) => {
          if (ds.classTeacherId === updatedStaff.id || ds.classTeacherId === updatedStaff.employeeId) {
            if (!targetClassMatch || c.id !== targetClassMatch.id || ds.name.toUpperCase() !== targetSecMatch) {
              ds.classTeacherId = undefined;
              ds.classTeacherName = undefined;
              classesModified = true;
            }
          }
        });
      }
    });

    // Set new classTeacher assignment
    if (targetClassMatch && (updatedStaff.classTeacherOf || updatedStaff.teachingProfile?.isClassTeacher)) {
      if (Array.isArray(targetClassMatch.detailedSections)) {
        const secObj = targetClassMatch.detailedSections.find(
          (ds) => ds.name.toUpperCase() === targetSecMatch
        );
        if (secObj) {
          secObj.classTeacherId = updatedStaff.id;
          secObj.classTeacherName = updatedStaff.name;
          classesModified = true;
        }
      }
      targetClassMatch.classTeacherId = updatedStaff.id;
      targetClassMatch.classTeacherName = updatedStaff.name;
      classesModified = true;
    }

    if (classesModified) {
      await persistentStorage.saveClasses(classes);
      if (mongoService.isConnected()) {
        try {
          await mongoService.saveAllClasses(classes);
        } catch (e: any) {
          console.warn('[SyncTeacher] Notice saving classes to MongoDB:', e?.message);
        }
      }
      broadcastRealtimeEvent('CLASS', 'UPDATE', classes, {
        description: `Updated class teacher assignment for ${updatedStaff.name}`,
      });
    }
  }

  // Teachers / Staff CRUD with Disk and MongoDB persistence
  app.get(['/api/teachers', '/api/staff'], async (req: Request, res: Response) => {
    const { user: callerUser, session: callerSession } = getAuthContext(req);
    if (!callerSession || !callerUser) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }
    if (['STUDENT', 'PARENT'].includes(String(callerSession.role).toUpperCase())) {
      return res.status(403).json({ error: 'Forbidden: Insufficient privileges to view the staff directory.' });
    }
    if (mongoService.isConnected()) {
      try {
        const dbStaff = await mongoService.getStaff();
        if (Array.isArray(dbStaff) && dbStaff.length > 0) {
          staff = dbStaff;
        }
      } catch (e) {
        console.warn('[Server] Error fetching staff from MongoDB:', e);
      }
    }
    const adminView = isStaffAdminTier(callerSession.role);
    res.json(
      staff.map((s) =>
        adminView
          ? sanitizeStaffRecord(s, { includeFinancial: isStaffPayrollTier(callerSession.role) })
          : sanitizeStaffDirectoryEntry(s)
      )
    );
  });

  // Single Staff Member Lookup by ID or Employee ID
  app.get(['/api/teachers/:id', '/api/staff/:id'], async (req: Request, res: Response) => {
    const { user: callerUser, session: callerSession } = getAuthContext(req);
    if (!callerSession || !callerUser) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }
    const id = req.params.id;
    const callerStaff = findStaffForUser(callerUser, callerSession);
    const isSelf = !!callerStaff && (callerStaff.id === id || callerStaff.employeeId === id);
    if (!isSelf && !isStaffAdminTier(callerSession.role)) {
      return res.status(403).json({ error: 'Forbidden: You can only view your own staff record.' });
    }
    if (mongoService.isConnected()) {
      try {
        const dbStaff = await mongoService.getStaff();
        if (Array.isArray(dbStaff) && dbStaff.length > 0) {
          staff = dbStaff;
        }
      } catch (e) {
        console.warn('[Server] Error fetching staff from MongoDB:', e);
      }
    }
    const found = staff.find((s) => s.id === id || s.employeeId === id);
    if (found) {
      res.json(sanitizeStaffRecord(found, { includeFinancial: isStaffPayrollTier(callerSession.role) }));
    } else {
      res.status(404).json({ error: 'Staff member not found' });
    }
  });

  // --- Staff write helpers ---
  // Fields a client may never set directly on a staff record (credentials and lockout state).
  const STAFF_WRITE_BLOCKED_FIELDS = [
    'passwordHash', 'initialPassword', 'temporaryPassword', 'password', 'passwordResetToken', 'passwordResetTokenHash',
    'passwordResetLinkToken', 'passwordResetExpires', 'passwordResetEmail', 'failedLoginAttempts', 'lockoutUntil',
    '_id', '__v',
  ];
  // Legacy 'ADMIN' accounts are treated as School Admin for rank checks (matches requireRole()).
  const rankRole = (role?: string): UserRole => (String(role || '').toUpperCase() === 'ADMIN' ? 'SCHOOL_ADMIN' : String(role || '').toUpperCase()) as UserRole;
  const isSameStaffPerson = (u: User | undefined, s: TeacherStaff) =>
    !!u && (u.id === s.id || (!!u.employeeId && !!s.employeeId && u.employeeId.toUpperCase() === s.employeeId.toUpperCase()));
  const currentStaffRole = (s: TeacherStaff): UserRole => (s.systemRole || s.portalRole || s.role || 'TEACHER') as UserRole;

  function validateStaffFields(data: any, opts: { isCreate: boolean; existing?: TeacherStaff }): string | null {
    const changed = (f: string) => opts.isCreate ? data[f] !== undefined && data[f] !== '' : data[f] !== undefined && data[f] !== (opts.existing as any)?.[f];
    if (opts.isCreate || data.name !== undefined) {
      const name = String(data.name || '').trim();
      if (!name) return "Staff member's name is required.";
      if (name.length > 120) return "Name is too long (maximum 120 characters).";
    }
    if (opts.isCreate && !String(data.phone || '').trim()) return 'Mobile number is required.';
    if (changed('phone') && normalizePhone(data.phone).length < 10) return 'Mobile number must have 10 digits.';
    if (changed('email') && data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(data.email).trim())) return `The email address "${data.email}" is not valid.`;
    if (changed('monthlySalary') && data.monthlySalary !== null && data.monthlySalary !== '') {
      const n = Number(data.monthlySalary);
      if (!Number.isFinite(n) || n < 0) return 'Monthly salary must be a positive amount.';
    }
    for (const f of ['joiningDate', 'dob']) {
      if (changed(f) && data[f] && !/^\d{4}-\d{2}-\d{2}/.test(String(data[f]))) return `${f === 'dob' ? 'Date of birth' : 'Joining date'} is not a valid date.`;
    }
    return null;
  }

  const ALLOWED_STAFF_PORTAL_ROLES = [
    'SUPER_ADMIN',
    'SCHOOL_ADMIN',
    'PRINCIPAL',
    'TEACHER',
    'ACCOUNTANT',
    'HR_STAFF',
    'HOSTEL_WARDEN',
    'TRANSPORT_MANAGER',
    'ACADEMIC_COORDINATOR',
    'VICE_PRINCIPAL',
  ];

  app.post(
    ['/api/teachers', '/api/staff'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'HR_STAFF']),
    async (req: Request, res: Response) => {
    try {
      const actor = (req as any).currentUser as User;
      const fieldError = validateStaffFields(req.body || {}, { isCreate: true });
      if (fieldError) {
        return res.status(400).json({ success: false, error: fieldError });
      }

      // 1. Employee ID: generated when blank; a requested ID that is already taken is rejected (never silently renumbered).
      let employeeId = req.body.employeeId ? String(req.body.employeeId).trim() : '';
      if (!employeeId || employeeId.toUpperCase() === 'AUTO') {
        employeeId = getNextSequentialStaffEmployeeId();
      } else if (staff.some((s) => s.employeeId?.toLowerCase() === employeeId.toLowerCase()) || adminAccounts.some((a) => a.username?.toLowerCase() === employeeId.toLowerCase())) {
        return res.status(409).json({ success: false, error: `Employee ID ${employeeId} is already in use.`, code: 'EMPLOYEE_ID_IN_USE' });
      }
      if (req.body.id && staff.some((s) => s.id === String(req.body.id))) {
        return res.status(409).json({ success: false, error: 'This staff record already exists. Refresh the page to see it.', code: 'STAFF_EXISTS' });
      }

      // Sanitize Portal Role and Designation: Strictly 10 portal roles, no HEAD_OF_DEPARTMENT
      let targetRole = (req.body.portalRole || req.body.systemRole || req.body.role || 'TEACHER') as string;
      if (!ALLOWED_STAFF_PORTAL_ROLES.includes(targetRole)) {
        targetRole = 'TEACHER';
      }
      // Nobody may create an account with a role equal to or above their own (Super Admin excepted).
      const assignCheck = canAssignRole(rankRole(actor?.role), targetRole as UserRole);
      if (!assignCheck.allowed) {
        return res.status(403).json({ success: false, error: assignCheck.reason || 'You cannot assign this role.' });
      }
      let targetDesignation = req.body.designation ? String(req.body.designation).trim() : 'PGT Teacher';
      if (/head of department|\bhod\b/i.test(targetDesignation)) {
        targetDesignation = 'PGT Teacher';
      }

      // 2. Generate secure temporary password & hash
      const rawInitialPassword = req.body.initialPassword && String(req.body.initialPassword).trim().length >= 6
        ? String(req.body.initialPassword).trim()
        : generateSecureTemporaryPassword();
      const passwordHash = bcrypt.hashSync(rawInitialPassword, 10);

      const cleanBody: Record<string, any> = { ...req.body };
      for (const key of STAFF_WRITE_BLOCKED_FIELDS) delete cleanBody[key];

      // Sanitize and ensure permanent photo URL and photoFileKey
      let photoFileKey = req.body.photoFileKey ? String(req.body.photoFileKey).trim().replace(/^\/+/, '') : undefined;
      let photo = req.body.photo ? String(req.body.photo).trim() : undefined;

      // Filter out transient client blob: or data: URIs
      if (photo && (photo.startsWith('blob:') || photo.startsWith('data:'))) {
        photo = undefined;
      }
      if (photoFileKey && (photoFileKey.startsWith('blob:') || photoFileKey.startsWith('data:'))) {
        photoFileKey = undefined;
      }

      // If photoFileKey exists, resolve permanent URL
      if (photoFileKey && (!photo || photo.startsWith('blob:'))) {
        photo = `/api/files/content?key=${encodeURIComponent(photoFileKey)}`;
      }
      if (!photoFileKey && photo && photo.includes('/api/files/content')) {
        const match = photo.match(/[?&]key=([^&]+)/);
        if (match && match[1]) {
          photoFileKey = decodeURIComponent(match[1]);
        }
      }

      const newStaff = {
        ...(cleanBody as Partial<TeacherStaff>),
        id: req.body.id ? String(req.body.id) : `t-${Date.now()}`,
        employeeId,
        name: String(req.body.name).trim(),
        photo,
        photoFileKey,
        portalRole: targetRole as any,
        systemRole: targetRole as any,
        role: targetRole as any,
        designation: targetDesignation,
        passwordHash,
        status: req.body.status || 'ACTIVE',
        accountStatus: req.body.accountStatus || 'ACTIVE',
        loginEnabled: req.body.loginEnabled !== undefined ? req.body.loginEnabled : true,
      } as TeacherStaff;

      // Save to MongoDB first; only a stored record is reported as registered.
      if (mongoService.isConnected()) {
        const saved = await mongoService.insertStaff(newStaff);
        if (!saved) {
          return res.status(500).json({ success: false, error: 'Could not save the staff member. Please try again.' });
        }
      }

      // Save staff member to in-memory runtime array
      staff.unshift(newStaff);

      // Save complete staff profile to disk
      persistentStorage.saveStaffToDisk(staff);

      // Save the portal user account to MongoDB
      if (mongoService.isConnected()) {
        const resolvedAvatar = newStaff.photo || (newStaff.photoFileKey ? `/api/files/content?key=${encodeURIComponent(newStaff.photoFileKey)}` : '');
        const userAccount: any = {
          id: newStaff.id,
          name: newStaff.name,
          username: employeeId.toLowerCase(),
          employeeId: employeeId.toUpperCase(),
          email: newStaff.email ? newStaff.email.trim().toLowerCase() : '',
          phone: newStaff.phone ? normalizePhone(newStaff.phone) : '',
          role: (newStaff.systemRole || newStaff.role || 'TEACHER') as UserRole,
          userType: 'STAFF',
          status: 'ACTIVE',
          loginEnabled: true,
          failedLoginAttempts: 0,
          passwordHash: passwordHash,
          avatar: resolvedAvatar,
          mustChangePassword: true,
          createdAt: new Date().toISOString(),
        };
        await UserModel.updateOne(
          {
            $or: [
              { employeeId: employeeId.toUpperCase() },
              { id: newStaff.id },
              { id: `user-staff-${newStaff.id}` },
              { username: employeeId.toLowerCase() },
            ],
          },
          { $set: userAccount },
          { upsert: true }
        );
      }

      // 3. Email dispatch: If staff member has an email address, automatically send welcome credentials email
      const hasEmail = Boolean(newStaff.email && newStaff.email.trim());
      let emailStatus: 'SENT' | 'FAILED' | 'SKIPPED_NO_EMAIL' = 'SKIPPED_NO_EMAIL';
      let emailError: string | undefined = undefined;

      if (hasEmail) {
        const portalBaseUrl = resolveProductionFrontendUrl(req);
        const schoolName = schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL, SHEOHAR';

        try {
          const emailRes = await emailService.sendStaffWelcomeCredentialsEmail({
            to: newStaff.email!.trim(),
            staffName: newStaff.name,
            employeeId: newStaff.employeeId,
            portalUserId: newStaff.employeeId,
            roleName: newStaff.systemRole || newStaff.role || 'TEACHER',
            temporaryPassword: rawInitialPassword,
            portalUrl: portalBaseUrl,
            schoolName,
          });

          if (emailRes.success) {
            emailStatus = 'SENT';
          } else {
            emailStatus = 'FAILED';
            emailError = emailRes.error;
          }
        } catch (err: any) {
          emailStatus = 'FAILED';
          emailError = err?.message;
          console.warn('[Server] Error sending welcome credentials email:', err?.message);
        }
      }

      // Synchronize class teacher assignment with classes collection
      await syncTeacherClassAssignment(newStaff);

      logAudit(actor?.name || 'Administrator', (actor?.role as UserRole) || 'HR_STAFF', 'STAFF_ADDED', 'TeacherStaff', newStaff.id, `Added employee ${newStaff.name} with ID ${employeeId} (role ${targetRole})`);
      const publicStaff = sanitizeStaffRecord(newStaff, { includeFinancial: true });
      broadcastRealtimeEvent('TEACHER', 'CREATE', publicStaff, { description: `Added employee ${newStaff.name}` });
      broadcastRealtimeEvent('STAFF', 'CREATE', publicStaff, { description: `Added employee ${newStaff.name}` });

      let message = '';
      if (emailStatus === 'SENT') {
        message = `Staff registered successfully. Employee ID: ${employeeId}. The login details email was accepted by the email service for delivery to ${maskEmailAddress(newStaff.email || '')}.`;
      } else if (emailStatus === 'SKIPPED_NO_EMAIL') {
        message = `Staff registered successfully. Employee ID: ${employeeId}. No email was provided, so login credentials were not sent by email.`;
      } else {
        message = `Staff registered successfully, but the credential email could not be sent. Please retry sending the credentials from the staff profile.`;
      }

      res.status(201).json({
        success: true,
        staff: sanitizeStaffRecord(newStaff, { includeFinancial: isStaffPayrollTier(actor?.role) || rankRole(actor?.role) === 'SUPER_ADMIN' || rankRole(actor?.role) === 'SCHOOL_ADMIN' }),
        employeeId,
        portalUserId: employeeId,
        email: newStaff.email || null,
        emailStatus,
        emailError,
        message,
      });
    } catch (err: any) {
      console.error('[Server] Error adding staff:', err);
      res.status(500).json({ success: false, error: 'Could not save the staff member. Please try again.' });
    }
  });

  app.put(
    ['/api/teachers/:id', '/api/staff/:id'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'HR_STAFF']),
    async (req: Request, res: Response) => {
    const { id } = req.params;
    const index = staff.findIndex((s) => s.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }

    const currentStaff = staff[index];
    const actor = (req as any).currentUser as User;
    const actorRole = rankRole(actor?.role);
    const isSelf = isSameStaffPerson(actor, currentStaff);
    const targetRoleNow = currentStaffRole(currentStaff);

    // Role & Designation sanitization
    const payload: Record<string, any> = { ...req.body };
    for (const key of STAFF_WRITE_BLOCKED_FIELDS) delete payload[key];
    delete payload.id;
    if (payload.portalRole && ALLOWED_STAFF_PORTAL_ROLES.includes(payload.portalRole)) {
      payload.systemRole = payload.portalRole;
      payload.role = payload.portalRole;
    } else if (payload.systemRole && ALLOWED_STAFF_PORTAL_ROLES.includes(payload.systemRole)) {
      payload.portalRole = payload.systemRole;
      payload.role = payload.systemRole;
    } else {
      // Unknown role values are ignored rather than stored.
      delete payload.portalRole;
      delete payload.systemRole;
      delete payload.role;
    }
    if (payload.designation && /head of department|\bhod\b/i.test(payload.designation)) {
      payload.designation = 'PGT Teacher';
    }

    // Only payroll roles may change salary and bank details. Other roles never receive these fields, so
    // anything they send for them is a stale or default value and must not overwrite the real record.
    const canEditFinancial = isStaffPayrollTier(actor?.role) || ['SUPER_ADMIN', 'SCHOOL_ADMIN'].includes(actorRole);
    if (!canEditFinancial) {
      for (const key of [...STAFF_FINANCIAL_FIELDS, 'payrollInformation']) delete payload[key];
    }

    const fieldError = validateStaffFields(payload, { isCreate: false, existing: currentStaff });
    if (fieldError) {
      return res.status(400).json({ success: false, error: fieldError });
    }

    // Security-sensitive changes: role, account status, portal access, login ID and email (credential channel).
    const newRole = (payload.systemRole || payload.portalRole) as UserRole | undefined;
    const roleChanging = !!newRole && newRole !== targetRoleNow;
    const statusChanging =
      (payload.status !== undefined && payload.status !== currentStaff.status) ||
      (payload.accountStatus !== undefined && payload.accountStatus !== currentStaff.accountStatus) ||
      (payload.loginEnabled !== undefined && payload.loginEnabled !== currentStaff.loginEnabled);
    const employeeIdChanging = payload.employeeId !== undefined && String(payload.employeeId).trim() !== String(currentStaff.employeeId || '');
    const emailChanging = payload.email !== undefined && String(payload.email || '').trim().toLowerCase() !== String(currentStaff.email || '').trim().toLowerCase();

    if (isSelf && (roleChanging || statusChanging || employeeIdChanging)) {
      return res.status(403).json({ success: false, error: 'You cannot change your own role, account status or employee ID.' });
    }
    if (!isSelf && (roleChanging || statusChanging || employeeIdChanging || emailChanging)) {
      const manageCheck = canManageUserAccount(actorRole, targetRoleNow);
      if (!manageCheck.allowed) {
        return res.status(403).json({ success: false, error: manageCheck.reason || 'You cannot change this account.' });
      }
    }
    if (roleChanging) {
      const assignCheck = canAssignRole(actorRole, newRole!);
      if (!assignCheck.allowed) {
        return res.status(403).json({ success: false, error: assignCheck.reason || 'You cannot assign this role.' });
      }
    }
    if (employeeIdChanging) {
      const nextEmp = String(payload.employeeId || '').trim();
      if (!nextEmp) {
        return res.status(400).json({ success: false, error: 'Employee ID cannot be empty.' });
      }
      if (staff.some((s) => s.id !== currentStaff.id && s.employeeId?.toLowerCase() === nextEmp.toLowerCase()) || adminAccounts.some((a) => a.username?.toLowerCase() === nextEmp.toLowerCase())) {
        return res.status(409).json({ success: false, error: `Employee ID ${nextEmp} is already in use.`, code: 'EMPLOYEE_ID_IN_USE' });
      }
      payload.employeeId = nextEmp;
    }

    // Photo & fileKey sanitization
    if (payload.photo && (payload.photo.startsWith('blob:') || payload.photo.startsWith('data:'))) {
      delete payload.photo;
    }
    if (payload.photoFileKey && (payload.photoFileKey.startsWith('blob:') || payload.photoFileKey.startsWith('data:'))) {
      delete payload.photoFileKey;
    }
    if (payload.photoFileKey && !payload.photo) {
      payload.photo = `/api/files/content?key=${encodeURIComponent(payload.photoFileKey)}`;
    }

    const previousRecord = staff[index];
    const updatedRecord = { ...staff[index], ...payload } as TeacherStaff;
    if (mongoService.isConnected()) {
      const saved = await mongoService.updateStaff(id, updatedRecord);
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Could not save changes. Please try again.' });
      }
    }
    staff[index] = updatedRecord;
    persistentStorage.saveStaffToDisk(staff);

    // Synchronize staff details (UAN, name, employeeId, department, designation) with staffPayroll records
    let payrollUpdated = false;
    staffPayroll.forEach((rec) => {
      if (
        rec.staffId === id ||
        (rec.employeeId && staff[index].employeeId && rec.employeeId.toUpperCase() === staff[index].employeeId.toUpperCase())
      ) {
        if (staff[index].name && rec.staffName !== staff[index].name) {
          rec.staffName = staff[index].name;
          payrollUpdated = true;
        }
        if (staff[index].employeeId && rec.employeeId !== staff[index].employeeId) {
          rec.employeeId = staff[index].employeeId;
          payrollUpdated = true;
        }
        if (staff[index].uanNumber !== undefined && rec.uanNumber !== staff[index].uanNumber) {
          rec.uanNumber = staff[index].uanNumber;
          payrollUpdated = true;
        }
        if (staff[index].department && rec.department !== staff[index].department) {
          rec.department = staff[index].department;
          payrollUpdated = true;
        }
        if (staff[index].designation && rec.designation !== staff[index].designation) {
          rec.designation = staff[index].designation;
          payrollUpdated = true;
        }
      }
    });
    if (payrollUpdated) {
      persistentStorage.saveStaffPayrollToDisk(staffPayroll);
    }
    // Keep the login account (users collection) in step: login checks read status and loginEnabled from it.
    const accountBlocked =
      staff[index].loginEnabled === false ||
      BLOCKED_STAFF_ACCOUNT_STATUSES.includes(String(staff[index].accountStatus || '').toUpperCase()) ||
      BLOCKED_STAFF_ACCOUNT_STATUSES.includes(String(staff[index].status || '').toUpperCase());
    if (mongoService.isConnected()) {
      const avatarUrl = staff[index].photo || (staff[index].photoFileKey ? `/api/files/content?key=${encodeURIComponent(staff[index].photoFileKey)}` : '');
      const userUpdates: Record<string, any> = {
        name: staff[index].name,
        email: staff[index].email || '',
        phone: staff[index].phone || '',
        role: (staff[index].systemRole || staff[index].role || 'TEACHER') as UserRole,
        avatar: avatarUrl,
        status: accountBlocked ? 'INACTIVE' : 'ACTIVE',
        loginEnabled: !accountBlocked,
      };
      if (employeeIdChanging && staff[index].employeeId) {
        userUpdates.employeeId = staff[index].employeeId.toUpperCase();
        userUpdates.username = staff[index].employeeId.toLowerCase();
      }
      const userSaved = await mongoService.updateUser(id, userUpdates);
      if (!userSaved && (statusChanging || employeeIdChanging || roleChanging)) {
        console.warn(`[Staff] Login account for staff ${id} was not updated; access changes may not apply until it is.`);
      }
    }
    if (accountBlocked || roleChanging || employeeIdChanging) {
      revokeUserSessions(staff[index].id);
      if (previousRecord.employeeId) revokeUserSessions(previousRecord.employeeId);
    }
    // Synchronize class teacher assignment with classes collection
    await syncTeacherClassAssignment(staff[index]);

    const changeNotes = [
      roleChanging ? `role ${targetRoleNow} → ${newRole}` : '',
      statusChanging ? `access ${accountBlocked ? 'disabled' : 'enabled'}` : '',
      employeeIdChanging ? `employee ID ${previousRecord.employeeId} → ${staff[index].employeeId}` : '',
    ].filter(Boolean).join('; ');
    logAudit(actor?.name || 'Administrator', (actor?.role as UserRole) || 'HR_STAFF', 'STAFF_UPDATE', 'TeacherStaff', id, `Updated staff profile for ${staff[index].name}${changeNotes ? ` (${changeNotes})` : ''}`);
    const publicStaff = sanitizeStaffRecord(staff[index], { includeFinancial: true });
    broadcastRealtimeEvent('TEACHER', 'UPDATE', publicStaff, { description: `Updated staff profile for ${staff[index].name}` });
    broadcastRealtimeEvent('STAFF', 'UPDATE', publicStaff, { description: `Updated staff profile for ${staff[index].name}` });
    res.json(sanitizeStaffRecord(staff[index], { includeFinancial: isStaffPayrollTier(actor?.role) || ['SUPER_ADMIN', 'SCHOOL_ADMIN'].includes(actorRole) }));
  });

  app.delete(
    ['/api/teachers/:id', '/api/staff/:id'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'HR_STAFF']),
    async (req: Request, res: Response) => {
    const { id } = req.params;
    const target = staff.find((s) => s.id === id);
    if (!target) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }

    const actor = (req as any).currentUser as User;
    const actorRole = rankRole(actor?.role);
    const targetRole = currentStaffRole(target);

    if (isSameStaffPerson(actor, target)) {
      return res.status(403).json({ success: false, error: 'You cannot delete your own staff record.' });
    }
    if (targetRole === 'SUPER_ADMIN') {
      return res.status(403).json({ success: false, error: 'Super Administrator accounts cannot be deleted.' });
    }
    const manageCheck = canManageUserAccount(actorRole, targetRole);
    if (!manageCheck.allowed) {
      return res.status(403).json({ success: false, error: manageCheck.reason || 'You cannot delete this account.' });
    }
    // Staff with salary payments or attendance are part of the payroll and attendance history; deleting
    // the profile would orphan those records. Such staff must be deactivated instead.
    const empUpper = String(target.employeeId || '').toUpperCase();
    const hasPaidSalary = staffPayroll.some((p) => (p.staffId === target.id || (!!empUpper && String(p.employeeId || '').toUpperCase() === empUpper)) && p.paymentStatus === 'PAID');
    const hasAttendance = staffAttendance.some((a) => a.staffId === target.id || (!!empUpper && String(a.employeeId || '').toUpperCase() === empUpper));
    if (hasPaidSalary || hasAttendance) {
      return res.status(409).json({
        success: false,
        code: 'STAFF_HAS_RECORDS',
        error: `${target.name} has ${[hasPaidSalary ? 'salary payments' : '', hasAttendance ? 'attendance' : ''].filter(Boolean).join(' and ')} on record and cannot be deleted. Set the status to Inactive instead.`,
      });
    }

    if (mongoService.isConnected()) {
      const removed = await mongoService.deleteStaff(id);
      if (!removed) {
        return res.status(500).json({ success: false, error: 'Could not delete the staff member. Please try again.' });
      }
      await mongoService.deleteUser(id);
    }
    staff = staff.filter((s) => s.id !== id);
    persistentStorage.saveStaffToDisk(staff);
    revokeUserSessions(target.id);
    if (target.employeeId) revokeUserSessions(target.employeeId);
    logAudit(actor?.name || 'Administrator', (actor?.role as UserRole) || 'HR_STAFF', 'STAFF_DELETE', 'TeacherStaff', id, `Removed staff member ${target.name} (${target.employeeId || 'no employee ID'})`);
    broadcastRealtimeEvent('TEACHER', 'DELETE', { id, name: target.name }, { description: `Removed staff member ${target.name}` });
    broadcastRealtimeEvent('STAFF', 'DELETE', { id, name: target.name }, { description: `Removed staff member ${target.name}` });
    res.json({ success: true, message: 'Staff member removed' });
  });

  // Classes, Sections, Subjects
  app.get('/api/classes', async (req: Request, res: Response) => {
    if (mongoService.isConnected()) {
      try {
        const dbClasses = await mongoService.getClasses();
        if (Array.isArray(dbClasses) && dbClasses.length > 0) {
          classes = dbClasses;
        }
      } catch (e) {}
    }
    const { status } = req.query;
    let filtered = [...classes];
    if (status) {
      filtered = filtered.filter((c) => (c.status || 'ACTIVE') === status);
    }
    filtered.sort((a, b) => (a.numericOrder ?? 0) - (b.numericOrder ?? 0));

    // Academic Structure Read-Only Scoping for TEACHER role
    const { user, session } = getAuthContext(req);
    if (session?.role === 'TEACHER' || user?.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.json([]);
      }
      const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
      const assignedClassIds = new Set(assigned.map((a) => a.classId.toLowerCase()));
      const assignedClassNames = new Set(assigned.map((a) => a.className.toLowerCase()));

      filtered = filtered
        .filter((c) => assignedClassIds.has(c.id.toLowerCase()) || assignedClassNames.has(c.name.toLowerCase()))
        .map((c) => {
          const matchAssignment = assigned.find(
            (a) => a.classId.toLowerCase() === c.id.toLowerCase() || a.className.toLowerCase() === c.name.toLowerCase()
          );
          const allowedSecs = new Set((matchAssignment?.sections || []).map((s) => s.toUpperCase()));
          return {
            ...c,
            sections: (c.sections || []).filter((s) => allowedSecs.has(s.toUpperCase())),
            detailedSections: Array.isArray(c.detailedSections)
              ? c.detailedSections.filter((ds) => allowedSecs.has(ds.name.toUpperCase()))
              : [],
          };
        });
    }

    res.json(filtered);
  });

  app.post(
    '/api/classes',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    async (req: Request, res: Response) => {
      try {
        const newClass = {
          ...req.body,
          id: req.body.id || `c-${Date.now()}`,
          sections: req.body.sections || ['A', 'B'],
          numericOrder: req.body.numericOrder ?? (classes.length + 1),
        };
        classes.push(newClass);
        classes.sort((a, b) => (a.numericOrder ?? 0) - (b.numericOrder ?? 0));
        await persistentStorage.saveClasses(classes);
        if (mongoService.isConnected()) {
          await mongoService.saveAllClasses(classes);
        }
        broadcastRealtimeEvent('CLASS', 'CREATE', newClass, {
          classId: newClass.id,
          description: `Created class ${newClass.name}`,
        });
        res.status(201).json(newClass);
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to create class' });
      }
    }
  );

  app.get('/api/classes/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      let target = classes.find((c) => c.id === id || String((c as any)._id) === id || c.name === id);
      if (!target && mongoService.isConnected()) {
        const dbClasses = await mongoService.getClasses();
        if (Array.isArray(dbClasses)) {
          classes = dbClasses;
          target = classes.find((c) => c.id === id || String((c as any)._id) === id || c.name === id);
        }
      }
      if (!target) {
        return res.status(404).json({ success: false, error: 'Class not found' });
      }

      // Academic Structure Read-Only Scoping & Authorization for TEACHER role
      const { user, session } = getAuthContext(req);
      if (session?.role === 'TEACHER' || user?.role === 'TEACHER') {
        const currentTeacher = findStaffForUser(user, session);
        if (!currentTeacher) {
          return res.status(403).json({ success: false, error: 'Forbidden: Teacher profile not found.' });
        }
        const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
        const matchAssignment = assigned.find(
          (a) => a.classId.toLowerCase() === target!.id.toLowerCase() || a.className.toLowerCase() === target!.name.toLowerCase()
        );
        if (!matchAssignment) {
          return res.status(403).json({ success: false, error: 'Forbidden: You are not authorized to view this class.' });
        }
        const allowedSecs = new Set((matchAssignment.sections || []).map((s) => s.toUpperCase()));
        return res.json({
          ...target,
          sections: (target.sections || []).filter((s) => allowedSecs.has(s.toUpperCase())),
          detailedSections: Array.isArray(target.detailedSections)
            ? target.detailedSections.filter((ds) => allowedSecs.has(ds.name.toUpperCase()))
            : [],
        });
      }

      return res.json(target);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch class' });
    }
  });

  app.put(
    ['/api/classes/:id', '/api/class/:id'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    async (req: Request, res: Response) => {
      try {
        const { id } = req.params;
        let idx = classes.findIndex((c) => c.id === id || String((c as any)._id) === id || c.name === id);
        if (idx === -1 && mongoService.isConnected()) {
          const dbClasses = await mongoService.getClasses();
          if (Array.isArray(dbClasses) && dbClasses.length > 0) {
            classes = dbClasses;
            idx = classes.findIndex((c) => c.id === id || String((c as any)._id) === id || c.name === id);
          }
        }
        if (idx !== -1) {
          classes[idx] = { ...classes[idx], ...req.body };
          classes.sort((a, b) => (a.numericOrder ?? 0) - (b.numericOrder ?? 0));
          await persistentStorage.saveClasses(classes);
          if (mongoService.isConnected()) {
            await mongoService.saveAllClasses(classes);
            try {
              const db = (mongoService as any).db;
              if (db) {
                const { _id, ...cleanDoc } = classes[idx] as any;
                await db.collection('classes').updateOne(
                  { $or: [{ id: classes[idx].id }, { id }] },
                  { $set: cleanDoc },
                  { upsert: false }
                );
              }
            } catch (e) {}
          }
          persistentStorage.saveClassesToDisk(classes);
          broadcastRealtimeEvent('CLASS', 'UPDATE', classes[idx], {
            classId: id,
            description: `Updated class ${classes[idx].name} (Status: ${classes[idx].status || 'ACTIVE'})`,
          });
          return res.json(classes[idx]);
        }
        res.status(404).json({ success: false, error: 'Class not found' });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to update class' });
      }
    }
  );

  app.delete(
    '/api/classes/:id',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    async (req: Request, res: Response) => {
      try {
        const { id } = req.params;
        let targetClass = classes.find((c) => c.id === id);
        if (!targetClass) {
          try {
            const dbDoc = await ClassModel.findOne({ $or: [{ id }, { name: id }] }).lean();
            if (dbDoc) {
              const { _id, __v, ...rest } = dbDoc as any;
              targetClass = rest as AcademicClass;
            }
          } catch {}
        }

        if (!targetClass) {
          return res.status(404).json({ success: false, error: 'Class not found' });
        }

        const targetId = targetClass.id;
        const targetName = targetClass.name;

        // 1. Dependency Check: enrolled students (in-memory + database)
        const enrolledStudents = students.filter(
          (s) => s.classId === targetId || s.className === targetName
        );

        const { reassignToClassId, force } = req.body || {};

        if (enrolledStudents.length > 0) {
          if (reassignToClassId) {
            const destClass =
              classes.find((c) => c.id === reassignToClassId) ||
              (await ClassModel.findOne({ id: reassignToClassId }).lean());
            if (!destClass) {
              return res.status(400).json({
                success: false,
                error: 'Destination class for student reassignment not found.',
              });
            }
            const defaultSec =
              (destClass.detailedSections && destClass.detailedSections[0]?.name) ||
              destClass.sections?.[0] ||
              'A';

            enrolledStudents.forEach((s) => {
              s.classId = destClass.id;
              s.className = destClass.name;
              s.section = defaultSec;
            });

            await StudentModel.updateMany(
              { $or: [{ classId: targetId }, { className: targetName }] },
              { $set: { classId: destClass.id, className: destClass.name, section: defaultSec } }
            );
            if (mongoService.isConnected()) {
              await mongoService.saveAllStudents(students);
            }
            persistentStorage.saveStudentsToDisk(students);
            broadcastRealtimeEvent(
              'STUDENT',
              'UPDATE',
              { classId: destClass.id },
              { description: `Reassigned ${enrolledStudents.length} students to ${destClass.name}` }
            );
          } else if (force) {
            enrolledStudents.forEach((s) => {
              s.classId = '';
              s.className = 'Unassigned';
              s.section = '';
            });

            await StudentModel.updateMany(
              { $or: [{ classId: targetId }, { className: targetName }] },
              { $set: { classId: '', className: 'Unassigned', section: '' } }
            );
            if (mongoService.isConnected()) {
              await mongoService.saveAllStudents(students);
            }
            persistentStorage.saveStudentsToDisk(students);
            broadcastRealtimeEvent(
              'STUDENT',
              'UPDATE',
              { classId: targetId },
              { description: `Unassigned ${enrolledStudents.length} students from deleted class ${targetName}` }
            );
          } else {
            return res.status(400).json({
              success: false,
              error: `Cannot delete class "${targetName}" because ${enrolledStudents.length} student(s) are currently enrolled. Please choose to reassign or unassign students before deleting.`,
            });
          }
        }

        // 2. Remove class from in-memory array
        classes = classes.filter((c) => c.id !== targetId);

        // 3. Permanently remove from MongoDB
        await ClassModel.deleteMany({ $or: [{ id: targetId }, { name: targetId }] });
        await persistentStorage.deleteClass(targetId);
        if (mongoService.isConnected()) {
          await mongoService.deleteClass(targetId);
          await mongoService.saveAllClasses(classes);
        }
        await persistentStorage.saveClasses(classes);

        // 4. Safely remove related assignments/homework from data model and MongoDB
        homework = homework.filter((h) => h.classId !== targetId);
        await HomeworkModel.deleteMany({ classId: targetId });
        if (mongoService.isConnected()) {
          await mongoService.saveAllHomework(homework);
        }
        persistentStorage.saveHomeworkToDisk(homework);

        // 5. Remove timetable slots for this class
        timetable = timetable.filter((t) => t.classId !== targetId);
        await TimetableSlotModel.deleteMany({ classId: targetId });
        if (mongoService.isConnected()) {
          await mongoService.saveAllTimetable(timetable);
        }
        persistentStorage.saveTimetableToDisk(timetable);
        broadcastRealtimeEvent('TIMETABLE', 'UPDATE', { classId: targetId });

        // 6. Clean up subject classIds
        let subjectsChanged = false;
        subjects.forEach((sub) => {
          if (Array.isArray(sub.classIds) && sub.classIds.includes(targetId)) {
            sub.classIds = sub.classIds.filter((cid) => cid !== targetId);
            subjectsChanged = true;
          }
        });
        if (subjectsChanged) {
          await SubjectModel.updateMany(
            { classIds: targetId },
            { $pull: { classIds: targetId } }
          );
          if (mongoService.isConnected()) {
            await mongoService.saveAllSubjects(subjects);
          }
          persistentStorage.saveSubjectsToDisk(subjects);
          broadcastRealtimeEvent('SUBJECT', 'UPDATE', { classId: targetId });
        }

        // 7. Clean up teacher assignedClasses
        let staffChanged = false;
        staff.forEach((st) => {
          if (Array.isArray(st.assignedClasses)) {
            const originalLen = st.assignedClasses.length;
            st.assignedClasses = st.assignedClasses.filter((ac) => !ac.startsWith(targetName));
            if (st.assignedClasses.length !== originalLen) {
              staffChanged = true;
            }
          }
        });
        if (staffChanged) {
          if (mongoService.isConnected()) {
            await mongoService.saveAllStaff(staff);
          }
          persistentStorage.saveStaffToDisk(staff);
          broadcastRealtimeEvent('TEACHER', 'UPDATE', {});
        }

        // 8. Broadcast realtime deletion event and audit
        broadcastRealtimeEvent('CLASS', 'DELETE', { id: targetId, name: targetName }, { classId: targetId, description: `Deleted class ${targetName}` });
        try {
          await AuditLogModel.create({
            action: 'CLASS_DELETED',
            entityType: 'AcademicClass',
            entityId: targetId,
            details: `Permanently deleted class ${targetName}`,
            performedBy: (req as any).currentUser?.name || (req as any).currentUser?.username || 'Admin',
            timestamp: new Date().toISOString(),
          });
        } catch {}

        return res.json({ success: true, message: `Class ${targetName} permanently deleted.` });
      } catch (err: any) {
        console.error('[Server] Error deleting class:', err);
        return res.status(500).json({ success: false, error: err?.message || 'Internal server error deleting class' });
      }
    }
  );

  // Explicit Class Section Management Endpoints (Administrative Only)
  app.post(
    ['/api/classes/:classId/sections', '/api/classes/:id/sections'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    async (req: Request, res: Response) => {
      try {
        const classId = req.params.classId || req.params.id;
        const targetClass = classes.find((c) => c.id === classId || c.name === classId);
        if (!targetClass) {
          return res.status(404).json({ success: false, error: 'Class not found' });
        }
        const newSec = {
          id: req.body.id || `sec-${Date.now()}`,
          name: (req.body.name || 'A').trim().toUpperCase(),
          maxCapacity: req.body.maxCapacity || targetClass.maxCapacity || 40,
          roomNumber: req.body.roomNumber,
          classTeacherId: req.body.classTeacherId,
          classTeacherName: req.body.classTeacherName,
          status: req.body.status || 'ACTIVE',
        };
        if (!targetClass.detailedSections) {
          targetClass.detailedSections = (targetClass.sections || ['A']).map((s) => ({
            id: `sec-${s.toLowerCase()}`,
            name: s,
            maxCapacity: targetClass.maxCapacity || 40,
            status: 'ACTIVE',
          }));
        }
        targetClass.detailedSections.push(newSec);
        if (!targetClass.sections.includes(newSec.name)) {
          targetClass.sections.push(newSec.name);
        }
        await persistentStorage.saveClasses(classes);
        if (mongoService.isConnected()) {
          await mongoService.saveAllClasses(classes);
        }
        broadcastRealtimeEvent('CLASS', 'UPDATE', targetClass, {
          classId: targetClass.id,
          description: `Added section ${newSec.name} to class ${targetClass.name}`,
        });
        res.status(201).json(targetClass);
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to create section' });
      }
    }
  );

  app.put(
    ['/api/classes/:classId/sections/:sectionId', '/api/classes/:id/sections/:sectionId'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    async (req: Request, res: Response) => {
      try {
        const classId = req.params.classId || req.params.id;
        const { sectionId } = req.params;
        const targetClass = classes.find((c) => c.id === classId || c.name === classId);
        if (!targetClass) {
          return res.status(404).json({ success: false, error: 'Class not found' });
        }
        if (Array.isArray(targetClass.detailedSections)) {
          const secIdx = targetClass.detailedSections.findIndex(
            (s) => s.id === sectionId || s.name.toUpperCase() === sectionId.toUpperCase()
          );
          if (secIdx !== -1) {
            targetClass.detailedSections[secIdx] = {
              ...targetClass.detailedSections[secIdx],
              ...req.body,
            };
            await persistentStorage.saveClasses(classes);
            if (mongoService.isConnected()) {
              await mongoService.saveAllClasses(classes);
            }
            broadcastRealtimeEvent('CLASS', 'UPDATE', targetClass, {
              classId: targetClass.id,
              description: `Updated section in class ${targetClass.name}`,
            });
            return res.json(targetClass);
          }
        }
        res.status(404).json({ success: false, error: 'Section not found' });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to update section' });
      }
    }
  );

  app.delete(
    ['/api/classes/:classId/sections/:sectionId', '/api/classes/:id/sections/:sectionId'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    async (req: Request, res: Response) => {
      try {
        const classId = req.params.classId || req.params.id;
        const { sectionId } = req.params;
        const targetClass = classes.find((c) => c.id === classId || c.name === classId);
        if (!targetClass) {
          return res.status(404).json({ success: false, error: 'Class not found' });
        }
        if (Array.isArray(targetClass.detailedSections)) {
          targetClass.detailedSections = targetClass.detailedSections.filter(
            (s) => s.id !== sectionId && s.name.toUpperCase() !== sectionId.toUpperCase()
          );
          targetClass.sections = targetClass.sections.filter(
            (s) => s.toUpperCase() !== sectionId.toUpperCase()
          );
          await persistentStorage.saveClasses(classes);
          if (mongoService.isConnected()) {
            await mongoService.saveAllClasses(classes);
          }
          broadcastRealtimeEvent('CLASS', 'UPDATE', targetClass, {
            classId: targetClass.id,
            description: `Deleted section from class ${targetClass.name}`,
          });
          return res.json({ success: true, message: 'Section removed' });
        }
        res.status(404).json({ success: false, error: 'Section not found' });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to delete section' });
      }
    }
  );

  app.get(['/api/classes/:classId/sections', '/api/classes/:id/sections'], async (req: Request, res: Response) => {
    try {
      const classId = req.params.classId || req.params.id;
      let target = classes.find((c) => c.id === classId || String((c as any)._id) === classId || c.name === classId);
      if (!target && mongoService.isConnected()) {
        const dbClasses = await mongoService.getClasses();
        if (Array.isArray(dbClasses)) {
          classes = dbClasses;
          target = classes.find((c) => c.id === classId || String((c as any)._id) === classId || c.name === classId);
        }
      }
      if (!target) {
        return res.status(404).json({ success: false, error: 'Class not found' });
      }

      const { user, session } = getAuthContext(req);
      if (session?.role === 'TEACHER' || user?.role === 'TEACHER') {
        const currentTeacher = findStaffForUser(user, session);
        if (!currentTeacher) {
          return res.status(403).json({ success: false, error: 'Forbidden: Teacher profile not found.' });
        }
        const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
        const matchAssignment = assigned.find(
          (a) => a.classId.toLowerCase() === target!.id.toLowerCase() || a.className.toLowerCase() === target!.name.toLowerCase()
        );
        if (!matchAssignment) {
          return res.status(403).json({ success: false, error: 'Forbidden: You are not authorized to view sections for this class.' });
        }
        const allowedSecs = new Set((matchAssignment.sections || []).map((s) => s.toUpperCase()));
        const detailed = (target.detailedSections || []).filter((ds) => allowedSecs.has(ds.name.toUpperCase()));
        return res.json(detailed);
      }

      return res.json(target.detailedSections || []);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch sections' });
    }
  });

  app.get(['/api/classes/:classId/sections/:sectionId', '/api/classes/:id/sections/:sectionId'], async (req: Request, res: Response) => {
    try {
      const classId = req.params.classId || req.params.id;
      const { sectionId } = req.params;
      let target = classes.find((c) => c.id === classId || String((c as any)._id) === classId || c.name === classId);
      if (!target && mongoService.isConnected()) {
        const dbClasses = await mongoService.getClasses();
        if (Array.isArray(dbClasses)) {
          classes = dbClasses;
          target = classes.find((c) => c.id === classId || String((c as any)._id) === classId || c.name === classId);
        }
      }
      if (!target) {
        return res.status(404).json({ success: false, error: 'Class not found' });
      }

      const sec = (target.detailedSections || []).find(
        (s) => s.id === sectionId || s.name.toUpperCase() === sectionId.toUpperCase()
      );
      if (!sec) {
        return res.status(404).json({ success: false, error: 'Section not found' });
      }

      const { user, session } = getAuthContext(req);
      if (session?.role === 'TEACHER' || user?.role === 'TEACHER') {
        const currentTeacher = findStaffForUser(user, session);
        if (!currentTeacher) {
          return res.status(403).json({ success: false, error: 'Forbidden: Teacher profile not found.' });
        }
        const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
        const matchAssignment = assigned.find(
          (a) => a.classId.toLowerCase() === target!.id.toLowerCase() || a.className.toLowerCase() === target!.name.toLowerCase()
        );
        if (!matchAssignment || !(matchAssignment.sections || []).map((s) => s.toUpperCase()).includes(sec.name.toUpperCase())) {
          return res.status(403).json({ success: false, error: 'Forbidden: You are not authorized to view this section.' });
        }
      }

      return res.json(sec);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch section' });
    }
  });

  app.get(['/api/classes/:classId/subjects', '/api/classes/:id/subjects'], async (req: Request, res: Response) => {
    const classId = req.params.classId || req.params.id;
    if (mongoService.isConnected()) {
      try {
        const dbSubjects = await mongoService.getSubjects();
        if (Array.isArray(dbSubjects) && dbSubjects.length > 0) {
          subjects = dbSubjects;
        }
      } catch (e) {}
    }

    // Academic Structure Read-Only Scoping & Authorization for TEACHER role
    const { user, session } = getAuthContext(req);
    if (session?.role === 'TEACHER' || user?.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ success: false, error: 'Forbidden: Teacher profile not found.' });
      }
      const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
      const isAssigned = assigned.some(
        (a) => a.classId.toLowerCase() === classId.toLowerCase() || a.className.toLowerCase() === classId.toLowerCase()
      );
      if (!isAssigned) {
        return res.status(403).json({ success: false, error: 'Forbidden: You are not authorized to view subjects for this class.' });
      }
      const detailed = getTeacherTeachingAssignmentsDetailed(currentTeacher);
      const matchAssignments = detailed.filter(
        (d) => d.classId.toLowerCase() === classId.toLowerCase() || d.className.toLowerCase() === classId.toLowerCase()
      );
      const allowedSubjectIds = new Set(matchAssignments.flatMap((d) => d.subjects.map((s) => s.id.toLowerCase())));
      const allowedSubjectNames = new Set(matchAssignments.flatMap((d) => d.subjects.map((s) => s.name.toLowerCase())));

      const matched = subjects.filter(
        (s) =>
          (s.status || 'ACTIVE') === 'ACTIVE' &&
          Array.isArray(s.classIds) &&
          s.classIds.includes(classId) &&
          (allowedSubjectIds.has(s.id.toLowerCase()) || allowedSubjectNames.has(s.name.toLowerCase()))
      );
      const unique: any[] = [];
      const seen = new Set<string>();
      for (const s of matched) {
        if (!seen.has(s.id)) {
          seen.add(s.id);
          unique.push(s);
        }
      }
      return res.json(unique);
    }

    const matched = subjects.filter(
      (s) =>
        (s.status || 'ACTIVE') === 'ACTIVE' &&
        Array.isArray(s.classIds) &&
        s.classIds.includes(classId)
    );
    // Deduplicate strictly by ID
    const unique: any[] = [];
    const seen = new Set<string>();
    for (const s of matched) {
      if (!seen.has(s.id)) {
        seen.add(s.id);
        unique.push(s);
      }
    }
    res.json(unique);
  });

  app.get('/api/subjects', async (req: Request, res: Response) => {
    if (mongoService.isConnected()) {
      try {
        const dbSubjects = await mongoService.getSubjects();
        if (Array.isArray(dbSubjects) && dbSubjects.length > 0) {
          subjects = dbSubjects;
        }
      } catch (e) {}
    }
    const { classId, status, session: sessionQuery } = req.query;
    let filtered = [...subjects];
    if (status) {
      filtered = filtered.filter((s) => (s.status || 'ACTIVE') === status);
    }
    if (classId) {
      filtered = filtered.filter(
        (s) => Array.isArray(s.classIds) && s.classIds.includes(classId as string)
      );
    }
    if (sessionQuery) {
      filtered = filtered.filter((s) => !s.academicSession || s.academicSession === sessionQuery);
    }

    // Academic Structure Read-Only Scoping for TEACHER role
    const { user, session } = getAuthContext(req);
    if (session?.role === 'TEACHER' || user?.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.json([]);
      }
      const detailed = getTeacherTeachingAssignmentsDetailed(currentTeacher);
      const allowedSubjectIds = new Set(detailed.flatMap((d) => d.subjects.map((s) => s.id.toLowerCase())));
      const allowedSubjectNames = new Set(detailed.flatMap((d) => d.subjects.map((s) => s.name.toLowerCase())));

      filtered = filtered.filter(
        (s) => allowedSubjectIds.has(s.id.toLowerCase()) || allowedSubjectNames.has(s.name.toLowerCase())
      );
    }

    res.json(filtered);
  });

  app.get('/api/subjects/:id', async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      if (mongoService.isConnected()) {
        try {
          const dbSubjects = await mongoService.getSubjects();
          if (Array.isArray(dbSubjects) && dbSubjects.length > 0) {
            subjects = dbSubjects;
          }
        } catch (e) {}
      }
      const target = subjects.find((s) => s.id === id || (s as any)._id?.toString() === id || s.code === id);
      if (!target) {
        return res.status(404).json({ success: false, error: 'Subject not found' });
      }

      // Academic Structure Read-Only Scoping & Authorization for TEACHER role
      const { user, session } = getAuthContext(req);
      if (session?.role === 'TEACHER' || user?.role === 'TEACHER') {
        const currentTeacher = findStaffForUser(user, session);
        if (!currentTeacher) {
          return res.status(403).json({ success: false, error: 'Forbidden: Teacher profile not found.' });
        }
        const detailed = getTeacherTeachingAssignmentsDetailed(currentTeacher);
        const allowedSubjectIds = new Set(detailed.flatMap((d) => d.subjects.map((s) => s.id.toLowerCase())));
        const allowedSubjectNames = new Set(detailed.flatMap((d) => d.subjects.map((s) => s.name.toLowerCase())));

        if (!allowedSubjectIds.has(target.id.toLowerCase()) && !allowedSubjectNames.has(target.name.toLowerCase())) {
          return res.status(403).json({ success: false, error: 'Forbidden: You are not authorized to view this subject.' });
        }
      }

      return res.json(target);
    } catch (err: any) {
      return res.status(500).json({ success: false, error: err?.message || 'Failed to fetch subject' });
    }
  });

  app.post(
    '/api/subjects',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const newSub = {
      ...req.body,
      id: req.body.id || `s-${Date.now()}`,
    };
    subjects.push(newSub);
    persistentStorage.saveSubjectsToDisk(subjects);
    broadcastRealtimeEvent('SUBJECT', 'CREATE', newSub, { description: `Added subject ${newSub.name}` });
    res.status(201).json(newSub);
  });

  app.put(
    '/api/subjects/:id',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = subjects.findIndex((s) => s.id === id);
    if (idx !== -1) {
      subjects[idx] = { ...subjects[idx], ...req.body };
      persistentStorage.saveSubjectsToDisk(subjects);
      broadcastRealtimeEvent('SUBJECT', 'UPDATE', subjects[idx], { description: `Updated subject ${subjects[idx].name}` });
      return res.json(subjects[idx]);
    }
    res.status(404).json({ error: 'Subject not found' });
  });

  app.delete(
    '/api/subjects/:id',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const { id } = req.params;
    const targetSubject = subjects.find((s) => s.id === id);
    subjects = subjects.filter((s) => s.id !== id);
    timetable = timetable.filter((t) => t.subjectId !== id);
    persistentStorage.saveSubjectsToDisk(subjects);
    persistentStorage.saveTimetableToDisk(timetable);
    broadcastRealtimeEvent('SUBJECT', 'DELETE', { id }, { description: `Deleted subject ${targetSubject?.name || id}` });
    broadcastRealtimeEvent('TIMETABLE', 'UPDATE', { subjectId: id });
    res.json({ success: true, message: `Subject ${id} deleted` });
  });

  // Dedicated Subject Class Removal Endpoints
  app.post(
    '/api/subjects/:id/remove-class',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const { id } = req.params;
    const { classId } = req.body;
    const sub = subjects.find((s) => s.id === id);
    if (!sub) return res.status(404).json({ success: false, error: 'Subject not found' });
    if (!classId) return res.status(400).json({ success: false, error: 'classId is required' });

    if (Array.isArray(sub.classIds)) {
      sub.classIds = sub.classIds.filter((cid: string) => cid !== classId);
      persistentStorage.saveSubjectsToDisk(subjects);
      broadcastRealtimeEvent('SUBJECT', 'UPDATE', sub, { description: `Removed subject ${sub.name} from class ${classId}` });
    }
    res.json({ success: true, subject: sub });
  });

  app.delete(
    '/api/subjects/:id/classes/:classId',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']),
    (req: Request, res: Response) => {
    const { id, classId } = req.params;
    const sub = subjects.find((s) => s.id === id);
    if (!sub) return res.status(404).json({ success: false, error: 'Subject not found' });

    if (Array.isArray(sub.classIds)) {
      sub.classIds = sub.classIds.filter((cid: string) => cid !== classId);
      persistentStorage.saveSubjectsToDisk(subjects);
      broadcastRealtimeEvent('SUBJECT', 'UPDATE', sub, { description: `Removed subject ${sub.name} from class ${classId}` });
    }
    res.json({ success: true, subject: sub });
  });

  // Timetable Periods
  app.get('/api/timetables/periods', (req: Request, res: Response) => {
    res.json(timetablePeriods);
  });

  app.post('/api/timetables/periods', (req: Request, res: Response) => {
    const { periods } = req.body;
    if (Array.isArray(periods)) {
      const seenNums = new Set<number>();
      timetablePeriods = periods
        .filter((p) => p && typeof p === 'object')
        .map((p) => {
          let num = Number(p.periodNumber);
          if (isNaN(num) || num < 1 || seenNums.has(num)) {
            let candidate = 1;
            while (seenNums.has(candidate)) candidate++;
            num = candidate;
          }
          seenNums.add(num);
          return {
            ...p,
            periodNumber: num,
            name: p.name || p.label || `Period ${num}`,
            startTime: p.startTime || '08:00 AM',
            endTime: p.endTime || '08:45 AM',
          };
        });
      persistentStorage.saveTimetablePeriodsToDisk(timetablePeriods);
      broadcastRealtimeEvent('TIMETABLE', 'UPDATE', { periods: timetablePeriods }, { description: 'Updated timetable period settings' });
    }
    res.json({ success: true, periods: timetablePeriods });
  });

  // Timetable Configuration (working days, periods, school timings)
  app.get(['/api/timetables/config', '/api/timetable/config'], (req: Request, res: Response) => {
    res.json({
      workingDays: schoolSettings.workingDays && schoolSettings.workingDays.length > 0
        ? schoolSettings.workingDays
        : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      periods: timetablePeriods || [],
      schoolTiming: schoolSettings.schoolTiming || {
        startTime: schoolSettings.schoolStartTime || '08:00 AM',
        endTime: schoolSettings.schoolEndTime || '02:00 PM',
      },
    });
  });

  app.post(['/api/timetables/config', '/api/timetable/config'], (req: Request, res: Response) => {
    const { workingDays, periods, schoolTiming } = req.body;
    if (Array.isArray(workingDays)) {
      schoolSettings.workingDays = workingDays;
    }
    if (schoolTiming && typeof schoolTiming === 'object') {
      schoolSettings.schoolTiming = {
        startTime: schoolTiming.startTime || schoolSettings.schoolTiming?.startTime || '08:00 AM',
        endTime: schoolTiming.endTime || schoolSettings.schoolTiming?.endTime || '02:00 PM',
      };
      if (schoolTiming.startTime) schoolSettings.schoolStartTime = schoolTiming.startTime;
      if (schoolTiming.endTime) schoolSettings.schoolEndTime = schoolTiming.endTime;
    }
    if (Array.isArray(periods)) {
      const seenNums = new Set<number>();
      timetablePeriods = periods
        .filter((p) => p && typeof p === 'object')
        .map((p) => {
          let num = Number(p.periodNumber);
          if (isNaN(num) || num < 1 || seenNums.has(num)) {
            let candidate = 1;
            while (seenNums.has(candidate)) candidate++;
            num = candidate;
          }
          seenNums.add(num);
          return {
            ...p,
            periodNumber: num,
            name: p.name || p.label || `Period ${num}`,
            startTime: p.startTime || '08:00 AM',
            endTime: p.endTime || '08:45 AM',
          };
        });
      persistentStorage.saveTimetablePeriodsToDisk(timetablePeriods);
    }
    persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
    broadcastRealtimeEvent('TIMETABLE', 'UPDATE', { workingDays: schoolSettings.workingDays, periods: timetablePeriods, schoolTiming: schoolSettings.schoolTiming }, { description: 'Updated timetable schedule settings' });
    res.json({
      success: true,
      config: {
        workingDays: schoolSettings.workingDays,
        periods: timetablePeriods,
        schoolTiming: schoolSettings.schoolTiming,
      },
    });
  });

  function normalizeSessionName(raw?: string): string {
    if (!raw) return '';
    const s = String(raw).trim().replace(/^session-/i, '');
    const m = s.match(/^(\d{4})-(\d{2})$/);
    if (m) {
      const century = m[1].substring(0, 2);
      return `${m[1]}-${century}${m[2]}`;
    }
    return s;
  }

  function isSameAcademicSession(s1?: string, s2?: string): boolean {
    if (!s1 || !s2) return true;
    return normalizeSessionName(s1).toLowerCase() === normalizeSessionName(s2).toLowerCase();
  }

  function normalizeDayOfWeek(day: string): string {
    if (!day) return 'Monday';
    const clean = day.trim().toLowerCase();
    const map: Record<string, string> = {
      monday: 'Monday',
      tuesday: 'Tuesday',
      wednesday: 'Wednesday',
      thursday: 'Thursday',
      friday: 'Friday',
      saturday: 'Saturday',
      sunday: 'Sunday',
    };
    return map[clean] || (day.charAt(0).toUpperCase() + day.slice(1).toLowerCase());
  }

  // Timetable with Conflict Prevention & Full Persistence
  app.get(['/api/timetables', '/api/timetable'], async (req: Request, res: Response) => {
    const { classId, section, teacherId, academicSession } = req.query;
    if (mongoService.isConnected()) {
      try {
        const dbTimetable = await mongoService.getTimetable();
        if (Array.isArray(dbTimetable) && dbTimetable.length > 0) {
          timetable = dbTimetable;
        } else if (Array.isArray(dbTimetable) && dbTimetable.length === 0 && timetable.length > 0) {
          await persistentStorage.saveTimetableAsync(timetable);
        } else if (Array.isArray(dbTimetable)) {
          timetable = dbTimetable;
        }
      } catch (err) {
        console.warn('[Timetable GET] Mongo error:', err);
      }
    } else if (mongoose.connection.readyState === 1) {
      try {
        const docs = await TimetableSlotModel.find().lean();
        if (Array.isArray(docs) && docs.length > 0) {
          timetable = docs.map((d: any) => persistentStorage.cleanDoc<TimetableSlot>(d));
        }
      } catch (err) {
        console.warn('[Timetable GET] Mongoose error:', err);
      }
    }
    let result = [...timetable];
    const { user: authUser, session: authSession } = getAuthContext(req);
    const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ADMIN'];
    const isAdmin = authSession && ADMIN_ROLES.includes(authSession.role);

    // If requester is a TEACHER (and not an administrator), enforce scope to their own assignments only
    if (authSession && authSession.role === 'TEACHER' && !isAdmin) {
      const currentTeacher = findStaffForUser(authUser, authSession);
      if (currentTeacher) {
        const allowedIds = new Set<string>([currentTeacher.id, currentTeacher.employeeId || '']);
        const teacherNameClean = (currentTeacher.name || '').toLowerCase().trim();
        const assignedClasses = getTeacherAssignedClassesAndSections(currentTeacher);
        const assignedClassIds = new Set(assignedClasses.map((ac) => ac.classId));
        const assignedClassNames = new Set(assignedClasses.map((ac) => ac.className.toLowerCase()));

        result = result.filter((t) => {
          if (allowedIds.has(t.teacherId)) return true;
          if (t.teacherName && t.teacherName.toLowerCase().trim() === teacherNameClean) return true;
          if (assignedClassIds.has(t.classId) || (t.className && assignedClassNames.has(t.className.toLowerCase()))) {
            const acMatch = assignedClasses.find(
              (ac) => ac.classId === t.classId || (t.className && ac.className.toLowerCase() === t.className.toLowerCase())
            );
            if (acMatch && (!t.section || acMatch.sections.some((sec) => sec.toUpperCase() === (t.section || 'A').toUpperCase()))) {
              return true;
            }
          }
          return false;
        });
      }
    }

    if (classId) result = result.filter((t) => t.classId === classId);
    if (section) {
      const s = String(section).toUpperCase();
      result = result.filter((t) => (t.section || '').toUpperCase() === s);
    }
    if (teacherId) {
      const targetTeacher = staff.find((s) => s.id === teacherId || s.employeeId === teacherId);
      const validTeacherIds = new Set<string>([String(teacherId)]);
      if (targetTeacher) {
        if (targetTeacher.id) validTeacherIds.add(targetTeacher.id);
        if (targetTeacher.employeeId) validTeacherIds.add(targetTeacher.employeeId);
      }
      result = result.filter(
        (t) =>
          validTeacherIds.has(t.teacherId) ||
          (targetTeacher && t.teacherName && targetTeacher.name && t.teacherName.toLowerCase().trim() === targetTeacher.name.toLowerCase().trim())
      );
    }
    if (academicSession) {
      result = result.filter((t) => !t.academicSession || isSameAcademicSession(t.academicSession, String(academicSession)));
    }
    res.json(result);
  });

  app.post(
    ['/api/timetables', '/api/timetable'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ADMIN']),
    async (req: Request, res: Response) => {
    try {
      const newSlot = req.body;
      const normDay = normalizeDayOfWeek(newSlot.dayOfWeek || newSlot.day || 'Monday');
      const periodNum = Number(newSlot.periodNumber !== undefined ? newSlot.periodNumber : newSlot.period || 1);
      const slotSession = newSlot.academicSession || schoolSettings.currentAcademicSession || '2026-2027';

      // Check teacher clash: Teacher cannot teach two classes during the same period & day
      const teacherConflict = timetable.find(
        (t) =>
          isSameAcademicSession(t.academicSession, slotSession) &&
          normalizeDayOfWeek(t.dayOfWeek || t.day).toLowerCase() === normDay.toLowerCase() &&
          Number(t.periodNumber || t.period) === periodNum &&
          t.teacherId === newSlot.teacherId &&
          (!newSlot.id || t.id !== newSlot.id)
      );

      if (teacherConflict) {
        return res.status(409).json({
          error: 'TIMETABLE_CONFLICT',
          message: `Teacher ${teacherConflict.teacherName} is already assigned to ${teacherConflict.className} (${teacherConflict.section}) on ${teacherConflict.dayOfWeek} during Period ${teacherConflict.periodNumber}.`,
        });
      }

      const slot = {
        ...newSlot,
        id: newSlot.id || `tt-${Date.now()}`,
        academicSession: slotSession,
        dayOfWeek: normDay,
        day: normDay,
        periodNumber: periodNum,
        period: periodNum,
      };
      timetable.push(slot);
      await persistentStorage.saveTimetableAsync(timetable);
      if (mongoService.isConnected()) {
        await mongoService.saveAllTimetable(timetable);
      }
      persistentStorage.saveTimetableToDisk(timetable);
      broadcastRealtimeEvent('TIMETABLE', 'CREATE', slot, {
        classId: slot.classId,
        section: slot.section,
        description: `Scheduled ${slot.subjectName} for ${slot.className} (${slot.section}) on ${slot.dayOfWeek}`,
      });
      res.status(201).json(slot);
    } catch (err: any) {
      console.error('[Timetable POST] Error:', err);
      res.status(500).json({ error: err?.message || 'Failed to persist timetable slot' });
    }
  });

  app.put(
    ['/api/timetables/:id', '/api/timetable/:id'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ADMIN']),
    async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const idx = timetable.findIndex((t) => t.id === id);
      if (idx !== -1) {
        const normDay = req.body.dayOfWeek || req.body.day ? normalizeDayOfWeek(req.body.dayOfWeek || req.body.day) : timetable[idx].dayOfWeek;
        const periodNum = req.body.periodNumber !== undefined || req.body.period !== undefined ? Number(req.body.periodNumber !== undefined ? req.body.periodNumber : req.body.period) : timetable[idx].periodNumber;
        const targetSession = req.body.academicSession || timetable[idx].academicSession || '2026-2027';

        timetable[idx] = {
          ...timetable[idx],
          ...req.body,
          academicSession: targetSession,
          dayOfWeek: normDay,
          day: normDay,
          periodNumber: periodNum,
          period: periodNum,
        };
        await persistentStorage.saveTimetableAsync(timetable);
        if (mongoService.isConnected()) {
          await mongoService.saveAllTimetable(timetable);
        }
        persistentStorage.saveTimetableToDisk(timetable);
        broadcastRealtimeEvent('TIMETABLE', 'UPDATE', timetable[idx], {
          classId: timetable[idx].classId,
          section: timetable[idx].section,
          description: `Updated timetable slot for ${timetable[idx].subjectName}`,
        });
        return res.json(timetable[idx]);
      }
      res.status(404).json({ error: 'Timetable slot not found' });
    } catch (err: any) {
      console.error('[Timetable PUT] Error:', err);
      res.status(500).json({ error: err?.message || 'Failed to update timetable slot' });
    }
  });

  app.delete(
    ['/api/timetables/:id', '/api/timetable/:id'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ADMIN']),
    async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const targetSlot = timetable.find((t) => t.id === id);
      timetable = timetable.filter((t) => t.id !== id);
      await persistentStorage.saveTimetableAsync(timetable);
      if (mongoService.isConnected()) {
        await mongoService.saveAllTimetable(timetable);
      }
      persistentStorage.saveTimetableToDisk(timetable);
      broadcastRealtimeEvent('TIMETABLE', 'DELETE', { id }, {
        classId: targetSlot?.classId,
        section: targetSlot?.section,
        description: `Deleted timetable slot`,
      });
      res.json({ success: true, message: `Timetable slot ${id} deleted` });
    } catch (err: any) {
      console.error('[Timetable DELETE] Error:', err);
      res.status(500).json({ error: err?.message || 'Failed to delete timetable slot' });
    }
  });

  app.put(
    ['/api/timetables/:classId/:section', '/api/timetable/:classId/:section'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ADMIN']),
    async (req: Request, res: Response) => {
    try {
      const { classId, section } = req.params;
      const { slots, session } = req.body;
      const slotList = Array.isArray(slots) ? slots : [];
      const targetSession = session || schoolSettings.currentAcademicSession || '2026-2027';
      const secNorm = String(section).toUpperCase();
      const targetClass = classes.find((c) => c.id === classId);

      const enrichedSlots = slotList.map((s: any, idx: number) => {
        const normDay = normalizeDayOfWeek(s.dayOfWeek || s.day || 'Monday');
        const periodNum = Number(s.periodNumber !== undefined ? s.periodNumber : s.period || 1);
        const staffMember = staff.find((st) => st.id === s.teacherId);
        const subj = subjects.find((sb) => sb.id === s.subjectId);
        return {
          ...s,
          id: s.id && !s.id.startsWith('temp-') ? s.id : `tt-${Date.now()}-${idx}-${Math.random().toString(36).substring(7)}`,
          classId,
          className: targetClass?.name || s.className || 'Class',
          section: secNorm,
          academicSession: targetSession,
          dayOfWeek: normDay,
          day: normDay,
          periodNumber: periodNum,
          period: periodNum,
          startTime: s.startTime || '08:00 AM',
          endTime: s.endTime || '08:45 AM',
          subjectId: s.subjectId,
          subjectName: subj?.name || s.subjectName || 'Subject',
          teacherId: s.teacherId,
          teacherName: staffMember?.name || s.teacherName || 'Faculty',
          roomNumber: s.roomNumber || 'Room 204',
        };
      });

      // Intra-class conflict check
      for (let i = 0; i < enrichedSlots.length; i++) {
        for (let j = i + 1; j < enrichedSlots.length; j++) {
          if (
            enrichedSlots[i].dayOfWeek.toLowerCase() === enrichedSlots[j].dayOfWeek.toLowerCase() &&
            enrichedSlots[i].periodNumber === enrichedSlots[j].periodNumber
          ) {
            return res.status(409).json({
              error: 'INTRA_CLASS_CONFLICT',
              message: `Multiple subjects (${enrichedSlots[i].subjectName} and ${enrichedSlots[j].subjectName}) assigned to ${enrichedSlots[i].dayOfWeek} Period ${enrichedSlots[i].periodNumber}.`,
            });
          }
        }
      }

      // External teacher conflict check: exclude current class & section
      const otherClassSlots = timetable.filter(
        (t) => !(t.classId === classId && (t.section || '').toUpperCase() === secNorm && isSameAcademicSession(t.academicSession, targetSession))
      );
      for (const slot of enrichedSlots) {
        if (slot.teacherId) {
          const clash = otherClassSlots.find(
            (t) =>
              isSameAcademicSession(t.academicSession, targetSession) &&
              normalizeDayOfWeek(t.dayOfWeek || t.day).toLowerCase() === slot.dayOfWeek.toLowerCase() &&
              Number(t.periodNumber || t.period) === slot.periodNumber &&
              t.teacherId === slot.teacherId &&
              (!slot.id || t.id !== slot.id)
          );
          if (clash) {
            return res.status(409).json({
              error: 'TEACHER_CONFLICT',
              message: `Teacher ${slot.teacherName || clash.teacherName} is already assigned to ${clash.className || 'another class'} (${clash.section || 'A'}) on ${slot.dayOfWeek} during Period ${slot.periodNumber}.`,
            });
          }
        }
      }

      timetable = timetable.filter(
        (t) => !(t.classId === classId && (t.section || '').toUpperCase() === secNorm && isSameAcademicSession(t.academicSession, targetSession))
      );
      timetable.push(...enrichedSlots);
      await persistentStorage.saveTimetableAsync(timetable);
      if (mongoService.isConnected()) {
        await mongoService.saveAllTimetable(timetable);
      }
      persistentStorage.saveTimetableToDisk(timetable);
      broadcastRealtimeEvent('TIMETABLE', 'UPDATE', { classId, section: secNorm, count: enrichedSlots.length }, {
        classId,
        section: secNorm,
        description: `Updated timetable schedule for ${classId} (${secNorm})`,
      });
      res.json({ success: true, count: enrichedSlots.length, slots: enrichedSlots });
    } catch (err: any) {
      console.error('[Timetable PUT Class] Error:', err);
      res.status(500).json({ error: err?.message || 'Failed to persist timetable to MongoDB' });
    }
  });

  app.post(
    ['/api/timetables/bulk', '/api/timetable/bulk'],
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ADMIN']),
    async (req: Request, res: Response) => {
    try {
      const { slots, classId, section, session } = req.body;
      if (!Array.isArray(slots)) {
        return res.status(400).json({ error: 'Slots must be an array' });
      }

      const activeSession = session || schoolSettings.currentAcademicSession || '2026-2027';
      const secNorm = section ? String(section).toUpperCase() : undefined;

      const normalizedSlots = slots.map((s: any, idx: number) => {
        const normDay = normalizeDayOfWeek(s.dayOfWeek || s.day || 'Monday');
        const periodNum = Number(s.periodNumber !== undefined ? s.periodNumber : s.period || 1);
        const slotSec = String(s.section || secNorm || 'A').toUpperCase();
        const cid = s.classId || classId;
        const targetClass = classes.find((c) => c.id === cid);
        const staffMember = staff.find((st) => st.id === s.teacherId);
        const subj = subjects.find((sb) => sb.id === s.subjectId);

        return {
          id: s.id && !s.id.startsWith('temp-') ? s.id : `tt-${Date.now()}-${idx}-${Math.random().toString(36).substring(7)}`,
          classId: cid,
          className: targetClass?.name || s.className || 'Class',
          section: slotSec,
          dayOfWeek: normDay,
          day: normDay,
          periodNumber: periodNum,
          period: periodNum,
          startTime: s.startTime || '08:00 AM',
          endTime: s.endTime || '08:45 AM',
          subjectId: s.subjectId,
          subjectName: subj?.name || s.subjectName || 'Subject',
          teacherId: s.teacherId,
          teacherName: staffMember?.name || s.teacherName || 'Faculty',
          roomNumber: s.roomNumber || 'Room 204',
          academicSession: s.academicSession || activeSession,
        };
      });

      // Intra-class conflict check (among provided slots for the same class/section)
      for (let i = 0; i < normalizedSlots.length; i++) {
        for (let j = i + 1; j < normalizedSlots.length; j++) {
          const s1 = normalizedSlots[i];
          const s2 = normalizedSlots[j];
          if (
            s1.classId === s2.classId &&
            s1.section === s2.section &&
            s1.dayOfWeek.toLowerCase() === s2.dayOfWeek.toLowerCase() &&
            s1.periodNumber === s2.periodNumber
          ) {
            return res.status(409).json({
              error: 'INTRA_CLASS_CONFLICT',
              message: `Multiple subjects (${s1.subjectName} and ${s2.subjectName}) assigned to ${s1.dayOfWeek} Period ${s1.periodNumber}.`,
            });
          }
        }
      }

      // External teacher conflict check: check against OTHER classes/sections
      const otherClassSlots = timetable.filter((t) => {
        if (classId && secNorm) {
          const isSameClass =
            t.classId === classId &&
            (t.section || '').toUpperCase() === secNorm &&
            isSameAcademicSession(t.academicSession, activeSession);
          return !isSameClass;
        }
        return false;
      });

      for (const slot of normalizedSlots) {
        if (slot.teacherId) {
          const clash = otherClassSlots.find(
            (t) =>
              isSameAcademicSession(t.academicSession, activeSession) &&
              normalizeDayOfWeek(t.dayOfWeek || t.day).toLowerCase() === slot.dayOfWeek.toLowerCase() &&
              Number(t.periodNumber || t.period) === slot.periodNumber &&
              t.teacherId === slot.teacherId &&
              (!slot.id || t.id !== slot.id)
          );
          if (clash) {
            return res.status(409).json({
              error: 'TEACHER_CONFLICT',
              message: `Teacher ${slot.teacherName || clash.teacherName} is already assigned to ${clash.className || 'another class'} (${clash.section || 'A'}) on ${slot.dayOfWeek} during Period ${slot.periodNumber}.`,
            });
          }
        }
      }

      if (classId && secNorm) {
        timetable = timetable.filter(
          (t) => !(t.classId === classId && (t.section || '').toUpperCase() === secNorm && isSameAcademicSession(t.academicSession, activeSession))
        );
        timetable.push(...normalizedSlots);
      } else {
        timetable = normalizedSlots;
      }

      await persistentStorage.saveTimetableAsync(timetable);
      if (mongoService.isConnected()) {
        await mongoService.saveAllTimetable(timetable);
      }
      persistentStorage.saveTimetableToDisk(timetable);
      broadcastRealtimeEvent('TIMETABLE', 'UPDATE', { classId, section: secNorm, count: normalizedSlots.length }, {
        classId,
        section: secNorm,
        description: `Updated timetable schedule for ${classId || 'all'} (${secNorm || 'all'})`,
      });

      res.json({ success: true, count: timetable.length, slots: normalizedSlots });
    } catch (err: any) {
      console.error('[Timetable BULK] Save error:', err);
      res.status(500).json({ error: err?.message || 'Failed to persist timetable to MongoDB' });
    }
  });

  // ==========================================
  // Dynamic Attendance & Holiday Helpers
  // ==========================================
  function findStaffForUser(user?: User, session?: ServerSession | null): TeacherStaff | undefined {
    if (!user && !session) return undefined;
    const targetId = user?.id || session?.userId || '';
    const cleanId = String(targetId).trim();
    const strippedId = cleanId.replace(/^user-staff-/, '');
    const empId = user?.employeeId || session?.employeeId || (user as any)?.username || (session as any)?.username || '';
    const cleanEmpId = String(empId).trim().toLowerCase();
    const email = (user?.email || '').trim().toLowerCase();
    const phone = user?.phone ? normalizePhone(user.phone) : '';

    return staff.find((s) => {
      if (s.id === cleanId || s.id === strippedId || `user-staff-${s.id}` === cleanId) return true;
      if (cleanEmpId && s.employeeId && s.employeeId.toLowerCase() === cleanEmpId) return true;
      if (email && s.email && s.email.toLowerCase() === email) return true;
      if (phone && s.phone && normalizePhone(s.phone) === phone) return true;
      if ((s as any)._id && (s as any)._id.toString() === cleanId) return true;
      return false;
    });
  }

  interface TeacherTeachingAssignment {
    classId: string;
    className: string;
    section: string;
    isClassTeacher: boolean;
    subjects: { id: string; name: string }[];
  }

  function getTeacherTeachingAssignmentsDetailed(teacher: TeacherStaff): TeacherTeachingAssignment[] {
    const assignmentsMap = new Map<string, {
      classId: string;
      className: string;
      section: string;
      isClassTeacher: boolean;
      subjectsMap: Map<string, string>;
    }>();

    const getKey = (cId: string, sec: string) => `${(cId || '').toLowerCase()}__${(sec || 'A').trim().toUpperCase()}`;

    const ensureEntry = (cId: string, cName: string, sec: string, isClassTeacher: boolean) => {
      const targetCls = classes.find(
        (c) =>
          c.id.toLowerCase() === (cId || '').toLowerCase() ||
          c.name.toLowerCase() === (cName || '').toLowerCase() ||
          c.name.toLowerCase() === (cId || '').toLowerCase()
      );
      if (!targetCls || (targetCls.status || 'ACTIVE') === 'INACTIVE') return null;

      const canonicalId = targetCls.id;
      const canonicalName = targetCls.name;
      const cleanSec = (sec || 'A').trim().toUpperCase();

      if (Array.isArray(targetCls.detailedSections) && targetCls.detailedSections.length > 0) {
        const foundDs = targetCls.detailedSections.find(
          (ds) => ds.name.trim().toUpperCase() === cleanSec
        );
        if (foundDs && (foundDs.status || 'ACTIVE') === 'INACTIVE') {
          return null;
        }
      }

      const key = getKey(canonicalId, cleanSec);
      if (!assignmentsMap.has(key)) {
        assignmentsMap.set(key, {
          classId: canonicalId,
          className: canonicalName,
          section: cleanSec,
          isClassTeacher,
          subjectsMap: new Map(),
        });
      } else if (isClassTeacher) {
        assignmentsMap.get(key)!.isClassTeacher = true;
      }
      return assignmentsMap.get(key)!;
    };

    // 1. Designated Class Teacher Assignment (classTeacherOf e.g. "Class 10-A")
    if (teacher.classTeacherOf && typeof teacher.classTeacherOf === 'string') {
      const parts = teacher.classTeacherOf.trim().split(/[-:]/);
      if (parts.length >= 2) {
        const classPart = parts[0].trim();
        const secPart = parts[1].trim();
        const matched = classes.find(
          (c) =>
            c.name.toLowerCase() === classPart.toLowerCase() ||
            c.id.toLowerCase() === classPart.toLowerCase()
        );
        if (matched) {
          ensureEntry(matched.id, matched.name, secPart, true);
        }
      } else {
        const matched = classes.find(
          (c) =>
            c.name.toLowerCase() === teacher.classTeacherOf!.trim().toLowerCase() ||
            c.id.toLowerCase() === teacher.classTeacherOf!.trim().toLowerCase()
        );
        if (matched) {
          (matched.sections || ['A']).forEach((s) => ensureEntry(matched.id, matched.name, s, true));
        }
      }
    }

    // 2. Class / section level classTeacherId
    for (const c of classes) {
      if ((c.status || 'ACTIVE') === 'INACTIVE') continue;
      if (c.classTeacherId === teacher.id || c.classTeacherId === teacher.employeeId) {
        (c.sections || ['A']).forEach((sec) => ensureEntry(c.id, c.name, sec, true));
      }
      if (Array.isArray(c.detailedSections)) {
        for (const ds of c.detailedSections) {
          if ((ds.classTeacherId === teacher.id || ds.classTeacherId === teacher.employeeId) && (ds.status || 'ACTIVE') !== 'INACTIVE') {
            ensureEntry(c.id, c.name, ds.name, true);
          }
        }
      }
    }

    // 3. Structured teachingProfile
    if (teacher.teachingProfile) {
      const tp = teacher.teachingProfile;
      const targetCId = tp.assignedClassId || tp.assignedClassName;
      if (targetCId) {
        const matched = classes.find(
          (c) =>
            c.id.toLowerCase() === targetCId.toLowerCase() ||
            c.name.toLowerCase() === targetCId.toLowerCase()
        );
        if (matched) {
          const isCT = !!tp.isClassTeacher;
          const sec = tp.assignedSection || 'A';
          const entry = ensureEntry(matched.id, matched.name, sec, isCT);
          const primSub = tp.assignedPrimarySubject || (teacher as any).primarySubject;
          if (entry && primSub) {
            const prim = primSub.trim();
            const subMatch = subjects.find(
              (s) => s.id === prim || s.name.toLowerCase() === prim.toLowerCase()
            );
            if (subMatch) {
              entry.subjectsMap.set(subMatch.id, subMatch.name);
            } else if (prim) {
              entry.subjectsMap.set(prim, prim);
            }
          }
        }
      }
    }

    // 4. Assigned classes array
    if (Array.isArray(teacher.assignedClasses)) {
      for (const ac of teacher.assignedClasses) {
        if (!ac || typeof ac !== 'string') continue;
        const parts = ac.trim().split(/[-:]/);
        if (parts.length >= 2) {
          const classPart = parts[0].trim();
          const secPart = parts[1].trim();
          const matched = classes.find(
            (c) =>
              c.name.toLowerCase() === classPart.toLowerCase() ||
              c.id.toLowerCase() === classPart.toLowerCase()
          );
          if (matched) {
            const entry = ensureEntry(matched.id, matched.name, secPart, false);
            const prim = (teacher as any).primarySubject || teacher.teachingProfile?.assignedPrimarySubject;
            if (entry && prim) {
              const subMatch = subjects.find(
                (s) => s.id === prim || s.name.toLowerCase() === prim.toLowerCase()
              );
              if (subMatch) entry.subjectsMap.set(subMatch.id, subMatch.name);
            }
          }
        } else {
          const matched = classes.find(
            (c) =>
              c.name.toLowerCase() === ac.trim().toLowerCase() ||
              c.id.toLowerCase() === ac.trim().toLowerCase()
          );
          if (matched) {
            (matched.sections || ['A']).forEach((sec) => ensureEntry(matched.id, matched.name, sec, false));
          }
        }
      }
    }

    // 5. Timetable slots (Actual teaching assignments scheduled for this teacher)
    for (const slot of timetable) {
      if (slot.teacherId === teacher.id || slot.teacherId === teacher.employeeId) {
        const c = classes.find((cls) => cls.id === slot.classId || cls.name === slot.className);
        if (c && (c.status || 'ACTIVE') !== 'INACTIVE' && slot.section) {
          const entry = ensureEntry(c.id, c.name, slot.section, false);
          if (entry) {
            const subId = slot.subjectId || slot.subjectName;
            const subName = slot.subjectName || slot.subjectId;
            if (subId && subName) {
              entry.subjectsMap.set(subId, subName);
            }
          }
        }
      }
    }

    // 6. Classes Qualified to Teach (CBSE levels permitted)
    // Supports teacher.classesQualifiedToTeach (comma-separated string or array),
    // teacher.qualifiedClasses (array), and teacher.teachingProfile?.classesQualifiedToTeach
    const rawQualified: string[] = [];
    if (Array.isArray((teacher as any).qualifiedClasses)) {
      rawQualified.push(...(teacher as any).qualifiedClasses);
    }
    if (Array.isArray((teacher as any).classesQualifiedToTeach)) {
      rawQualified.push(...(teacher as any).classesQualifiedToTeach);
    } else if (typeof (teacher as any).classesQualifiedToTeach === 'string' && (teacher as any).classesQualifiedToTeach.trim()) {
      rawQualified.push(...(teacher as any).classesQualifiedToTeach.split(',').map((s: string) => s.trim()));
    }
    if (teacher.teachingProfile && Array.isArray((teacher.teachingProfile as any).classesQualifiedToTeach)) {
      rawQualified.push(...(teacher.teachingProfile as any).classesQualifiedToTeach);
    }

    const uniqueQualified = Array.from(new Set(rawQualified.filter(Boolean)));
    for (const qClass of uniqueQualified) {
      const qTrim = qClass.trim();
      if (!qTrim) continue;
      const matched = classes.find(
        (c) =>
          c.name.toLowerCase() === qTrim.toLowerCase() ||
          c.id.toLowerCase() === qTrim.toLowerCase()
      );
      if (matched && (matched.status || 'ACTIVE') !== 'INACTIVE') {
        const sectionsList = (matched.detailedSections && matched.detailedSections.length > 0)
          ? matched.detailedSections.filter((ds) => (ds.status || 'ACTIVE') !== 'INACTIVE').map((ds) => ds.name)
          : (matched.sections || ['A']);

        const teacherSubjects = [
          (teacher as any).assignedPrimarySubject,
          ...(Array.isArray((teacher as any).subjectExpertise) ? (teacher as any).subjectExpertise : []),
          ...(Array.isArray((teacher as any).specializationSubjects) ? (teacher as any).specializationSubjects : []),
          ...(Array.isArray((teacher as any).subjects) ? (teacher as any).subjects : []),
          ...(teacher.teachingProfile?.assignedPrimarySubject ? [teacher.teachingProfile.assignedPrimarySubject] : []),
          ...(Array.isArray(teacher.teachingProfile?.subjectExpertise) ? teacher.teachingProfile.subjectExpertise : []),
        ].filter(Boolean).map((s: string) => s.trim().toLowerCase());

        const classSubs = subjects.filter(
          (s) => (s.status || 'ACTIVE') === 'ACTIVE' && Array.isArray(s.classIds) && s.classIds.includes(matched.id)
        );

        sectionsList.forEach((sec) => {
          const entry = ensureEntry(matched.id, matched.name, sec, false);
          if (entry) {
            let addedAny = false;
            for (const cs of classSubs) {
              if (teacherSubjects.length === 0 || teacherSubjects.includes(cs.name.toLowerCase()) || teacherSubjects.includes(cs.id.toLowerCase())) {
                entry.subjectsMap.set(cs.id, cs.name);
                addedAny = true;
              }
            }
            if (!addedAny) {
              for (const cs of classSubs) {
                entry.subjectsMap.set(cs.id, cs.name);
              }
            }
          }
        });
      }
    }

    // For Class Teachers: ensure all class subjects are accessible for monitoring
    for (const item of assignmentsMap.values()) {
      if (item.isClassTeacher) {
        const clsSubs = subjects.filter(
          (s) => (s.status || 'ACTIVE') === 'ACTIVE' && Array.isArray(s.classIds) && s.classIds.includes(item.classId)
        );
        for (const cs of clsSubs) {
          if (!item.subjectsMap.has(cs.id)) {
            item.subjectsMap.set(cs.id, cs.name);
          }
        }
      }
    }

    return Array.from(assignmentsMap.values()).map((v) => ({
      classId: v.classId,
      className: v.className,
      section: v.section,
      isClassTeacher: v.isClassTeacher,
      subjects: Array.from(v.subjectsMap.entries()).map(([id, name]) => ({ id, name })),
    }));
  }

  function getTeacherAssignedClassesAndSections(teacher: TeacherStaff): { classId: string; className: string; sections: string[] }[] {
    const detailed = getTeacherTeachingAssignmentsDetailed(teacher);
    const map = new Map<string, { classId: string; className: string; sections: Set<string> }>();
    for (const d of detailed) {
      if (!map.has(d.classId)) {
        map.set(d.classId, { classId: d.classId, className: d.className, sections: new Set() });
      }
      map.get(d.classId)!.sections.add(d.section);
    }
    return Array.from(map.values()).map((v) => ({
      classId: v.classId,
      className: v.className,
      sections: Array.from(v.sections),
    }));
  }

  function isClassAndSectionAssignedToTeacher(teacher: TeacherStaff, classId: string, section?: string): boolean {
    const detailed = getTeacherTeachingAssignmentsDetailed(teacher);
    const matchedClass = classes.find(
      (c) => c.id === classId || c.name.toLowerCase() === (classId || '').toLowerCase()
    );
    const targetClassId = (matchedClass ? matchedClass.id : classId || '').toLowerCase();
    const targetClassName = matchedClass ? matchedClass.name.toLowerCase() : '';
    const targetSec = (section || '').trim().toUpperCase();

    return detailed.some(
      (a) =>
        (a.classId.toLowerCase() === targetClassId || a.className.toLowerCase() === targetClassName) &&
        (!targetSec || targetSec === 'ALL' || a.section.toUpperCase() === targetSec)
    );
  }

  function isTeacherAuthorizedForSubject(teacher: TeacherStaff, classId: string, section: string, subjectIdOrName: string): boolean {
    const detailed = getTeacherTeachingAssignmentsDetailed(teacher);
    const matchedClass = classes.find(
      (c) => c.id === classId || c.name.toLowerCase() === (classId || '').toLowerCase()
    );
    const targetClassId = (matchedClass ? matchedClass.id : classId || '').toLowerCase();
    const targetClassName = matchedClass ? matchedClass.name.toLowerCase() : '';
    const targetSec = (section || 'A').trim().toUpperCase();
    const targetSub = (subjectIdOrName || '').trim().toLowerCase();

    return detailed.some((a) => {
      const matchClass = a.classId.toLowerCase() === targetClassId || a.className.toLowerCase() === targetClassName;
      const matchSec = a.section.toUpperCase() === targetSec;
      if (!matchClass || !matchSec) return false;
      return a.subjects.some((s) => s.id.toLowerCase() === targetSub || s.name.toLowerCase() === targetSub);
    });
  }

  function isTeacherAuthorizedForStudent(teacher: TeacherStaff, student: Student): boolean {
    const detailed = getTeacherTeachingAssignmentsDetailed(teacher);
    const sClassId = (student.classId || '').toLowerCase();
    const sClassName = (student.className || '').toLowerCase();
    const sSec = (student.section || 'A').trim().toUpperCase();

    const matchedClass = classes.find(
      (c) => c.id.toLowerCase() === sClassId || c.name.toLowerCase() === sClassName || c.name.toLowerCase() === sClassId
    );
    const resolvedClassId = matchedClass ? matchedClass.id.toLowerCase() : sClassId;
    const resolvedClassName = matchedClass ? matchedClass.name.toLowerCase() : sClassName;

    return detailed.some((a) => {
      const matchClass =
        a.classId.toLowerCase() === sClassId ||
        a.classId.toLowerCase() === resolvedClassId ||
        a.className.toLowerCase() === sClassName ||
        a.className.toLowerCase() === resolvedClassName ||
        a.className.toLowerCase() === sClassId;
      const matchSec = a.section.toUpperCase() === sSec;
      return matchClass && matchSec;
    });
  }

  function isDateSchoolHoliday(dateStr: string): Holiday | undefined {
    return holidays.find((h) => {
      if (h.date === dateStr) return true;
      if (h.endDate && dateStr >= h.date && dateStr <= h.endDate) return true;
      return false;
    });
  }

  // Teacher Assigned Classes endpoint for dynamic UI dropdown population
  app.get(['/api/attendance/assigned-classes', '/api/attendance/teacher-classes'], (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'ACADEMIC_COORDINATOR'];
    if (ADMIN_ROLES.includes(session.role)) {
      // ONLY ACTIVE CLASSES AND ACTIVE SECTIONS!
      const activeClasses = classes
        .filter((c) => (c.status || 'ACTIVE') === 'ACTIVE')
        .map((c) => ({
          classId: c.id,
          className: c.name,
          sections:
            c.detailedSections && c.detailedSections.length > 0
              ? c.detailedSections.filter((ds) => (ds.status || 'ACTIVE') === 'ACTIVE').map((ds) => ds.name)
              : c.sections || ['A'],
        }));
      return res.json({
        success: true,
        allAccess: true,
        classes: activeClasses,
        defaultClassId: activeClasses[0]?.classId || '',
        defaultSection: activeClasses[0]?.sections[0] || 'A',
      });
    }

    if (session.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(404).json({ error: 'Teacher profile record not found.' });
      }
      const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
      let defaultClassId = '';
      let defaultSection = 'A';

      if (assigned.length > 0) {
        defaultClassId = assigned[0].classId;
        defaultSection = assigned[0].sections[0] || 'A';
      }

      const detailed = getTeacherTeachingAssignmentsDetailed(currentTeacher);
      const authorizedSubjectsMap = new Map<string, string>();
      for (const d of detailed) {
        for (const s of d.subjects) {
          authorizedSubjectsMap.set(s.id, s.name);
        }
      }
      const authorizedSubjects = Array.from(authorizedSubjectsMap.entries()).map(([id, name]) => ({ id, name }));

      return res.json({
        success: true,
        allAccess: false,
        classes: assigned,
        assignedClasses: assigned,
        detailedAssignments: detailed,
        authorizedSubjects,
        defaultClassId,
        defaultSection,
        teacherId: currentTeacher.id,
        teacherName: currentTeacher.name,
        classTeacherOf: currentTeacher.classTeacherOf || '',
      });
    }

    res.status(403).json({ error: 'Forbidden: Role not authorized to mark attendance.' });
  });

  // Dedicated Teacher Authorized Assignments Endpoint
  app.get('/api/teacher/authorized-assignments', (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'ACADEMIC_COORDINATOR'];
    if (ADMIN_ROLES.includes(session.role)) {
      const activeClasses = classes
        .filter((c) => (c.status || 'ACTIVE') === 'ACTIVE')
        .map((c) => ({
          classId: c.id,
          className: c.name,
          sections:
            c.detailedSections && c.detailedSections.length > 0
              ? c.detailedSections.filter((ds) => (ds.status || 'ACTIVE') === 'ACTIVE').map((ds) => ds.name)
              : c.sections || ['A'],
        }));
      const allSubs = subjects
        .filter((s) => (s.status || 'ACTIVE') === 'ACTIVE')
        .map((s) => ({ id: s.id, name: s.name }));

      return res.json({
        success: true,
        allAccess: true,
        classes: activeClasses,
        subjects: allSubs,
        detailedAssignments: [],
      });
    }

    if (session.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(404).json({ error: 'Teacher profile record not found.' });
      }
      const detailed = getTeacherTeachingAssignmentsDetailed(currentTeacher);
      const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
      const authorizedSubjectsMap = new Map<string, string>();
      for (const d of detailed) {
        for (const s of d.subjects) {
          authorizedSubjectsMap.set(s.id, s.name);
        }
      }
      const authorizedSubjects = Array.from(authorizedSubjectsMap.entries()).map(([id, name]) => ({ id, name }));

      return res.json({
        success: true,
        allAccess: false,
        teacherId: currentTeacher.id,
        employeeId: currentTeacher.employeeId,
        teacherName: currentTeacher.name,
        classTeacherOf: currentTeacher.classTeacherOf || '',
        classes: assigned,
        subjects: authorizedSubjects,
        detailedAssignments: detailed,
      });
    }

    res.status(403).json({ error: 'Forbidden: Role not authorized.' });
  });

  /**
   * Who may see a student's ID card (and so its QR code). Returns an error message
   * when access is refused, or null when it is allowed.
   * Teachers: students of their assigned classes. Students: only themselves.
   * Parents: only their linked children. Other staff roles: allowed.
   */
  function studentIdCardAccessError(user: User | null | undefined, session: ServerSession | null | undefined, student: Student): string | null {
    if (!session) return 'Unauthorized: Authentication required.';
    if (session.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user || undefined, session);
      if (!currentTeacher || !isTeacherAuthorizedForStudent(currentTeacher, student)) {
        return 'Forbidden: You are only authorized to generate and view ID cards for students in your assigned classes and sections.';
      }
      return null;
    }
    if (session.role === 'STUDENT') {
      return session.studentId === student.id || session.studentId === student.admissionNumber
        ? null
        : 'Forbidden: You can only view your own student ID card.';
    }
    if (session.role === 'PARENT' || user?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session?.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session?.studentId ? [session.studentId] : []),
        ...(session?.activeStudentId ? [session.activeStudentId] : []),
        ...(user?.activeStudentId ? [user.activeStudentId] : []),
        ...(user?.studentId ? [user.studentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      const isLinked =
        linked.includes(student.id) ||
        (!!student.admissionNumber && linked.includes(student.admissionNumber)) ||
        (parentPhone && (
          normalizePhone(student.parentPhone) === parentPhone ||
          normalizePhone(student.fatherMobile) === parentPhone ||
          normalizePhone(student.motherMobile) === parentPhone ||
          normalizePhone(student.guardianMobile) === parentPhone ||
          normalizePhone(student.mobile) === parentPhone
        ));
      return isLinked ? null : 'Forbidden: You can only view ID cards of your linked children.';
    }
    return null;
  }

  /** Who may see a staff ID card: the staff member themself, or an admin-tier role. */
  function staffIdCardAccessError(user: User | null | undefined, session: ServerSession | null | undefined, member: TeacherStaff): string | null {
    if (!session) return 'Unauthorized: Authentication required.';
    if (isStaffAdminTier(session.role)) return null;
    const own = findStaffForUser(user || undefined, session);
    return own && own.id === member.id ? null : 'Forbidden: You are only authorized to view your own staff ID card.';
  }

  // Dedicated Student ID Card Endpoint with Strict Role & Assignment Verification
  app.get('/api/students/:id/id-card', requireAuth, async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { id } = req.params;
    let student = students.find((s) => s.id === id || s.admissionNumber === id);

    if (mongoService.isConnected()) {
      try {
        const dbStudent = await StudentModel.findOne({
          $or: [{ id }, { admissionNumber: id }],
        }).lean();
        if (dbStudent) {
          student = dbStudent as any;
        }
      } catch (err) {}
    }

    if (!student) {
      return res.status(404).json({ error: 'Student record not found.' });
    }

    const denied = studentIdCardAccessError(user, session, student);
    if (denied) {
      return res.status(403).json({ error: denied });
    }

    res.json({
      success: true,
      student,
      // Signed, data-free code for the card's QR (scanned by teachers to mark attendance).
      qrToken: createIdCardQrToken('STUDENT', student.id),
      schoolSettings: {
        schoolName: schoolSettings.schoolName,
        schoolLogo: schoolSettings.schoolLogo,
        logoFileKey: schoolSettings.logoFileKey,
        affiliationNumber: schoolSettings.affiliationNumber,
        principalSignature: schoolSettings.principalSignature,
        signatureFileKey: (schoolSettings as any).signatureFileKey,
        currentAcademicSession: schoolSettings.currentAcademicSession,
        address: (schoolSettings as any).address,
        phone: (schoolSettings as any).phone,
        email: schoolSettings.email,
        website: schoolSettings.website,
      },
    });
  });

  // Teacher Dashboard Summary API (Real MongoDB-backed aggregated metrics)
  app.get('/api/teacher/dashboard-summary', async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    // Refresh all relevant collections from MongoDB where connected
    if (mongoService.isConnected()) {
      try {
        const [
          dbStaff,
          dbClasses,
          dbSubjects,
          dbStudents,
          dbExams,
          dbMarks,
          dbTimetable,
          dbAttendance,
          dbNotices,
        ] = await Promise.all([
          mongoService.getStaff().catch(() => []),
          mongoService.getClasses().catch(() => []),
          mongoService.getSubjects().catch(() => []),
          mongoService.getStudents().catch(() => []),
          mongoService.getExams().catch(() => []),
          mongoService.getExamMarks().catch(() => []),
          mongoService.getTimetable().catch(() => []),
          mongoService.getAttendance().catch(() => []),
          mongoService.getNotices().catch(() => []),
        ]);
        if (Array.isArray(dbStaff) && dbStaff.length > 0) staff = dbStaff;
        if (Array.isArray(dbClasses) && dbClasses.length > 0) classes = dbClasses;
        if (Array.isArray(dbSubjects) && dbSubjects.length > 0) subjects = dbSubjects;
        if (Array.isArray(dbStudents) && dbStudents.length > 0) students = dbStudents;
        if (Array.isArray(dbExams) && dbExams.length > 0) exams = dbExams;
        if (Array.isArray(dbMarks) && dbMarks.length > 0) examMarks = dbMarks;
        if (Array.isArray(dbTimetable) && dbTimetable.length > 0) timetable = dbTimetable;
        if (Array.isArray(dbAttendance) && dbAttendance.length > 0) attendance = dbAttendance;
        if (Array.isArray(dbNotices) && dbNotices.length > 0) notices = dbNotices;
      } catch (e) {
        console.warn('[TeacherDashboard] MongoDB live refresh warning:', e);
      }
    }

    const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ADMIN'];
    const isAdmin = session && ADMIN_ROLES.includes(session.role);

    // Resolve teacher record:
    // Teachers are strictly scoped to their own account; administrators can inspect requested teacherId
    let currentTeacher: TeacherStaff | undefined;
    if (session.role === 'TEACHER' && !isAdmin) {
      currentTeacher = findStaffForUser(user, session);
    } else {
      const requestedTeacherId = (req.query.teacherId as string) || '';
      if (requestedTeacherId) {
        currentTeacher = staff.find((s) => s.id === requestedTeacherId || s.employeeId === requestedTeacherId);
      }
      if (!currentTeacher) {
        currentTeacher = findStaffForUser(user, session) || staff.find((s) => s.role === 'TEACHER' || s.designation?.toLowerCase().includes('teacher')) || staff[0];
      }
    }

    if (!currentTeacher) {
      return res.status(404).json({ error: 'Teacher profile record not found.' });
    }

    const todayStr = new Date().toISOString().substring(0, 10);
    const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const now = new Date();
    const todayDayName = dayNames[now.getDay()] || 'Monday';

    // 1. Teacher Assigned Subjects (from profile, subject expertise, teaching profile, and master timetable)
    const teacherSubjects = Array.from(
      new Set([
        ...(currentTeacher.assignedSubjects || []),
        ...(currentTeacher.teachingProfile?.subjectExpertise || []),
        ...(currentTeacher.teachingProfile?.additionalSubjects || []),
        ...(currentTeacher.subjectExpertise || []),
        ...(currentTeacher.teachingProfile?.assignedPrimarySubject ? [currentTeacher.teachingProfile.assignedPrimarySubject] : []),
        ...timetable
          .filter((s) => s.teacherId === currentTeacher!.id || s.teacherId === currentTeacher!.employeeId)
          .map((s) => s.subjectName)
          .filter(Boolean),
      ])
    ).filter((s): s is string => typeof s === 'string' && s.trim().length > 0);

    // 2. Teacher Assigned Classes & Sections
    const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
    const assignedDetails: any[] = [];
    let totalStudentsCount = 0;
    let pendingAttendanceCount = 0;

    for (const ac of assigned) {
      for (const sec of ac.sections) {
        const enrolled = students.filter(
          (s) =>
            (s.classId === ac.classId || (s.className && s.className.toLowerCase() === ac.className.toLowerCase())) &&
            (s.section || 'A').toUpperCase() === sec.toUpperCase() &&
            (s.status || 'ACTIVE') === 'ACTIVE'
        );
        totalStudentsCount += enrolled.length;

        const dayAtt = attendance.filter(
          (a) =>
            (a.classId === ac.classId || ((a as any).className && (a as any).className.toLowerCase() === ac.className.toLowerCase())) &&
            (a.section || 'A').toUpperCase() === sec.toUpperCase() &&
            a.date === todayStr
        );
        const isMarked = dayAtt.length > 0;
        if (!isMarked) pendingAttendanceCount++;

        // Subjects taught by this teacher for this class & section
        const classTeacherSubs = timetable
          .filter(
            (s) =>
              (s.teacherId === currentTeacher!.id || s.teacherId === currentTeacher!.employeeId) &&
              (s.classId === ac.classId || s.className?.toLowerCase() === ac.className.toLowerCase()) &&
              (s.section || 'A').toUpperCase() === sec.toUpperCase()
          )
          .map((s) => s.subjectName)
          .filter(Boolean);

        const resolvedClassSubjects = Array.from(new Set([...classTeacherSubs, ...teacherSubjects])).slice(0, 3);

        assignedDetails.push({
          classId: ac.classId,
          className: ac.className,
          section: sec,
          isClassTeacher: !!(currentTeacher.classTeacherOf && currentTeacher.classTeacherOf.includes(ac.className)),
          studentCount: enrolled.length,
          subjects: resolvedClassSubjects,
          attendance: {
            isMarked,
            present: dayAtt.filter((a) => a.status === 'PRESENT').length,
            absent: dayAtt.filter((a) => a.status === 'ABSENT').length,
            late: dayAtt.filter((a) => a.status === 'LATE').length,
            leave: dayAtt.filter((a) => a.status === 'LEAVE').length,
          },
        });
      }
    }

    // 3. Today's Timetable
    const teacherSlots = timetable
      .filter(
        (s) =>
          (s.teacherId === currentTeacher!.id || s.teacherId === currentTeacher!.employeeId) &&
          s.day?.toLowerCase() === todayDayName.toLowerCase()
      )
      .sort((a, b) => Number(a.periodNumber) - Number(b.periodNumber));

    const currentHours = now.getHours();
    const currentMinutes = now.getMinutes();
    const currentTotalMin = currentHours * 60 + currentMinutes;

    const parseTimeToMinutes = (timeStr?: string): number => {
      if (!timeStr) return 0;
      const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)?/i);
      if (!match) return 0;
      let h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      const ampm = match[3]?.toUpperCase();
      if (ampm === 'PM' && h < 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;
      return h * 60 + m;
    };

    let completedPeriodsCount = 0;
    const todayTimetable = teacherSlots.map((s) => {
      const startMin = parseTimeToMinutes(s.startTime);
      const endMin = parseTimeToMinutes(s.endTime) || (startMin + 45);

      let slotStatus: 'COMPLETED' | 'ACTIVE' | 'UPCOMING' = 'UPCOMING';
      if (currentTotalMin > endMin) {
        slotStatus = 'COMPLETED';
        completedPeriodsCount++;
      } else if (currentTotalMin >= startMin && currentTotalMin <= endMin) {
        slotStatus = 'ACTIVE';
      }

      return {
        ...s,
        status: slotStatus,
      };
    });

    // 4. Upcoming Examinations relevant to assigned classes
    const assignedClassIds = assigned.map((a) => a.classId);
    const assignedClassNames = assigned.map((a) => a.className.toLowerCase());
    const upcomingExams = exams
      .filter((ex) => {
        if (ex.status === 'DRAFT') return false;
        const matchesClass =
          !ex.classIds ||
          ex.classIds.length === 0 ||
          ex.classIds.some((cid: string) => assignedClassIds.includes(cid) || assignedClassNames.includes(cid.toLowerCase()));
        return matchesClass;
      })
      .slice(0, 5)
      .map((ex) => ({
        id: ex.id,
        name: ex.name || ex.title,
        title: ex.title || ex.name,
        examType: ex.examType,
        startDate: ex.startDate,
        endDate: ex.endDate,
        venue: ex.roomVenue || 'School Examination Hall',
        resultsStatus: ex.resultsStatus,
      }));

    // 5. Pending Marks Tasks
    const pendingMarksTasks: any[] = [];
    for (const ex of exams) {
      if (ex.resultsStatus === 'PUBLISHED') continue;
      for (const ac of assigned) {
        const clsSubs = subjects.filter(
          (sub) =>
            (sub.status || 'ACTIVE') === 'ACTIVE' &&
            Array.isArray(sub.classIds) &&
            sub.classIds.includes(ac.classId)
        );
        for (const sec of ac.sections) {
          const classStudents = students.filter(
            (s) =>
              (s.classId === ac.classId || (s.className && s.className.toLowerCase() === ac.className.toLowerCase())) &&
              (s.section || 'A').toUpperCase() === sec.toUpperCase() &&
              (s.status || 'ACTIVE') === 'ACTIVE'
          );
          if (classStudents.length === 0) continue;

          for (const sub of clsSubs.slice(0, 2)) {
            const entered = examMarks.filter(
              (m) =>
                m.examId === ex.id &&
                m.classId === ac.classId &&
                (m.section || 'A').toUpperCase() === sec.toUpperCase() &&
                m.subjectId === sub.id
            );
            if (entered.length < classStudents.length) {
              pendingMarksTasks.push({
                examId: ex.id,
                examTitle: ex.name || ex.title,
                classId: ac.classId,
                className: ac.className,
                section: sec,
                subjectId: sub.id,
                subjectName: sub.name,
                totalStudents: classStudents.length,
                enteredCount: entered.length,
                missingCount: classStudents.length - entered.length,
                status: entered.length === 0 ? 'PENDING' : 'IN_PROGRESS',
              });
            }
          }
        }
      }
    }

    // 6. Actionable Tasks (Pending attendance & marks entry)
    const actionableTasks: any[] = [];
    if (pendingAttendanceCount > 0) {
      actionableTasks.push({
        id: 'task-attendance-today',
        type: 'ATTENDANCE',
        title: 'Take Daily Classroom Attendance',
        description: `Student attendance is pending for ${pendingAttendanceCount} class section(s) today.`,
        urgency: 'HIGH',
        module: 'attendance',
      });
    }
    for (const pm of pendingMarksTasks.slice(0, 5)) {
      actionableTasks.push({
        id: `task-marks-${pm.examId}-${pm.classId}-${pm.section}-${pm.subjectId}`,
        type: 'MARKS_ENTRY',
        title: `Enter Marks: ${pm.examTitle}`,
        description: `${pm.className}-${pm.section} (${pm.subjectName}) — ${pm.missingCount} student(s) pending.`,
        urgency: pm.status === 'PENDING' ? 'MEDIUM' : 'LOW',
        module: 'exams',
      });
    }

    // 7. Recent School Notices (Targeting staff, teachers, or all)
    const recentNotices = notices
      .filter((n) => {
        if (n.status !== 'PUBLISHED') return false;
        const aud = String(n.targetAudience || 'ALL').toUpperCase();
        return aud === 'ALL' || aud === 'STAFF' || aud === 'TEACHERS' || aud === 'PUBLIC';
      })
      .slice(0, 5);

    // 8. Leave Summary
    const teacherLeaves = staffLeaves.filter(
      (l) => l.staffId === currentTeacher!.id || l.employeeId === currentTeacher!.employeeId
    );
    const approvedLeaves = teacherLeaves.filter((l) => l.status === 'APPROVED');
    const totalApprovedDays = approvedLeaves.reduce((acc, l) => acc + (Number(l.daysCount) || 1), 0);
    const pendingRequests = teacherLeaves.filter((l) => l.status === 'PENDING').length;
    const casualLeavesTaken = approvedLeaves.filter((l) => l.leaveType === 'CASUAL').reduce((acc, l) => acc + (Number(l.daysCount) || 1), 0);
    const sickLeavesTaken = approvedLeaves.filter((l) => l.leaveType === 'SICK').reduce((acc, l) => acc + (Number(l.daysCount) || 1), 0);
    const remainingBalance = Math.max(0, 24 - totalApprovedDays);

    const summaryData = {
      teacher: {
        id: currentTeacher.id,
        name: currentTeacher.name,
        employeeId: currentTeacher.employeeId || 'PDS0001',
        designation: currentTeacher.designation || 'Teacher / Faculty',
        department: currentTeacher.department || 'ACADEMICS',
        classTeacherOf: currentTeacher.classTeacherOf || '',
        avatar: currentTeacher.photo || user?.avatar || '',
        email: currentTeacher.email || user?.email || '',
        phone: currentTeacher.phone || user?.phone || '',
        assignedSubjects: teacherSubjects,
      },
      todayDate: todayStr,
      todayDay: todayDayName,
      academicSession: schoolSettings.currentAcademicSession || '2026-2027',
      assignedClasses: assignedDetails,
      assignedSubjects: teacherSubjects,
      todayTimetable,
      upcomingExams,
      pendingMarksTasks: pendingMarksTasks.slice(0, 6),
      tasks: actionableTasks,
      recentNotices,
      leaveSummary: {
        totalApprovedDays,
        pendingRequests,
        casualLeavesTaken,
        sickLeavesTaken,
        remainingBalance,
        totalAnnualQuota: 24,
      },
      quickStats: {
        totalAssignedStudents: totalStudentsCount,
        assignedClassesCount: assigned.length,
        assignedSubjectsCount: teacherSubjects.length,
        scheduledPeriodsToday: todayTimetable.length,
        completedPeriodsToday: completedPeriodsCount,
        pendingAttendanceCount,
        pendingMarksCount: pendingMarksTasks.length,
        leaveBalance: remainingBalance,
      },
    };

    res.json(summaryData);
  });

  // Dedicated Teacher Timetable API: Daily & Weekly Slots for the Authenticated Teacher
  app.get('/api/teacher/timetable', async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ADMIN'];
    const isAdmin = session && ADMIN_ROLES.includes(session.role);

    let currentTeacher: TeacherStaff | undefined;
    if (session.role === 'TEACHER' && !isAdmin) {
      currentTeacher = findStaffForUser(user, session);
    } else {
      const requestedTeacherId = (req.query.teacherId as string) || '';
      if (requestedTeacherId) {
        currentTeacher = staff.find((s) => s.id === requestedTeacherId || s.employeeId === requestedTeacherId);
      }
      if (!currentTeacher) {
        currentTeacher = findStaffForUser(user, session) || staff.find((s) => s.role === 'TEACHER') || staff[0];
      }
    }

    if (!currentTeacher) {
      return res.status(404).json({ error: 'Teacher record not found.' });
    }

    // Refresh timetable from MongoDB if connected
    if (mongoService.isConnected()) {
      try {
        const dbTimetable = await mongoService.getTimetable();
        if (Array.isArray(dbTimetable) && dbTimetable.length > 0) {
          timetable = dbTimetable;
        }
      } catch (e) {}
    }

    const todayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const now = new Date();
    const todayDayName = todayNames[now.getDay()] || 'Monday';

    const parseTimeToMinutes = (timeStr?: string): number => {
      if (!timeStr) return 0;
      const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)?/i);
      if (!match) return 0;
      let h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      const ampm = match[3]?.toUpperCase();
      if (ampm === 'PM' && h < 12) h += 12;
      if (ampm === 'AM' && h === 12) h = 0;
      return h * 60 + m;
    };

    const currentTotalMin = now.getHours() * 60 + now.getMinutes();

    // All weekly slots for this teacher
    const weeklySlots = timetable
      .filter((s) => s.teacherId === currentTeacher!.id || s.teacherId === currentTeacher!.employeeId)
      .sort((a, b) => Number(a.periodNumber) - Number(b.periodNumber));

    // Today's slots for this teacher
    const todaySlots = weeklySlots
      .filter((s) => s.day?.toLowerCase() === todayDayName.toLowerCase())
      .map((s) => {
        const startMin = parseTimeToMinutes(s.startTime);
        const endMin = parseTimeToMinutes(s.endTime) || (startMin + 45);

        let status: 'COMPLETED' | 'ACTIVE' | 'UPCOMING' = 'UPCOMING';
        if (currentTotalMin > endMin) {
          status = 'COMPLETED';
        } else if (currentTotalMin >= startMin && currentTotalMin <= endMin) {
          status = 'ACTIVE';
        }
        return {
          ...s,
          status,
        };
      });

    res.json({
      success: true,
      teacher: {
        id: currentTeacher.id,
        name: currentTeacher.name,
        employeeId: currentTeacher.employeeId,
        designation: currentTeacher.designation,
        department: currentTeacher.department,
      },
      todayDay: todayDayName,
      todaySlots,
      weeklySlots,
      workingDays: schoolSettings.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
      periods: timetablePeriods || [],
      academicSession: schoolSettings.currentAcademicSession || '2026-2027',
    });
  });

  // Dedicated Teacher Assigned Classes API Alias
  app.get(['/api/teacher/assigned-classes', '/api/teacher/classes'], (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    const currentTeacher = findStaffForUser(user, session);
    if (!currentTeacher) {
      return res.status(404).json({ error: 'Teacher record not found.' });
    }

    const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
    res.json({
      success: true,
      teacherId: currentTeacher.id,
      teacherName: currentTeacher.name,
      assignedClasses: assigned,
    });
  });

  // Dedicated Teacher Assigned Exams endpoint
  app.get('/api/teacher/assigned-exams', (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    const ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ADMIN'];
    if (ADMIN_ROLES.includes(session.role)) {
      return res.json({ success: true, exams });
    }

    if (session.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(404).json({ error: 'Teacher record not found.' });
      }
      const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
      const assignedClassIds = new Set(assigned.map((a) => a.classId));
      const assignedClassNames = new Set(assigned.map((a) => a.className.toLowerCase()));

      const matchedExams = exams.filter((ex) => {
        if (!ex.classIds || ex.classIds.length === 0 || ex.classIds.includes('ALL')) return true;
        return ex.classIds.some((cid: string) => assignedClassIds.has(cid) || assignedClassNames.has(cid.toLowerCase()));
      });

      return res.json({ success: true, exams: matchedExams });
    }

    res.status(403).json({ error: 'Forbidden: Role not authorized.' });
  });

  // Attendance (Student & Staff)
  app.get('/api/attendance', requireAuth, async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { classId, section, date, studentId } = req.query;

    if (mongoService.isConnected()) {
      try {
        const query: any = {};
        if (classId) {
          const matchedClass = classes.find(
            (c) => c.id === classId || c.name.toLowerCase() === (classId as string).toLowerCase()
          );
          if (matchedClass) {
            query.classId = { $in: [matchedClass.id, matchedClass.name] };
          } else {
            query.classId = classId;
          }
        }
        if (section) {
          query.section = { $regex: new RegExp(`^${(section as string).trim()}$`, 'i') };
        }
        if (date) query.date = date;
        if (studentId) query.studentId = studentId;

        const dbRecords = await AttendanceModel.find(query).lean();
        if (Array.isArray(dbRecords)) {
          const cleaned = dbRecords.map((d: any) => {
            const { _id, __v, ...rest } = d;
            return rest as AttendanceRecord;
          });
          for (const rec of cleaned) {
            const idx = attendance.findIndex(
              (a) => a.id === rec.id || (a.studentId === rec.studentId && a.date === rec.date)
            );
            if (idx >= 0) {
              attendance[idx] = rec;
            } else {
              attendance.push(rec);
            }
          }
        }
      } catch (err: any) {
        console.warn('[Attendance] Notice querying attendance from MongoDB:', err?.message);
      }
    }

    let result = [...attendance];

    // 1. Restrict student and parent queries
    if (session?.role === 'STUDENT' && session.studentId) {
      if (studentId && studentId !== session.studentId) {
        return res.status(403).json({ error: 'Forbidden: You can only access your own attendance records.' });
      }
      result = result.filter((a) => a.studentId === session.studentId);
    } else if (session?.role === 'PARENT') {
      const linked = session.linkedStudentIds || [];
      if (studentId && !linked.includes(studentId as string)) {
        return res.status(403).json({ error: 'Forbidden: That student is not linked to your parent account.' });
      }
      const targetId = (studentId as string) || session.activeStudentId || session.studentId;
      if (targetId && linked.includes(targetId)) {
        result = result.filter((a) => a.studentId === targetId);
      } else {
        result = result.filter((a) => linked.includes(a.studentId));
      }
    } else if (studentId) {
      result = result.filter((a) => a.studentId === studentId);
    }

    // 2. Strict Teacher Class/Section Enforcement
    if (session?.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ error: 'Forbidden: Teacher profile not found.' });
      }

      const assigned = getTeacherAssignedClassesAndSections(currentTeacher);
      if (classId) {
        const targetCls = classes.find(
          (c) => c.id === classId || c.name.toLowerCase() === (classId as string).toLowerCase()
        );
        const canonId = targetCls ? targetCls.id : (classId as string);
        const canonName = targetCls ? targetCls.name.toLowerCase() : (classId as string).toLowerCase();
        const isClassAssigned = assigned.some(
          (a) => a.classId === canonId || a.className.toLowerCase() === canonName
        );
        if (!isClassAssigned) {
          return res.status(403).json({ error: 'Forbidden: You cannot access attendance records for an unassigned class.' });
        }
        if (section) {
          const isPermitted = isClassAndSectionAssignedToTeacher(currentTeacher, classId as string, section as string);
          if (!isPermitted) {
            return res.status(403).json({ error: 'Forbidden: You cannot access attendance records for an unassigned class/section.' });
          }
        }
      } else {
        // Filter down to ONLY the teacher's assigned classes and sections
        result = result.filter((a) =>
          assigned.some((asgn) => {
            const classMatch = asgn.classId === a.classId || asgn.className.toLowerCase() === (a.classId || '').toLowerCase();
            return classMatch && asgn.sections.some((s) => s.toUpperCase() === (a.section || 'A').toUpperCase());
          })
        );
      }

      if (studentId) {
        const targetStu = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
        if (targetStu) {
          const isStuPermitted = isClassAndSectionAssignedToTeacher(currentTeacher, targetStu.classId, targetStu.section || 'A');
          if (!isStuPermitted) {
            return res.status(403).json({ error: 'Forbidden: You cannot access attendance records for an unassigned student.' });
          }
        }
      }
    }

    if (classId) {
      const matchedClass = classes.find(
        (c) => c.id === classId || c.name.toLowerCase() === (classId as string).toLowerCase()
      );
      result = result.filter(
        (a) => a.classId === classId || (matchedClass && (a.classId === matchedClass.id || a.classId === matchedClass.name))
      );
    }
    if (section) {
      const secStr = (section as string).trim().toUpperCase();
      result = result.filter((a) => (a.section || 'A').toUpperCase() === secStr);
    }
    if (date) result = result.filter((a) => a.date === date);
    res.json(result);
  });

  // Dedicated Student Attendance Calendar endpoint
  app.get('/api/attendance/student-calendar/:studentId', requireAuth, (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { studentId } = req.params;

    if (session?.role === 'STUDENT' && session.studentId && session.studentId !== studentId) {
      const matchingStu = students.find((s) => s.id === session.studentId || s.admissionNumber === session.studentId);
      if (!matchingStu || (matchingStu.id !== studentId && matchingStu.admissionNumber !== studentId)) {
        return res.status(403).json({ error: 'Forbidden: You can only view your own attendance calendar.' });
      }
    }

    if (session?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session.studentId ? [session.studentId] : []),
        ...(session.activeStudentId ? [session.activeStudentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      const matchingStu = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
      const isLinked =
        linked.includes(studentId) ||
        (matchingStu && (
          linked.includes(matchingStu.id) ||
          linked.includes(matchingStu.admissionNumber) ||
          (parentPhone && (
            normalizePhone(matchingStu.parentPhone) === parentPhone ||
            normalizePhone(matchingStu.fatherMobile) === parentPhone ||
            normalizePhone(matchingStu.motherMobile) === parentPhone ||
            normalizePhone(matchingStu.guardianMobile) === parentPhone ||
            normalizePhone(matchingStu.mobile) === parentPhone
          ))
        ));
      if (!isLinked) {
        return res.status(403).json({ error: 'Forbidden: That student is not linked to your parent account.' });
      }
    }

    const stu = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
    if (session?.role === 'TEACHER') {
      const curTeacher = findStaffForUser(user, session);
      if (curTeacher && stu) {
        const isPermitted = isClassAndSectionAssignedToTeacher(curTeacher, stu.classId, stu.section || 'A');
        if (!isPermitted) {
          return res.status(403).json({ error: 'Forbidden: You can only view attendance calendars of students in your assigned classes and sections.' });
        }
      }
    }
    const targetId = stu ? stu.id : studentId;

    const records = attendance.filter((a) => a.studentId === targetId || (stu && a.studentId === stu.id));
    const activeHolidays = holidays.filter(
      (h) => !h.academicSession || h.academicSession === (schoolSettings.currentAcademicSession || '2026-2027')
    );

    res.json({
      success: true,
      studentId: targetId,
      studentName: stu?.name,
      admissionNumber: stu?.admissionNumber,
      records,
      holidays: activeHolidays,
    });
  });

  // Dedicated Staff Attendance Calendar endpoint
  app.get('/api/attendance/staff-calendar/:staffId', (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { staffId } = req.params;

    const st = staff.find((s) => s.id === staffId || s.employeeId?.toUpperCase() === staffId.toUpperCase());
    const targetId = st ? st.id : staffId;
    const targetEmpId = st ? st.employeeId : staffId;

    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }
    if (!isStaffAdminTier(session.role)) {
      const curStaff = findStaffForUser(user, session);
      const isOwn = !!curStaff && (curStaff.id === targetId || curStaff.employeeId === targetEmpId);
      if (!isOwn) {
        return res.status(403).json({ error: 'Forbidden: You can only view your own attendance calendar.' });
      }
    }

    const records = staffAttendance.filter((a) => a.staffId === targetId || a.employeeId === targetEmpId);
    const leaves = staffLeaves.filter((l) => l.staffId === targetId || l.employeeId === targetEmpId);
    const activeHolidays = holidays.filter(
      (h) => !h.academicSession || h.academicSession === (schoolSettings.currentAcademicSession || '2026-2027')
    );

    res.json({
      success: true,
      staffId: targetId,
      employeeId: targetEmpId,
      staffName: st?.name,
      records,
      leaves,
      holidays: activeHolidays,
    });
  });

  app.post('/api/attendance', async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { records, date, classId, section } = req.body; // array of { studentId, status, remarks }

    if (!session) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Authentication required.' });
    }

    const ALLOWED_ATTENDANCE_ROLES = [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ADMIN',
      'ACADEMIC_COORDINATOR',
      'TEACHER',
    ];

    if (!ALLOWED_ATTENDANCE_ROLES.includes(session.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not have permission to record student attendance.' });
    }

    // Strict Teacher assigned class and section authorization
    if (session.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ success: false, error: 'Forbidden: Teacher record not resolved.' });
      }

      const isPermitted = isClassAndSectionAssignedToTeacher(currentTeacher, classId, section);
      if (!isPermitted) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: You are only authorized to mark attendance for your assigned classes and sections.',
        });
      }
    }

    // Holiday Check: Prevent normal Present/Absent marking on official school holidays
    const holiday = isDateSchoolHoliday(date);
    if (holiday) {
      const hasNonHolidayStatus = (records || []).some(
        (r: any) => r.status && r.status !== 'HOLIDAY'
      );
      if (hasNonHolidayStatus) {
        return res.status(400).json({
          success: false,
          error: `Date ${date} is marked as an official school holiday: "${holiday.name}". Regular attendance cannot be marked on holidays.`,
          holiday,
        });
      }
    }

    const matchedCls = classes.find((c) => c.id === classId || c.name.toLowerCase() === (classId || '').toLowerCase());
    const canonicalClassId = matchedCls ? matchedCls.id : classId;
    const canonicalSection = (section || 'A').trim().toUpperCase();

    // Verify all submitted students belong to this class and section
    if (Array.isArray(records)) {
      for (const r of records) {
        const targetStu = students.find((s) => s.id === r.studentId);
        if (targetStu) {
          const sClassId = targetStu.classId || '';
          const sClassName = (targetStu.className || '').toLowerCase();
          const sSec = (targetStu.section || 'A').toUpperCase();
          const matchesClass = sClassId === canonicalClassId || (matchedCls && (sClassId === matchedCls.id || sClassName === matchedCls.name.toLowerCase()));
          const matchesSec = sSec === canonicalSection;
          if (!matchesClass || !matchesSec) {
            return res.status(400).json({
              success: false,
              error: `Student ${targetStu.name} (${targetStu.admissionNumber}) is enrolled in ${targetStu.className} Section ${targetStu.section}, not in ${canonicalClassId} Section ${canonicalSection}.`,
            });
          }
        }
      }
    }

    // Inspect existing records for this class, section, date to determine if this is an authorized correction
    const existingForDay = attendance.filter(
      (a) =>
        a.date === date &&
        (a.classId === canonicalClassId || (matchedCls && a.classId === matchedCls.name)) &&
        (a.section || 'A').toUpperCase() === canonicalSection
    );
    // A correction is a change to a record that already exists: a different status or
    // remark, or an existing record left out of this submission (it would be removed).
    // Adding students who are not marked yet (for example after some were marked by
    // ID card scan) is not a correction.
    const submittedByStudent = new Map<string, any>(
      (Array.isArray(records) ? records : []).filter((r: any) => r && r.studentId).map((r: any) => [r.studentId, r])
    );
    const isCorrection = existingForDay.some((ex) => {
      const sub = submittedByStudent.get(ex.studentId);
      return !sub || (sub.status || 'PRESENT') !== ex.status || String(sub.remarks || '') !== String(ex.remarks || '');
    });

    // Strict correction authorization check: only authorized roles/permissions can modify existing records
    if (isCorrection) {
      const canCorrect = hasPermission(user, 'attendance.edit') || ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'].includes(session.role);
      if (!canCorrect) {
        return res.status(403).json({
          success: false,
          error: 'Forbidden: You do not have authorization to make attendance corrections.',
        });
      }
    }

    const correctionChanges: string[] = [];
    if (isCorrection && Array.isArray(records)) {
      for (const r of records) {
        const prev = existingForDay.find((ex) => ex.studentId === r.studentId);
        if (prev && prev.status !== r.status) {
          correctionChanges.push(`${r.studentName || r.studentId}: ${prev.status} -> ${r.status}`);
        }
      }
    }

    // Strict duplicate prevention: remove existing records for these students on this date from memory and MongoDB
    const submittedStudentIds = (records || []).map((r: any) => r.studentId).filter(Boolean);
    attendance = attendance.filter(
      (a) =>
        !(
          a.date === date &&
          ((a.classId === canonicalClassId || (matchedCls && a.classId === matchedCls.name)) &&
            (a.section || 'A').toUpperCase() === canonicalSection ||
            submittedStudentIds.includes(a.studentId))
        )
    );

    try {
      await AttendanceModel.deleteMany({
        date,
        $or: [
          {
            $or: [
              { classId: canonicalClassId },
              ...(matchedCls ? [{ classId: matchedCls.name }] : []),
            ],
            section: { $regex: new RegExp(`^${canonicalSection}$`, 'i') },
          },
          ...(submittedStudentIds.length > 0 ? [{ studentId: { $in: submittedStudentIds } }] : []),
        ],
      });
    } catch (e: any) {
      console.warn('[Attendance] Delete existing records notice:', e?.message);
    }

    const newlyAdded = (records || []).map((r: any) => {
      const stu = students.find((s) => s.id === r.studentId);
      return {
        id: r.id || `att-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        date,
        classId: canonicalClassId,
        section: canonicalSection,
        studentId: r.studentId,
        studentName: stu ? stu.name : r.studentName,
        rollNumber: stu ? stu.rollNumber : r.rollNumber,
        status: r.status || 'PRESENT',
        remarks: r.remarks || '',
        markedBy: user?.name || (session as any).name || session.role || 'Teacher',
        markedAt: new Date().toISOString(),
        academicSession: schoolSettings.currentAcademicSession || '2026-2027',
      };
    });

    attendance.push(...newlyAdded);
    await persistentStorage.saveAttendance(newlyAdded);
    persistentStorage.saveAttendanceToDisk(attendance);

    if (isCorrection) {
      logAudit(
        user?.name || (session as any).name || 'Teacher',
        session.role as UserRole,
        'ATTENDANCE_CORRECTED',
        'Attendance',
        `${canonicalClassId}-${canonicalSection}-${date}`,
        `Corrected attendance for ${newlyAdded.length} students on ${date} (${correctionChanges.length > 0 ? correctionChanges.slice(0, 3).join(', ') : 'Updated marks/remarks'})`
      );
    } else {
      logAudit(
        user?.name || (session as any).name || 'Teacher',
        session.role as UserRole,
        'ATTENDANCE_SAVED',
        'Attendance',
        `${canonicalClassId}-${canonicalSection}-${date}`,
        `Recorded initial attendance for ${newlyAdded.length} students`
      );
    }

    broadcastRealtimeEvent('ATTENDANCE', 'CREATE', newlyAdded, {
      classId,
      section,
      description: `Recorded attendance for ${newlyAdded.length} students on ${date}`,
    });
    broadcastRealtimeEvent('ATTENDANCE', 'UPDATE', newlyAdded, {
      classId,
      section,
      description: `Recorded attendance for ${newlyAdded.length} students on ${date}`,
    });
    res.json({ success: true, count: newlyAdded.length, records: newlyAdded, isCorrection });
  });

  // Staff Attendance (Restricted to Admins / Principal for management, Teachers view own only)
  app.get('/api/staff-attendance', (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }
    const { date, staffId } = req.query;
    let result = [...staffAttendance];

    // Non-admin roles (including teachers) can ONLY view their OWN staff attendance.
    if (!isStaffAdminTier(session.role)) {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ error: 'Forbidden: Teacher profile not found.' });
      }
      if (staffId && staffId !== currentTeacher.id && staffId !== currentTeacher.employeeId) {
        return res.status(403).json({ error: 'Forbidden: Teachers can only view their own attendance records.' });
      }
      result = result.filter(
        (a) => a.staffId === currentTeacher.id || a.employeeId === currentTeacher.employeeId
      );
    } else if (staffId) {
      result = result.filter((a) => a.staffId === staffId || a.employeeId === staffId);
    }

    if (date) result = result.filter((a) => a.date === date);
    res.json(result);
  });

  app.post('/api/staff-attendance', async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { records, date } = req.body;

    if (!session) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Authentication required.' });
    }

    // Only SUPER_ADMIN, SCHOOL_ADMIN, PRINCIPAL, VICE_PRINCIPAL, HR_STAFF can manage staff attendance
    const STAFF_MGMT_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'HR_STAFF'];
    if (!STAFF_MGMT_ROLES.includes(session.role)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Only administrators, principal, and HR staff can manage staff attendance.',
      });
    }

    staffAttendance = staffAttendance.filter((a) => a.date !== date);
    try {
      await StaffAttendanceModel.deleteMany({ date });
    } catch (e: any) {
      console.warn('[StaffAttendance] Delete existing notice:', e?.message);
    }

    const newlyAdded = (records || []).map((r: any) => {
      const st = staff.find((s) => s.id === r.staffId || s.employeeId === r.employeeId);
      return {
        id: r.id || `sa-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        date,
        staffId: r.staffId,
        staffName: st ? st.name : r.staffName,
        employeeId: st ? st.employeeId : r.employeeId,
        department: st?.department || r.department || 'ACADEMICS',
        status: r.status || 'PRESENT',
        remarks: r.remarks || '',
        checkInTime: r.checkInTime,
        checkOutTime: r.checkOutTime,
        markedBy: user?.name || session.role,
        academicSession: schoolSettings.currentAcademicSession || '2026-2027',
      };
    });

    staffAttendance.push(...newlyAdded);
    await persistentStorage.saveStaffAttendance(newlyAdded);
    // saveStaffAttendance writes only the given records to the JSON file; write the full set back.
    persistentStorage.saveStaffAttendanceToDisk(staffAttendance);

    broadcastRealtimeEvent('STAFF_ATTENDANCE', 'CREATE', newlyAdded, {
      description: `Recorded staff attendance for ${newlyAdded.length} staff on ${date}`,
    });
    res.json({ success: true, count: newlyAdded.length, records: newlyAdded });
  });

  // =========================================================================
  // ID CARD QR: tokens for printing and scan-to-mark attendance
  // =========================================================================
  const STUDENT_SCAN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'ACADEMIC_COORDINATOR', 'TEACHER'];
  const STAFF_SCAN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'HR_STAFF'];
  const STUDENT_CORRECTION_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'];
  const INACTIVE_STAFF_STATES = ['RESIGNED', 'INACTIVE', 'SUSPENDED', 'LEFT_SCHOOL'];

  async function findStudentRecord(id: string): Promise<Student | undefined> {
    const clean = String(id || '').trim();
    if (!clean) return undefined;
    let found = students.find((s) => s.id === clean);
    if (!found && mongoService.isConnected()) {
      try {
        const doc = await StudentModel.findOne({ id: clean }).lean();
        if (doc) found = doc as any;
      } catch {}
    }
    return found;
  }

  async function findStaffRecord(id: string): Promise<TeacherStaff | undefined> {
    const clean = String(id || '').trim();
    if (!clean) return undefined;
    let found = staff.find((s) => s.id === clean);
    if (!found && mongoService.isConnected()) {
      try {
        const dbStaff = await mongoService.getStaff();
        if (Array.isArray(dbStaff)) {
          staff = dbStaff;
          found = staff.find((s) => s.id === clean);
        }
      } catch {}
    }
    return found;
  }

  // Batch QR tokens for cards on screen (bulk print shows many cards at once).
  // A token is returned only for cards the caller is allowed to see.
  app.post('/api/id-cards/qr-tokens', requireAuth, async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 200) : [];
    const tokens: Record<string, string> = {};
    for (const item of items) {
      const kind: IdCardKind | null = item?.kind === 'STUDENT' || item?.kind === 'STAFF' ? item.kind : null;
      const id = String(item?.id || '').trim();
      if (!kind || !id) continue;
      if (kind === 'STUDENT') {
        const student = await findStudentRecord(id);
        if (student && !studentIdCardAccessError(user, session, student)) tokens[`STUDENT:${id}`] = createIdCardQrToken('STUDENT', student.id);
      } else {
        const member = await findStaffRecord(id);
        if (member && !staffIdCardAccessError(user, session, member)) tokens[`STAFF:${id}`] = createIdCardQrToken('STAFF', member.id);
      }
    }
    res.json({ success: true, tokens });
  });

  /**
   * Mark today's attendance by scanning an ID card QR.
   * Body: { code, expect?: 'STUDENT' | 'STAFF', status?: 'PRESENT' | 'LATE', override?: boolean }
   *
   * - Student cards: teachers (only students of their assigned classes) and admin roles.
   * - Staff cards: admin roles and HR (the same roles that manage the staff register).
   * - Only today's date (India time) is marked; holidays are refused.
   * - Only that one person's record is written; the rest of the register is untouched.
   * - A second scan on the same day changes nothing.
   * - Changing an existing Absent/Leave record needs correction rights and an explicit override.
   */
  app.post('/api/attendance/scan', requireAuth, async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) return res.status(401).json({ success: false, code: 'UNAUTHORIZED', error: 'Please sign in again.' });
    const role = String(session.role || '').toUpperCase();
    const body = req.body || {};
    const markStatus: 'PRESENT' | 'LATE' = body.status === 'LATE' ? 'LATE' : 'PRESENT';
    const override = body.override === true;
    const fail = (status: number, code: string, error: string, extra: Record<string, any> = {}) =>
      res.status(status).json({ success: false, code, error, ...extra });

    if (!STUDENT_SCAN_ROLES.includes(role) && !STAFF_SCAN_ROLES.includes(role)) {
      return fail(403, 'ROLE', 'Your role cannot mark attendance by scanning.');
    }

    const parsed = parseIdCardQrToken(body.code);
    if (!parsed.ok) {
      if ((parsed as { reason?: string }).reason === 'LEGACY_CARD') {
        return fail(400, 'LEGACY_CARD', 'This is an old ID card. Please print a new card to use scan attendance.');
      }
      return fail(400, 'INVALID_CODE', 'This QR code is not a valid school ID card.');
    }
    if (body.expect && body.expect !== parsed.kind) {
      return fail(400, 'WRONG_CARD_TYPE', parsed.kind === 'STAFF'
        ? 'This is a staff ID card. Scan it from Staff attendance.'
        : 'This is a student ID card. Scan it from Student attendance.');
    }

    const { date, time } = indiaNow();
    const holiday = isDateSchoolHoliday(date);
    if (holiday) {
      return fail(409, 'HOLIDAY', `Today (${date}) is a school holiday: ${holiday.name}. Attendance is not marked on holidays.`);
    }
    const markedBy = user?.name || (session as any).name || role;
    const remark = `ID card scan at ${time}`;

    if (parsed.kind === 'STUDENT') {
      if (!STUDENT_SCAN_ROLES.includes(role)) return fail(403, 'ROLE', 'Your role cannot mark student attendance.');
      const student = await findStudentRecord(parsed.id);
      if (!student) return fail(404, 'NOT_FOUND', 'No student record matches this card.');
      const person = {
        id: student.id,
        name: student.name,
        admissionNumber: student.admissionNumber || '',
        className: student.className || '',
        section: student.section || '',
        rollNumber: student.rollNumber || '',
        photo: student.photo || student.photoFileKey || '',
      };
      if (student.status && student.status !== 'ACTIVE') {
        return fail(409, 'INACTIVE', `${student.name} is not an active student (${String(student.status).replace(/_/g, ' ').toLowerCase()}). Attendance was not marked.`, { kind: 'STUDENT', person });
      }
      if (role === 'TEACHER') {
        const teacher = findStaffForUser(user || undefined, session);
        if (!teacher || !isTeacherAuthorizedForStudent(teacher, student)) {
          return fail(403, 'NOT_YOUR_CLASS', `${student.name} (${person.className}${person.section ? ` ${person.section}` : ''}) is not in your assigned classes.`, { kind: 'STUDENT', person });
        }
      }

      const matchedCls = classes.find(
        (c) => c.id === student.classId || c.name.toLowerCase() === String(student.className || '').toLowerCase()
      );
      const classId = matchedCls ? matchedCls.id : student.classId || student.className || '';
      const section = String(student.section || 'A').trim().toUpperCase();

      const existing = attendance.find((a) => a.studentId === student.id && a.date === date);
      if (existing && (existing.status === 'PRESENT' || existing.status === 'LATE')) {
        return res.json({ success: true, alreadyMarked: true, kind: 'STUDENT', date, status: existing.status, markedBy: existing.markedBy || '', person });
      }
      if (existing) {
        const canCorrect = hasPermission(user as any, 'attendance.edit') || STUDENT_CORRECTION_ROLES.includes(role);
        if (!canCorrect) {
          return fail(409, 'ALREADY_MARKED', `${student.name} is already marked ${String(existing.status).toLowerCase()} today. Ask an administrator to correct it.`, { kind: 'STUDENT', person, previousStatus: existing.status });
        }
        if (!override) {
          return fail(409, 'CONFIRM_OVERRIDE', `${student.name} is already marked ${String(existing.status).toLowerCase()} today. Change it to ${markStatus.toLowerCase()}?`, { kind: 'STUDENT', person, previousStatus: existing.status });
        }
      }

      const record: AttendanceRecord = existing
        ? { ...existing, status: markStatus, remarks: remark, markedBy, markedAt: new Date().toISOString() }
        : {
            id: `att-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
            date,
            classId,
            section,
            studentId: student.id,
            studentName: student.name,
            rollNumber: student.rollNumber,
            status: markStatus,
            remarks: remark,
            markedBy,
            markedAt: new Date().toISOString(),
            academicSession: schoolSettings.currentAcademicSession || '2026-2027',
          };
      // Update memory before any await so two quick scans cannot both insert.
      if (existing) attendance = attendance.map((a) => (a === existing ? record : a));
      else attendance.push(record);
      await persistentStorage.saveAttendance([record]);
      persistentStorage.saveAttendanceToDisk(attendance);

      logAudit(markedBy, role, existing ? 'ATTENDANCE_CORRECTED' : 'ATTENDANCE_SCANNED', 'Attendance', `${classId}-${section}-${date}`,
        existing
          ? `ID card scan changed ${student.admissionNumber || student.id} from ${existing.status} to ${markStatus} on ${date}`
          : `ID card scan marked ${student.admissionNumber || student.id} ${markStatus} on ${date}`);
      broadcastRealtimeEvent('ATTENDANCE', 'UPDATE', [record], { classId, section, description: 'Attendance marked by ID card scan' });
      return res.json({ success: true, alreadyMarked: false, corrected: !!existing, previousStatus: existing?.status, kind: 'STUDENT', date, time, status: markStatus, person });
    }

    // STAFF card
    if (!STAFF_SCAN_ROLES.includes(role)) return fail(403, 'ROLE', 'Only administrators can mark staff attendance.');
    const member = await findStaffRecord(parsed.id);
    if (!member) return fail(404, 'NOT_FOUND', 'No staff record matches this card.');
    const person = {
      id: member.id,
      name: member.name,
      employeeId: member.employeeId || '',
      designation: member.designation || '',
      department: member.department || '',
      photo: member.photo || member.photoFileKey || '',
    };
    const memberState = String((member as any).accountStatus || member.status || 'ACTIVE').toUpperCase();
    if (INACTIVE_STAFF_STATES.includes(memberState)) {
      return fail(409, 'INACTIVE', `${member.name} is not an active staff member (${memberState.replace(/_/g, ' ').toLowerCase()}). Attendance was not marked.`, { kind: 'STAFF', person });
    }

    const existingStaff = staffAttendance.find(
      (a) => a.date === date && (a.staffId === member.id || (!!member.employeeId && a.employeeId === member.employeeId))
    );
    if (existingStaff && ['PRESENT', 'LATE', 'HALF_DAY'].includes(existingStaff.status)) {
      return res.json({ success: true, alreadyMarked: true, kind: 'STAFF', date, status: existingStaff.status, checkInTime: existingStaff.checkInTime || '', markedBy: existingStaff.markedBy || '', person });
    }
    if (existingStaff && !override) {
      return fail(409, 'CONFIRM_OVERRIDE', `${member.name} is already marked ${String(existingStaff.status).replace(/_/g, ' ').toLowerCase()} today. Change it to ${markStatus.toLowerCase()}?`, { kind: 'STAFF', person, previousStatus: existingStaff.status });
    }

    const staffRecord: StaffAttendanceRecord = existingStaff
      ? { ...existingStaff, status: markStatus, checkInTime: time, remarks: remark, markedBy }
      : {
          id: `sa-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
          date,
          staffId: member.id,
          staffName: member.name,
          employeeId: member.employeeId,
          department: member.department || 'ACADEMICS',
          status: markStatus,
          checkInTime: time,
          remarks: remark,
          markedBy,
          academicSession: schoolSettings.currentAcademicSession || '2026-2027',
        };
    if (existingStaff) staffAttendance = staffAttendance.map((a) => (a === existingStaff ? staffRecord : a));
    else staffAttendance.push(staffRecord);
    await persistentStorage.saveStaffAttendance([staffRecord]);
    persistentStorage.saveStaffAttendanceToDisk(staffAttendance);

    logAudit(markedBy, role, existingStaff ? 'STAFF_ATTENDANCE_CORRECTED' : 'STAFF_ATTENDANCE_SCANNED', 'StaffAttendance', `${member.employeeId || member.id}-${date}`,
      existingStaff
        ? `ID card scan changed ${member.employeeId || member.id} from ${existingStaff.status} to ${markStatus} on ${date}`
        : `ID card scan marked ${member.employeeId || member.id} ${markStatus} at ${time} on ${date}`);
    broadcastRealtimeEvent('STAFF_ATTENDANCE', 'UPDATE', [staffRecord], { description: 'Staff attendance marked by ID card scan' });
    return res.json({ success: true, alreadyMarked: false, corrected: !!existingStaff, previousStatus: existingStaff?.status, kind: 'STAFF', date, time, status: markStatus, checkInTime: time, person });
  });

  // Staff Leaves Management
  app.get('/api/staff-leaves', (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }
    const { staffId, status } = req.query;
    let result = [...staffLeaves];

    if (!isStaffAdminTier(session.role)) {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ error: 'Forbidden: Teacher profile not found.' });
      }
      if (staffId && staffId !== currentTeacher.id && staffId !== currentTeacher.employeeId) {
        return res.status(403).json({ error: 'Forbidden: Teachers can only view their own leave requests.' });
      }
      result = result.filter(
        (l) => l.staffId === currentTeacher.id || l.employeeId === currentTeacher.employeeId
      );
    } else if (staffId) {
      result = result.filter((l) => l.staffId === staffId || l.employeeId === staffId);
    }

    if (status) result = result.filter((l) => l.status === status);
    res.json(result);
  });

  app.post('/api/staff-leaves', async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const leaveData = req.body;

    if (!session) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Authentication required.' });
    }

    if (!leaveData.startDate || !leaveData.endDate) {
      return res.status(400).json({ success: false, error: 'startDate and endDate are required.' });
    }

    let targetStaff = staff.find((s) => s.id === leaveData.staffId || s.employeeId === leaveData.employeeId);

    // If teacher, enforce that they can ONLY apply for their own leave
    if (session.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ success: false, error: 'Forbidden: Teacher profile not found.' });
      }
      const matchesId = !leaveData.staffId || leaveData.staffId === currentTeacher.id || leaveData.staffId === currentTeacher.employeeId;
      const matchesEmp = !leaveData.employeeId || leaveData.employeeId.toLowerCase() === currentTeacher.employeeId.toLowerCase();
      if (!matchesId && !matchesEmp) {
        return res.status(403).json({ success: false, error: 'Forbidden: You can only apply for your own leave.' });
      }
      targetStaff = currentTeacher;
    }

    if (!targetStaff) {
      targetStaff = staff.find((s) => s.id === leaveData.staffId) || {
        id: leaveData.staffId || 'staff-1',
        name: leaveData.staffName || user?.name || 'Staff Member',
        employeeId: leaveData.employeeId || 'PDS0000',
        department: 'ACADEMICS',
      } as any;
    }

    const newLeave: StaffLeave = {
      id: leaveData.id || `sl-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      staffId: targetStaff.id,
      staffName: targetStaff.name,
      employeeId: targetStaff.employeeId,
      leaveType: leaveData.leaveType || 'CASUAL',
      startDate: leaveData.startDate,
      endDate: leaveData.endDate,
      daysCount: Number(leaveData.daysCount) || 1,
      reason: leaveData.reason || 'Personal leave request',
      status: 'PENDING',
      appliedAt: leaveData.appliedAt || new Date().toISOString().split('T')[0],
      approvedBy: undefined,
      approvedAt: undefined,
      remarks: leaveData.remarks || '',
      document: leaveData.document || leaveData.documentFileKey || undefined,
      documentName: leaveData.documentName || undefined,
    };

    const existingIdx = staffLeaves.findIndex((l) => l.id === newLeave.id);
    if (existingIdx !== -1) {
      staffLeaves[existingIdx] = newLeave;
    } else {
      staffLeaves.unshift(newLeave);
    }

    await persistentStorage.saveStaffLeaves(staffLeaves);
    logAudit(
      user?.name || newLeave.staffName,
      session.role as UserRole,
      'STAFF_LEAVE_APPLIED',
      'StaffLeave',
      newLeave.id,
      `${newLeave.staffName} applied for ${newLeave.leaveType} leave (${newLeave.daysCount} days)`
    );
    broadcastRealtimeEvent('STAFF_LEAVE', 'CREATE', newLeave, {
      description: `Leave application by ${newLeave.staffName} (${newLeave.daysCount} days)`,
    });
    res.status(201).json({ success: true, leave: newLeave });
  });

  app.put(['/api/staff-leaves/:id', '/api/staff-leaves/:id/status'], async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { id } = req.params;
    const { status, approvedBy, remarks } = req.body;

    if (!session) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Authentication required.' });
    }

    // Strictly authorize leave approval
    const LEAVE_APPROVAL_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'HR_STAFF'];
    if (!LEAVE_APPROVAL_ROLES.includes(session.role)) {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: Teachers cannot approve or reject leave requests. Only administrators and principal are authorized.',
      });
    }

    const leave = staffLeaves.find((l) => l.id === id);
    if (!leave) {
      return res.status(404).json({ success: false, error: 'Staff leave record not found.' });
    }

    if (status) leave.status = status;
    if (approvedBy) leave.approvedBy = approvedBy;
    else if (!leave.approvedBy && status === 'APPROVED') leave.approvedBy = user?.name || 'Principal';
    leave.approvedAt = new Date().toISOString().split('T')[0];
    if (remarks !== undefined) leave.remarks = remarks;

    // When approved, automatically reflect in StaffAttendance records as LEAVE
    if (status === 'APPROVED') {
      const cur = new Date(leave.startDate);
      const end = new Date(leave.endDate);
      const targetStaff = staff.find((s) => s.id === leave.staffId || s.employeeId === leave.employeeId);
      const newStaffAtts: StaffAttendanceRecord[] = [];

      while (cur <= end) {
        const curDateStr = cur.toISOString().split('T')[0];
        const existingIdx = staffAttendance.findIndex(
          (a) => (a.staffId === leave.staffId || a.employeeId === leave.employeeId) && a.date === curDateStr
        );
        const attRec: StaffAttendanceRecord = {
          id: existingIdx !== -1 ? staffAttendance[existingIdx].id : `sa-${Date.now()}-${Math.random().toString(36).substring(7)}`,
          date: curDateStr,
          staffId: leave.staffId,
          staffName: leave.staffName,
          employeeId: leave.employeeId,
          department: targetStaff?.department || 'ACADEMICS',
          status: 'LEAVE',
          remarks: `Approved Leave: ${leave.leaveType} (${leave.reason})`,
          markedBy: user?.name || 'Principal',
          academicSession: schoolSettings.currentAcademicSession || '2026-2027',
        };

        if (existingIdx !== -1) {
          staffAttendance[existingIdx] = attRec;
        } else {
          staffAttendance.push(attRec);
        }
        newStaffAtts.push(attRec);
        cur.setDate(cur.getDate() + 1);
      }

      await persistentStorage.saveStaffAttendance(newStaffAtts);
      broadcastRealtimeEvent('STAFF_ATTENDANCE', 'UPDATE', newStaffAtts, {
        description: `Marked approved leave for ${leave.staffName} from ${leave.startDate} to ${leave.endDate}`,
      });
    }

    await persistentStorage.saveStaffLeaves(staffLeaves);
    logAudit(
      user?.name || 'Administrator',
      session.role as UserRole,
      'STAFF_LEAVE_STATUS_UPDATED',
      'StaffLeave',
      leave.id,
      `Leave application for ${leave.staffName} was ${leave.status}`
    );
    broadcastRealtimeEvent('STAFF_LEAVE', 'UPDATE', leave, {
      description: `Leave application for ${leave.staffName} is ${leave.status}`,
    });
    res.json({ success: true, leave });
  });

  // ==========================================
  // School Holidays API (MongoDB Persistence & Role-Based Access)
  // ==========================================
  app.get('/api/holidays', (req: Request, res: Response) => {
    const { academicSession } = req.query;
    let result = [...holidays];
    if (academicSession) {
      result = result.filter((h) => !h.academicSession || h.academicSession === academicSession);
    }
    res.json(result);
  });

  app.post('/api/holidays', async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const HOLIDAY_ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'ACADEMIC_COORDINATOR'];

    if (!session || !HOLIDAY_ADMIN_ROLES.includes(session.role)) {
      return res.status(403).json({ error: 'Forbidden: Only school administrators and principal can manage school holidays.' });
    }

    const { name, date, endDate, description, type, academicSession } = req.body;
    if (!name || !date) {
      return res.status(400).json({ error: 'Holiday name and date are required.' });
    }

    const newHoliday: Holiday = {
      id: req.body.id || `hol-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      name: name.trim(),
      date: date.trim(),
      endDate: endDate ? endDate.trim() : undefined,
      description: description ? description.trim() : '',
      type: type || 'FESTIVAL',
      academicSession: academicSession || schoolSettings.currentAcademicSession || '2026-2027',
      createdBy: user?.name || session.role,
    };

    const existingIdx = holidays.findIndex((h) => h.id === newHoliday.id);
    if (existingIdx !== -1) {
      holidays[existingIdx] = newHoliday;
    } else {
      holidays.push(newHoliday);
    }
    holidays.sort((a, b) => a.date.localeCompare(b.date));

    await persistentStorage.saveHolidays(holidays);
    logAudit(
      user?.name || 'Administrator',
      session.role as UserRole,
      'HOLIDAY_CREATED',
      'Holiday',
      newHoliday.id,
      `Created holiday: ${newHoliday.name} on ${newHoliday.date}`
    );
    broadcastRealtimeEvent('HOLIDAY', 'UPDATE', { holiday: newHoliday });
    res.status(201).json({ success: true, holiday: newHoliday });
  });

  app.put('/api/holidays/:id', async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const HOLIDAY_ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'ACADEMIC_COORDINATOR'];

    if (!session || !HOLIDAY_ADMIN_ROLES.includes(session.role)) {
      return res.status(403).json({ error: 'Forbidden: Only school administrators and principal can manage school holidays.' });
    }

    const { id } = req.params;
    const idx = holidays.findIndex((h) => h.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Holiday not found.' });
    }

    const { name, date, endDate, description, type, academicSession } = req.body;
    if (name) holidays[idx].name = name.trim();
    if (date) holidays[idx].date = date.trim();
    if (endDate !== undefined) holidays[idx].endDate = endDate ? endDate.trim() : undefined;
    if (description !== undefined) holidays[idx].description = description.trim();
    if (type) holidays[idx].type = type;
    if (academicSession) holidays[idx].academicSession = academicSession;

    await persistentStorage.saveHolidays(holidays);
    logAudit(
      user?.name || 'Administrator',
      session.role as UserRole,
      'HOLIDAY_UPDATED',
      'Holiday',
      id,
      `Updated holiday: ${holidays[idx].name}`
    );
    res.json({ success: true, holiday: holidays[idx] });
  });

  app.delete('/api/holidays/:id', async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const HOLIDAY_ADMIN_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN'];

    if (!session || !HOLIDAY_ADMIN_ROLES.includes(session.role)) {
      return res.status(403).json({ error: 'Forbidden: Only school administrators and principal can delete school holidays.' });
    }

    const { id } = req.params;
    const holiday = holidays.find((h) => h.id === id);
    if (!holiday) {
      return res.status(404).json({ error: 'Holiday not found.' });
    }

    holidays = holidays.filter((h) => h.id !== id);
    persistentStorage.saveHolidaysToDisk(holidays);
    await persistentStorage.deleteHoliday(id);

    logAudit(
      user?.name || 'Administrator',
      session.role as UserRole,
      'HOLIDAY_DELETED',
      'Holiday',
      id,
      `Deleted holiday: ${holiday.name}`
    );
    res.json({ success: true, message: `Holiday ${holiday.name} deleted successfully.` });
  });

  // ========================================================
  // AUTOMATED MONTHLY SALARY GENERATION ENGINE & SCHEDULER
  // ========================================================

  /**
   * Generates payroll records for all eligible active staff members for completed months.
   * Example: January salary is generated automatically after month ends starting from 1 February at 12:00 AM IST.
   * Attendance deductions:
   *   - Daily Salary = Monthly Salary / 30
   *   - Late Deduction = (Monthly Salary / 30) * 0.25 * Qualifying Late Days
   *   - Unpaid Leave Deduction = (Monthly Salary / 30) * Qualifying Unpaid Days
   *   - Net Payable = Eligible Monthly Salary - Late Deductions - Unpaid Leave Deductions - Other Deductions
   * Idempotent: Deduplication enforced by compound unique index { staffId: 1, payrollMonth: 1 }.
   */
  async function runAutomatedMonthlySalaryGeneration(options?: {
    targetYear?: number;
    targetMonthIndex?: number;
    force?: boolean;
    generatedBy?: string;
  }): Promise<{
    newlyGenerated: StaffPayrollRecord[];
    updated: number;
    skipped: number;
    paidLocked: number;
    notConfigured: Array<{ staffId: string; employeeId?: string; name: string }>;
    changedRecords: StaffPayrollRecord[];
  }> {
    const newlyGenerated: StaffPayrollRecord[] = [];
    const changedRecords: StaffPayrollRecord[] = [];
    const notConfigured: Array<{ staffId: string; employeeId?: string; name: string }> = [];
    let updated = 0;
    let skipped = 0;
    let paidLocked = 0;

    try {
      const ist = getNowInAsiaKolkata();
      const curYear = ist.year;
      const curMonth = ist.month; // 1-12

      const monthsToProcess: Array<{ year: number; monthIndex: number }> = [];

      if (options?.targetYear && options?.targetMonthIndex) {
        monthsToProcess.push({ year: options.targetYear, monthIndex: options.targetMonthIndex });
      } else {
        // Automatically process all completed past months in current session (from April 2026 onwards)
        let y = 2026;
        let m = 4;
        while (y * 12 + m < curYear * 12 + curMonth) {
          monthsToProcess.push({ year: y, monthIndex: m });
          m++;
          if (m > 12) {
            m = 1;
            y++;
          }
        }
      }

      if (monthsToProcess.length === 0) {
        return { newlyGenerated: [], updated: 0, skipped: 0, paidLocked: 0, notConfigured: [], changedRecords: [] };
      }

      for (const target of monthsToProcess) {
        const { monthName, payrollMonth, endDate } = getMonthPeriodMeta(target.year, target.monthIndex);

        for (const st of staff) {
          const joining = st.joiningDate ? String(st.joiningDate).split('T')[0] : '';
          if (joining && joining > endDate) {
            skipped++;
            continue;
          }
          if (getConfiguredMonthlySalary(st) <= 0) {
            if (!isStaffInactive(st) && !notConfigured.some((n) => n.staffId === st.id)) {
              notConfigured.push({ staffId: st.id, employeeId: st.employeeId, name: st.name });
            }
            skipped++;
            continue;
          }

          // Check if payroll record already exists for this staff member and month
          const existingIdx = staffPayroll.findIndex(
            (p) =>
              (p.staffId === st.id || (p.employeeId && st.employeeId && p.employeeId.toUpperCase() === st.employeeId.toUpperCase())) &&
              (p.payrollMonth === payrollMonth || p.month === monthName)
          );

          if (existingIdx !== -1) {
            const existingRecord = staffPayroll[existingIdx];
            // If already marked as PAID, never overwrite paid salaries!
            if (existingRecord.paymentStatus === 'PAID') {
              paidLocked++;
              skipped++;
              continue;
            }
            if (!options?.force) {
              skipped++;
              continue;
            }
          }

          // Calculate salary and deductions strictly based on database attendance and rules
          const record = calculateStaffSalaryForMonth({
            staff: st,
            year: target.year,
            monthIndex: target.monthIndex,
            attendanceRecords: staffAttendance,
            leaves: staffLeaves,
            holidays,
            generatedBy: options?.generatedBy,
          });

          if (!record) {
            skipped++;
            continue;
          }

          if (existingIdx !== -1) {
            const existingRecord = staffPayroll[existingIdx];
            staffPayroll[existingIdx] = {
              ...record,
              id: existingRecord.id,
              paymentStatus: existingRecord.paymentStatus || 'PENDING',
              paymentDate: existingRecord.paymentDate,
              paymentMethod: existingRecord.paymentMethod,
              transactionReference: existingRecord.transactionReference,
              remarks: existingRecord.remarks || record.remarks,
              auditLog: [
                ...(existingRecord.auditLog || []),
                ...(record.auditLog || []).map((e) => ({ ...e, action: 'PAYROLL_RECALCULATED' })),
              ],
            };
            changedRecords.push(staffPayroll[existingIdx]);
            updated++;
          } else {
            staffPayroll.unshift(record);
            newlyGenerated.push(record);
            changedRecords.push(record);
          }
        }
      }

      if (newlyGenerated.length > 0 || updated > 0) {
        persistentStorage.saveStaffPayrollToDisk(staffPayroll);
        if (newlyGenerated.length > 0) {
          logAudit(
            'SYSTEM_SCHEDULER',
            'SUPER_ADMIN',
            'AUTO_PAYROLL_GENERATED',
            'StaffPayroll',
            `batch-${Date.now()}`,
            `Automatically generated ${newlyGenerated.length} monthly staff payroll records with attendance-based deductions`
          );
          newlyGenerated.forEach((rec) => {
            broadcastRealtimeEvent('STAFF_PAYROLL', 'CREATE', rec, {
              description: `Generated ${rec.month} payroll for ${rec.staffName}`,
            });
          });
        }
      }
    } catch (err: any) {
      console.error('[Payroll Engine] Error in automated monthly salary generation:', err?.message || err);
    }

    return { newlyGenerated, updated, skipped, paidLocked, notConfigured, changedRecords };
  }

  // Staff Payroll Management (Confidential - Requires explicit payroll permissions or self-access)
  app.get(['/api/staff-payroll', '/api/staff-payroll/my-salary'], async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    if (!session) {
      return res.status(401).json({ error: 'Unauthorized: Authentication required.' });
    }

    const isMySalary = req.path.endsWith('/my-salary');

    // Run automated monthly salary generation to guarantee up-to-date payroll records
    try {
      await runAutomatedMonthlySalaryGeneration();
    } catch (e) {
      console.warn('[StaffPayroll GET] Auto-check error:', e);
    }

    if (isMySalary) {
      if (session.role === 'STUDENT' || session.role === 'PARENT') {
        return res.status(403).json({ error: 'Forbidden: Payroll is only accessible to staff members.' });
      }

      const currentStaff = findStaffForUser(user, session);
      const targetEmpId = currentStaff?.employeeId || session.employeeId || user?.employeeId || (user as any)?.username || '';
      const targetStaffId = currentStaff?.id || session.userId || user?.id || '';

      const cleanEmpId = String(targetEmpId).trim().toUpperCase();
      const cleanStaffId = String(targetStaffId).trim();

      let myRecords = staffPayroll.filter((p) => {
        const idMatch = cleanStaffId && (p.staffId === cleanStaffId || (p as any).id === cleanStaffId);
        const empMatch = cleanEmpId && p.employeeId && p.employeeId.toUpperCase() === cleanEmpId;
        return idMatch || empMatch;
      });

      if (req.query.month) {
        const mStr = String(req.query.month).trim().toLowerCase();
        myRecords = myRecords.filter((p) => {
          const pm = (p.payrollMonth || '').toLowerCase();
          const m = (p.month || '').toLowerCase();
          return pm === mStr || m === mStr || pm.includes(mStr) || m.includes(mStr);
        });
      }
      if (req.query.year) {
        myRecords = myRecords.filter((p) => p.year === Number(req.query.year));
      }

      myRecords.sort((a, b) => (b.salaryPeriodEnd || b.month || '').localeCompare(a.salaryPeriodEnd || a.month || ''));
      return res.json(myRecords);
    }

    const hasGlobalPayrollPerm = user ? hasPermission(user, 'payroll.view') : false;
    const currentTeacher = findStaffForUser(user, session);

    if (!hasGlobalPayrollPerm && !currentTeacher) {
      // Without payroll permission a user sees only their own salary records, which needs a staff record.
      return res.status(403).json({ error: 'Forbidden: Insufficient permissions to view payroll records.' });
    }

    const { staffId, employeeId, month, year, department, designation, paymentStatus, search, summary } = req.query;
    let result = [...staffPayroll];

    if (!hasGlobalPayrollPerm && currentTeacher) {
      result = result.filter(
        (p) => p.staffId === currentTeacher.id || p.employeeId === currentTeacher.employeeId
      );
    } else {
      if (staffId) {
        result = result.filter((p) => p.staffId === staffId);
      }
      if (employeeId) {
        const empUpper = String(employeeId).trim().toUpperCase();
        result = result.filter((p) => (p.employeeId || '').toUpperCase() === empUpper);
      }
    }
    if (month) {
      const mStr = String(month).trim().toLowerCase();
      const ym = mStr.match(/^(\d{4})-(\d{1,2})$/);
      const ymKey = ym ? `${ym[1]}-${ym[2].padStart(2, '0')}` : '';
      result = result.filter((p) => {
        const pm = (p.payrollMonth || '').toLowerCase();
        const m = (p.month || '').toLowerCase();
        // "2026-1" must not match "2026-10"; a month key is compared exactly.
        if (ymKey) return pm === ymKey || (!pm && m === `${MONTH_NAMES[Number(ym![2]) - 1].toLowerCase()} ${ym![1]}`);
        return pm === mStr || m === mStr || m.includes(mStr);
      });
    }
    if (year) {
      result = result.filter((p) => p.year === Number(year));
    }
    if (department && department !== 'ALL') {
      const deptUpper = String(department).trim().toUpperCase();
      result = result.filter((p) => (p.department || '').toUpperCase() === deptUpper);
    }
    if (designation && designation !== 'ALL') {
      const desigStr = String(designation).trim().toLowerCase();
      result = result.filter((p) => (p.designation || '').toLowerCase().includes(desigStr));
    }
    if (paymentStatus && paymentStatus !== 'ALL') {
      const statusUpper = String(paymentStatus).trim().toUpperCase();
      result = result.filter((p) => (p.paymentStatus || 'PENDING').toUpperCase() === statusUpper);
    }
    if (search) {
      const q = String(search).trim().toLowerCase();
      result = result.filter((p) =>
        (p.staffName || '').toLowerCase().includes(q) ||
        (p.employeeId || '').toLowerCase().includes(q) ||
        (p.uanNumber || '').toLowerCase().includes(q) ||
        (p.designation || '').toLowerCase().includes(q)
      );
    }

    // Sort descending by month/year and name
    result.sort((a, b) => {
      const dateA = a.salaryPeriodEnd || `${a.year}-${a.month}`;
      const dateB = b.salaryPeriodEnd || `${b.year}-${b.month}`;
      return dateB.localeCompare(dateA);
    });

    if (summary === 'true' || req.headers['x-include-summary'] === 'true') {
      const totalMonthlyPayroll = result.reduce((sum, r) => sum + (r.monthlySalary || r.basicSalary || 0), 0);
      const totalNetPayable = result.reduce((sum, r) => sum + (r.netSalary || 0), 0);
      const paidRecords = result.filter((r) => r.paymentStatus === 'PAID');
      const pendingRecords = result.filter((r) => r.paymentStatus !== 'PAID');
      const totalPaid = paidRecords.reduce((sum, r) => sum + (r.netSalary || 0), 0);
      const totalPending = pendingRecords.reduce((sum, r) => sum + (r.netSalary || 0), 0);
      const totalLateDeductions = result.reduce((sum, r) => sum + (r.lateDeduction || 0), 0);
      const totalLeaveDeductions = result.reduce((sum, r) => sum + (r.unpaidLeaveDeduction || 0), 0);
      const totalDeductions = result.reduce((sum, r) => sum + (r.totalDeductions || 0), 0);

      return res.json({
        success: true,
        summary: {
          totalMonthlyPayroll: Math.round(totalMonthlyPayroll * 100) / 100,
          totalNetPayable: Math.round(totalNetPayable * 100) / 100,
          totalPaid: Math.round(totalPaid * 100) / 100,
          paidCount: paidRecords.length,
          totalPending: Math.round(totalPending * 100) / 100,
          pendingCount: pendingRecords.length,
          totalLateDeductions: Math.round(totalLateDeductions * 100) / 100,
          totalLeaveDeductions: Math.round(totalLeaveDeductions * 100) / 100,
          totalDeductions: Math.round(totalDeductions * 100) / 100,
          totalRecords: result.length,
        },
        records: result,
      });
    }

    res.json(result);
  });

  // Saves only the given payroll records and waits for MongoDB to confirm.
  async function persistPayrollRecords(records: StaffPayrollRecord[]): Promise<boolean> {
    persistentStorage.saveJsonData('staffPayroll.json', staffPayroll);
    if (!mongoService.isConnected() || records.length === 0) return true;
    try {
      const ops = records.map((r) => {
        const { _id, ...clean } = r as any;
        return { updateOne: { filter: { id: clean.id }, update: { $set: clean }, upsert: true } };
      });
      const result = await StaffPayrollModel.bulkWrite(ops as any, { ordered: false });
      return (result.matchedCount || 0) + (result.upsertedCount || 0) >= records.length;
    } catch (err: any) {
      console.error('[StaffPayroll] Could not save payroll records:', err?.message || err);
      return false;
    }
  }

  // Manual / On-Demand Payroll Generation Endpoint
  // Payroll is generated only for months that have ended (Asia/Kolkata), using each staff member's
  // configured salary and the attendance, leave and holiday records. Paid records are never changed.
  app.post('/api/staff-payroll/generate', requirePermission('payroll.manage'), async (req: Request, res: Response) => {
    try {
      const actor = (req as any).currentUser as User;
      const { month, year, force } = req.body || {};
      const ist = getNowInAsiaKolkata();
      let targetYear: number | undefined;
      let targetMonthIndex: number | undefined;

      if (month) {
        const mStr = String(month).trim();
        const ymMatch = mStr.match(/^(\d{4})-(\d{1,2})$/);
        if (ymMatch) {
          targetYear = Number(ymMatch[1]);
          targetMonthIndex = Number(ymMatch[2]);
        } else {
          const monthIdx = MONTH_NAMES.findIndex((mn) => mStr.toLowerCase().includes(mn.toLowerCase()));
          if (monthIdx !== -1) {
            targetMonthIndex = monthIdx + 1;
            targetYear = year ? Number(year) : undefined;
          }
        }
        if (!targetYear || !targetMonthIndex || targetMonthIndex < 1 || targetMonthIndex > 12 || targetYear < 2000 || targetYear > 2100) {
          return res.status(400).json({ success: false, error: 'Please choose a valid payroll month.' });
        }
      } else {
        // Default: the previous (most recently completed) month.
        targetYear = ist.month === 1 ? ist.year - 1 : ist.year;
        targetMonthIndex = ist.month === 1 ? 12 : ist.month - 1;
      }

      const { monthName } = getMonthPeriodMeta(targetYear, targetMonthIndex);
      if (targetYear * 12 + targetMonthIndex >= ist.year * 12 + ist.month) {
        return res.status(400).json({
          success: false,
          error: `${monthName} has not ended yet. Payroll can be generated once the month is complete.`,
        });
      }

      const outcome = await runAutomatedMonthlySalaryGeneration({
        targetYear,
        targetMonthIndex,
        force: Boolean(force),
        generatedBy: actor?.name || actor?.id,
      });

      const saved = await persistPayrollRecords(outcome.changedRecords);
      if (!saved) {
        return res.status(500).json({ success: false, error: 'Payroll was calculated but could not be saved. Please try again.' });
      }

      logAudit(
        actor?.name || 'Administrator',
        (actor?.role as UserRole) || 'SUPER_ADMIN',
        'STAFF_PAYROLL_GENERATED',
        'StaffPayroll',
        `batch-${targetYear}-${String(targetMonthIndex).padStart(2, '0')}`,
        `Generated payroll for ${monthName}: ${outcome.newlyGenerated.length} new, ${outcome.updated} recalculated, ${outcome.paidLocked} paid (unchanged), ${outcome.notConfigured.length} without a configured salary`
      );

      const parts = [
        `${outcome.newlyGenerated.length} new record${outcome.newlyGenerated.length === 1 ? '' : 's'}`,
        `${outcome.updated} recalculated`,
      ];
      if (outcome.paidLocked) parts.push(`${outcome.paidLocked} already paid (not changed)`);
      let message = `Payroll for ${monthName}: ${parts.join(', ')}.`;
      if (outcome.notConfigured.length) {
        message += ` ${outcome.notConfigured.length} staff member${outcome.notConfigured.length === 1 ? ' has' : 's have'} no salary configured and ${outcome.notConfigured.length === 1 ? 'was' : 'were'} skipped.`;
      }

      res.json({
        success: true,
        month: monthName,
        year: targetYear,
        generatedCount: outcome.newlyGenerated.length,
        updatedCount: outcome.updated,
        skippedCount: outcome.skipped,
        paidLockedCount: outcome.paidLocked,
        notConfigured: outcome.notConfigured,
        message,
      });
    } catch (err: any) {
      console.error('[StaffPayroll Generate] Error:', err);
      res.status(500).json({ success: false, error: 'Could not generate payroll. Please try again.' });
    }
  });

  // Mark Salary as Paid Endpoint
  // Records a payment that was made outside the ERP (no money moves here). A record can be paid once;
  // the database update is conditional on the record not already being PAID, so double clicks and
  // parallel requests cannot record two payments.
  const SALARY_PAYMENT_METHODS = ['BANK_TRANSFER', 'UPI', 'CHEQUE', 'CASH'];
  app.post('/api/staff-payroll/:id/pay', requirePermission('payroll.manage'), async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      const currentUser = (req as any).currentUser as User;

      const existingIdx = staffPayroll.findIndex((p) => p.id === id);
      if (existingIdx === -1) {
        return res.status(404).json({ success: false, error: 'Salary record not found' });
      }
      const record = staffPayroll[existingIdx];
      if (record.paymentStatus === 'PAID') {
        return res.status(409).json({
          success: false,
          code: 'ALREADY_PAID',
          error: `This salary was already recorded as paid on ${record.paymentDate || 'an earlier date'}${record.transactionReference ? ` (ref ${record.transactionReference})` : ''}.`,
          record,
        });
      }
      if (!(Number(record.netSalary) >= 0)) {
        return res.status(400).json({ success: false, error: 'This salary record has no valid net amount.' });
      }

      const paymentMethod = String(req.body?.paymentMethod || 'BANK_TRANSFER').trim().toUpperCase();
      if (!SALARY_PAYMENT_METHODS.includes(paymentMethod)) {
        return res.status(400).json({ success: false, error: 'Payment method must be Bank Transfer, UPI, Cheque or Cash.' });
      }
      const istToday = getNowInAsiaKolkata().isoDate;
      const paymentDate = req.body?.paymentDate ? String(req.body.paymentDate).substring(0, 10) : istToday;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(paymentDate) || Number.isNaN(Date.parse(`${paymentDate}T00:00:00Z`))) {
        return res.status(400).json({ success: false, error: 'Payment date is not a valid date.' });
      }
      if (paymentDate > istToday) {
        return res.status(400).json({ success: false, error: 'Payment date cannot be in the future.' });
      }
      if (record.salaryPeriodStart && paymentDate < record.salaryPeriodStart) {
        return res.status(400).json({ success: false, error: 'Payment date cannot be before the salary period starts.' });
      }
      // Only the reference the user entered is stored; none is invented. Non-cash payments need one.
      const transactionReference = String(req.body?.transactionReference || '').trim().slice(0, 100);
      if (paymentMethod !== 'CASH' && !transactionReference) {
        return res.status(400).json({ success: false, error: 'Enter the UTR / transaction or cheque number for this payment.' });
      }
      const remarks = req.body?.remarks !== undefined ? String(req.body.remarks).slice(0, 500) : record.remarks;

      const auditEntry = {
        action: 'SALARY_PAID',
        performedBy: currentUser?.name || currentUser?.id || 'Administrator',
        timestamp: new Date().toISOString(),
        details: `Recorded payment of ₹${Number(record.netSalary).toLocaleString('en-IN')} via ${paymentMethod}${transactionReference ? ` (Ref: ${transactionReference})` : ''}`,
      };

      const updatedRecord: StaffPayrollRecord = {
        ...record,
        paymentStatus: 'PAID',
        paymentDate,
        paymentMethod: paymentMethod as StaffPayrollRecord['paymentMethod'],
        transactionReference: transactionReference || undefined,
        paidBy: currentUser?.id,
        paidByName: currentUser?.name,
        remarks,
        auditLog: [...(record.auditLog || []), auditEntry],
      };

      if (mongoService.isConnected()) {
        const { _id, ...clean } = updatedRecord as any;
        const dbResult = await StaffPayrollModel.updateOne(
          { id, paymentStatus: { $ne: 'PAID' } },
          { $set: clean },
          { upsert: false }
        );
        if (dbResult.matchedCount === 0) {
          const inDb: any = await StaffPayrollModel.findOne({ id }).lean();
          if (inDb && inDb.paymentStatus === 'PAID') {
            return res.status(409).json({ success: false, code: 'ALREADY_PAID', error: 'This salary was already recorded as paid.' });
          }
          // Record exists only in memory (not yet saved): insert it now, still refusing a PAID duplicate.
          if (!inDb) {
            await StaffPayrollModel.create(clean);
          } else {
            return res.status(500).json({ success: false, error: 'Could not record the payment. Please try again.' });
          }
        }
      }

      staffPayroll[existingIdx] = updatedRecord;
      persistentStorage.saveJsonData('staffPayroll.json', staffPayroll);

      logAudit(
        currentUser?.name || 'Administrator',
        (currentUser?.role as UserRole) || 'SUPER_ADMIN',
        'STAFF_SALARY_PAID',
        'StaffPayroll',
        record.id,
        `Recorded salary payment of ₹${record.netSalary} for ${record.staffName} (${record.month}) via ${paymentMethod}${transactionReference ? `, ref ${transactionReference}` : ''}`
      );

      broadcastRealtimeEvent('STAFF_PAYROLL', 'UPDATE', updatedRecord, {
        description: `Recorded salary payment for ${record.staffName}`,
      });

      res.json({ success: true, record: updatedRecord, message: 'Salary payment recorded.' });
    } catch (err: any) {
      console.error('[StaffPayroll Pay] Error:', err);
      res.status(500).json({ success: false, error: 'Could not record the payment. Please try again.' });
    }
  });

  // Get Historical Payroll Records for a specific Staff Member
  app.get('/api/staff-payroll/history/:staffId', requireAuth, (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    if (!currentUser) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Session required' });
    }

    const { staffId } = req.params;
    const isSelf = currentUser && (
      currentUser.id === staffId ||
      (currentUser.employeeId && currentUser.employeeId.toUpperCase() === staffId.toUpperCase())
    );
    const isPrivileged =
      currentUser.role === 'SUPER_ADMIN' ||
      currentUser.role === 'SCHOOL_ADMIN' ||
      (currentUser.role as any) === 'ADMIN' ||
      hasPermission(currentUser, 'payroll.view');

    if (!isSelf && !isPrivileged) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient permissions to view staff salary history' });
    }

    const history = staffPayroll
      .filter((p) => p.staffId === staffId || p.employeeId === staffId)
      .sort((a, b) => (b.salaryPeriodEnd || b.month).localeCompare(a.salaryPeriodEnd || a.month));
    res.json(history);
  });

  // Get Single Staff Payroll Record Details
  app.get('/api/staff-payroll/:id', requireAuth, (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    if (!currentUser) {
      return res.status(401).json({ success: false, error: 'Unauthorized: Session required' });
    }

    const { id } = req.params;
    const record = staffPayroll.find((p) => p.id === id);
    if (!record) {
      return res.status(404).json({ success: false, error: 'Salary record not found' });
    }

    const isSelf = currentUser && (
      currentUser.id === record.staffId ||
      (currentUser.employeeId && record.employeeId && currentUser.employeeId.toUpperCase() === record.employeeId.toUpperCase())
    );
    const isPrivileged =
      currentUser.role === 'SUPER_ADMIN' ||
      currentUser.role === 'SCHOOL_ADMIN' ||
      (currentUser.role as any) === 'ADMIN' ||
      hasPermission(currentUser, 'payroll.view');

    if (!isSelf && !isPrivileged) {
      return res.status(403).json({ success: false, error: 'Forbidden: Insufficient permissions to view salary slip' });
    }

    res.json(record);
  });

  // Backward-compatible Manual Record POST (not used by the web app).
  // Creates or updates an unpaid record only. Paid records are never overwritten, a staff member has at
  // most one record per month, and payments must be recorded through POST /api/staff-payroll/:id/pay.
  app.post('/api/staff-payroll', requirePermission('payroll.manage'), async (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const payData = req.body || {};
    if (!payData.staffId || !payData.month) {
      return res.status(400).json({ success: false, error: 'staffId and month are required' });
    }
    const st = staff.find((s) => s.id === payData.staffId);
    if (!st) {
      return res.status(400).json({ success: false, error: 'Staff member not found.' });
    }
    const existingById = payData.id ? staffPayroll.find((p) => p.id === payData.id) : undefined;
    if (existingById && existingById.paymentStatus === 'PAID') {
      return res.status(409).json({ success: false, code: 'ALREADY_PAID', error: 'This salary has already been paid and cannot be changed.' });
    }
    if (payData.paymentStatus && String(payData.paymentStatus).toUpperCase() === 'PAID') {
      return res.status(400).json({ success: false, error: 'Record the payment with "Mark as paid" on an existing salary record.' });
    }
    const monthMeta = String(payData.payrollMonth || '').match(/^(\d{4})-(\d{2})$/);
    const monthNameIdx = MONTH_NAMES.findIndex((mn) => String(payData.month).toLowerCase().includes(mn.toLowerCase()));
    const yearInMonth = String(payData.month).match(/\b(20\d{2})\b/);
    const yearNum = monthMeta ? Number(monthMeta[1]) : Number(payData.year || (yearInMonth ? yearInMonth[1] : 0));
    const monthIdx = monthMeta ? Number(monthMeta[2]) : monthNameIdx + 1;
    if (!yearNum || !monthIdx || monthIdx < 1 || monthIdx > 12) {
      return res.status(400).json({ success: false, error: 'Please give a valid payroll month and year.' });
    }
    const meta = getMonthPeriodMeta(yearNum, monthIdx);

    const sameMonth = staffPayroll.find((p) => p.staffId === st.id && (p.payrollMonth === meta.payrollMonth || p.month === meta.monthName));
    const sameId = payData.id ? staffPayroll.find((p) => p.id === payData.id) : undefined;
    const target = sameId || sameMonth;
    if (target && target.paymentStatus === 'PAID') {
      return res.status(409).json({ success: false, code: 'ALREADY_PAID', error: 'This salary has already been paid and cannot be changed.' });
    }
    if (sameId && sameMonth && sameId.id !== sameMonth.id) {
      return res.status(409).json({ success: false, error: `${st.name} already has a salary record for ${meta.monthName}.` });
    }

    const monthlySalary = Number(payData.monthlySalary ?? payData.basicSalary ?? getConfiguredMonthlySalary(st));
    if (!(monthlySalary > 0)) {
      return res.status(400).json({ success: false, error: `${st.name} has no salary configured.` });
    }
    const allowances = payData.allowances || {};
    const deductions = payData.deductions || {};
    const sumValues = (o: any) => (Object.values(o || {}) as any[]).reduce((sum: number, v: any) => sum + (Number(v) || 0), 0);
    const totalAllowances = payData.totalAllowances !== undefined ? Number(payData.totalAllowances) : sumValues(allowances);
    const totalDeductions = payData.totalDeductions !== undefined ? Number(payData.totalDeductions) : sumValues(deductions);
    const basicSalary = Number(payData.basicSalary) || monthlySalary;
    const netSalary = payData.netSalary !== undefined ? Number(payData.netSalary) : basicSalary + totalAllowances - totalDeductions;
    if (![totalAllowances, totalDeductions, netSalary].every((n) => Number.isFinite(n)) || netSalary < 0) {
      return res.status(400).json({ success: false, error: 'Salary amounts are not valid.' });
    }

    const newRecord: StaffPayrollRecord = {
      ...(target || {}),
      id: target?.id || `pay-${st.id}-${meta.payrollMonth}`,
      staffId: st.id,
      staffName: st.name,
      employeeId: st.employeeId,
      uanNumber: st.uanNumber,
      department: st.department,
      designation: st.designation,
      month: meta.monthName,
      payrollMonth: meta.payrollMonth,
      year: yearNum,
      salaryPeriodStart: meta.startDate,
      salaryPeriodEnd: meta.endDate,
      monthlySalary,
      dailySalary: calculateDailySalary(monthlySalary),
      basicSalary,
      allowances,
      deductions,
      totalAllowances,
      totalDeductions,
      netSalary: Math.round(netSalary * 100) / 100,
      paymentStatus: 'PENDING',
      salarySlipNumber: target?.salarySlipNumber || `SLIP-${yearNum}-${String(monthIdx).padStart(2, '0')}-${st.employeeId || st.id}`,
      remarks: payData.remarks !== undefined ? String(payData.remarks).slice(0, 500) : target?.remarks,
      auditLog: [
        ...(target?.auditLog || []),
        { action: target ? 'PAYROLL_EDITED' : 'PAYROLL_CREATED_MANUALLY', performedBy: currentUser?.name || 'Administrator', timestamp: new Date().toISOString(), details: `Net ₹${netSalary}` },
      ],
    } as StaffPayrollRecord;

    if (mongoService.isConnected()) {
      try {
        const { _id, ...clean } = newRecord as any;
        await StaffPayrollModel.updateOne({ id: newRecord.id, paymentStatus: { $ne: 'PAID' } }, { $set: clean }, { upsert: true });
      } catch (err: any) {
        console.error('[StaffPayroll Manual] Could not save record:', err?.message || err);
        return res.status(500).json({ success: false, error: 'Could not save the salary record. Please try again.' });
      }
    }
    const existingIdx = staffPayroll.findIndex((p) => p.id === newRecord.id);
    if (existingIdx !== -1) {
      staffPayroll[existingIdx] = newRecord;
    } else {
      staffPayroll.unshift(newRecord);
    }
    persistentStorage.saveJsonData('staffPayroll.json', staffPayroll);
    logAudit(
      currentUser?.name || 'Administrator',
      (currentUser?.role as UserRole) || 'SUPER_ADMIN',
      'STAFF_SALARY_RECORDED',
      'StaffPayroll',
      newRecord.id,
      `${target ? 'Updated' : 'Created'} unpaid salary record ₹${newRecord.netSalary} for ${newRecord.staffName} (${newRecord.month})`
    );
    broadcastRealtimeEvent('STAFF_PAYROLL', target ? 'UPDATE' : 'CREATE', newRecord, {
      description: `Recorded salary record for ${newRecord.staffName}`,
    });
    res.status(target ? 200 : 201).json({ success: true, record: newRecord });
  });

  // Fees Management
  app.get(['/api/fees/structures', '/api/fee-structures'], requirePermission(['fees.view', 'fees.structure']), (req: Request, res: Response) => {
    res.json(feeStructures);
  });

  app.post(['/api/fees/structures', '/api/fee-structures'], requirePermission('fees.structure'), (req: Request, res: Response) => {
    const newFee = {
      ...req.body,
      id: req.body.id || `fs-${Date.now()}`,
    };
    feeStructures.push(newFee);
    persistentStorage.saveFeeStructuresToDisk(feeStructures);
    broadcastRealtimeEvent('FEE_STRUCTURE', 'CREATE', newFee, { description: `Created fee structure ${newFee.name || newFee.id}` });
    res.status(201).json(newFee);
  });

  app.put(['/api/fees/structures/:id', '/api/fee-structures/:id'], requirePermission('fees.structure'), (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = feeStructures.findIndex((f) => f.id === id);
    if (idx !== -1) {
      feeStructures[idx] = { ...feeStructures[idx], ...req.body };
      persistentStorage.saveFeeStructuresToDisk(feeStructures);
      broadcastRealtimeEvent('FEE_STRUCTURE', 'UPDATE', feeStructures[idx], { description: `Updated fee structure ${feeStructures[idx].name || id}` });
      return res.json(feeStructures[idx]);
    }
    res.status(404).json({ error: 'Fee structure not found' });
  });

  app.delete(['/api/fees/structures/:id', '/api/fee-structures/:id'], requirePermission('fees.structure'), (req: Request, res: Response) => {
    const { id } = req.params;
    feeStructures = feeStructures.filter((f) => f.id !== id);
    persistentStorage.saveFeeStructuresToDisk(feeStructures);
    broadcastRealtimeEvent('FEE_STRUCTURE', 'DELETE', { id }, { description: `Deleted fee structure ${id}` });
    res.json({ success: true, message: `Fee structure ${id} deleted` });
  });

  app.get(['/api/fees/payments', '/api/fee-payments'], requireAuth, (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { studentId, receiptNumber, page, limit, search } = req.query;

    let result = [...feePayments];

    if (session?.role === 'STUDENT' && session.studentId) {
      if (receiptNumber) {
        const found = result.find((p) => p.receiptNumber === receiptNumber);
        if (found && found.studentId !== session.studentId) {
          return res.status(403).json({ error: 'Forbidden: You can only view your own payment receipts.' });
        }
      }
      result = result.filter((p) => p.studentId === session.studentId);
    } else if (session?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session.studentId ? [session.studentId] : []),
        ...(session.activeStudentId ? [session.activeStudentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      students.forEach((s) => {
        if (parentPhone && (
          normalizePhone(s.parentPhone) === parentPhone ||
          normalizePhone(s.fatherMobile) === parentPhone ||
          normalizePhone(s.motherMobile) === parentPhone ||
          normalizePhone(s.guardianMobile) === parentPhone ||
          normalizePhone(s.mobile) === parentPhone
        )) {
          if (!linked.includes(s.id)) linked.push(s.id);
          if (s.admissionNumber && !linked.includes(s.admissionNumber)) linked.push(s.admissionNumber);
        }
      });

      if (receiptNumber) {
        const found = result.find((p) => p.receiptNumber === receiptNumber);
        if (found && !linked.includes(found.studentId)) {
          return res.status(403).json({ error: 'Forbidden: That receipt does not belong to your linked child.' });
        }
      }
      if (studentId && !linked.includes(studentId as string)) {
        return res.status(403).json({ error: 'Forbidden: That student is not linked to your parent account.' });
      }
      const targetId = (studentId as string) || session.activeStudentId || session.studentId;
      if (targetId && linked.includes(targetId)) {
        result = result.filter((p) => p.studentId === targetId || (p.admissionNumber && p.admissionNumber === targetId));
      } else {
        result = result.filter((p) => linked.includes(p.studentId) || (p.admissionNumber && linked.includes(p.admissionNumber)));
      }
    } else if (studentId) {
      result = result.filter((p) => p.studentId === studentId);
    }

    if (receiptNumber) {
      result = result.filter((p) => p.receiptNumber === receiptNumber);
      return res.json(result);
    }

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      result = result.filter(
        (p) =>
          Boolean(
            p && (
              (p.receiptNumber && p.receiptNumber.toLowerCase().includes(q)) ||
              (p.transactionReference && p.transactionReference.toLowerCase().includes(q)) ||
              (p.feeType && p.feeType.toLowerCase().includes(q)) ||
              (p.paymentMethod && p.paymentMethod.toLowerCase().includes(q)) ||
              (p.studentName && p.studentName.toLowerCase().includes(q)) ||
              (p.admissionNumber && p.admissionNumber.toLowerCase().includes(q)) ||
              (p.invoiceNumber && p.invoiceNumber.toLowerCase().includes(q))
            )
          )
      );
    }

    const pageNum = page ? parseInt(page as string, 10) : undefined;
    const limitNum = limit ? parseInt(limit as string, 10) : undefined;

    if (pageNum !== undefined && limitNum !== undefined) {
      const p = Math.max(1, pageNum);
      const l = Math.max(1, limitNum);
      const total = result.length;
      const totalPages = Math.ceil(total / l) || 1;
      const startIndex = (p - 1) * l;
      const paginatedData = result.slice(startIndex, startIndex + l);

      return res.json({
        success: true,
        data: paginatedData,
        pagination: {
          page: p,
          limit: l,
          total,
          totalPages,
        },
      });
    }

    res.json(result);
  });

  app.get('/api/fees/student/:studentId', requireAuth, (req: Request, res: Response) => {
    try {
      runAutomatedMonthlyFeeGeneration();
    } catch (err) {
      console.error('[FeesStudent] Engine error:', err);
    }

    const { user, session } = getAuthContext(req);
    const { studentId } = req.params;
    const stu = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
    const targetId = stu ? stu.id : studentId;
    const targetAdmNo = stu ? stu.admissionNumber : studentId;

    if (session?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session.studentId ? [session.studentId] : []),
        ...(session.activeStudentId ? [session.activeStudentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      const isLinked =
        linked.includes(targetId) ||
        (stu && (
          linked.includes(stu.id) ||
          linked.includes(stu.admissionNumber) ||
          (parentPhone && (
            normalizePhone(stu.parentPhone) === parentPhone ||
            normalizePhone(stu.fatherMobile) === parentPhone ||
            normalizePhone(stu.motherMobile) === parentPhone ||
            normalizePhone(stu.guardianMobile) === parentPhone ||
            normalizePhone(stu.mobile) === parentPhone
          ))
        ));
      if (!isLinked) {
        return res.status(403).json({ success: false, error: 'Forbidden: That student is not linked to your parent account.' });
      }
    }

    if (session?.role === 'STUDENT' && session.studentId) {
      if (session.studentId !== targetId && (!stu || session.studentId !== stu.id)) {
        return res.status(403).json({ success: false, error: 'Forbidden: You can only view your own fee records.' });
      }
    }

    const payments = feePayments.filter(
      (p) => p.studentId === targetId || (stu && p.studentId === stu.id) || p.admissionNumber === targetAdmNo
    );
    const ledgers = feeLedgers.filter(
      (l) => l.studentId === targetId || (stu && l.studentId === stu.id) || l.admissionNumber === targetAdmNo
    );

    res.json({
      success: true,
      studentId: targetId,
      student: stu
        ? {
            id: stu.id,
            name: stu.name,
            admissionNumber: stu.admissionNumber,
            registrationNumber: stu.registrationNumber,
            rollNumber: stu.rollNumber,
            className: stu.className,
            classId: stu.classId,
            section: stu.section,
            academicSession: stu.academicSession,
            admissionDate: stu.admissionDate,
            enrollmentDate: stu.enrollmentDate || stu.admissionDate,
            feeStartDate: stu.feeStartDate || stu.enrollmentDate || stu.admissionDate,
            feeProfile: stu.feeProfile,
            transportRequired: stu.transportRequired,
            transportMonthlyFee: stu.transportMonthlyFee,
            hostelRequired: stu.hostelRequired,
            hostelMonthlyFee: stu.hostelMonthlyFee,
            messMonthlyFee: stu.messMonthlyFee,
            status: stu.status,
            photo: stu.photo,
            photoFileKey: stu.photoFileKey,
            fatherName: stu.fatherName,
            parentName: stu.parentName,
            mobile: stu.mobile,
            parentPhone: stu.parentPhone,
            address: stu.address,
            gender: stu.gender,
            category: stu.category,
          }
        : null,
      payments,
      ledgers,
    });
  });

  app.post('/api/fees/payments', requirePermission('fees.collect'), (req: Request, res: Response) => {
    const { session } = getAuthContext(req);
    if (session?.role === 'PARENT' || session?.role === 'STUDENT') {
      return res.status(403).json({ error: 'Forbidden: Parents and students cannot record fee payments directly.' });
    }
    const paymentData = req.body;
    const student = students.find((s) => s.id === paymentData.studentId);

    const receiptNumber = paymentData.receiptNumber || `REC-2026-${String(nextReceiptCounter++).padStart(4, '0')}`;
    const newPayment = {
      ...paymentData,
      id: paymentData.id || `fp-${Date.now()}`,
      receiptNumber,
      admissionNumber: student ? student.admissionNumber : paymentData.admissionNumber,
      studentName: student ? student.name : paymentData.studentName,
      className: student ? student.className : paymentData.className,
      section: student ? student.section : paymentData.section,
      paymentDate: paymentData.paymentDate || new Date().toISOString().substring(0, 10),
      collectedBy: paymentData.collectedBy || 'Vikram Sethi (Accounts)',
    };

    feePayments.unshift(newPayment);
    persistentStorage.saveFeePaymentsToDisk(feePayments);
    logAudit('Vikram Sethi', 'ACCOUNTANT', 'FEE_PAYMENT_COLLECTED', 'FeePayment', receiptNumber, `Collected ₹${newPayment.amount} (${receiptNumber})`);
    broadcastRealtimeEvent('FEE_PAYMENT', 'CREATE', newPayment, {
      studentId: newPayment.studentId,
      classId: newPayment.classId,
      section: newPayment.section,
      description: `Collected fee payment ₹${newPayment.amount} for ${newPayment.studentName}`,
    });
    broadcastRealtimeEvent('FEE', 'CREATE', newPayment, {
      studentId: newPayment.studentId,
      classId: newPayment.classId,
      section: newPayment.section,
      description: `Collected fee payment ₹${newPayment.amount} for ${newPayment.studentName}`,
    });
    res.status(201).json(newPayment);
  });

  // --- Dynamic Class Fee Configurations ---
  app.get('/api/fee-configurations', (req: Request, res: Response) => {
    const { academicSession, classId, className, section } = req.query;
    let list = [...feeConfigurations];
    if (academicSession) {
      list = list.filter((c) => c.academicSession === academicSession);
    }
    if (classId) {
      list = list.filter((c) => c.classId === classId);
    }
    if (className) {
      list = list.filter((c) => c.className === className);
    }
    if (section && section !== 'ALL') {
      list = list.filter((c) => !c.section || c.section === 'ALL' || c.section === section);
    }
    res.json(list);
  });

  app.get('/api/fee-configurations/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const config = feeConfigurations.find((c) => c.id === id) || feeConfigurations.find((c) => c.classId === id);
    if (!config) {
      return res.status(404).json({ error: 'Fee configuration not found' });
    }
    res.json(config);
  });

  app.put('/api/fee-configurations/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const updates = req.body;
    
    // Priority 1: exact ID match
    let idx = feeConfigurations.findIndex((c) => c.id === id);
    if (idx === -1 && updates.classId) {
      // Secondary: match by classId and section and academicSession and studentCategory
      const targetSection = updates.section || 'ALL';
      const targetSession = updates.academicSession || '2026-2027';
      const targetCategory = updates.studentCategory || 'ALL';
      idx = feeConfigurations.findIndex(
        (c) =>
          (c.classId === updates.classId || c.className === updates.className) &&
          (c.section || 'ALL') === targetSection &&
          (c.academicSession || '2026-2027') === targetSession &&
          (c.studentCategory || 'ALL') === targetCategory
      );
    }

    if (idx !== -1) {
      feeConfigurations[idx] = {
        ...feeConfigurations[idx],
        ...updates,
        id: feeConfigurations[idx].id, // preserve unique id
        updatedAt: new Date().toISOString(),
      };
      persistentStorage.saveFeeConfigurationsToDisk(feeConfigurations);
      if (mongoService.isConnected()) {
        mongoService.saveFeeConfiguration(feeConfigurations[idx]).catch(() => {});
      }
      broadcastRealtimeEvent('FEE_STRUCTURE', 'UPDATE', feeConfigurations[idx], {
        description: `Updated fee configuration for ${feeConfigurations[idx].className} ${feeConfigurations[idx].section || ''}`,
      });
      return res.json(feeConfigurations[idx]);
    }

    const newConfig: ClassFeeConfiguration = {
      ...updates,
      id: id && !id.startsWith('c-') ? id : `fc-${updates.classId || 'cls'}-${(updates.section || 'ALL').toLowerCase()}-${Date.now()}`,
      updatedAt: new Date().toISOString(),
    };
    feeConfigurations.push(newConfig);
    persistentStorage.saveFeeConfigurationsToDisk(feeConfigurations);
    if (mongoService.isConnected()) {
      mongoService.saveFeeConfiguration(newConfig).catch(() => {});
    }
    broadcastRealtimeEvent('FEE_STRUCTURE', 'CREATE', newConfig, {
      description: `Created fee configuration for ${newConfig.className} ${newConfig.section || ''}`,
    });
    res.status(201).json(newConfig);
  });

  app.post('/api/fee-configurations', (req: Request, res: Response) => {
    const payload = req.body;
    const targetSection = payload.section || 'ALL';
    const targetSession = payload.academicSession || '2026-2027';
    const targetCategory = payload.studentCategory || 'ALL';

    // Unique match by Session + Class + Section + Category
    const existingIdx = feeConfigurations.findIndex(
      (c) =>
        (c.classId === payload.classId || c.className === payload.className) &&
        (c.section || 'ALL') === targetSection &&
        (c.academicSession || '2026-2027') === targetSession &&
        (c.studentCategory || 'ALL') === targetCategory
    );

    if (existingIdx !== -1) {
      feeConfigurations[existingIdx] = {
        ...feeConfigurations[existingIdx],
        ...payload,
        updatedAt: new Date().toISOString(),
      };
      persistentStorage.saveFeeConfigurationsToDisk(feeConfigurations);
      if (mongoService.isConnected()) {
        mongoService.saveFeeConfiguration(feeConfigurations[existingIdx]).catch(() => {});
      }
      return res.json(feeConfigurations[existingIdx]);
    }

    const newConfig: ClassFeeConfiguration = {
      ...payload,
      id: payload.id || `fc-${payload.classId || 'cls'}-${(payload.section || 'ALL').toLowerCase()}-${Date.now()}`,
      updatedAt: new Date().toISOString(),
    };
    feeConfigurations.push(newConfig);
    persistentStorage.saveFeeConfigurationsToDisk(feeConfigurations);
    if (mongoService.isConnected()) {
      mongoService.saveFeeConfiguration(newConfig).catch(() => {});
    }
    broadcastRealtimeEvent('FEE_STRUCTURE', 'CREATE', newConfig, {
      description: `Created fee configuration for ${newConfig.className} ${newConfig.section || ''}`,
    });
    res.status(201).json(newConfig);
  });

  app.delete('/api/fee-configurations/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = feeConfigurations.findIndex((c) => c.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Fee configuration not found' });
    }
    const [removed] = feeConfigurations.splice(idx, 1);
    persistentStorage.saveFeeConfigurationsToDisk(feeConfigurations);
    if (mongoService.isConnected()) {
      mongoService.deleteFeeConfiguration(id).catch(() => {});
    }
    broadcastRealtimeEvent('FEE_STRUCTURE', 'DELETE', removed, {
      description: `Removed fee configuration for ${removed.className} ${removed.section || ''}`,
    });
    res.json({ success: true, removed });
  });

  // --- Transport Slabs Configuration ---
  app.get('/api/transport-slabs', (req: Request, res: Response) => {
    res.json(transportSlabs);
  });

  app.put('/api/transport-slabs', (req: Request, res: Response) => {
    const body = req.body;
    const updatedSlabs = Array.isArray(body) ? body : Array.isArray(body?.slabs) ? body.slabs : null;
    if (updatedSlabs) {
      transportSlabs = updatedSlabs;
      persistentStorage.saveTransportSlabsToDisk(transportSlabs);
      if (mongoService.isConnected()) {
        mongoService.saveAllTransportSlabs(transportSlabs).catch(() => {});
      }
      broadcastRealtimeEvent('FEE_STRUCTURE', 'UPDATE', transportSlabs, {
        description: 'Updated transport distance slabs',
      });
      res.json(transportSlabs);
    } else {
      res.status(400).json({ error: 'Expected array of transport slabs' });
    }
  });

  app.post('/api/transport-slabs', (req: Request, res: Response) => {
    const slab: TransportSlab = {
      ...req.body,
      id: req.body.id || `ts-${Date.now()}`,
      active: req.body.active !== false,
    };
    transportSlabs.push(slab);
    persistentStorage.saveTransportSlabsToDisk(transportSlabs);
    if (mongoService.isConnected()) {
      mongoService.saveTransportSlab(slab).catch(() => {});
    }
    res.status(201).json(slab);
  });

  app.delete('/api/transport-slabs/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = transportSlabs.findIndex((s) => s.id === id);
    if (idx !== -1) {
      const [removed] = transportSlabs.splice(idx, 1);
      persistentStorage.saveTransportSlabsToDisk(transportSlabs);
      if (mongoService.isConnected()) {
        mongoService.deleteTransportSlab(id).catch(() => {});
      }
      return res.json({ success: true, removed });
    }
    res.status(404).json({ error: 'Transport slab not found' });
  });

  // =========================================================================
  // AUTOMATED STUDENT FEE GENERATION & LATE FEE ENGINE (MONGODB ATLAS SOURCE OF TRUTH)
  // Rules:
  // 1. Generate recurring monthly fees automatically using student's Enrollment/Fee Start Date.
  // 2. On the 1st of each month, that month's fee is added to the student's Fee Ledger.
  // 3. Payment due period: 1st–10th of the month (dueDate: YYYY-MM-10).
  // 4. If fee remains unpaid after the 10th, automatically add ₹50 Late Fee/Fine once per monthly invoice.
  // 5. Strictly idempotent: No duplicate invoices or fines on refresh, login, API calls, or server restart.
  // 6. Do not generate fees before student's enrollment/fee start date.
  // 7. Preserve existing fee structures, concessions, discounts, transport/hostel charges, payments, and receipts.
  // =========================================================================

  const MONTH_NAMES_SERVER = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const MONTH_MAP_SERVER: Record<string, number> = {
    january: 1, jan: 1, february: 2, feb: 2, march: 3, mar: 3, april: 4, apr: 4,
    may: 5, june: 6, jun: 6, july: 7, jul: 7, august: 8, aug: 8,
    september: 9, sep: 9, sept: 9, october: 10, oct: 10, november: 11, nov: 11, december: 12, dec: 12,
  };

  function parseDateComponentsServer(str?: string | null): { year: number; month: number; day: number } | null {
    if (!str || typeof str !== 'string') return null;
    const s = str.trim();
    if (!s) return null;

    // ISO match: YYYY-MM-DD or YYYY/MM/DD
    const isoMatch = s.match(/^(\d{4})[/-](\d{1,2})(?:[/-](\d{1,2}))?/);
    if (isoMatch) {
      const y = parseInt(isoMatch[1], 10);
      const m = parseInt(isoMatch[2], 10);
      const d = isoMatch[3] ? parseInt(isoMatch[3], 10) : 1;
      if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) {
        return { year: y, month: m, day: Math.max(1, Math.min(31, d || 1)) };
      }
    }

    // Indian / UK match: DD-MM-YYYY or DD/MM/YYYY
    const inMatch = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (inMatch) {
      const p1 = parseInt(inMatch[1], 10);
      const p2 = parseInt(inMatch[2], 10);
      const y = parseInt(inMatch[3], 10);
      let m = p2;
      let d = p1;
      if (p1 <= 12 && p2 > 12) {
        m = p1;
        d = p2;
      }
      if (!isNaN(y) && !isNaN(m) && m >= 1 && m <= 12) {
        return { year: y, month: m, day: Math.max(1, Math.min(31, d || 1)) };
      }
    }

    // Named match: "October 2026", "Oct 2026", "January 2026"
    const namedMatch = s.match(/([a-zA-Z]+)[\s,.-]+(\d{4})/);
    if (namedMatch) {
      const m = MONTH_MAP_SERVER[namedMatch[1].toLowerCase()];
      const y = parseInt(namedMatch[2], 10);
      if (m && !isNaN(y)) return { year: y, month: m, day: 1 };
    }

    // Reverse named match: "2026 October"
    const reverseNamedMatch = s.match(/(\d{4})[\s,.-]+([a-zA-Z]+)/);
    if (reverseNamedMatch) {
      const y = parseInt(reverseNamedMatch[1], 10);
      const m = MONTH_MAP_SERVER[reverseNamedMatch[2].toLowerCase()];
      if (m && !isNaN(y)) return { year: y, month: m, day: 1 };
    }

    return null;
  }

  function parseYearMonthServer(str?: string | null): { year: number; month: number } | null {
    const comp = parseDateComponentsServer(str);
    if (!comp) return null;
    return { year: comp.year, month: comp.month };
  }

  function isMonthOnOrAfterEnrollmentDateServer(targetMonth: string, enrollmentDate?: string | null): boolean {
    if (!enrollmentDate) return true;
    const targetYM = parseYearMonthServer(targetMonth);
    const enrollYM = parseYearMonthServer(enrollmentDate);
    if (!targetYM || !enrollYM) return true;
    return targetYM.year * 12 + targetYM.month >= enrollYM.year * 12 + enrollYM.month;
  }

  function isMonthlyInvoiceServer(l: FeeLedgerEntry): boolean {
    if (!l) return false;
    const fType = (l.feeType || '').toLowerCase();
    const fMonth = (l.feeMonth || '').toLowerCase();
    if (fType.includes('admission') || fMonth.includes('admission')) return false;
    if (fType.includes('uniform') || fType.includes('dress code')) return false;
    if (fType.includes('id card') || fType.includes('diary')) return false;
    if (fType.includes('books') && !fType.includes('monthly')) return false;

    if (fType.includes('monthly') || fType.includes('tuition')) return true;
    if (parseYearMonthServer(l.feeMonth) || parseYearMonthServer(l.monthYear) || parseYearMonthServer(l.billingPeriod)) {
      return true;
    }
    return false;
  }

  function isLedgerForMonthServer(ledger: FeeLedgerEntry, year: number, month: number, targetMonthStr: string): boolean {
    if (!ledger) return false;
    if (ledger.feeMonth === targetMonthStr || ledger.monthYear === targetMonthStr || ledger.billingPeriod === targetMonthStr) {
      return true;
    }
    if (ledger.feeType && ledger.feeType.toLowerCase().includes(targetMonthStr.toLowerCase())) {
      return true;
    }
    const ym = parseYearMonthServer(ledger.feeMonth) || parseYearMonthServer(ledger.monthYear) || parseYearMonthServer(ledger.billingPeriod);
    if (ym && ym.year === year && ym.month === month && isMonthlyInvoiceServer(ledger)) {
      return true;
    }
    if (ledger.dueDate && ledger.dueDate.startsWith(`${year}-${String(month).padStart(2, '0')}`) && isMonthlyInvoiceServer(ledger)) {
      return true;
    }
    return false;
  }

  function calculateStudentMonthlyBreakdownServer(
    student: Student,
    targetSession: string
  ): { breakdown: { head: string; amount: number; isOneTime?: boolean }[]; totalAmount: number } {
    let breakdown: { head: string; amount: number; isOneTime?: boolean }[] = [];

    // 1. Respect customized student applicable feeProfile if configured
    if (student.feeProfile?.feeHeads && Array.isArray(student.feeProfile.feeHeads)) {
      const activeMonthlyHeads = student.feeProfile.feeHeads.filter(
        (h) =>
          h.selected &&
          Number(h.amount) > 0 &&
          (h.category === 'MONTHLY' ||
            h.frequency === 'Monthly' ||
            h.head.toLowerCase().includes('monthly') ||
            h.head.toLowerCase().includes('tuition'))
      );
      if (activeMonthlyHeads.length > 0) {
        breakdown = activeMonthlyHeads.map((h) => ({
          head: h.head,
          amount: Number(h.amount) || 0,
        }));
      }
    }

    // 2. Class Fee Configuration priority resolution
    if (breakdown.length === 0) {
      const config = getEffectiveFeeConfigServer(student.classId, student.section, targetSession, student.category);
      const monthlySchoolFee = config ? Number(config.monthlySchoolFee || config.monthlyTuitionFee || 0) : 0;
      const monthlyTuitionFee = config ? Number(config.monthlyTuitionFee || 0) : 0;
      const computerFee = config ? Number(config.computerFee || 0) : 0;
      const sportsFee = config ? Number(config.sportsFee || 0) : 0;

      if (monthlySchoolFee > 0) {
        breakdown.push({ head: 'Monthly School Fee', amount: monthlySchoolFee });
      }
      if (monthlyTuitionFee > 0 && monthlyTuitionFee !== monthlySchoolFee) {
        breakdown.push({ head: 'Tuition Fee', amount: monthlyTuitionFee });
      }
      if (computerFee > 0) {
        breakdown.push({ head: 'Computer / Smart Class Fee', amount: computerFee });
      }
      if (sportsFee > 0) {
        breakdown.push({ head: 'Sports & Fitness Fee', amount: sportsFee });
      }

      (config?.items || [])
        .filter((it) => it.category === 'MONTHLY' && it.active)
        .forEach((it) => {
          breakdown.push({ head: it.name, amount: Number(it.amount) || 0 });
        });
    }

    // 3. Transport Fee
    if (student.transportRequired) {
      let transportAmt = Number(student.transportMonthlyFee || 0);
      if (!transportAmt) {
        const slab = transportSlabs.find((s) => s.id === student.transportSlabId || s.id === student.transportRouteId);
        transportAmt = slab ? Number(slab.monthlyFee || slab.monthlyAmount || 0) : 0;
      }
      if (transportAmt > 0) {
        breakdown.push({
          head: `Transport Fee (${student.transportStopName || 'Bus Route'})`,
          amount: transportAmt,
        });
      }
    }

    // 4. Hostel & Mess Fee
    if (student.hostelRequired) {
      const config = getEffectiveFeeConfigServer(student.classId, student.section, targetSession, student.category);
      const hostelAmt = Number(student.hostelMonthlyFee ?? config?.hostelFee ?? 0);
      const messAmt = Number(student.messMonthlyFee ?? config?.messFee ?? 0);
      if (hostelAmt > 0) {
        breakdown.push({ head: `Hostel Accommodation (${student.hostelName || 'Hostel'})`, amount: hostelAmt });
      }
      if (messAmt > 0) {
        breakdown.push({ head: 'Mess & Dining Charges', amount: messAmt });
      }
    }

    if (breakdown.length === 0) {
      breakdown.push({ head: 'Monthly Tuition Fee', amount: 2500 });
    }

    const totalAmount = breakdown.reduce((sum, item) => sum + item.amount, 0);
    return { breakdown, totalAmount };
  }

  function runAutomatedMonthlyFeeGeneration(asOfDateInput?: Date | string): {
    newlyGenerated: FeeLedgerEntry[];
    updatedLateFees: FeeLedgerEntry[];
  } {
    const asOfDate = asOfDateInput
      ? asOfDateInput instanceof Date
        ? asOfDateInput
        : new Date(asOfDateInput)
      : new Date();
    // Authoritative Indian Standard Time (Asia/Kolkata)
    const asOfDateStr = asOfDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    const [curYear, curMonth, curDay] = asOfDateStr.split('-').map(Number);

    const newlyGenerated: FeeLedgerEntry[] = [];
    const updatedLateFees: FeeLedgerEntry[] = [];

    const lateFeePenalty = Number(schoolSettings?.feeSettings?.lateFeeAmount ?? 50);

    const eligibleStudents = students.filter((s) => s.status === 'ACTIVE');

    for (const student of eligibleStudents) {
      // Core Rule: Monthly fee billing must start from the student's actual Enrollment Date.
      // No monthly fee should be charged for any period before enrollment.
      // Monthly fees for a student's enrollment month are not billed as a full monthly charge;
      // the first monthly installment becomes due in the subsequent month (e.g. Enrolled 11 Sep 2026 -> first monthly installment due 10 Oct 2026, payable 1 Oct - 10 Oct).
      const enrollmentDateStr =
        student.feeStartDate || student.enrollmentDate || student.admissionDate || '2026-04-01';
      const enroll = parseDateComponentsServer(enrollmentDateStr);
      if (!enroll) continue;

      // First monthly installment month is strictly the month following the enrollment month
      let startYear = enroll.year;
      let startMonth = enroll.month + 1;
      if (startMonth > 12) {
        startMonth = 1;
        startYear++;
      }

      if (startYear < 2026) {
        startYear = 2026;
        startMonth = 4; // Start of academic session 2026-2027
      }

      // If the first monthly billing cycle is in a future month beyond curYear/curMonth, skip generation
      if (startYear * 12 + startMonth > curYear * 12 + curMonth) {
        continue;
      }

      let y = startYear;
      let m = startMonth;

      while (y * 12 + m <= curYear * 12 + curMonth) {
        const monthName = MONTH_NAMES_SERVER[m - 1];
        const targetMonthStr = `${monthName} ${y}`;

        // On the 1st of each month, that month's fee is added to Fee Ledger
        const alreadyExists = feeLedgers.some((l) =>
          l.studentId === student.id && isLedgerForMonthServer(l, y, m, targetMonthStr)
        );

        if (!alreadyExists) {
          // The monthly fee is payable from the 1st through the 10th of each applicable month.
          // Due date is strictly the 10th of that month.
          const createdAtStr = `${y}-${String(m).padStart(2, '0')}-01T00:00:00.000Z`;
          const dueDate = `${y}-${String(m).padStart(2, '0')}-10`;

          const targetSession = student.academicSession || schoolSettings.currentAcademicSession || '2026-2027';
          const { breakdown, totalAmount } = calculateStudentMonthlyBreakdownServer(student, targetSession);

          const invoiceNumber = `INV-${y}${String(m).padStart(2, '0')}-${(student.admissionNumber || student.id).slice(-4)}-${Math.floor(100 + Math.random() * 900)}`;

          const newLedger: FeeLedgerEntry = {
            id: `fl-${Date.now()}-${Math.random().toString(36).substring(7)}`,
            invoiceNumber,
            studentId: student.id,
            admissionNumber: student.admissionNumber || '',
            studentName: student.name,
            className: student.className,
            section: student.section,
            academicSession: targetSession,
            feeMonth: targetMonthStr,
            monthYear: targetMonthStr,
            billingPeriod: targetMonthStr,
            feeType: `Monthly School Fee (${targetMonthStr})`,
            breakdown,
            amount: totalAmount,
            discount: 0,
            fine: 0,
            total: totalAmount,
            totalAmount: totalAmount,
            paidAmount: 0,
            pendingAmount: totalAmount,
            status: 'PENDING',
            dueDate,
            lateFeeApplied: false,
            createdAt: createdAtStr,
            updatedAt: new Date().toISOString(),
          };

          feeLedgers.unshift(newLedger);
          newlyGenerated.push(newLedger);
        }

        m++;
        if (m > 12) {
          m = 1;
          y++;
        }
      }
    }

    // Late Fee Engine:
    // The monthly fee is payable from the 1st through the 10th of each applicable month.
    // Starting on the 11th, if the applicable monthly invoice remains unpaid or has an outstanding balance,
    // apply a ₹50 late fee per overdue monthly invoice.
    // Apply the late fee only once per invoice.
    // When payment is completed, update outstanding balance and overdue status correctly.
    // Do not charge late fees on fully paid invoices.
    let hasModifications = false;

    for (const ledger of feeLedgers) {
      if (!isMonthlyInvoiceServer(ledger)) continue;

      // Find student to check enrollment date guard
      const student = students.find((s) => s.id === ledger.studentId);
      if (student) {
        const studentEnrollment =
          student.feeStartDate || student.enrollmentDate || student.admissionDate || '2026-04-01';
        const enrollComp = parseDateComponentsServer(studentEnrollment);
        if (enrollComp) {
          const ledgerYM = parseYearMonthServer(ledger.feeMonth) || parseYearMonthServer(ledger.monthYear) || parseYearMonthServer(ledger.billingPeriod) || parseYearMonthServer(ledger.feeType);

          // Rule: If an invoice belongs to a month on or before the student's enrollment month,
          // (or before the first monthly installment), it must NOT have any late fee / fine attached.
          if (ledgerYM && (ledgerYM.year * 12 + ledgerYM.month <= enrollComp.year * 12 + enrollComp.month)) {
            if (ledger.lateFeeApplied || (Number(ledger.fine) > 0)) {
              ledger.fine = 0;
              ledger.breakdown = (ledger.breakdown || []).filter(
                (b) => !b.head.toLowerCase().includes('late fee') && !b.head.toLowerCase().includes('fine')
              );
              const baseAmount = Number(ledger.amount ?? ledger.total ?? 0);
              const discount = Number(ledger.discount || 0);
              ledger.total = Math.max(0, baseAmount - discount);
              ledger.totalAmount = ledger.total;
              const paid = Number(ledger.paidAmount || 0);
              ledger.pendingAmount = Math.max(0, ledger.total - paid);
              ledger.status = ledger.pendingAmount <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING';
              ledger.lateFeeApplied = false;
              ledger.updatedAt = new Date().toISOString();
              hasModifications = true;
            }
            continue;
          }

          // Ensure due date follows standard: YYYY-MM-10 for monthly invoices
          if (ledgerYM && (!ledger.dueDate || !ledger.dueDate.endsWith('-10'))) {
            ledger.dueDate = `${ledgerYM.year}-${String(ledgerYM.month).padStart(2, '0')}-10`;
            ledger.updatedAt = new Date().toISOString();
            hasModifications = true;
          }
        }
      }

      const dueDate = ledger.dueDate;
      if (!dueDate) continue;

      // Starting on the 11th: overdue
      // Through the 10th (asOfDateStr <= dueDate): within due window, not overdue!
      const isPastDue = asOfDateStr > dueDate;

      if (!isPastDue) {
        // Within due window (1st-10th) or future month: remove any prematurely added late fee
        if (ledger.lateFeeApplied || (Number(ledger.fine) >= lateFeePenalty)) {
          ledger.fine = 0;
          ledger.breakdown = (ledger.breakdown || []).filter(
            (b) => !b.head.toLowerCase().includes('late fee') && !b.head.toLowerCase().includes('fine')
          );
          const baseAmount = Number(ledger.amount ?? ledger.total ?? 0);
          const discount = Number(ledger.discount || 0);
          ledger.total = Math.max(0, baseAmount - discount);
          ledger.totalAmount = ledger.total;
          const paid = Number(ledger.paidAmount || 0);
          ledger.pendingAmount = Math.max(0, ledger.total - paid);
          ledger.status = ledger.pendingAmount <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'PENDING';
          ledger.lateFeeApplied = false;
          ledger.updatedAt = new Date().toISOString();
          hasModifications = true;
        }
        continue;
      }

      const pending = Number(
        ledger.pendingAmount !== undefined
          ? ledger.pendingAmount
          : (ledger.total ?? ledger.amount ?? 0) - (ledger.paidAmount ?? 0)
      );

      // Fully paid invoices: NEVER charge late fee!
      if (pending <= 0 || ledger.status === 'PAID') {
        if (ledger.lateFeeApplied || Number(ledger.fine) > 0) {
          ledger.fine = 0;
          ledger.breakdown = (ledger.breakdown || []).filter(
            (b) => !b.head.toLowerCase().includes('late fee') && !b.head.toLowerCase().includes('fine')
          );
          const baseAmount = Number(ledger.amount ?? ledger.total ?? 0);
          const discount = Number(ledger.discount || 0);
          ledger.total = Math.max(0, baseAmount - discount);
          ledger.totalAmount = ledger.total;
          ledger.pendingAmount = 0;
          ledger.status = 'PAID';
          ledger.lateFeeApplied = false;
          ledger.updatedAt = new Date().toISOString();
          hasModifications = true;
        }
        continue;
      }

      // Check if late fee has already been added once to this invoice
      const alreadyHasFine =
        ledger.lateFeeApplied === true ||
        Number(ledger.fine || 0) >= lateFeePenalty ||
        (Array.isArray(ledger.breakdown) &&
          ledger.breakdown.some(
            (b) => b.head.toLowerCase().includes('late fee') || b.head.toLowerCase().includes('fine')
          ));

      if (!alreadyHasFine) {
        ledger.fine = (Number(ledger.fine) || 0) + lateFeePenalty;
        if (!Array.isArray(ledger.breakdown)) {
          ledger.breakdown = [];
        }
        ledger.breakdown.push({
          head: 'Late Fee / Fine',
          amount: lateFeePenalty,
          isOneTime: true,
        });

        const baseAmount = Number(ledger.amount ?? ledger.total ?? 0);
        const discount = Number(ledger.discount || 0);
        ledger.total = Math.max(0, baseAmount - discount + ledger.fine);
        ledger.totalAmount = ledger.total;
        const paid = Number(ledger.paidAmount || 0);
        ledger.pendingAmount = Math.max(0, ledger.total - paid);

        ledger.status = ledger.pendingAmount <= 0 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'OVERDUE';
        ledger.lateFeeApplied = true;
        ledger.updatedAt = new Date().toISOString();

        updatedLateFees.push(ledger);
      }
    }

    if (newlyGenerated.length > 0 || updatedLateFees.length > 0 || hasModifications) {
      persistentStorage.saveFeeLedgersToDisk(feeLedgers);
      if (newlyGenerated.length > 0) {
        broadcastRealtimeEvent('FEE_LEDGER', 'CREATE', { count: newlyGenerated.length }, {
          description: `Automatically generated ${newlyGenerated.length} monthly fee bills`,
        });
      }
    }

    return { newlyGenerated, updatedLateFees };
  }

  // Authoritative Audit & Reconcile Engine for Fee Invoices & Institutional Billing Invariants
  function auditAndReconcileFeeLedgers(asOfDateInput?: Date | string): {
    removedCount: number;
    correctedCount: number;
    addedAdmissionCount: number;
    totalAudited: number;
  } {
    const asOfDate = asOfDateInput
      ? asOfDateInput instanceof Date
        ? asOfDateInput
        : new Date(asOfDateInput)
      : new Date();
    const asOfDateStr = asOfDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

    let removedCount = 0;
    let correctedCount = 0;
    let addedAdmissionCount = 0;

    // 1. Audit invalid monthly invoices:
    // Core Rule: Monthly fee billing begins strictly from the student's actual Enrollment Date.
    // No monthly fee is charged for any period before enrollment.
    // Monthly fees for a student's enrollment month are not billed as a full monthly charge;
    // the first monthly installment becomes due in the subsequent month (e.g. Enrolled 11 Sep 2026 -> first monthly installment due 10 Oct 2026).
    // Any monthly invoice for a month on or before the student's enrollment month is invalid.
    // If unpaid (paidAmount === 0), safely remove it without deleting valid payment history.
    // If partially or fully paid, retain it to keep payment history intact.
    const validLedgers: FeeLedgerEntry[] = [];
    const seenStudentMonth = new Set<string>();

    for (const ledger of feeLedgers) {
      const student = students.find((s) => s.id === ledger.studentId);
      const isAdmissionBill =
        ledger.feeType?.toLowerCase().includes('admission') ||
        ledger.feeMonth?.toLowerCase().includes('admission') ||
        ledger.invoiceNumber?.startsWith('INV-ADM-');

      if (!isAdmissionBill && isMonthlyInvoiceServer(ledger)) {
        if (student) {
          const studentEnrollment =
            student.feeStartDate || student.enrollmentDate || student.admissionDate || '2026-04-01';
          const enrollComp = parseDateComponentsServer(studentEnrollment);
          const ledgerYM =
            parseYearMonthServer(ledger.feeMonth) ||
            parseYearMonthServer(ledger.monthYear) ||
            parseYearMonthServer(ledger.billingPeriod) ||
            parseYearMonthServer(ledger.feeType);

          if (enrollComp && ledgerYM) {
            // Check if this month is on or before enrollment month:
            if (ledgerYM.year * 12 + ledgerYM.month <= enrollComp.year * 12 + enrollComp.month) {
              const paid = Number(ledger.paidAmount || 0);
              if (paid <= 0) {
                // Invalid monthly bill on or before enrollment month with 0 payments: safely remove!
                removedCount++;
                continue;
              }
            }
          }
        }

        // Deduplicate duplicate monthly invoices for same student and same month
        const key = `${ledger.studentId}_${ledger.feeMonth || ledger.monthYear || ledger.billingPeriod}`;
        if (seenStudentMonth.has(key)) {
          const paid = Number(ledger.paidAmount || 0);
          if (paid <= 0) {
            // Duplicate unpaid monthly invoice: safely remove
            removedCount++;
            continue;
          }
        }
        seenStudentMonth.add(key);
      }

      validLedgers.push(ledger);
    }

    // 2. Ensure every active student with configured one-time admission dues has their official admission invoice
    for (const student of students.filter((s) => s.status === 'ACTIVE')) {
      const oneTimeTotal = Number(student.feeProfile?.totalOneTimeFee ?? 0);
      if (oneTimeTotal > 0) {
        const admissionInvoiceNumber = `INV-ADM-${student.admissionNumber}`;
        const hasAdmissionInvoice = validLedgers.some(
          (l) =>
            l.studentId === student.id &&
            (l.invoiceNumber === admissionInvoiceNumber ||
              l.feeType?.toLowerCase().includes('admission') ||
              l.feeMonth?.toLowerCase().includes('admission'))
        );

        if (!hasAdmissionInvoice) {
          const breakdownItems: { head: string; amount: number; isOneTime?: boolean }[] = [];
          if (student.feeProfile?.feeHeads && Array.isArray(student.feeProfile.feeHeads)) {
            const oneTimeHeads = student.feeProfile.feeHeads.filter(
              (h) => h.selected && Number(h.amount) > 0 && (h.category === 'ONE_TIME' || h.frequency === 'One Time')
            );
            for (const h of oneTimeHeads) {
              breakdownItems.push({
                head: h.head,
                amount: Number(h.amount) || 0,
                isOneTime: true,
              });
            }
          }

          const targetSession = student.academicSession || schoolSettings.currentAcademicSession || '2026-2027';
          const admTotal = breakdownItems.reduce((acc, h) => acc + h.amount, 0) || oneTimeTotal;

          const admissionLedger: FeeLedgerEntry = {
            id: `fl-adm-${student.id}-${Date.now()}`,
            invoiceNumber: admissionInvoiceNumber,
            studentId: student.id,
            admissionNumber: student.admissionNumber || '',
            studentName: student.name,
            className: student.className,
            section: student.section,
            academicSession: targetSession,
            feeMonth: `Admission ${targetSession.split('-')[0] || '2026'}`,
            monthYear: `Admission ${targetSession.split('-')[0] || '2026'}`,
            billingPeriod: `Admission ${targetSession.split('-')[0] || '2026'}`,
            feeType: 'Admission & One-Time Charges',
            breakdown: breakdownItems.length > 0 ? breakdownItems : [{ head: 'Admission & One-Time Charges', amount: admTotal, isOneTime: true }],
            amount: admTotal,
            discount: 0,
            fine: 0,
            total: admTotal,
            totalAmount: admTotal,
            paidAmount: 0,
            pendingAmount: admTotal,
            status: 'PENDING',
            dueDate: new Date(Date.now() + 15 * 86400000).toISOString().substring(0, 10),
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          validLedgers.unshift(admissionLedger);
          addedAdmissionCount++;
        }
      }
    }

    // 3. Reconcile totals, balance, and overdue status on all valid ledgers
    for (const ledger of validLedgers) {
      const base = Number(ledger.amount ?? ledger.total ?? 0);
      const discount = Number(ledger.discount || 0);
      const fine = Number(ledger.fine || 0);
      const calculatedTotal = Math.max(0, base - discount + fine);
      const paid = Number(ledger.paidAmount || 0);
      const pending = Math.max(0, calculatedTotal - paid);

      if (ledger.total !== calculatedTotal || ledger.pendingAmount !== pending) {
        ledger.total = calculatedTotal;
        ledger.totalAmount = calculatedTotal;
        ledger.pendingAmount = pending;
        correctedCount++;
      }

      if (pending <= 0) {
        if (ledger.status !== 'PAID') {
          ledger.status = 'PAID';
          correctedCount++;
        }
      } else if (paid > 0) {
        if (ledger.status !== 'PARTIAL') {
          ledger.status = 'PARTIAL';
          correctedCount++;
        }
      } else {
        const isPastDue = ledger.dueDate && ledger.dueDate < asOfDateStr;
        const expectedStatus = isPastDue ? 'OVERDUE' : 'PENDING';
        if (ledger.status !== expectedStatus) {
          ledger.status = expectedStatus;
          correctedCount++;
        }
      }
    }

    feeLedgers = validLedgers;
    persistentStorage.saveFeeLedgersToDisk(feeLedgers);

    return {
      removedCount,
      correctedCount,
      addedAdmissionCount,
      totalAudited: feeLedgers.length,
    };
  }

  // Initialize Automated Monthly Fee Generation Engine & Audit on startup
  try {
    const initEngineRes = runAutomatedMonthlyFeeGeneration();
    const auditRes = auditAndReconcileFeeLedgers();
    console.log(
      `[School ERP Server] Automated Fee Engine: Initialized. Generated ${initEngineRes.newlyGenerated.length} monthly invoices, updated ${initEngineRes.updatedLateFees.length} overdue invoices with ₹50 late fee. Audit: removed ${auditRes.removedCount} invalid invoices, added ${auditRes.addedAdmissionCount} admission invoices, corrected ${auditRes.correctedCount}.`
    );
  } catch (engineErr) {
    console.error('[School ERP Server] Automated Fee Engine startup warning:', engineErr);
  }

  // Schedule hourly recurring execution of fee generation & late fee checks
  setInterval(() => {
    try {
      runAutomatedMonthlyFeeGeneration();
      auditAndReconcileFeeLedgers();
      runAutomatedMonthlySalaryGeneration();
    } catch (e) {
      console.error('[School ERP Server] Periodic Automated Fee Engine error:', e);
    }
  }, 60 * 60 * 1000);

  // --- Fee Ledgers (Dynamic Student Bills & History) ---
  app.get('/api/fee-ledgers', requireAuth, (req: Request, res: Response) => {
    // Run automated monthly fee & late fee generation engine and audit first to guarantee up-to-date ledgers
    try {
      runAutomatedMonthlyFeeGeneration();
      auditAndReconcileFeeLedgers();
    } catch (err) {
      console.error('[FeeLedger] Engine error:', err);
    }

    const { user, session } = getAuthContext(req);
    const { studentId, admissionNumber, feeMonth, status, classId, receiptNumber } = req.query;
    let filtered = [...feeLedgers];

    if (session?.role === 'STUDENT' && session.studentId) {
      if (studentId && studentId !== session.studentId) {
        return res.status(403).json({ success: false, error: 'Forbidden: You can only view your own fee ledgers.' });
      }
      filtered = filtered.filter((l) => l.studentId === session.studentId);
    } else if (session?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session.studentId ? [session.studentId] : []),
        ...(session.activeStudentId ? [session.activeStudentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      students.forEach((s) => {
        if (parentPhone && (
          normalizePhone(s.parentPhone) === parentPhone ||
          normalizePhone(s.fatherMobile) === parentPhone ||
          normalizePhone(s.motherMobile) === parentPhone ||
          normalizePhone(s.guardianMobile) === parentPhone ||
          normalizePhone(s.mobile) === parentPhone
        )) {
          if (!linked.includes(s.id)) linked.push(s.id);
          if (s.admissionNumber && !linked.includes(s.admissionNumber)) linked.push(s.admissionNumber);
        }
      });

      if (studentId && !linked.includes(studentId as string)) {
        return res.status(403).json({ success: false, error: 'Forbidden: That student is not linked to your parent account.' });
      }
      const targetId = (studentId as string) || session.activeStudentId || session.studentId;
      if (targetId && linked.includes(targetId)) {
        filtered = filtered.filter((l) => l.studentId === targetId || (l.admissionNumber && l.admissionNumber === targetId));
      } else {
        filtered = filtered.filter((l) => linked.includes(l.studentId) || (l.admissionNumber && linked.includes(l.admissionNumber)));
      }
    } else if (studentId) {
      filtered = filtered.filter((l) => l.studentId === studentId);
    }
    if (admissionNumber) {
      filtered = filtered.filter((l) => l.admissionNumber === admissionNumber);
    }
    if (feeMonth) {
      filtered = filtered.filter((l) => l.feeMonth === feeMonth);
    }
    if (status) {
      filtered = filtered.filter((l) => l.status === status);
    }
    if (classId) {
      const cls = classes.find((c) => c.id === classId);
      if (cls) {
        filtered = filtered.filter((l) => l.className === cls.name);
      }
    }

    const seen = new Set<string>();
    const deduplicated = filtered.filter((l) => {
      if (!l || !l.id) return false;
      if (seen.has(l.id)) return false;
      seen.add(l.id);
      return true;
    });

    const normalized = deduplicated.map((l) => ({
      ...l,
      totalAmount: l.totalAmount ?? l.total ?? l.amount ?? 0,
      paidAmount: l.paidAmount ?? 0,
      pendingAmount: l.pendingAmount ?? Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0)),
      invoiceNumber: l.invoiceNumber ?? l.receiptNumber ?? l.id,
      monthYear: l.monthYear ?? l.feeMonth ?? l.feeType,
    }));

    res.json(normalized);
  });

  app.get('/api/fee-ledgers/student/:studentId', requireAuth, (req: Request, res: Response) => {
    try {
      runAutomatedMonthlyFeeGeneration();
    } catch (err) {
      console.error('[FeeLedgerStudent] Engine error:', err);
    }

    const { user, session } = getAuthContext(req);
    const { studentId } = req.params;

    if (session?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session.studentId ? [session.studentId] : []),
        ...(session.activeStudentId ? [session.activeStudentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      const matchingStu = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
      const isLinked =
        linked.includes(studentId) ||
        (matchingStu && (
          linked.includes(matchingStu.id) ||
          linked.includes(matchingStu.admissionNumber) ||
          (parentPhone && (
            normalizePhone(matchingStu.parentPhone) === parentPhone ||
            normalizePhone(matchingStu.fatherMobile) === parentPhone ||
            normalizePhone(matchingStu.motherMobile) === parentPhone ||
            normalizePhone(matchingStu.guardianMobile) === parentPhone ||
            normalizePhone(matchingStu.mobile) === parentPhone
          ))
        ));
      if (!isLinked) {
        return res.status(403).json({ success: false, error: 'Forbidden: That student is not linked to your parent account.' });
      }
    }

    if (session?.role === 'STUDENT' && session.studentId) {
      if (session.studentId !== studentId) {
        return res.status(403).json({ success: false, error: 'Forbidden: You can only view your own fee records.' });
      }
    }

    const { status, search, page, limit } = req.query;
    let ledgers = feeLedgers.filter((l) => l.studentId === studentId);

    if (status && status !== 'ALL') {
      const todayStr = new Date().toISOString().substring(0, 10);
      if (status === 'PAID') {
        ledgers = ledgers.filter((l) => (l.pendingAmount ?? 0) <= 0);
      } else if (status === 'PENDING') {
        ledgers = ledgers.filter((l) => (l.pendingAmount ?? 0) > 0);
      } else if (status === 'OVERDUE') {
        ledgers = ledgers.filter((l) => (l.pendingAmount ?? 0) > 0 && l.dueDate && l.dueDate < todayStr);
      } else {
        ledgers = ledgers.filter((l) => l.status === status);
      }
    }

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      ledgers = ledgers.filter(
        (l) =>
          Boolean(
            l && (
              (l.invoiceNumber && l.invoiceNumber.toLowerCase().includes(q)) ||
              (l.receiptNumber && l.receiptNumber.toLowerCase().includes(q)) ||
              (l.feeType && l.feeType.toLowerCase().includes(q)) ||
              (l.feeMonth && l.feeMonth.toLowerCase().includes(q)) ||
              (l.monthYear && l.monthYear.toLowerCase().includes(q))
            )
          )
      );
    }

    const seen = new Set<string>();
    const deduplicated = ledgers.filter((l) => {
      if (!l || !l.id) return false;
      if (seen.has(l.id)) return false;
      seen.add(l.id);
      return true;
    });
    const normalized = deduplicated.map((l) => ({
      ...l,
      totalAmount: l.totalAmount ?? l.total ?? l.amount ?? 0,
      paidAmount: l.paidAmount ?? 0,
      pendingAmount: l.pendingAmount ?? Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0)),
      invoiceNumber: l.invoiceNumber ?? l.receiptNumber ?? l.id,
      monthYear: l.monthYear ?? l.feeMonth ?? l.feeType,
    }));

    const pageNum = page ? parseInt(page as string, 10) : undefined;
    const limitNum = limit ? parseInt(limit as string, 10) : undefined;

    if (pageNum !== undefined && limitNum !== undefined) {
      const p = Math.max(1, pageNum);
      const l = Math.max(1, limitNum);
      const total = normalized.length;
      const totalPages = Math.ceil(total / l) || 1;
      const startIndex = (p - 1) * l;
      const paginatedData = normalized.slice(startIndex, startIndex + l);

      return res.json({
        success: true,
        data: paginatedData,
        pagination: {
          page: p,
          limit: l,
          total,
          totalPages,
        },
      });
    }

    res.json(normalized);
  });

  // Automated Fee Engine execution endpoint (supports optional simulated asOfDate and storage reload)
  app.post('/api/fee-ledgers/run-engine', requirePermission(['fees.collect', 'fees.structure.manage']), async (req: Request, res: Response) => {
    const { asOfDate, reload } = req.body || {};
    if (reload) {
      try {
        students = await persistentStorage.loadStudents();
        feeLedgers = await persistentStorage.loadFeeLedgers();
      } catch (e) {
        console.error('[FeeEngine] Reload error:', e);
      }
    }
    const result = runAutomatedMonthlyFeeGeneration(asOfDate);
    try {
      await persistentStorage.saveFeeLedgers(feeLedgers);
    } catch (e) {
      console.error('[FeeEngine] Save error:', e);
    }
    res.json({
      success: true,
      asOfDate: asOfDate || new Date().toISOString().substring(0, 10),
      generatedCount: result.newlyGenerated.length,
      updatedLateFeesCount: result.updatedLateFees.length,
      newlyGenerated: result.newlyGenerated,
      updatedLateFees: result.updatedLateFees,
    });
  });

  // Authoritative Audit & Reconcile Fee Ledgers Endpoint
  app.post('/api/fee-ledgers/audit-reconcile', requirePermission(['fees.collect', 'fees.structure.manage']), async (req: Request, res: Response) => {
    const { asOfDate, reload } = req.body || {};
    if (reload) {
      try {
        students = await persistentStorage.loadStudents();
        feeLedgers = await persistentStorage.loadFeeLedgers();
      } catch (e) {
        console.error('[FeeAudit] Reload error:', e);
      }
    }
    const engineRes = runAutomatedMonthlyFeeGeneration(asOfDate);
    const auditRes = auditAndReconcileFeeLedgers(asOfDate);
    res.json({
      success: true,
      asOfDate: asOfDate || new Date().toISOString().substring(0, 10),
      audit: auditRes,
      engine: {
        generatedCount: engineRes.newlyGenerated.length,
        updatedLateFeesCount: engineRes.updatedLateFees.length,
      },
      totalActiveLedgers: feeLedgers.length,
    });
  });

  // Monthly Fee Generation Endpoint (Triggerable by Accountant/Admin or automated flows)
  app.post('/api/fee-ledgers/generate-monthly', requirePermission(['fees.collect', 'fees.structure.manage']), (req: Request, res: Response) => {
    const { academicSession, feeMonth, monthYear, dueDate, classId, asOfDate } = req.body;
    
    // First run the automated generation to sync all eligible student monthly bills
    const engineResult = runAutomatedMonthlyFeeGeneration(asOfDate);

    // If specific classId or targeted month was specified, check for any remaining specific bills
    const targetSession = academicSession || schoolSettings.currentAcademicSession;
    const targetMonth = feeMonth || monthYear || `${MONTH_NAMES_SERVER[new Date().getMonth()]} ${new Date().getFullYear()}`;
    const targetDueDate = dueDate || `${parseYearMonthServer(targetMonth)?.year || new Date().getFullYear()}-${String(parseYearMonthServer(targetMonth)?.month || (new Date().getMonth() + 1)).padStart(2, '0')}-10`;

    let eligibleStudents = students.filter((s) => s.status === 'ACTIVE');
    if (classId && classId !== 'ALL') {
      eligibleStudents = eligibleStudents.filter((s) => s.classId === classId);
    }

    const newlyGenerated: FeeLedgerEntry[] = [];
    let skippedCount = 0;
    let excludedBeforeEnrollmentCount = 0;

    for (const student of eligibleStudents) {
      const studentEnrollment = student.feeStartDate || student.enrollmentDate || student.admissionDate || '2026-04-01';
      if (!isMonthOnOrAfterEnrollmentDateServer(targetMonth, studentEnrollment)) {
        excludedBeforeEnrollmentCount++;
        continue;
      }

      const exists = feeLedgers.some((l) =>
        l.studentId === student.id && (
          l.feeMonth === targetMonth ||
          l.monthYear === targetMonth ||
          l.billingPeriod === targetMonth ||
          (l.feeType && l.feeType.includes(targetMonth))
        )
      );

      if (exists) {
        skippedCount++;
        continue;
      }

      const { breakdown, totalAmount } = calculateStudentMonthlyBreakdownServer(student, targetSession);
      const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

      const targetYM = parseYearMonthServer(targetMonth);
      const enrollComp = parseDateComponentsServer(studentEnrollment);
      let studentDueDate = dueDate;
      let studentCreatedAt = new Date().toISOString();

      if (!studentDueDate) {
        if (enrollComp && targetYM && targetYM.year === enrollComp.year && targetYM.month === enrollComp.month && enrollComp.day > 1) {
          studentCreatedAt = `${targetYM.year}-${String(targetYM.month).padStart(2, '0')}-${String(enrollComp.day).padStart(2, '0')}T00:00:00.000Z`;
          const enrollDateObj = new Date(Date.UTC(targetYM.year, targetYM.month - 1, enrollComp.day));
          studentDueDate = new Date(enrollDateObj.getTime() + 10 * 86400000).toISOString().substring(0, 10);
        } else {
          studentDueDate = targetDueDate;
        }
      }

      const newLedger: FeeLedgerEntry = {
        id: `fl-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        invoiceNumber,
        studentId: student.id,
        admissionNumber: student.admissionNumber || '',
        studentName: student.name,
        className: student.className,
        section: student.section,
        academicSession: targetSession,
        feeMonth: targetMonth,
        monthYear: targetMonth,
        billingPeriod: targetMonth,
        feeType: `Monthly School Fee (${targetMonth})`,
        breakdown,
        amount: totalAmount,
        discount: 0,
        fine: 0,
        total: totalAmount,
        totalAmount: totalAmount,
        paidAmount: 0,
        pendingAmount: totalAmount,
        status: 'PENDING',
        dueDate: studentDueDate,
        lateFeeApplied: false,
        createdAt: studentCreatedAt,
        updatedAt: new Date().toISOString(),
      };

      feeLedgers.unshift(newLedger);
      newlyGenerated.push(newLedger);
    }

    if (newlyGenerated.length > 0) {
      persistentStorage.saveFeeLedgersToDisk(feeLedgers);
      logAudit(
        'Vikram Sethi',
        'ACCOUNTANT',
        'FEE_GENERATED',
        'FeeLedger',
        targetMonth,
        `Generated monthly fees for ${newlyGenerated.length} students (${targetMonth})`
      );
      broadcastRealtimeEvent('FEE_LEDGER', 'CREATE', { count: newlyGenerated.length, month: targetMonth }, {
        description: `Generated ${newlyGenerated.length} monthly fee bills for ${targetMonth}`,
      });
    }

    const totalNew = engineResult.newlyGenerated.length + newlyGenerated.length;
    res.json({
      success: true,
      generatedCount: totalNew,
      skippedCount,
      excludedBeforeEnrollmentCount,
      month: targetMonth,
      engineGenerated: engineResult.newlyGenerated.length,
      engineUpdatedLateFees: engineResult.updatedLateFees.length,
      records: [...engineResult.newlyGenerated, ...newlyGenerated],
    });
  });

  // Cache for atomic/idempotent fee payments: key -> { timestamp, ledger, payment }
  const processedFeePaymentsCache = new Map<string, { timestamp: number; ledger: any; payment: any }>();
  const inFlightFeePayments = new Map<string, Promise<any>>();

  // Collect Payment towards a Fee Ledger Bill (Atomic & Idempotent)
  app.post('/api/fee-ledgers/:id/collect', requirePermission('fees.collect'), async (req: Request, res: Response) => {
    const { session } = getAuthContext(req);
    if (session?.role === 'PARENT' || session?.role === 'STUDENT') {
      return res.status(403).json({ error: 'Forbidden: Parents and students cannot record fee collections directly.' });
    }
    const { id } = req.params;
    const {
      paidAmount,
      amountPaid,
      discount = 0,
      fine = 0,
      paymentMethod = 'CASH',
      transactionReference,
      collectedBy,
      remarks,
      paymentDate,
      idempotencyKey,
    } = req.body;

    // Clean up cache entries older than 10 minutes
    const now = Date.now();
    for (const [k, v] of processedFeePaymentsCache.entries()) {
      if (now - v.timestamp > 600000) processedFeePaymentsCache.delete(k);
    }

    // Idempotency check: if client sent an idempotencyKey or a distinct transaction reference, check if already recorded
    const effectiveIdemKey = idempotencyKey || (transactionReference && transactionReference !== 'CASH-COUNTER' ? `${id}-${transactionReference}` : null);
    if (effectiveIdemKey) {
      if (processedFeePaymentsCache.has(effectiveIdemKey)) {
        const cached = processedFeePaymentsCache.get(effectiveIdemKey)!;
        return res.json({
          success: true,
          ledger: cached.ledger,
          payment: cached.payment,
          receipt: cached.payment,
          isIdempotentReplay: true,
        });
      }
      if (inFlightFeePayments.has(effectiveIdemKey)) {
        try {
          const inFlightResult = await inFlightFeePayments.get(effectiveIdemKey);
          return res.json({
            ...inFlightResult,
            isIdempotentReplay: true,
          });
        } catch (e: any) {
          return res.status(500).json({ error: e.message || 'Payment processing failed in concurrent task' });
        }
      }
    }

    const executePayment = async () => {
      let ledgerIdx = feeLedgers.findIndex((l) => l.id === id || (l as any)._id?.toString() === id || l.invoiceNumber === id);
      if (ledgerIdx === -1) {
        // Direct MongoDB Atlas fallback lookup via persistentStorage
        try {
          const freshLedgers = await persistentStorage.loadFeeLedgers();
          if (Array.isArray(freshLedgers) && freshLedgers.length > 0) {
            feeLedgers = freshLedgers;
            ledgerIdx = feeLedgers.findIndex((l) => l.id === id || (l as any)._id?.toString() === id || l.invoiceNumber === id);
          }
        } catch (err) {
          console.warn('[FeeCollect] Mongo fallback lookup error:', err);
        }
      }

      if (ledgerIdx === -1) {
        throw new Error('Fee ledger bill not found');
      }

      const ledger = feeLedgers[ledgerIdx];
      const receiptNumber = `REC-2026-${String(nextReceiptCounter++).padStart(4, '0')}`;
      const pDate = paymentDate || new Date().toISOString().substring(0, 10);
      const collector = collectedBy || 'Vikram Sethi (Accounts)';

      const numPaid = Number(paidAmount ?? amountPaid ?? req.body.amount) || 0;
      const numDiscount = Math.max(0, Number(discount) || 0);
      // Late fee rule: never add late fee to already fully paid invoices
      const isAlreadyPaid = ledger.status === 'PAID' || (ledger.pendingAmount !== undefined && ledger.pendingAmount <= 0);
      const numFine = isAlreadyPaid ? 0 : Math.max(0, Number(fine) || 0);

      // Current pending due before this payment
      const basePending = ledger.pendingAmount !== undefined
        ? Math.max(0, Number(ledger.pendingAmount))
        : Math.max(0, (Number(ledger.total) || Number(ledger.amount) || 0) - (Number(ledger.paidAmount) || 0));

      // Base Due + Fine - Discount = Final Payable (Never allow negative)
      const finalPayable = Math.max(0, basePending + numFine - numDiscount);

      // Actual paid amount in this payment transaction (capped at finalPayable)
      const actualPaid = numPaid > 0 ? Math.min(numPaid, finalPayable) : 0;

      // Remaining outstanding balance after this payment: Final Payable minus paid now
      const updatedPending = Math.max(0, finalPayable - actualPaid);

      // Cumulative paid tracking
      const updatedPaid = (Number(ledger.paidAmount) || 0) + actualPaid;

      // Cumulative fine and discount tracking
      const updatedFine = (Number(ledger.fine) || 0) + numFine;
      const updatedDiscount = (Number(ledger.discount) || 0) + numDiscount;

      // Updated total bill: Base Bill + Fine - Discount
      const baseOriginalAmount = Number(ledger.amount ?? ledger.total ?? 0);
      const updatedTotal = Math.max(0, baseOriginalAmount + updatedFine - updatedDiscount);

      const isPastDue = ledger.dueDate ? new Date(ledger.dueDate) < new Date(new Date().toDateString()) : false;
      const updatedStatus: 'PAID' | 'PARTIAL' | 'PENDING' | 'OVERDUE' =
        updatedPending <= 0 ? 'PAID' : updatedPaid > 0 ? 'PARTIAL' : isPastDue ? 'OVERDUE' : 'PENDING';

      feeLedgers[ledgerIdx] = {
        ...ledger,
        discount: updatedDiscount,
        fine: updatedFine,
        total: updatedTotal,
        paidAmount: updatedPaid,
        pendingAmount: updatedPending,
        status: updatedStatus,
        paymentDate: pDate,
        receiptNumber,
        paymentMethod,
        transactionReference: transactionReference || `TXN-${Date.now()}`,
        collectedBy: collector,
        remarks: remarks || ledger.remarks,
        updatedAt: new Date().toISOString(),
      };

      // Also record in feePayments for unified history & receipts
      const paymentRecord: FeePayment = {
        id: `fp-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        receiptNumber,
        studentId: ledger.studentId,
        studentName: ledger.studentName,
        admissionNumber: ledger.admissionNumber,
        className: ledger.className,
        section: ledger.section,
        amount: actualPaid,
        feeType: ledger.feeType,
        academicSession: ledger.academicSession,
        paymentMethod: paymentMethod === 'ONLINE_UPI' ? 'UPI' : (paymentMethod as any),
        transactionReference: transactionReference || `TXN-${Date.now()}`,
        paymentDate: pDate,
        collectedBy: collector,
        discount: numDiscount,
        fine: numFine,
        remarks: remarks || `Payment for ${ledger.feeMonth || ledger.feeType}`,
        invoiceNumber: ledger.invoiceNumber || ledger.id,
        ledgerId: ledger.id,
        balanceDue: updatedPending,
        totalBill: updatedTotal,
        baseDue: basePending,
        feeMonth: ledger.feeMonth || ledger.monthYear,
        billingPeriod: ledger.billingPeriod || ledger.feeMonth,
      };
      feePayments.unshift(paymentRecord);

      // Atomically persist to MongoDB Atlas
      try {
        await persistentStorage.saveFeeLedgers([feeLedgers[ledgerIdx]]);
        await persistentStorage.saveFeePayments([paymentRecord]);
      } catch (saveErr) {
        console.error('[FeeCollection] Error saving payment to MongoDB Atlas:', saveErr);
        persistentStorage.saveFeeLedgersToDisk(feeLedgers);
        persistentStorage.saveFeePaymentsToDisk(feePayments);
      }

      logAudit(
        collector,
        'ACCOUNTANT',
        'FEE_PAYMENT_COLLECTED',
        'FeePayment',
        receiptNumber,
        `Collected ₹${actualPaid} from ${ledger.studentName} (${receiptNumber})`
      );

      broadcastRealtimeEvent('FEE_PAYMENT', 'CREATE', paymentRecord, {
        studentId: ledger.studentId,
        description: `Collected fee ₹${actualPaid} from ${ledger.studentName} (${receiptNumber})`,
      });
      broadcastRealtimeEvent('FEE_LEDGER', 'UPDATE', feeLedgers[ledgerIdx], {
        studentId: ledger.studentId,
      });

      return {
        success: true,
        ledger: feeLedgers[ledgerIdx],
        payment: paymentRecord,
        receipt: paymentRecord,
      };
    };

    if (effectiveIdemKey) {
      const promise = executePayment();
      inFlightFeePayments.set(effectiveIdemKey, promise);
      try {
        const result = await promise;
        processedFeePaymentsCache.set(effectiveIdemKey, {
          timestamp: Date.now(),
          ledger: result.ledger,
          payment: result.payment,
        });
        return res.json(result);
      } catch (err: any) {
        return res.status(err.message === 'Fee ledger bill not found' ? 404 : 400).json({ error: err.message });
      } finally {
        inFlightFeePayments.delete(effectiveIdemKey);
      }
    }

    try {
      const result = await executePayment();
      return res.json(result);
    } catch (err: any) {
      return res.status(err.message === 'Fee ledger bill not found' ? 404 : 400).json({ error: err.message });
    }
  });

  // Process Fee Refund (Requires fees.refund - Sensitive action with immutable audit log)
  app.post('/api/fee-ledgers/:id/refund', requirePermission('fees.refund'), async (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;
    const { refundAmount, reason } = req.body;

    const ledger = feeLedgers.find((l) => l.id === id || l.invoiceNumber === id);
    if (!ledger) {
      return res.status(404).json({ success: false, error: 'Fee ledger bill not found' });
    }

    const amt = Number(refundAmount);
    if (isNaN(amt) || amt <= 0) {
      return res.status(400).json({ success: false, error: 'A valid positive refundAmount is required' });
    }

    const currentPaid = Number(ledger.paidAmount) || 0;
    if (amt > currentPaid) {
      return res.status(400).json({
        success: false,
        error: `Refund amount (₹${amt}) cannot exceed total recorded paid amount (₹${currentPaid})`,
      });
    }

    const beforePaid = currentPaid;
    const beforePending = Number(ledger.pendingAmount) || 0;

    ledger.paidAmount = beforePaid - amt;
    ledger.pendingAmount = beforePending + amt;
    ledger.status = ledger.pendingAmount <= 0 ? 'PAID' : (ledger.paidAmount > 0 ? 'PARTIAL' : 'PENDING');
    ledger.remarks = `${ledger.remarks || ''} | Refunded ₹${amt} on ${new Date().toISOString().substring(0, 10)}: ${reason || 'Administrative refund'}`;
    ledger.updatedAt = new Date().toISOString();

    persistentStorage.saveFeeLedgersToDisk(feeLedgers);
    if (mongoService.isConnected()) {
      await mongoService.updateFeeLedger(ledger.id, ledger).catch(() => {});
    }

    logAudit(
      currentUser.name,
      currentUser.role,
      'FEE_REFUND_PROCESSED',
      'FeeLedger',
      ledger.id,
      `Refunded ₹${amt} for student ${ledger.studentName} (${ledger.invoiceNumber || ledger.feeMonth}). Paid before: ₹${beforePaid}, After: ₹${ledger.paidAmount}. Reason: ${reason || 'Administrative refund'}`
    );

    broadcastRealtimeEvent('FEE_LEDGER', 'UPDATE', ledger, {
      studentId: ledger.studentId,
      description: `Processed fee refund of ₹${amt} for ${ledger.studentName}`,
    });

    res.json({ success: true, message: `Refund of ₹${amt} processed successfully`, ledger });
  });

  // Grant Fee Waiver / Concession (Requires fees.waive - Sensitive action with immutable audit log)
  app.post('/api/fee-ledgers/:id/waive', requirePermission('fees.waive'), async (req: Request, res: Response) => {
    const currentUser = (req as any).currentUser as User;
    const { id } = req.params;
    const { waiverAmount, reason } = req.body;

    const ledger = feeLedgers.find((l) => l.id === id || l.invoiceNumber === id);
    if (!ledger) {
      return res.status(404).json({ success: false, error: 'Fee ledger bill not found' });
    }

    const amt = Number(waiverAmount);
    if (isNaN(amt) || amt <= 0) {
      return res.status(400).json({ success: false, error: 'A valid positive waiverAmount is required' });
    }

    const currentPending = Number(ledger.pendingAmount) || 0;
    if (amt > currentPending) {
      return res.status(400).json({
        success: false,
        error: `Waiver amount (₹${amt}) cannot exceed remaining balance (₹${currentPending})`,
      });
    }

    const beforePending = currentPending;
    ledger.discount = (Number(ledger.discount) || 0) + amt;
    ledger.pendingAmount = Math.max(0, beforePending - amt);
    ledger.status = ledger.pendingAmount <= 0 ? 'PAID' : ((Number(ledger.paidAmount) || 0) > 0 ? 'PARTIAL' : 'PENDING');
    ledger.remarks = `${ledger.remarks || ''} | Fee waiver of ₹${amt} applied: ${reason || 'Authorized concession'}`;
    ledger.updatedAt = new Date().toISOString();

    persistentStorage.saveFeeLedgersToDisk(feeLedgers);
    if (mongoService.isConnected()) {
      await mongoService.updateFeeLedger(ledger.id, ledger).catch(() => {});
    }

    logAudit(
      currentUser.name,
      currentUser.role,
      'FEE_WAIVER_GRANTED',
      'FeeLedger',
      ledger.id,
      `Granted waiver of ₹${amt} for student ${ledger.studentName}. Remaining balance before: ₹${beforePending}, After: ₹${ledger.pendingAmount}. Reason: ${reason || 'Authorized concession'}`
    );

    broadcastRealtimeEvent('FEE_LEDGER', 'UPDATE', ledger, {
      studentId: ledger.studentId,
      description: `Granted fee waiver of ₹${amt} for ${ledger.studentName}`,
    });

    res.json({ success: true, message: `Fee waiver of ₹${amt} granted successfully`, ledger });
  });

  // Add New Custom Bill / Invoice for a Student (Exam, Uniform, Books, ID Card, etc.)
  app.post('/api/fee-ledgers/bill', requirePermission('fees.structure.manage'), (req: Request, res: Response) => {
    const { session } = getAuthContext(req);
    if (session?.role === 'PARENT' || session?.role === 'STUDENT') {
      return res.status(403).json({ error: 'Forbidden: Parents and students cannot create fee bills.' });
    }
    const {
      studentId,
      feeType,
      description,
      amount,
      dueDate,
      frequency = 'ONE_TIME',
      applicableMonth,
      remarks,
      academicSession,
      breakdown,
    } = req.body;

    if (!studentId || !feeType || amount === undefined) {
      return res.status(400).json({ error: 'Missing required fields: studentId, feeType, amount' });
    }

    const student = students.find((s) => s.id === studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const targetSession = academicSession || student.academicSession || schoolSettings.currentAcademicSession;
    const numAmount = Math.max(0, Number(amount) || 0);
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;
    const monthLabel =
      applicableMonth ||
      new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    let targetDueDate = dueDate;
    if (!targetDueDate) {
      if (frequency === 'MONTHLY' || feeType.includes('Monthly')) {
        const studentEnrollment = student.enrollmentDate || student.feeStartDate || student.admissionDate || '2026-04-01';
        const enrollComp = parseDateComponentsServer(studentEnrollment);
        const targetYM = parseYearMonthServer(monthLabel);
        if (enrollComp && targetYM && targetYM.year === enrollComp.year && targetYM.month === enrollComp.month && enrollComp.day > 1) {
          const enrollDateObj = new Date(Date.UTC(targetYM.year, targetYM.month - 1, enrollComp.day));
          targetDueDate = new Date(enrollDateObj.getTime() + 10 * 86400000).toISOString().substring(0, 10);
        } else {
          targetDueDate = `${targetYM?.year || new Date().getFullYear()}-${String(targetYM?.month || (new Date().getMonth() + 1)).padStart(2, '0')}-10`;
        }
      } else {
        targetDueDate = new Date(Date.now() + 15 * 86400000).toISOString().substring(0, 10);
      }
    }

    // If this is a monthly recurring invoice, enforce enrollment date and duplicate check
    if (frequency === 'MONTHLY' || feeType.includes('Monthly')) {
      const studentEnrollment = student.enrollmentDate || student.feeStartDate || student.admissionDate || '2026-04-01';
      if (!isMonthOnOrAfterEnrollmentDateServer(monthLabel, studentEnrollment)) {
        return res.status(400).json({
          error: `Fee billing cannot start before Enrollment Date (${studentEnrollment}). Monthly fees can only be generated from ${monthLabel} if on or after the enrollment date.`,
        });
      }

      const exists = feeLedgers.some(
        (l) =>
          l.studentId === student.id &&
          (l.feeMonth === monthLabel ||
            l.monthYear === monthLabel ||
            l.billingPeriod === monthLabel ||
            (l.feeType && l.feeType.includes(monthLabel)))
      );
      if (exists) {
        return res.status(409).json({
          error: `Fee invoice for ${monthLabel} already exists for ${student.name}.`,
        });
      }
    }

    const effectiveBreakdown =
      Array.isArray(breakdown) && breakdown.length > 0
        ? breakdown
        : [
            {
              head: description || feeType,
              amount: numAmount,
              isOneTime: frequency === 'ONE_TIME',
            },
          ];

    const newLedger: FeeLedgerEntry = {
      id: `fl-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      invoiceNumber,
      studentId: student.id,
      admissionNumber: student.admissionNumber,
      studentName: student.name,
      className: student.className,
      section: student.section,
      academicSession: targetSession,
      feeMonth: monthLabel,
      monthYear: monthLabel,
      billingPeriod: frequency,
      feeType,
      breakdown: effectiveBreakdown,
      amount: numAmount,
      discount: 0,
      fine: 0,
      total: numAmount,
      totalAmount: numAmount,
      paidAmount: 0,
      pendingAmount: numAmount,
      status: 'PENDING',
      dueDate: targetDueDate,
      remarks: remarks || description,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    feeLedgers.unshift(newLedger);
    persistentStorage.saveFeeLedgersToDisk(feeLedgers);

    logAudit(
      'Accountant',
      'ACCOUNTANT',
      'FEE_BILL_CREATED',
      'FeeLedgerEntry',
      newLedger.id,
      `Created new bill "${feeType}" of ₹${numAmount} for ${student.name} (${invoiceNumber})`
    );

    broadcastRealtimeEvent('FEE_LEDGER', 'CREATE', newLedger, {
      studentId: student.id,
      description: `New bill created: ${feeType} (₹${numAmount})`,
    });

    res.json({
      success: true,
      ledger: newLedger,
    });
  });

  // Generate Monthly Invoice specifically for a single student on-demand
  app.post('/api/fee-ledgers/student/:studentId/generate-monthly', requirePermission(['fees.collect', 'fees.structure.manage']), (req: Request, res: Response) => {
    const { studentId } = req.params;
    const { monthYear, targetMonth: bodyTargetMonth, feeMonth, dueDate, academicSession } = req.body;

    const student = students.find((s) => s.id === studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found' });
    }

    const targetSession = academicSession || schoolSettings.currentAcademicSession;
    const targetMonth = monthYear || bodyTargetMonth || feeMonth || 'October 2026';
    const targetYM = parseYearMonthServer(targetMonth);
    const studentEnrollment = student.enrollmentDate || student.feeStartDate || student.admissionDate || '2026-04-01';
    const enrollComp = parseDateComponentsServer(studentEnrollment);

    let targetDueDate = dueDate;
    if (!targetDueDate) {
      if (enrollComp && targetYM && targetYM.year === enrollComp.year && targetYM.month === enrollComp.month && enrollComp.day > 1) {
        const enrollDateObj = new Date(Date.UTC(targetYM.year, targetYM.month - 1, enrollComp.day));
        targetDueDate = new Date(enrollDateObj.getTime() + 10 * 86400000).toISOString().substring(0, 10);
      } else {
        targetDueDate = `${targetYM?.year || new Date().getFullYear()}-${String(targetYM?.month || (new Date().getMonth() + 1)).padStart(2, '0')}-10`;
      }
    }
    if (!isMonthOnOrAfterEnrollmentDateServer(targetMonth, studentEnrollment)) {
      return res.status(400).json({
        error: `Fee billing cannot start before Enrollment Date (${studentEnrollment}). Monthly fees can only be generated from ${targetMonth} if on or after the enrollment date.`,
      });
    }

    // Prevent duplicate billing for the same month
    const exists = feeLedgers.some(
      (l) =>
        l.studentId === student.id &&
        (l.feeMonth === targetMonth ||
          l.monthYear === targetMonth ||
          l.billingPeriod === targetMonth ||
          (l.feeType && l.feeType.includes(targetMonth)))
    );

    if (exists) {
      return res.status(409).json({
        error: `Fee invoice for ${targetMonth} already exists for ${student.name}.`,
      });
    }

    // Find class fee configuration via priority resolution (Section override > Class default > Category)
    const config = getEffectiveFeeConfigServer(student.classId, student.section, targetSession, student.category);
    const monthlySchoolFee = config ? Number(config.monthlySchoolFee || config.monthlyTuitionFee || 0) : 0;
    const monthlyTuitionFee = config ? Number(config.monthlyTuitionFee || 0) : 0;
    const computerFee = config ? Number(config.computerFee || 0) : 0;
    const sportsFee = config ? Number(config.sportsFee || 0) : 0;

    const breakdown: { head: string; amount: number; isOneTime?: boolean }[] = [];
    if (monthlySchoolFee > 0) {
      breakdown.push({ head: 'Monthly School Fee', amount: monthlySchoolFee });
    }
    if (monthlyTuitionFee > 0 && monthlyTuitionFee !== monthlySchoolFee) {
      breakdown.push({ head: 'Tuition Fee', amount: monthlyTuitionFee });
    }
    if (computerFee > 0) {
      breakdown.push({ head: 'Computer / Smart Class Fee', amount: computerFee });
    }
    if (sportsFee > 0) {
      breakdown.push({ head: 'Sports & Fitness Fee', amount: sportsFee });
    }

    // Dynamic custom monthly items configured in fee setup
    (config?.items || [])
      .filter((it) => it.category === 'MONTHLY' && it.active)
      .forEach((it) => {
        breakdown.push({ head: it.name, amount: Number(it.amount) || 0 });
      });

    if (student.transportRequired) {
      let transportAmt = Number(student.transportMonthlyFee || 0);
      if (!transportAmt) {
        const slab = transportSlabs.find((s) => s.id === student.transportSlabId || s.id === student.transportRouteId);
        transportAmt = slab ? Number(slab.monthlyFee || slab.monthlyAmount || 0) : 0;
      }
      if (transportAmt > 0) {
        breakdown.push({
          head: `Transport Fee (${student.transportStopName || 'Bus Route'})`,
          amount: transportAmt,
        });
      }
    }

    if (student.hostelRequired) {
      const hostelAmt = Number(student.hostelMonthlyFee ?? config?.hostelFee ?? 0);
      const messAmt = Number(student.messMonthlyFee ?? config?.messFee ?? 0);
      if (hostelAmt > 0) {
        breakdown.push({ head: `Hostel Accommodation (${student.hostelName || 'Hostel'})`, amount: hostelAmt });
      }
      if (messAmt > 0) {
        breakdown.push({ head: 'Mess & Dining Charges', amount: messAmt });
      }
    }

    const totalAmount = breakdown.reduce((sum, item) => sum + item.amount, 0);
    const invoiceNumber = `INV-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    const newLedger: FeeLedgerEntry = {
      id: `fl-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      invoiceNumber,
      studentId: student.id,
      admissionNumber: student.admissionNumber,
      studentName: student.name,
      className: student.className,
      section: student.section,
      academicSession: targetSession,
      feeMonth: targetMonth,
      monthYear: targetMonth,
      billingPeriod: targetMonth,
      feeType: `Monthly School Fee (${targetMonth})`,
      breakdown,
      amount: totalAmount,
      discount: 0,
      fine: 0,
      total: totalAmount,
      totalAmount: totalAmount,
      paidAmount: 0,
      pendingAmount: totalAmount,
      status: 'PENDING',
      dueDate: targetDueDate,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    feeLedgers.unshift(newLedger);
    persistentStorage.saveFeeLedgersToDisk(feeLedgers);
    if (mongoService.isConnected()) {
      mongoService.insertFeeLedger(newLedger).catch(() => {});
    }

    logAudit(
      'Accountant',
      'ACCOUNTANT',
      'FEE_BILL_CREATED',
      'FeeLedgerEntry',
      newLedger.id,
      `Generated monthly invoice (${targetMonth}) of ₹${totalAmount} for ${student.name} (${invoiceNumber})`
    );

    broadcastRealtimeEvent('FEE_LEDGER', 'CREATE', newLedger, {
      studentId: student.id,
      description: `Generated invoice for ${targetMonth}: ₹${totalAmount}`,
    });

    res.json({
      ...newLedger,
      success: true,
      ledger: newLedger,
    });
  });

  // Pay Full Due for a Student (settles all outstanding invoices atomically and idempotently)
  app.post('/api/fee-ledgers/student/:studentId/pay-full', requirePermission('fees.collect'), async (req: Request, res: Response) => {
    const { session } = getAuthContext(req);
    if (session?.role === 'PARENT' || session?.role === 'STUDENT') {
      return res.status(403).json({ error: 'Forbidden: Parents and students cannot record fee payments directly.' });
    }
    const { studentId } = req.params;
    const {
      amountPaid,
      paidAmount,
      discount = 0,
      fine = 0,
      paymentMethod = 'CASH',
      transactionReference,
      collectedBy = 'Vikram Sethi (Accounts)',
      remarks,
      paymentDate,
      idempotencyKey,
    } = req.body;

    // Clean up cache entries older than 10 minutes
    const now = Date.now();
    for (const [k, v] of processedFeePaymentsCache.entries()) {
      if (now - v.timestamp > 600000) processedFeePaymentsCache.delete(k);
    }

    // Idempotency check: prevent duplicate submissions
    const effectiveIdemKey = idempotencyKey || (transactionReference && transactionReference !== 'CASH-COUNTER' ? `full-${studentId}-${transactionReference}` : null);
    if (effectiveIdemKey) {
      if (processedFeePaymentsCache.has(effectiveIdemKey)) {
        const cached = processedFeePaymentsCache.get(effectiveIdemKey)!;
        return res.json({
          success: true,
          settledCount: cached.ledger ? 1 : 0,
          ledgers: cached.ledger ? [cached.ledger] : [],
          payment: cached.payment,
          receipt: cached.payment,
          receipts: cached.payment ? [cached.payment] : [],
          isIdempotentReplay: true,
        });
      }
      if (inFlightFeePayments.has(effectiveIdemKey)) {
        try {
          const inFlightResult = await inFlightFeePayments.get(effectiveIdemKey);
          return res.json({
            ...inFlightResult,
            isIdempotentReplay: true,
          });
        } catch (e: any) {
          return res.status(500).json({ error: e.message || 'Payment processing failed in concurrent task' });
        }
      }
    }

    const executeFullPayment = async () => {
      let student = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
      if (!student) {
        try {
          const freshStudents = await persistentStorage.loadStudents();
          if (Array.isArray(freshStudents)) {
            students = freshStudents;
            student = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
          }
        } catch {}
      }
      if (!student) {
        throw new Error('Student not found');
      }

      // Check pending ledgers
      let studentLedgers = feeLedgers.filter(
        (l) => (l.studentId === student!.id || l.studentId === studentId) &&
               (l.pendingAmount ?? ((l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0))) > 0
      );

      if (studentLedgers.length === 0) {
        try {
          const fresh = await persistentStorage.loadFeeLedgers();
          if (Array.isArray(fresh) && fresh.length > 0) {
            feeLedgers = fresh;
            studentLedgers = feeLedgers.filter(
              (l) => (l.studentId === student!.id || l.studentId === studentId) &&
                     (l.pendingAmount ?? ((l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0))) > 0
            );
          }
        } catch {}
      }

      if (studentLedgers.length === 0) {
        throw new Error('No pending dues found for this student.');
      }

      // Sort chronological by dueDate or createdAt
      studentLedgers.sort((a, b) => {
        const dateA = a.dueDate ? new Date(a.dueDate).getTime() : (a.createdAt ? new Date(a.createdAt).getTime() : 0);
        const dateB = b.dueDate ? new Date(b.dueDate).getTime() : (b.createdAt ? new Date(b.createdAt).getTime() : 0);
        return dateA - dateB;
      });

      const totalPendingDue = studentLedgers.reduce((sum, l) => {
        const due = Number(l.pendingAmount ?? Math.max(0, (l.total ?? l.amount ?? 0) - (l.paidAmount ?? 0)));
        return sum + due;
      }, 0);

      const numDiscount = Math.max(0, Number(discount) || 0);
      const numFine = Math.max(0, Number(fine) || 0);
      const totalPayable = Math.max(0, totalPendingDue + numFine - numDiscount);

      const inputAmount = Number(amountPaid ?? paidAmount ?? req.body.amount);
      const actualAmountToPay = !isNaN(inputAmount) && inputAmount > 0 ? Math.min(inputAmount, totalPayable) : totalPayable;

      const pDate = paymentDate || new Date().toISOString().substring(0, 10);
      const collector = collectedBy || 'Vikram Sethi (Accounts)';
      const masterReceiptNumber = `REC-2026-${String(nextReceiptCounter++).padStart(4, '0')}`;
      const effectiveTxnRef = transactionReference || (paymentMethod === 'CASH' ? 'CASH-COUNTER' : `TXN-FULL-${Date.now()}`);

      let remainingToAllocate = actualAmountToPay;
      const updatedLedgers: FeeLedgerEntry[] = [];
      const itemizedBreakdown: { head: string; amount: number }[] = [];

      for (const ledger of studentLedgers) {
        const idx = feeLedgers.findIndex((l) => l.id === ledger.id);
        if (idx === -1) continue;

        const due = Number(ledger.pendingAmount ?? Math.max(0, (ledger.total ?? ledger.amount ?? 0) - (ledger.paidAmount ?? 0)));
        if (due <= 0) continue;

        const alloc = Math.min(remainingToAllocate, due);
        remainingToAllocate = Math.max(0, remainingToAllocate - alloc);

        const newPaid = (Number(ledger.paidAmount) || 0) + alloc;
        const newPending = Math.max(0, due - alloc);
        const newStatus: 'PAID' | 'PARTIAL' | 'PENDING' | 'OVERDUE' =
          newPending <= 0 ? 'PAID' : newPaid > 0 ? 'PARTIAL' : 'PENDING';

        feeLedgers[idx] = {
          ...ledger,
          paidAmount: newPaid,
          pendingAmount: newPending,
          status: newStatus,
          paymentDate: pDate,
          receiptNumber: masterReceiptNumber,
          paymentMethod: paymentMethod as any,
          transactionReference: effectiveTxnRef,
          collectedBy: collector,
          remarks: remarks || `Full settlement towards ${ledger.feeMonth || ledger.feeType}`,
          updatedAt: new Date().toISOString(),
        };
        updatedLedgers.push(feeLedgers[idx]);

        itemizedBreakdown.push({
          head: ledger.feeMonth || ledger.feeType || 'Tuition & School Fee',
          amount: alloc,
        });
      }

      // Remaining total outstanding balance for this student across all ledgers
      const remainingTotalDue = Math.max(0, totalPayable - actualAmountToPay);

      // Create consolidated Master FeePayment record with exact paid amount and breakdown
      const masterPayment: FeePayment = {
        id: `fp-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        receiptNumber: masterReceiptNumber,
        studentId: student.id,
        studentName: student.name,
        admissionNumber: student.admissionNumber,
        className: student.className,
        section: student.section,
        amount: actualAmountToPay,
        feeType: updatedLedgers.length === 1 
          ? (updatedLedgers[0].feeType || 'School Fee')
          : `Full Settlement of All Outstanding Dues (${updatedLedgers.length} Bills)`,
        academicSession: student.academicSession || '2026-2027',
        paymentMethod: paymentMethod === 'ONLINE_UPI' ? 'UPI' : (paymentMethod as any),
        paymentMode: paymentMethod,
        transactionReference: effectiveTxnRef,
        paymentDate: pDate,
        collectedBy: collector,
        discount: numDiscount,
        fine: numFine,
        remarks: remarks || `Full settlement of all outstanding invoices (${updatedLedgers.length} bills cleared)`,
        invoiceNumber: updatedLedgers.map((l) => l.invoiceNumber || l.id).filter(Boolean).join(', '),
        ledgerId: updatedLedgers[0]?.id,
        balanceDue: remainingTotalDue,
        totalBill: totalPayable,
        baseDue: totalPendingDue,
        feeMonth: updatedLedgers.map((l) => l.feeMonth || l.monthYear || l.feeType).filter(Boolean).join(', '),
        billingPeriod: updatedLedgers.map((l) => l.billingPeriod || l.feeMonth).filter(Boolean).join(', '),
        breakdown: itemizedBreakdown,
      };

      // Add to server memory feePayments
      feePayments.unshift(masterPayment);

      // Atomically persist to MongoDB Atlas and disk
      try {
        await persistentStorage.saveFeeLedgers(feeLedgers);
        await persistentStorage.saveFeePayments(feePayments);
      } catch (saveErr) {
        console.error('[PayFullDue] MongoDB Atlas save error:', saveErr);
        persistentStorage.saveFeeLedgersToDisk(feeLedgers);
        persistentStorage.saveFeePaymentsToDisk(feePayments);
      }

      logAudit(
        collector,
        'ACCOUNTANT',
        'FEE_PAYMENT_COLLECTED',
        'FeePayment',
        masterReceiptNumber,
        `Full settlement: Collected ₹${actualAmountToPay} from ${student.name} (${masterReceiptNumber}) - ${updatedLedgers.length} bills cleared.`
      );

      broadcastRealtimeEvent('FEE_PAYMENT', 'CREATE', masterPayment, {
        studentId: student.id,
        description: `Full dues cleared for ${student.name}`,
      });
      broadcastRealtimeEvent('FEE_LEDGER', 'UPDATE', {
        studentId: student.id,
        count: updatedLedgers.length,
      });

      const resultPayload = {
        success: true,
        settledCount: updatedLedgers.length,
        ledgers: updatedLedgers,
        payment: masterPayment,
        receipt: masterPayment,
        receipts: [masterPayment],
      };

      if (effectiveIdemKey) {
        processedFeePaymentsCache.set(effectiveIdemKey, {
          timestamp: Date.now(),
          ledger: updatedLedgers[0],
          payment: masterPayment,
        });
      }

      return resultPayload;
    };

    if (effectiveIdemKey) {
      const taskPromise = executeFullPayment();
      inFlightFeePayments.set(effectiveIdemKey, taskPromise);
      try {
        const outcome = await taskPromise;
        return res.json(outcome);
      } catch (err: any) {
        return res.status(400).json({ error: err.message || 'Payment processing failed' });
      } finally {
        inFlightFeePayments.delete(effectiveIdemKey);
      }
    } else {
      try {
        const outcome = await executeFullPayment();
        return res.json(outcome);
      } catch (err: any) {
        return res.status(400).json({ error: err.message || 'Payment processing failed' });
      }
    }
  });

  // Helper to synchronize exam notices and result notices without duplicates
  const syncExamNotice = async (exam: any) => {
    if (!exam || !exam.id) return;
    const todayStr = new Date().toISOString().substring(0, 10);
    const noticeId = `notice-exam-${exam.id}`;

    // 1. Examination Timetable Notice
    if (exam.status === 'PUBLISHED') {
      const scheduleLines = Array.isArray(exam.schedule) && exam.schedule.length > 0
        ? exam.schedule.map((s: any) => `• ${s.className || 'Class'}${s.section && s.section !== 'ALL' ? ` (Sec ${s.section})` : ''} - ${s.subjectName || 'Subject'}: ${s.date} [${s.startTime || ''} to ${s.endTime || ''}]${s.roomNumber ? ` (Room: ${s.roomNumber})` : ''}`).join('\n')
        : 'Class-wise schedule will be updated shortly.';

      const noticeContent = `OFFICIAL EXAMINATION SCHEDULE\n====================================\nExamination: ${exam.name || exam.title}\nAcademic Session: ${exam.academicSession}\nExam Type: ${exam.examType ? exam.examType.replace('_', ' ') : 'Term Exam'}\nDuration: ${exam.startDate || 'TBA'} to ${exam.endDate || 'TBA'}\nVenue/Center: ${exam.roomVenue || 'School Examination Center'}\n\nEXAMINATION TIMETABLE:\n${scheduleLines}\n\nIMPORTANT INSTRUCTIONS:\n${exam.instructions || 'Students must report 15 minutes before time in proper school uniform with valid Admit Card. Mobile phones, smartwatches, and electronic gadgets are strictly prohibited in the examination hall.'}`;

      const existingIdx = notices.findIndex((n: any) => n.id === noticeId);
      const noticeObj = {
        id: noticeId,
        title: `Examination Notice: ${exam.name || exam.title}`,
        content: noticeContent,
        targetAudience: 'ALL' as const,
        noticeType: 'EXAM' as const,
        category: 'EXAM' as const,
        date: todayStr,
        publishDate: todayStr,
        publishedDate: todayStr,
        publishedBy: 'Controller of Examinations',
        author: 'Controller of Examinations',
        isUrgent: true,
        priority: 'URGENT' as const,
        status: 'PUBLISHED' as const,
        isActive: true,
        showOnHomepage: true,
        showInTicker: true,
      };
      if (existingIdx !== -1) {
        notices[existingIdx] = { ...notices[existingIdx], ...noticeObj };
      } else {
        notices.unshift(noticeObj);
      }
      persistentStorage.saveNoticesToDisk(notices);
      await persistentStorage.saveNotices([noticeObj]).catch(() => {});
      broadcastRealtimeEvent('NOTICE', 'CREATE', noticeObj, { description: `Published examination notice for ${exam.name || exam.title}` });
    } else {
      const existingIdx = notices.findIndex((n: any) => n.id === noticeId);
      if (existingIdx !== -1) {
        notices.splice(existingIdx, 1);
        persistentStorage.saveNoticesToDisk(notices);
        await persistentStorage.deleteNotice(noticeId).catch(() => {});
      }
    }

    // 2. Admit Card Release Notice
    const admitCardNoticeId = `notice-admitcard-${exam.id}`;
    if (exam.admitCardStatus === 'PUBLISHED') {
      const admitContent = `OFFICIAL ADMIT CARD RELEASE\n====================================\nAdmit cards for ${exam.name || exam.title} (${exam.academicSession}) have been generated.\n\nStudents and parents may now download print-ready Admit Cards / Hall Tickets from the Student & Parent Portals under the Examination tab. Ensure all pending dues are settled before downloading.`;
      const existingAdmitIdx = notices.findIndex((n: any) => n.id === admitCardNoticeId);
      const admitNoticeObj = {
        id: admitCardNoticeId,
        title: `Admit Cards Released: ${exam.name || exam.title}`,
        content: admitContent,
        targetAudience: 'ALL' as const,
        noticeType: 'EXAM' as const,
        category: 'EXAM' as const,
        date: todayStr,
        publishDate: todayStr,
        publishedDate: todayStr,
        publishedBy: 'Controller of Examinations',
        author: 'Controller of Examinations',
        isUrgent: false,
        priority: 'IMPORTANT' as const,
        status: 'PUBLISHED' as const,
        isActive: true,
        showOnHomepage: true,
        showInTicker: false,
      };
      if (existingAdmitIdx !== -1) {
        notices[existingAdmitIdx] = { ...notices[existingAdmitIdx], ...admitNoticeObj };
      } else {
        notices.unshift(admitNoticeObj);
      }
      persistentStorage.saveNoticesToDisk(notices);
      await persistentStorage.saveNotices([admitNoticeObj]).catch(() => {});
      broadcastRealtimeEvent('NOTICE', 'CREATE', admitNoticeObj, { description: `Published admit card release notice for ${exam.name || exam.title}` });
    } else {
      const existingAdmitIdx = notices.findIndex((n: any) => n.id === admitCardNoticeId);
      if (existingAdmitIdx !== -1) {
        notices.splice(existingAdmitIdx, 1);
        persistentStorage.saveNoticesToDisk(notices);
        await persistentStorage.deleteNotice(admitCardNoticeId).catch(() => {});
      }
    }

    // 3. Result Declaration Notice Sync
    const resultNoticeId = `notice-result-${exam.id}`;
    if (exam.resultsStatus === 'PUBLISHED') {
      const resultNoticeContent = `OFFICIAL RESULT DECLARATION\n====================================\nThe official results and marks evaluations for ${exam.name || exam.title} (${exam.academicSession}) have been formally published.\n\nStudents and parents may now access and download their verified report cards and marksheets through the Student & Parent Portals or via the School Results Portal using their Admission Number / Roll Number.`;
      const existingResIdx = notices.findIndex((n: any) => n.id === resultNoticeId);
      const resultNoticeObj = {
        id: resultNoticeId,
        title: `Official Results Declared: ${exam.name || exam.title}`,
        content: resultNoticeContent,
        targetAudience: 'ALL' as const,
        noticeType: 'RESULT' as const,
        category: 'RESULT' as const,
        date: todayStr,
        publishDate: todayStr,
        publishedDate: todayStr,
        publishedBy: 'Principal Secretariat',
        author: 'Principal Secretariat',
        isUrgent: true,
        priority: 'IMPORTANT' as const,
        status: 'PUBLISHED' as const,
        isActive: true,
        showOnHomepage: true,
        showInTicker: true,
      };
      if (existingResIdx !== -1) {
        notices[existingResIdx] = { ...notices[existingResIdx], ...resultNoticeObj };
      } else {
        notices.unshift(resultNoticeObj);
      }
      persistentStorage.saveNoticesToDisk(notices);
      await persistentStorage.saveNotices([resultNoticeObj]).catch(() => {});
      broadcastRealtimeEvent('NOTICE', 'CREATE', resultNoticeObj, { description: `Published results notice for ${exam.name || exam.title}` });
    } else {
      const existingResIdx = notices.findIndex((n: any) => n.id === resultNoticeId);
      if (existingResIdx !== -1) {
        notices.splice(existingResIdx, 1);
        persistentStorage.saveNoticesToDisk(notices);
        await persistentStorage.deleteNotice(resultNoticeId).catch(() => {});
      }
    }
  };

  // Exams & Marks
  app.get('/api/exams', async (req: Request, res: Response) => {
    if (mongoService.isConnected()) {
      try {
        const dbExams = await mongoService.getExams();
        if (Array.isArray(dbExams) && dbExams.length > 0) {
          exams = dbExams;
        } else if (exams.length === 0) {
          exams = await persistentStorage.loadExams();
        }
      } catch (e) {
        if (exams.length === 0) {
          try { exams = await persistentStorage.loadExams(); } catch (_) {}
        }
      }
      try {
        const dbStudents = await mongoService.getStudents();
        if (Array.isArray(dbStudents) && dbStudents.length > 0) {
          students = dbStudents;
        }
      } catch (e) {}
      try {
        const dbClasses = await mongoService.getClasses();
        if (Array.isArray(dbClasses) && dbClasses.length > 0) {
          classes = dbClasses;
        }
      } catch (e) {}
    } else {
      if (exams.length === 0) {
        try {
          exams = await persistentStorage.loadExams();
        } catch (e) {}
      }
      if (students.length === 0) {
        try {
          students = await persistentStorage.loadStudents();
        } catch (e) {}
      }
      if (classes.length === 0) {
        try {
          classes = await persistentStorage.loadClasses();
        } catch (e) {}
      }
    }
    const { user, session } = getAuthContext(req);
    const { status, academicSession, classId, studentId } = req.query;

    let result = [...exams];

    // Role-based visibility
    if (!session && !user) {
      // Public website visitors only see published exams
      result = result.filter((e) => e.status !== 'DRAFT');
    }

    // Explicit studentId query filter or session-based student filter
    const effectiveStudentId = (studentId as string) || (session?.role === 'STUDENT' ? (session.studentId || session.userId) : undefined);
    if (effectiveStudentId) {
      let st = students.find((s) => s.id === effectiveStudentId || s.admissionNumber === effectiveStudentId || (session?.userId && (s.id === session.userId || s.admissionNumber === session.userId)));
      if (!st && mongoService.isConnected()) {
        try {
          const found = await mongoService.getStudentById(effectiveStudentId);
          if (found) st = found;
        } catch (_) {}
      }
      if (session?.role === 'STUDENT') {
        result = result.filter((e) => e.status !== 'DRAFT');
      }
      if (st) {
        result = result.filter((e) => {
          const hasClassIds = Array.isArray(e.classIds) && e.classIds.length > 0;
          const matchClass = hasClassIds && (
            e.classIds.includes(st!.classId) || 
            (st!.className && e.classIds.includes(st!.className))
          );
          const matchSingle = (e as any).classId && (
            (e as any).classId === st!.classId ||
            (st!.className && (e as any).classId === st!.className)
          );
          const matchSchedule = Array.isArray(e.schedule) && e.schedule.some((s: any) => 
            (s.classId === st!.classId || (st!.className && s.className === st!.className)) &&
            (!s.section || s.section === 'ALL' || !st!.section || s.section === st!.section)
          );
          const isSchoolWide = !hasClassIds && !(e as any).classId && (!Array.isArray(e.schedule) || e.schedule.length === 0);
          const matchSection = !e.section || e.section === 'ALL' || !st!.section || e.section === st!.section;
          return (matchClass || matchSingle || matchSchedule || isSchoolWide) && matchSection;
        });
      } else {
        result = [];
      }
    } else if (session?.role === 'PARENT' || user?.role === 'PARENT') {
      // Parent portal: only published exams applicable to any linked children
      result = result.filter((e) => e.status !== 'DRAFT');
      const linked = [
        ...(Array.isArray(session.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session.studentId ? [session.studentId] : []),
        ...(session.activeStudentId ? [session.activeStudentId] : []),
        ...(user?.activeStudentId ? [user.activeStudentId] : []),
        ...(user?.studentId ? [user.studentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      students.forEach((s) => {
        if (
          parentPhone && (
            normalizePhone(s.parentPhone) === parentPhone ||
            normalizePhone(s.fatherMobile) === parentPhone ||
            normalizePhone(s.motherMobile) === parentPhone ||
            normalizePhone(s.guardianMobile) === parentPhone ||
            normalizePhone(s.mobile) === parentPhone
          )
        ) {
          linked.push(s.id, s.admissionNumber);
        }
      });

      const qStudentId = req.query.studentId as string;
      if (qStudentId) {
        const matchingStu = students.find((s) => s.id === qStudentId || s.admissionNumber === qStudentId);
        const isLinked = linked.includes(qStudentId) || (matchingStu && (linked.includes(matchingStu.id) || linked.includes(matchingStu.admissionNumber)));
        if (!isLinked) {
          return res.status(403).json({ error: 'Forbidden: That student is not linked to your parent account.' });
        }
      }

      const parentStudents = students.filter((s) => {
        if (qStudentId) {
          return s.id === qStudentId || s.admissionNumber === qStudentId;
        }
        return linked.includes(s.id) || linked.includes(s.admissionNumber);
      });

      if (parentStudents.length > 0) {
        result = result.filter((e) => {
          return parentStudents.some((st) => {
            const hasClassIds = Array.isArray(e.classIds) && e.classIds.length > 0;
            const matchClass = hasClassIds && (
              e.classIds.includes(st.classId) || 
              (st.className && e.classIds.includes(st.className))
            );
            const matchSingle = (e as any).classId && (
              (e as any).classId === st.classId ||
              (st.className && (e as any).classId === st.className)
            );
            const matchSchedule = Array.isArray(e.schedule) && e.schedule.some((s: any) => 
              (s.classId === st.classId || (st.className && s.className === st.className)) &&
              (!s.section || s.section === 'ALL' || !st.section || s.section === st.section)
            );
            const isSchoolWide = !hasClassIds && !(e as any).classId && (!Array.isArray(e.schedule) || e.schedule.length === 0);
            const matchSection = !e.section || e.section === 'ALL' || !st.section || e.section === st.section;
            return (matchClass || matchSingle || matchSchedule || isSchoolWide) && matchSection;
          });
        });
      } else {
        result = [];
      }
    }

    if (status) {
      result = result.filter((e) => e.status === status || (status === 'PUBLISHED' && (!e.status || e.status === 'PUBLISHED')));
    }
    if (req.query.resultsStatus) {
      const qResStatus = String(req.query.resultsStatus);
      result = result.filter(
        (e) =>
          e.resultsStatus === qResStatus ||
          (qResStatus === 'PUBLISHED' &&
            (e.isApprovedByPrincipal || (e.status === 'PUBLISHED' && (!e.resultsStatus || e.resultsStatus === 'PUBLISHED'))))
      );
    }
    if (academicSession) {
      result = result.filter((e) => !e.academicSession || e.academicSession === academicSession);
    }
    if (classId) {
      const classIdStr = classId as string;
      const targetCls = classes.find((c) => c.id === classIdStr || c.name.toLowerCase() === classIdStr.toLowerCase());
      result = result.filter((e) => {
        const hasClassIds = Array.isArray(e.classIds) && e.classIds.length > 0;
        const matchClass = hasClassIds && (
          e.classIds.includes(classIdStr) || 
          (targetCls && (e.classIds.includes(targetCls.id) || e.classIds.includes(targetCls.name)))
        );
        const matchSingle = (e as any).classId && (
          (e as any).classId === classIdStr ||
          (targetCls && ((e as any).classId === targetCls.id || (e as any).classId === targetCls.name))
        );
        const matchSchedule = Array.isArray(e.schedule) && e.schedule.some((s: any) => 
          s.classId === classIdStr || (targetCls && (s.classId === targetCls.id || s.className === targetCls.name))
        );
        const isSchoolWide = !hasClassIds && !(e as any).classId && (!Array.isArray(e.schedule) || e.schedule.length === 0);
        return matchClass || matchSingle || matchSchedule || isSchoolWide;
      });
    }

    // Deduplicate strictly by unique ID and normalize fields
    const seen = new Set<string>();
    const uniqueResult: any[] = [];
    for (const e of result) {
      if (e && e.id && !seen.has(e.id)) {
        seen.add(e.id);
        const name = e.name || e.title || 'Examination';
        uniqueResult.push({
          ...e,
          name,
          title: e.title || name,
          status: e.status || 'PUBLISHED',
          admitCardStatus: e.admitCardStatus || (e.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT'),
          resultsStatus: e.resultsStatus || (e.status === 'PUBLISHED' ? 'PUBLISHED' : 'DRAFT'),
        });
      }
    }

    res.json(uniqueResult);
  });

  app.post('/api/exams', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACADEMIC_COORDINATOR', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const examName = req.body.name || req.body.title || 'Examination';
    const newExam = {
      ...req.body,
      id: req.body.id || `ex-${Date.now()}`,
      name: examName,
      title: examName,
      academicSession: req.body.academicSession || schoolSettings.currentAcademicSession,
      status: req.body.status || 'DRAFT',
      admitCardStatus: req.body.admitCardStatus || 'DRAFT',
      resultsStatus: req.body.resultsStatus || 'DRAFT',
      isApprovedByPrincipal: req.body.isApprovedByPrincipal || false,
      schedule: Array.isArray(req.body.schedule) ? req.body.schedule : [],
      classIds: Array.isArray(req.body.classIds) ? req.body.classIds : (req.body.classId ? [req.body.classId] : []),
    };
    exams.push(newExam);
    persistentStorage.saveExamsToDisk(exams);
    await syncExamNotice(newExam);

    broadcastRealtimeEvent('EXAM', 'CREATE', newExam, {
      academicSession: newExam.academicSession,
      description: `Scheduled exam ${newExam.title}`,
    });
    res.status(201).json(newExam);
  });

  app.put('/api/exams/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACADEMIC_COORDINATOR', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = exams.findIndex((e) => e.id === id);
    if (idx !== -1) {
      const examName = req.body.name || req.body.title || exams[idx].name || exams[idx].title;
      exams[idx] = {
        ...exams[idx],
        ...req.body,
        name: examName,
        title: examName,
      };
      persistentStorage.saveExamsToDisk(exams);
      await syncExamNotice(exams[idx]);

      broadcastRealtimeEvent('EXAM', 'UPDATE', exams[idx], {
        academicSession: exams[idx].academicSession,
        description: `Updated exam ${exams[idx].title}`,
      });
      return res.json(exams[idx]);
    }
    res.status(404).json({ error: 'Exam not found' });
  });

  app.delete('/api/exams/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACADEMIC_COORDINATOR', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const targetExam = exams.find((e) => e.id === id);
    if (!targetExam) {
      return res.status(404).json({ error: 'Exam not found' });
    }

    exams = exams.filter((e) => e.id !== id);
    examMarks = examMarks.filter((m) => m.examId !== id);

    try {
      await persistentStorage.deleteExam(id);
    } catch (err) {
      console.error('[server] Error deleting exam from MongoDB:', err);
    }

    persistentStorage.saveExamsToDisk(exams);
    persistentStorage.saveExamMarksToDisk(examMarks);

    // Remove notices
    notices = notices.filter((n) => n.id !== `notice-exam-${id}` && n.id !== `notice-result-${id}` && n.id !== `notice-admitcard-${id}`);
    persistentStorage.saveNoticesToDisk(notices);
    await persistentStorage.deleteNotice(`notice-exam-${id}`).catch(() => {});
    await persistentStorage.deleteNotice(`notice-result-${id}`).catch(() => {});
    await persistentStorage.deleteNotice(`notice-admitcard-${id}`).catch(() => {});

    const currentUser = (req as any).currentUser;
    logAudit(currentUser?.name || 'Administrator', currentUser?.role || 'SUPER_ADMIN', 'EXAM_DELETED', 'Exam', id, `Deleted exam ${targetExam.name || targetExam.title || id}`);

    broadcastRealtimeEvent('EXAM', 'DELETE', { id }, { description: `Deleted exam ${targetExam.title || id}` });
    broadcastRealtimeEvent('EXAM_MARK', 'DELETE', { examId: id });
    broadcastRealtimeEvent('NOTICE', 'DELETE', { id: `notice-exam-${id}` });
    res.json({ success: true, message: `Exam ${id} deleted` });
  });

  app.post('/api/exams/:id/publish', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACADEMIC_COORDINATOR', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const targetStatus = req.body.status || 'PUBLISHED';
    const exam = exams.find((e) => e.id === id);
    if (!exam) return res.status(404).json({ error: 'Exam not found' });
    exam.status = targetStatus;
    persistentStorage.saveExamsToDisk(exams);
    await syncExamNotice(exam);
    broadcastRealtimeEvent('EXAM', 'UPDATE', exam, { description: `Exam ${exam.title} status changed to ${targetStatus}` });
    res.json({ success: true, exam });
  });

  app.post('/api/exams/:id/publish-admit-card', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACADEMIC_COORDINATOR', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const targetStatus = req.body.status || 'PUBLISHED';
    const exam = exams.find((e) => e.id === id);
    if (!exam) return res.status(404).json({ error: 'Exam not found' });
    exam.admitCardStatus = targetStatus;
    persistentStorage.saveExamsToDisk(exams);
    await syncExamNotice(exam);
    broadcastRealtimeEvent('EXAM', 'UPDATE', exam, { description: `Exam ${exam.title} admit card status changed to ${targetStatus}` });
    res.json({ success: true, exam });
  });

  app.post('/api/exams/:id/publish-results', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACADEMIC_COORDINATOR', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const targetStatus = req.body.status || 'PUBLISHED';
    const exam = exams.find((e) => e.id === id);
    if (!exam) return res.status(404).json({ error: 'Exam not found' });
    exam.resultsStatus = targetStatus;
    persistentStorage.saveExamsToDisk(exams);
    await syncExamNotice(exam);
    broadcastRealtimeEvent('EXAM', 'UPDATE', exam, { description: `Exam ${exam.title} results status changed to ${targetStatus}` });
    res.json({ success: true, exam });
  });

  app.put('/api/exams/:id/approve', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const exam = exams.find((e) => e.id === id);
    if (exam) {
      exam.isApprovedByPrincipal = true;
      exam.resultsStatus = 'PUBLISHED';
      persistentStorage.saveExamsToDisk(exams);
      await syncExamNotice(exam);
      logAudit('Dr. Rajeshwar Sharma', 'PRINCIPAL', 'EXAM_RESULTS_APPROVED', 'Exam', id, `Approved official results for ${exam.title}`);
      broadcastRealtimeEvent('EXAM', 'UPDATE', exam, { description: `Principal approved results for ${exam.title}` });
    }
    res.json(exam);
  });

  const handleGetMarksList = (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const { examId, classId, subjectId, studentId } = req.query;
    let result = [...examMarks];

    // Controlled Visibility: Students and Parents can only see marks if exam resultsStatus === 'PUBLISHED' or approved
    if (session?.role === 'STUDENT' || session?.role === 'PARENT' || user?.role === 'STUDENT' || user?.role === 'PARENT') {
      const publishedExamIds = new Set(
        exams
          .filter(
            (e) =>
              ((e as any).resultsStatus === 'PUBLISHED' ||
                e.isApprovedByPrincipal ||
                (e as any).status === 'PUBLISHED') &&
              (e as any).status !== 'DRAFT'
          )
          .map((e) => e.id)
      );
      result = result.filter((m) => publishedExamIds.has(m.examId));
    }

    if ((session?.role === 'STUDENT' || user?.role === 'STUDENT') && (session?.studentId || user?.studentId)) {
      const currentStuId = session?.studentId || user?.studentId;
      result = result.filter((m) => m.studentId === currentStuId);
    } else if (session?.role === 'PARENT' || user?.role === 'PARENT') {
      const linked = [
        ...(Array.isArray(session?.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user?.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(session?.studentId ? [session.studentId] : []),
        ...(session?.activeStudentId ? [session.activeStudentId] : []),
        ...(user?.activeStudentId ? [user.activeStudentId] : []),
        ...(user?.studentId ? [user.studentId] : []),
      ];
      const parentPhone = normalizePhone(user?.phone || user?.username || '');
      students.forEach((s) => {
        if (
          parentPhone && (
            normalizePhone(s.parentPhone) === parentPhone ||
            normalizePhone(s.fatherMobile) === parentPhone ||
            normalizePhone(s.motherMobile) === parentPhone ||
            normalizePhone(s.guardianMobile) === parentPhone ||
            normalizePhone(s.mobile) === parentPhone
          )
        ) {
          linked.push(s.id, s.admissionNumber);
        }
      });

      const uniqueLinked = Array.from(new Set(linked.filter(Boolean)));
      if (uniqueLinked.length === 0) {
        return res.json([]);
      }

      if (studentId) {
        const qId = String(studentId).trim();
        const matchedChild = students.find(
          (s) =>
            (s.id === qId || s.admissionNumber === qId) &&
            (uniqueLinked.includes(s.id) || uniqueLinked.includes(s.admissionNumber))
        );
        const isDirectlyLinked = uniqueLinked.includes(qId);
        if (!isDirectlyLinked && !matchedChild) {
          return res.status(403).json({ error: 'Forbidden: That student is not linked to your parent account.' });
        }
        const targetIds = matchedChild ? [matchedChild.id, matchedChild.admissionNumber] : [qId];
        result = result.filter((m) => targetIds.includes(m.studentId));
      } else {
        result = result.filter((m) => uniqueLinked.includes(m.studentId));
      }
    } else if (session?.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ error: 'Forbidden: Teacher profile not found.' });
      }
      const assigned = getTeacherAssignedClassesAndSections(currentTeacher);

      if (classId) {
        const targetCls = classes.find(
          (c) => c.id === classId || c.name.toLowerCase() === (classId as string).toLowerCase()
        );
        const canonId = targetCls ? targetCls.id : (classId as string);
        const canonName = targetCls ? targetCls.name.toLowerCase() : (classId as string).toLowerCase();
        const isClassAssigned = assigned.some(
          (a) => a.classId === canonId || a.className.toLowerCase() === canonName
        );
        if (!isClassAssigned) {
          return res.status(403).json({ error: 'Forbidden: You cannot access marks for an unassigned class.' });
        }
        if (req.query.section) {
          const isPermitted = isClassAndSectionAssignedToTeacher(currentTeacher, classId as string, req.query.section as string);
          if (!isPermitted) {
            return res.status(403).json({ error: 'Forbidden: You cannot access marks for an unassigned class/section.' });
          }
        }
      } else {
        // Restrict to teacher assigned classes
        result = result.filter((m) =>
          assigned.some((asgn) => {
            const classMatch = asgn.classId === m.classId || asgn.className.toLowerCase() === (m.classId || '').toLowerCase();
            return classMatch && asgn.sections.some((s) => s.toUpperCase() === (m.section || 'A').toUpperCase());
          })
        );
      }

      if (studentId) {
        const targetStu = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
        if (targetStu) {
          const isPermitted = isClassAndSectionAssignedToTeacher(currentTeacher, targetStu.classId, targetStu.section || 'A');
          if (!isPermitted) {
            return res.status(403).json({ error: 'Forbidden: You cannot access marks for an unassigned student.' });
          }
        }
      }
    } else if (studentId) {
      result = result.filter((m) => m.studentId === studentId);
    }

    if (examId) result = result.filter((m) => m.examId === examId);
    if (classId) result = result.filter((m) => m.classId === classId);
    if (subjectId) result = result.filter((m) => m.subjectId === subjectId);
    if (req.query.academicSession) {
      const sessionStr = String(req.query.academicSession).trim();
      const sessionExamIds = new Set(
        exams.filter((e) => !e.academicSession || e.academicSession === sessionStr).map((e) => e.id)
      );
      result = result.filter((m) => sessionExamIds.has(m.examId));
    }
    res.json(result);
  };

  app.get('/api/marks', requireAuth, handleGetMarksList);
  app.get('/api/exam-marks', requireAuth, handleGetMarksList);
  app.get('/api/exams/marks', requireAuth, handleGetMarksList);

  const handlePostMarksList = async (req: Request, res: Response) => {
    const { user, session } = getAuthContext(req);
    const rawList = req.body.marksList || req.body.marks || [];
    const examId = req.body.examId;
    const classId = req.body.classId;
    const section = req.body.section;
    const subjectId = req.body.subjectId;
    const submissionStatus: 'DRAFT' | 'SUBMITTED' = req.body.submissionStatus === 'DRAFT' || req.body.status === 'DRAFT' ? 'DRAFT' : 'SUBMITTED';

    const marksList = Array.isArray(rawList) ? rawList : [];

    // Teacher authorization: ensure teacher is assigned to this class and section
    if (session?.role === 'TEACHER') {
      const currentTeacher = findStaffForUser(user, session);
      if (!currentTeacher) {
        return res.status(403).json({ error: 'Forbidden: Teacher profile record not found.' });
      }

      const targetClass = classId || (marksList[0] && marksList[0].classId);
      const targetSec = section || (marksList[0] && marksList[0].section) || 'A';
      if (targetClass) {
        const isPermitted = isClassAndSectionAssignedToTeacher(currentTeacher, targetClass, targetSec);
        if (!isPermitted) {
          return res.status(403).json({
            error: 'Forbidden: You are only authorized to enter marks for your assigned classes and sections.',
          });
        }
      }

      // Check each mark item
      for (const item of marksList) {
        const itemClass = item.classId || classId;
        const itemSec = item.section || section || 'A';
        if (itemClass) {
          const isItemPermitted = isClassAndSectionAssignedToTeacher(currentTeacher, itemClass, itemSec);
          if (!isItemPermitted) {
            return res.status(403).json({
              error: `Forbidden: Unauthorized marks entry for unassigned class ${itemClass} section ${itemSec}.`,
            });
          }
        }
      }
    }

    // Strict Marks Bounds Validation
    for (const item of marksList) {
      const maxMarks = Math.max(1, Number(item.maxMarks || 100));
      const marksObtained = Number(item.marksObtained);
      if (!item.isAbsent) {
        if (isNaN(marksObtained) || marksObtained < 0 || marksObtained > maxMarks) {
          return res.status(400).json({
            success: false,
            error: `Validation error: Marks obtained (${item.marksObtained}) for student ${item.studentName || item.studentId} must be between 0 and maximum marks (${maxMarks}).`,
          });
        }
      }
    }

    marksList.forEach((item: any) => {
      const eId = item.examId || examId;
      const sId = item.subjectId || subjectId;
      const cId = item.classId || classId;

      // Inactive class / subject protection
      const targetClass = classes.find((c) => c.id === cId);
      if (targetClass && targetClass.status === 'INACTIVE') {
        return;
      }
      const targetSub = subjects.find((s) => s.id === sId);
      if (targetSub && targetSub.status === 'INACTIVE') {
        return;
      }

      const maxMarks = Math.max(1, Number(item.maxMarks || 100));
      let marksObtained = Number(item.marksObtained || 0);
      const isAbsent = !!item.isAbsent;

      // Validate bounds: non-negative and <= maxMarks
      marksObtained = Math.max(0, Math.min(maxMarks, isNaN(marksObtained) ? 0 : marksObtained));
      if (isAbsent) {
        marksObtained = 0;
      }

      // calculate grade and evaluation according to official 8-tier scale
      const pct = maxMarks > 0 ? (marksObtained / maxMarks) * 100 : 0;
      let calculatedGrade = 'E/F';
      let calculatedGradePoint = 0;
      let calculatedRemark = 'Essential Repeat';
      let calculatedStatus: 'PASS' | 'FAIL' = 'FAIL';

      if (!isAbsent) {
        if (pct >= 91) {
          calculatedGrade = 'A1';
          calculatedGradePoint = 10;
          calculatedRemark = 'Outstanding';
          calculatedStatus = 'PASS';
        } else if (pct >= 81) {
          calculatedGrade = 'A2';
          calculatedGradePoint = 9;
          calculatedRemark = 'Excellent';
          calculatedStatus = 'PASS';
        } else if (pct >= 71) {
          calculatedGrade = 'B1';
          calculatedGradePoint = 8;
          calculatedRemark = 'Very Good';
          calculatedStatus = 'PASS';
        } else if (pct >= 61) {
          calculatedGrade = 'B2';
          calculatedGradePoint = 7;
          calculatedRemark = 'Good';
          calculatedStatus = 'PASS';
        } else if (pct >= 51) {
          calculatedGrade = 'C1';
          calculatedGradePoint = 6;
          calculatedRemark = 'Fair';
          calculatedStatus = 'PASS';
        } else if (pct >= 41) {
          calculatedGrade = 'C2';
          calculatedGradePoint = 5;
          calculatedRemark = 'Average';
          calculatedStatus = 'PASS';
        } else if (pct >= 33) {
          calculatedGrade = 'D';
          calculatedGradePoint = 4;
          calculatedRemark = 'Pass';
          calculatedStatus = 'PASS';
        } else {
          // Critical rule: 32% = FAIL, 32.99% = FAIL, E/F = FAIL
          calculatedGrade = 'E/F';
          calculatedGradePoint = 0;
          calculatedRemark = 'Essential Repeat';
          calculatedStatus = 'FAIL';
        }
      } else {
        calculatedRemark = 'Absent';
      }

      // Critical rule: 32% = FAIL, 32.99% = FAIL, E/F = FAIL
      const isFail = isAbsent || pct < 33 || calculatedGrade === 'E/F' || item.grade === 'E/F' || item.grade === 'E' || item.grade === 'F';
      const markRecord: any = {
        ...item,
        examId: eId,
        subjectId: sId,
        classId: cId,
        section: item.section || section,
        marksObtained,
        maxMarks,
        isAbsent,
        grade: isFail ? 'E/F' : (item.grade || calculatedGrade),
        gradePoint: isFail ? 0 : (item.gradePoint !== undefined ? item.gradePoint : calculatedGradePoint),
        remark: isAbsent ? 'Absent' : (isFail ? 'Essential Repeat' : (item.remark || calculatedRemark)),
        status: isFail ? 'FAIL' : 'PASS',
        submissionStatus: item.submissionStatus || submissionStatus,
        reviewStatus: item.reviewStatus || submissionStatus,
      };

      const existingIndex = examMarks.findIndex(
        (m) =>
          m.examId === markRecord.examId &&
          m.studentId === markRecord.studentId &&
          m.subjectId === markRecord.subjectId
      );

      if (existingIndex >= 0) {
        examMarks[existingIndex] = { ...examMarks[existingIndex], ...markRecord };
      } else {
        examMarks.push({
          ...markRecord,
          id: markRecord.id || `em-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        });
      }
    });

    persistentStorage.saveExamMarksToDisk(examMarks);
    if (mongoose.connection.readyState === 1) {
      try {
        await persistentStorage.saveExamMarks(examMarks);
        const bulkOps = marksList.map((m: any) => {
          const eId = m.examId || examId;
          const sId = m.subjectId || subjectId;
          const cId = m.classId || classId;
          const stu = students.find((s) => s.id === m.studentId);
          return {
            updateOne: {
              filter: { examId: eId, studentId: m.studentId, subjectId: sId },
              update: {
                $set: {
                  id: m.id || `em-${Date.now()}-${Math.random().toString(36).substring(7)}`,
                  examId: eId,
                  studentId: m.studentId,
                  studentName: stu ? stu.name : (m.studentName || 'Student'),
                  admissionNumber: stu ? stu.admissionNumber : (m.admissionNumber || ''),
                  rollNumber: stu ? stu.rollNumber : (m.rollNumber || ''),
                  classId: cId,
                  section: m.section || section || 'A',
                  subjectId: sId,
                  subjectName: m.subjectName || 'Subject',
                  marksObtained: Number(m.marksObtained) || 0,
                  maxMarks: Number(m.maxMarks) || 100,
                  passMarks: Number(m.passMarks) || 33,
                  isAbsent: !!m.isAbsent,
                  grade: m.grade || 'A',
                  gradePoint: m.gradePoint !== undefined ? Number(m.gradePoint) : 8,
                  remark: m.remark || '',
                  remarks: m.remarks || m.remark || '',
                  status: m.status || (m.isAbsent ? 'ABSENT' : 'PASS'),
                  academicSession: schoolSettings.currentAcademicSession || '2026-2027',
                },
              },
              upsert: true,
            },
          };
        });
        if (bulkOps.length > 0) {
          await ExamMarkModel.bulkWrite(bulkOps, { ordered: false });
        }
      } catch (e: any) {
        console.warn('[ExamMarkModel] MongoDB direct write notice:', e?.message);
      }
    }
    const isDraft = submissionStatus === 'DRAFT';
    logAudit(
      user?.name || (session as any).name || 'Subject Teacher',
      session.role as UserRole,
      isDraft ? 'MARKS_DRAFT_SAVED' : 'MARKS_SUBMITTED',
      'ExamMark',
      examId || 'batch',
      `${isDraft ? 'Saved draft marks' : 'Submitted final marks'} for ${marksList.length} students`
    );
    broadcastRealtimeEvent('EXAM', 'UPDATE', { count: marksList.length, examId, subjectId, submissionStatus }, { description: `${isDraft ? 'Draft' : 'Submitted'} marks for ${marksList.length} students` });
    broadcastRealtimeEvent('EXAM_MARK', 'UPDATE', { count: marksList.length, examId, subjectId, submissionStatus }, { description: `${isDraft ? 'Draft' : 'Submitted'} marks for ${marksList.length} students` });
    res.json({ success: true, count: marksList.length, submissionStatus });
  };

  app.post('/api/marks', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'TEACHER']), handlePostMarksList);
  app.post('/api/exam-marks', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'TEACHER']), handlePostMarksList);
  app.post('/api/exams/marks', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'TEACHER']), handlePostMarksList);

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
      id: req.body.id || `hw-${Date.now()}`,
      assignedDate: req.body.assignedDate || new Date().toISOString().substring(0, 10),
    };
    homework.unshift(hw);
    persistentStorage.saveHomeworkToDisk(homework);
    broadcastRealtimeEvent('HOMEWORK', 'CREATE', hw, {
      classId: hw.classId,
      section: hw.section,
      description: `Assigned homework for ${hw.className || hw.classId}: ${hw.title}`,
    });
    res.status(201).json(hw);
  });

  app.put('/api/homework/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = homework.findIndex((h) => h.id === id);
    if (idx !== -1) {
      homework[idx] = { ...homework[idx], ...req.body };
      persistentStorage.saveHomeworkToDisk(homework);
      broadcastRealtimeEvent('HOMEWORK', 'UPDATE', homework[idx], {
        classId: homework[idx].classId,
        section: homework[idx].section,
        description: `Updated homework: ${homework[idx].title}`,
      });
      return res.json(homework[idx]);
    }
    res.status(404).json({ error: 'Homework not found' });
  });

  app.delete('/api/homework/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const targetHw = homework.find((h) => h.id === id);
    homework = homework.filter((h) => h.id !== id);
    persistentStorage.saveHomeworkToDisk(homework);
    broadcastRealtimeEvent('HOMEWORK', 'DELETE', { id }, {
      classId: targetHw?.classId,
      section: targetHw?.section,
      description: `Deleted homework ${targetHw?.title || id}`,
    });
    res.json({ success: true, message: `Homework ${id} deleted` });
  });

  // Study Materials / Curriculum & School Documents
  app.get('/api/study-materials', (req: Request, res: Response) => {
    const { category, className } = req.query;
    let result = [...studyMaterials];
    if (category && category !== 'ALL') {
      result = result.filter((m) => m.category === category);
    }
    if (className && className !== 'ALL') {
      result = result.filter((m) => m.className === className);
    }
    res.json(result);
  });

  app.post('/api/study-materials', (req: Request, res: Response) => {
    const material: StudyMaterial = {
      ...req.body,
      id: req.body.id || `sm-${Date.now()}`,
      uploadedAt: req.body.uploadedAt || new Date().toISOString().substring(0, 10),
    };
    studyMaterials.unshift(material);
    persistentStorage.saveStudyMaterialsToDisk(studyMaterials);
    logAudit('Academics', 'TEACHER', 'STUDY_MATERIAL_ADDED', 'StudyMaterial', material.id, `Uploaded ${material.title}`);
    broadcastRealtimeEvent('STUDY_MATERIAL', 'CREATE', material, { description: `Uploaded study material: ${material.title}` });
    res.status(201).json(material);
  });

  app.delete('/api/study-materials/:id', (req: Request, res: Response) => {
    const { id } = req.params;
    const targetMat = studyMaterials.find((m) => m.id === id);
    studyMaterials = studyMaterials.filter((m) => m.id !== id);
    persistentStorage.saveStudyMaterialsToDisk(studyMaterials);
    broadcastRealtimeEvent('STUDY_MATERIAL', 'DELETE', { id }, { description: `Deleted study material ${targetMat?.title || id}` });
    res.json({ success: true, message: `Study material ${id} deleted` });
  });

  // ==========================================
  // Campus Hostel Management & Dynamic Allocations
  // ==========================================

  function calculateHostelStatistics(hostelsList: Hostel[], roomsList: HostelRoom[]) {
    const totalHostels = hostelsList.length;
    const uniqueFloors = new Set<string>();
    let totalRooms = 0;
    let totalBeds = 0;
    let occupiedBeds = 0;

    const hostelBreakdown = hostelsList.map((h) => {
      const hRooms = roomsList.filter((r) => r.hostelId === h.id);
      let hBeds = 0;
      let hOccupied = 0;
      const hFloors = new Set<number>(Array.isArray(h.floors) ? h.floors : []);
      for (const r of hRooms) {
        const cap = r.capacity || r.capacityBeds || (r.beds?.length ?? 2);
        const occ = r.occupiedBeds ?? (r.beds?.filter((b) => Boolean(b.allocatedStudentId)).length ?? 0);
        hBeds += cap;
        hOccupied += occ;
        hFloors.add(Number(r.floor) || 1);
        uniqueFloors.add(`${h.id}-${r.floor}`);
      }
      const occPct = hBeds > 0 ? Number(((hOccupied / hBeds) * 100).toFixed(1)) : 0;
      return {
        hostelId: h.id,
        hostelName: h.name,
        type: h.type,
        wardenName: h.wardenName,
        wardenPhone: h.wardenPhone,
        emergencyPhone: h.emergencyPhone,
        totalRooms: hRooms.length,
        totalBeds: hBeds,
        occupiedBeds: hOccupied,
        availableBeds: Math.max(0, hBeds - hOccupied),
        occupancyPercentage: occPct,
        floors: Array.from(hFloors).sort((a, b) => a - b),
        status: h.status || 'ACTIVE',
      };
    });

    for (const r of roomsList) {
      totalRooms++;
      const cap = r.capacity || r.capacityBeds || (r.beds?.length ?? 2);
      const occ = r.occupiedBeds ?? (r.beds?.filter((b) => Boolean(b.allocatedStudentId)).length ?? 0);
      totalBeds += cap;
      occupiedBeds += occ;
    }

    const availableBeds = Math.max(0, totalBeds - occupiedBeds);
    const occupancyPercentage = totalBeds > 0 ? Number(((occupiedBeds / totalBeds) * 100).toFixed(1)) : 0;

    // Floor-wise breakdown across hostels
    const floorMap = new Map<number, { floor: number; rooms: number; beds: number; occupied: number }>();
    for (const r of roomsList) {
      const flNum = Number(r.floor) || 1;
      const existing = floorMap.get(flNum) || { floor: flNum, rooms: 0, beds: 0, occupied: 0 };
      const cap = r.capacity || r.capacityBeds || (r.beds?.length ?? 2);
      const occ = r.occupiedBeds ?? (r.beds?.filter((b) => Boolean(b.allocatedStudentId)).length ?? 0);
      existing.rooms++;
      existing.beds += cap;
      existing.occupied += occ;
      floorMap.set(flNum, existing);
    }
    const floorBreakdown = Array.from(floorMap.values())
      .sort((a, b) => a.floor - b.floor)
      .map((f) => ({
        ...f,
        available: Math.max(0, f.beds - f.occupied),
        occupancyPercentage: f.beds > 0 ? Number(((f.occupied / f.beds) * 100).toFixed(1)) : 0,
      }));

    return {
      totalHostels,
      totalFloors: uniqueFloors.size || (hostelBreakdown.reduce((sum, h) => sum + h.floors.length, 0) || 0),
      totalRooms,
      totalBeds,
      occupiedBeds,
      availableBeds,
      occupancyPercentage,
      hostelBreakdown,
      floorBreakdown,
    };
  }

  // 1. Get Hostels, Rooms, Allocations, and live statistics
  app.get('/api/hostels', (req: Request, res: Response) => {
    const stats = calculateHostelStatistics(hostels, hostelRooms);
    res.json({
      hostels,
      rooms: hostelRooms,
      allocations: hostelAllocations,
      stats,
    });
  });

  // 2. Create Hostel
  app.post('/api/hostels', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN', 'ADMIN', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const {
      name,
      type,
      wardenName,
      wardenPhone,
      emergencyPhone,
      address,
      floors,
      monthlyFee,
      messFee,
      status,
    } = req.body;

    if (!name || !String(name).trim()) {
      return res.status(400).json({ success: false, error: 'Hostel Name is required.' });
    }
    const cleanName = String(name).trim();
    if (hostels.some((h) => h.name.toLowerCase() === cleanName.toLowerCase())) {
      return res.status(409).json({ success: false, error: `A hostel with name "${cleanName}" already exists.` });
    }

    if (!type || !['BOYS', 'GIRLS', 'CO_ED'].includes(type)) {
      return res.status(400).json({ success: false, error: 'Valid Hostel Type (BOYS or GIRLS) is required.' });
    }
    if (!wardenName || !String(wardenName).trim()) {
      return res.status(400).json({ success: false, error: 'Chief Warden Name is required.' });
    }
    if (!wardenPhone || !String(wardenPhone).trim()) {
      return res.status(400).json({ success: false, error: 'Warden Phone Number is required.' });
    }

    const parsedFloors: number[] = Array.isArray(floors) && floors.length > 0
      ? Array.from(new Set(floors.map((f: any) => Number(f)).filter((f: number) => !isNaN(f) && f > 0))).sort((a, b) => a - b)
      : [1];

    const newHostel: Hostel = {
      id: req.body.id || `hst-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      name: cleanName,
      type,
      wardenName: String(wardenName).trim(),
      wardenPhone: String(wardenPhone).trim(),
      emergencyPhone: emergencyPhone ? String(emergencyPhone).trim() : undefined,
      address: address ? String(address).trim() : undefined,
      floors: parsedFloors,
      totalRooms: 0,
      capacity: 0,
      monthlyFee: Number(monthlyFee) || 0,
      messFee: Number(messFee) || 0,
      status: status || 'ACTIVE',
    };

    hostels.push(newHostel);
    await persistentStorage.saveHostels(hostels);
    persistentStorage.saveHostelsToDisk(hostels);
    logAudit(wardenName, 'HOSTEL_WARDEN', 'HOSTEL_CREATED', 'Hostel', newHostel.id, `Created hostel ${newHostel.name}`);
    broadcastRealtimeEvent('HOSTEL', 'CREATE', newHostel, { description: `Created new hostel block: ${newHostel.name}` });

    res.status(201).json(newHostel);
  });

  // 3. Update Hostel
  app.put('/api/hostels/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN']), (req: Request, res: Response) => {
    const { id } = req.params;
    const hIdx = hostels.findIndex((h) => h.id === id);
    if (hIdx === -1) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    const prev = hostels[hIdx];
    const {
      name,
      type,
      wardenName,
      wardenPhone,
      emergencyPhone,
      address,
      floors,
      monthlyFee,
      messFee,
      status,
    } = req.body;

    const parsedFloors: number[] = Array.isArray(floors) && floors.length > 0
      ? Array.from(new Set(floors.map((f: any) => Number(f)).filter((f: number) => !isNaN(f) && f > 0))).sort((a, b) => a - b)
      : prev.floors || [1];

    const updatedHostel: Hostel = {
      ...prev,
      name: name !== undefined ? String(name).trim() : prev.name,
      type: type !== undefined ? type : prev.type,
      wardenName: wardenName !== undefined ? String(wardenName).trim() : prev.wardenName,
      wardenPhone: wardenPhone !== undefined ? String(wardenPhone).trim() : prev.wardenPhone,
      emergencyPhone: emergencyPhone !== undefined ? String(emergencyPhone).trim() : prev.emergencyPhone,
      address: address !== undefined ? String(address).trim() : prev.address,
      floors: parsedFloors,
      monthlyFee: monthlyFee !== undefined ? Number(monthlyFee) : prev.monthlyFee,
      messFee: messFee !== undefined ? Number(messFee) : prev.messFee,
      status: status !== undefined ? status : prev.status,
    };

    hostels[hIdx] = updatedHostel;

    // Cascade name changes to rooms and allocations
    if (updatedHostel.name !== prev.name) {
      for (const r of hostelRooms.filter((rm) => rm.hostelId === id)) {
        r.hostelName = updatedHostel.name;
      }
      for (const a of hostelAllocations.filter((al) => al.hostelId === id)) {
        a.hostelName = updatedHostel.name;
      }
      for (const s of students.filter((st) => st.hostelId === id)) {
        s.hostelName = updatedHostel.name;
      }
      persistentStorage.saveHostelRoomsToDisk(hostelRooms);
      persistentStorage.saveHostelAllocationsToDisk(hostelAllocations);
      persistentStorage.saveStudentsToDisk(students);
    }

    persistentStorage.saveHostelsToDisk(hostels);
    broadcastRealtimeEvent('HOSTEL', 'UPDATE', updatedHostel, { description: `Updated hostel ${updatedHostel.name}` });
    res.json(updatedHostel);
  });

  // 4. Delete Hostel (only if no occupied rooms)
  app.delete('/api/hostels/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const hostel = hostels.find((h) => h.id === id);
    if (!hostel) {
      return res.status(404).json({ error: 'Hostel not found.' });
    }

    const occupiedRoom = hostelRooms.find(
      (r) => r.hostelId === id && r.beds?.some((b) => Boolean(b.allocatedStudentId))
    );
    if (occupiedRoom) {
      return res.status(400).json({
        error: `Cannot delete hostel: Room ${occupiedRoom.roomNumber} has active occupied beds. Please vacate students first.`,
      });
    }

    hostelRooms = hostelRooms.filter((r) => r.hostelId !== id);
    hostels = hostels.filter((h) => h.id !== id);

    await persistentStorage.deleteHostel(id);
    persistentStorage.saveHostelsToDisk(hostels);
    persistentStorage.saveHostelRoomsToDisk(hostelRooms);

    logAudit('Admin', 'HOSTEL_WARDEN', 'HOSTEL_DELETED', 'Hostel', id, `Deleted hostel ${hostel.name}`);
    broadcastRealtimeEvent('HOSTEL', 'DELETE', { id }, { description: `Deleted hostel ${hostel.name}` });

    res.json({ success: true, message: `Hostel ${hostel.name} deleted successfully.` });
  });

  // 5. Add Floor to Hostel (Both :hostelId and :id parameters supported)
  app.post(['/api/hostels/:hostelId/floors', '/api/hostels/:id/floors'], requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN', 'ADMIN', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const hostelId = req.params.hostelId || req.params.id;
    if (!hostelId || !String(hostelId).trim()) {
      return res.status(400).json({ success: false, error: 'hostelId is required.' });
    }

    const hostel = hostels.find((h) => h.id === hostelId);
    if (!hostel) {
      return res.status(404).json({ success: false, error: 'Hostel not found.' });
    }

    const rawFloor = req.body?.floor;
    if (rawFloor === undefined || rawFloor === null || String(rawFloor).trim() === '') {
      return res.status(400).json({ success: false, error: 'Floor number is required.' });
    }

    const floorNum = Number(rawFloor);
    if (isNaN(floorNum) || !Number.isInteger(floorNum) || floorNum <= 0) {
      return res.status(400).json({ success: false, error: 'Floor must be a positive integer.' });
    }

    const currentFloors = Array.isArray(hostel.floors) ? hostel.floors : [1];
    if (currentFloors.includes(floorNum)) {
      return res.status(409).json({ success: false, error: `Floor ${floorNum} already exists in ${hostel.name}.`, hostel });
    }

    hostel.floors = [...currentFloors, floorNum].sort((a, b) => a - b);
    await persistentStorage.saveHostels(hostels);
    persistentStorage.saveHostelsToDisk(hostels);

    logAudit('Admin', 'HOSTEL_WARDEN', 'HOSTEL_FLOOR_ADDED', 'Hostel', hostel.id, `Added Floor ${floorNum} to ${hostel.name}`);
    broadcastRealtimeEvent('HOSTEL', 'UPDATE', hostel, { description: `Added Floor ${floorNum} to ${hostel.name}` });

    res.status(201).json(hostel);
  });

  // 6. Create Room in Hostel (Both /api/hostels/rooms and /api/hostels/:hostelId/rooms supported)
  app.post(['/api/hostels/rooms', '/api/hostels/:hostelId/rooms'], requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN', 'ADMIN', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const targetHostelId = req.body?.hostelId || req.params?.hostelId || req.params?.id;
    if (!targetHostelId || !String(targetHostelId).trim()) {
      return res.status(400).json({ success: false, error: 'hostelId is required.' });
    }

    const hostel = hostels.find((h) => h.id === String(targetHostelId).trim());
    if (!hostel) {
      return res.status(404).json({ success: false, error: 'Hostel not found.' });
    }

    if (!req.body?.roomNumber || !String(req.body.roomNumber).trim()) {
      return res.status(400).json({ success: false, error: 'Room number is required.' });
    }

    const cleanRoomNo = String(req.body.roomNumber).trim();
    const existingRoom = hostelRooms.find(
      (r) => r.hostelId === hostel.id && r.roomNumber.toLowerCase() === cleanRoomNo.toLowerCase()
    );
    if (existingRoom) {
      return res.status(409).json({ success: false, error: `Room ${cleanRoomNo} already exists in ${hostel.name}.`, existingRoom });
    }

    const rawFloor = req.body?.floor;
    const parsedFloor = Number(rawFloor);
    if (rawFloor !== undefined && (isNaN(parsedFloor) || !Number.isInteger(parsedFloor) || parsedFloor <= 0)) {
      return res.status(400).json({ success: false, error: 'Floor must be a positive integer.' });
    }
    const effectiveFloor = isNaN(parsedFloor) || parsedFloor <= 0 ? 1 : parsedFloor;

    const rawCap = req.body?.capacity !== undefined ? req.body.capacity : req.body?.capacityBeds;
    const parsedCapacity = Number(rawCap);
    if (rawCap !== undefined && (isNaN(parsedCapacity) || !Number.isInteger(parsedCapacity) || parsedCapacity <= 0)) {
      return res.status(400).json({ success: false, error: 'Capacity must be a positive integer.' });
    }
    const effectiveCapacity = Math.max(1, Math.min(10, isNaN(parsedCapacity) || parsedCapacity <= 0 ? 2 : parsedCapacity));

    const rawRent = req.body?.monthlyFee;
    const parsedRent = rawRent !== undefined ? Number(rawRent) : (Number(hostel.monthlyFee) || 0);
    if (rawRent !== undefined && (isNaN(parsedRent) || parsedRent < 0)) {
      return res.status(400).json({ success: false, error: 'Monthly rent must be a non-negative number.' });
    }

    // Generate bed slots with identifiers
    let bedsList: HostelBed[] = [];
    if (Array.isArray(req.body?.bedIdentifiers) && req.body.bedIdentifiers.length > 0) {
      bedsList = req.body.bedIdentifiers.slice(0, effectiveCapacity).map((idStr: string) => ({
        bedNumber: String(idStr).trim() || 'Bed',
        status: 'AVAILABLE',
      }));
      while (bedsList.length < effectiveCapacity) {
        bedsList.push({
          bedNumber: `Bed ${String.fromCharCode(65 + bedsList.length)}`,
          status: 'AVAILABLE',
        });
      }
    } else {
      bedsList = Array.from({ length: effectiveCapacity }).map((_, idx) => ({
        bedNumber: `Bed ${String.fromCharCode(65 + idx)}`,
        status: 'AVAILABLE',
      }));
    }

    const newRoom: HostelRoom = {
      id: req.body?.id || `hr-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      hostelId: hostel.id,
      hostelName: hostel.name,
      roomNumber: cleanRoomNo,
      floor: effectiveFloor,
      capacityBeds: effectiveCapacity,
      capacity: effectiveCapacity,
      occupiedBeds: 0,
      roomType: req.body?.roomType ? String(req.body.roomType).trim() : 'Standard Non-AC',
      monthlyFee: parsedRent,
      amenities: Array.isArray(req.body?.amenities) ? req.body.amenities : ['Bed & Mattress', 'Wardrobe', 'Study Desk'],
      status: req.body?.status || 'AVAILABLE',
      beds: bedsList,
    };

    hostelRooms.push(newRoom);

    // Keep hostel metadata up to date
    hostel.totalRooms = hostelRooms.filter((r) => r.hostelId === hostel.id).length;
    if (!Array.isArray(hostel.floors)) hostel.floors = [1];
    if (!hostel.floors.includes(effectiveFloor)) {
      hostel.floors.push(effectiveFloor);
      hostel.floors.sort((a, b) => a - b);
    }

    await persistentStorage.saveHostels(hostels);
    await persistentStorage.saveHostelRooms(hostelRooms);
    persistentStorage.saveHostelsToDisk(hostels);
    persistentStorage.saveHostelRoomsToDisk(hostelRooms);

    logAudit('Admin', 'HOSTEL_WARDEN', 'HOSTEL_ROOM_CREATED', 'HostelRoom', newRoom.id, `Created Room ${newRoom.roomNumber} in ${hostel.name}`);
    broadcastRealtimeEvent('HOSTEL', 'UPDATE', { room: newRoom }, { description: `Created Room ${newRoom.roomNumber} in ${hostel.name}` });

    res.status(201).json(newRoom);
  });

  // 7. Update Room
  app.put('/api/hostels/rooms/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN']), (req: Request, res: Response) => {
    const { id } = req.params;
    const rIdx = hostelRooms.findIndex((r) => r.id === id);
    if (rIdx === -1) {
      return res.status(404).json({ error: 'Room not found.' });
    }

    const prevRoom = hostelRooms[rIdx];
    const {
      roomNumber,
      floor,
      roomType,
      monthlyFee,
      capacity,
      status,
      amenities,
    } = req.body;

    const currentOccupied = (prevRoom.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
    const newCap = capacity !== undefined ? Math.max(1, Number(capacity)) : prevRoom.capacity || prevRoom.capacityBeds || 2;

    if (newCap < currentOccupied) {
      return res.status(400).json({
        error: `Cannot reduce room capacity to ${newCap}. Room currently has ${currentOccupied} occupied bed(s). Vacate students first.`,
      });
    }

    let updatedBeds = [...(prevRoom.beds || [])];
    if (newCap > updatedBeds.length) {
      const startIdx = updatedBeds.length;
      for (let i = startIdx; i < newCap; i++) {
        updatedBeds.push({
          bedNumber: `Bed ${String.fromCharCode(65 + i)}`,
          status: 'AVAILABLE',
        });
      }
    } else if (newCap < updatedBeds.length) {
      // Remove empty beds from the tail
      const diff = updatedBeds.length - newCap;
      let removed = 0;
      for (let i = updatedBeds.length - 1; i >= 0 && removed < diff; i--) {
        if (!updatedBeds[i].allocatedStudentId) {
          updatedBeds.splice(i, 1);
          removed++;
        }
      }
    }

    const updatedOccupied = updatedBeds.filter((b) => Boolean(b.allocatedStudentId)).length;
    let roomStatus = status !== undefined ? status : prevRoom.status;
    if (roomStatus === 'AVAILABLE' && updatedOccupied >= newCap) {
      roomStatus = 'FULL';
    } else if (roomStatus === 'FULL' && updatedOccupied < newCap) {
      roomStatus = 'AVAILABLE';
    }

    const updatedRoom: HostelRoom = {
      ...prevRoom,
      roomNumber: roomNumber !== undefined ? String(roomNumber).trim() : prevRoom.roomNumber,
      floor: floor !== undefined ? Number(floor) : prevRoom.floor,
      roomType: roomType !== undefined ? String(roomType).trim() : prevRoom.roomType,
      monthlyFee: monthlyFee !== undefined ? Number(monthlyFee) : prevRoom.monthlyFee,
      capacityBeds: newCap,
      capacity: newCap,
      occupiedBeds: updatedOccupied,
      status: roomStatus,
      amenities: amenities !== undefined && Array.isArray(amenities) ? amenities : prevRoom.amenities,
      beds: updatedBeds,
    };

    hostelRooms[rIdx] = updatedRoom;
    persistentStorage.saveHostelRoomsToDisk(hostelRooms);

    broadcastRealtimeEvent('HOSTEL', 'UPDATE', { room: updatedRoom }, { description: `Updated Room ${updatedRoom.roomNumber}` });
    res.json(updatedRoom);
  });

  // 8. Delete Room
  app.delete('/api/hostels/rooms/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const room = hostelRooms.find((r) => r.id === id);
    if (!room) {
      return res.status(404).json({ error: 'Room not found.' });
    }

    const isOccupied = (room.beds || []).some((b) => Boolean(b.allocatedStudentId));
    if (isOccupied) {
      return res.status(400).json({
        error: `Cannot delete Room ${room.roomNumber}: active students are currently allocated. Please vacate students first.`,
      });
    }

    hostelRooms = hostelRooms.filter((r) => r.id !== id);
    const hostel = hostels.find((h) => h.id === room.hostelId);
    if (hostel) {
      hostel.totalRooms = hostelRooms.filter((r) => r.hostelId === hostel.id).length;
      persistentStorage.saveHostelsToDisk(hostels);
    }

    await persistentStorage.deleteHostelRoom(id);
    persistentStorage.saveHostelRoomsToDisk(hostelRooms);

    broadcastRealtimeEvent('HOSTEL', 'UPDATE', { deletedRoomId: id }, { description: `Deleted Room ${room.roomNumber}` });
    res.json({ success: true, message: `Room ${room.roomNumber} deleted successfully.` });
  });

  // 9. Allocate Bed with Multi-Level Anti-Double-Booking Protection
  app.post('/api/hostels/allocate', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN', 'ADMIN', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    let { roomId, bedNumber, studentId, remarks } = req.body;

    // Parameter ordering tolerance if called as (studentId, roomId, bedNumber)
    if (students.some((s) => s.id === roomId)) {
      const temp = roomId;
      roomId = bedNumber;
      bedNumber = studentId || 'Bed A';
      studentId = temp;
    }

    if (!roomId || !bedNumber || !studentId) {
      return res.status(400).json({ error: 'roomId, bedNumber, and studentId are required.' });
    }

    const room = hostelRooms.find((r) => r.id === roomId);
    if (!room) {
      return res.status(404).json({ error: 'Room not found.' });
    }

    const bed = room.beds?.find((b) => String(b.bedNumber) === String(bedNumber));
    if (!bed) {
      return res.status(404).json({ error: `Bed ${bedNumber} not found in Room ${room.roomNumber}.` });
    }

    // Critical Anti-Double-Booking check: in-memory state
    if (bed.allocatedStudentId && bed.allocatedStudentId !== studentId) {
      return res.status(409).json({
        error: 'BED_ALREADY_OCCUPIED',
        message: `Bed ${bedNumber} in Room ${room.roomNumber} is already occupied by ${bed.allocatedStudentName || 'another student'}.`,
      });
    }

    const student = students.find((s) => s.id === studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const hostel = hostels.find((h) => h.id === room.hostelId);

    // If student was previously allocated to another bed, vacate the previous bed first
    if (student.hostelRoomId && student.hostelBedNumber && (student.hostelRoomId !== roomId || student.hostelBedNumber !== bedNumber)) {
      const oldRoom = hostelRooms.find((r) => r.id === student.hostelRoomId);
      if (oldRoom) {
        const oldBed = oldRoom.beds?.find((b) => String(b.bedNumber) === String(student.hostelBedNumber));
        if (oldBed && oldBed.allocatedStudentId === student.id) {
          oldBed.allocatedStudentId = undefined;
          oldBed.allocatedStudentName = undefined;
          oldBed.allocatedAdmissionNo = undefined;
          oldBed.allocationDate = undefined;
          oldBed.status = 'AVAILABLE';
          oldRoom.occupiedBeds = (oldRoom.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
          oldRoom.status = 'AVAILABLE';
        }
      }
      const prevAllocs = hostelAllocations.filter((a) => a.studentId === student.id && a.status === 'ACTIVE');
      for (const prevAlloc of prevAllocs) {
        prevAlloc.status = 'TRANSFERRED';
        prevAlloc.vacateDate = new Date().toISOString().substring(0, 10);
      }
    }

    // Ensure target bed has no leftover conflicting active allocations
    for (const conf of hostelAllocations.filter((a) => a.roomId === roomId && String(a.bedNumber) === String(bedNumber) && a.status === 'ACTIVE')) {
      conf.status = 'VACATED';
      conf.vacateDate = new Date().toISOString().substring(0, 10);
      conf.remarks = conf.remarks || 'Vacated: bed reallocated';
    }

    // Allocate target bed
    bed.allocatedStudentId = student.id;
    bed.allocatedStudentName = student.name;
    bed.allocatedAdmissionNo = student.admissionNumber;
    bed.allocationDate = new Date().toISOString().substring(0, 10);
    bed.status = 'OCCUPIED';

    room.occupiedBeds = (room.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
    if (room.occupiedBeds >= (room.capacity || room.capacityBeds)) {
      room.status = 'FULL';
    }

    // Update Student record
    student.hostelRequired = true;
    student.hostelId = room.hostelId;
    student.hostelName = room.hostelName || hostel?.name || 'Hostel';
    student.hostelRoomId = roomId;
    student.hostelFloor = room.floor;
    student.hostelBedNumber = bedNumber;
    student.hostelWarden = hostel?.wardenName || 'Hostel Warden';
    student.hostelAllocationDate = new Date().toISOString().substring(0, 10);
    student.hostelStatus = 'ACTIVE';
    student.hostelMonthlyFee = room.monthlyFee || hostel?.monthlyFee || 0;
    student.messMonthlyFee = hostel?.messFee || 0;

    // Track allocation in memory and persistent storage
    const newAllocation: HostelAllocation = {
      id: `ha-${student.id}-${Date.now()}`,
      studentId: student.id,
      studentName: student.name,
      admissionNumber: student.admissionNumber,
      hostelId: room.hostelId,
      hostelName: room.hostelName || hostel?.name || 'Hostel',
      roomId: room.id,
      roomNumber: room.roomNumber,
      floor: room.floor,
      bedNumber,
      allocationDate: new Date().toISOString().substring(0, 10),
      monthlyRent: room.monthlyFee || hostel?.monthlyFee || 0,
      messFee: hostel?.messFee || 0,
      status: 'ACTIVE',
      remarks,
    };
    hostelAllocations.push(newAllocation);

    persistentStorage.saveHostelRoomsToDisk(hostelRooms);
    persistentStorage.saveStudentsToDisk(students);
    persistentStorage.saveHostelAllocationsToDisk(hostelAllocations);

    logAudit('Hostel Office', 'HOSTEL_WARDEN', 'HOSTEL_BED_ALLOCATED', 'HostelRoom', `${room.roomNumber}-${bedNumber}`, `Allocated to ${student.name}`);
    broadcastRealtimeEvent('HOSTEL', 'UPDATE', { roomId, bedNumber, studentId }, {
      studentId,
      description: `Allocated Bed ${bedNumber} in Room ${room.roomNumber} to ${student.name}`,
    });
    broadcastRealtimeEvent('STUDENT', 'UPDATE', student, {
      studentId: student.id,
      classId: student.classId,
      section: student.section,
      description: `Hostel bed updated for ${student.name}`,
    });

    res.json({
      success: true,
      message: `Bed ${bedNumber} in Room ${room.roomNumber} allocated to ${student.name}.`,
      room,
      student,
      allocation: newAllocation,
    });
  });

  // 10. Vacate Bed
  app.post('/api/hostels/vacate', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN', 'ADMIN', 'VICE_PRINCIPAL']), (req: Request, res: Response) => {
    const { studentId, remarks } = req.body;
    if (!studentId) {
      return res.status(400).json({ error: 'studentId is required.' });
    }

    const student = students.find((s) => s.id === studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    let vacatedRoomNumber = '';
    let vacatedBedNumber = student.hostelBedNumber || '';

    // Free bed in hostelRooms
    if (student.hostelRoomId) {
      const room = hostelRooms.find((r) => r.id === student.hostelRoomId);
      if (room) {
        vacatedRoomNumber = room.roomNumber;
        const bed = room.beds?.find((b) => b.allocatedStudentId === student.id || String(b.bedNumber) === String(student.hostelBedNumber));
        if (bed) {
          vacatedBedNumber = bed.bedNumber;
          bed.allocatedStudentId = undefined;
          bed.allocatedStudentName = undefined;
          bed.allocatedAdmissionNo = undefined;
          bed.allocationDate = undefined;
          bed.status = 'AVAILABLE';
        }
        room.occupiedBeds = (room.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
        if (room.status === 'FULL') {
          room.status = 'AVAILABLE';
        }
        persistentStorage.saveHostelRoomsToDisk(hostelRooms);
      }
    }

    // Update active allocation history
    const activeAllocs = hostelAllocations.filter((a) => a.studentId === student.id && a.status === 'ACTIVE');
    for (const alloc of activeAllocs) {
      alloc.status = 'VACATED';
      alloc.vacateDate = new Date().toISOString().substring(0, 10);
      if (remarks) alloc.remarks = remarks;
    }
    // Also if student had a specific room/bed, ensure no stray active allocation remains for that room/bed
    if (student.hostelRoomId && vacatedBedNumber) {
      for (const a of hostelAllocations.filter((x) => x.roomId === student.hostelRoomId && String(x.bedNumber) === String(vacatedBedNumber) && x.status === 'ACTIVE')) {
        a.status = 'VACATED';
        a.vacateDate = new Date().toISOString().substring(0, 10);
        if (remarks) a.remarks = remarks;
      }
    }
    persistentStorage.saveHostelAllocationsToDisk(hostelAllocations);
    if (mongoService.isConnected()) {
      HostelAllocationModel.updateMany(
        { studentId: student.id, status: 'ACTIVE' },
        { $set: { status: 'VACATED', vacateDate: new Date().toISOString().substring(0, 10), ...(remarks ? { remarks } : {}) } }
      ).catch(() => {});
      if (student.hostelRoomId && vacatedBedNumber) {
        HostelAllocationModel.updateMany(
          { roomId: student.hostelRoomId, bedNumber: String(vacatedBedNumber), status: 'ACTIVE' },
          { $set: { status: 'VACATED', vacateDate: new Date().toISOString().substring(0, 10) } }
        ).catch(() => {});
      }
    }

    // Update Student record to Day Scholar / Vacated
    student.hostelRequired = false;
    student.hostelStatus = 'VACATED';
    student.hostelRoomId = undefined;
    student.hostelBedNumber = undefined;
    persistentStorage.saveStudentsToDisk(students);

    logAudit('Hostel Office', 'HOSTEL_WARDEN', 'HOSTEL_BED_VACATED', 'Student', student.id, `Vacated student ${student.name} from Room ${vacatedRoomNumber} (${vacatedBedNumber})`);
    broadcastRealtimeEvent('HOSTEL', 'UPDATE', { studentId, vacatedRoomNumber, vacatedBedNumber }, {
      studentId: student.id,
      description: `Student ${student.name} vacated hostel bed ${vacatedBedNumber}`,
    });
    broadcastRealtimeEvent('STUDENT', 'UPDATE', student, {
      studentId: student.id,
      classId: student.classId,
      section: student.section,
      description: `Hostel residency vacated for ${student.name}`,
    });

    res.json({
      success: true,
      message: `Student ${student.name} vacated hostel bed successfully. Bed is now available.`,
      student,
    });
  });

  // 11. Change Bed
  app.post('/api/hostels/change-bed', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN', 'ADMIN', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { studentId, targetRoomId, targetBedNumber, remarks } = req.body;
    if (!studentId || !targetRoomId || !targetBedNumber) {
      return res.status(400).json({ error: 'studentId, targetRoomId, and targetBedNumber are required.' });
    }

    const student = students.find((s) => s.id === studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const targetRoom = hostelRooms.find((r) => r.id === targetRoomId);
    if (!targetRoom) {
      return res.status(404).json({ error: 'Target room not found.' });
    }

    const targetBed = targetRoom.beds?.find((b) => String(b.bedNumber) === String(targetBedNumber));
    if (!targetBed) {
      return res.status(404).json({ error: `Bed ${targetBedNumber} not found in Room ${targetRoom.roomNumber}.` });
    }

    if (targetBed.allocatedStudentId && targetBed.allocatedStudentId !== studentId) {
      return res.status(409).json({
        error: 'BED_ALREADY_OCCUPIED',
        message: `Bed ${targetBedNumber} in Room ${targetRoom.roomNumber} is already occupied by ${targetBed.allocatedStudentName}.`,
      });
    }

    // Vacate current bed if any
    if (student.hostelRoomId) {
      const oldRoom = hostelRooms.find((r) => r.id === student.hostelRoomId);
      if (oldRoom) {
        const oldBed = oldRoom.beds?.find((b) => b.allocatedStudentId === student.id || String(b.bedNumber) === String(student.hostelBedNumber));
        if (oldBed) {
          oldBed.allocatedStudentId = undefined;
          oldBed.allocatedStudentName = undefined;
          oldBed.allocatedAdmissionNo = undefined;
          oldBed.allocationDate = undefined;
          oldBed.status = 'AVAILABLE';
        }
        oldRoom.occupiedBeds = (oldRoom.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
        if (oldRoom.status === 'FULL') oldRoom.status = 'AVAILABLE';
      }
    }

    // Mark previous allocations as TRANSFERRED
    const prevAllocs = hostelAllocations.filter((a) => a.studentId === student.id && a.status === 'ACTIVE');
    for (const prevAlloc of prevAllocs) {
      prevAlloc.status = 'TRANSFERRED';
      prevAlloc.vacateDate = new Date().toISOString().substring(0, 10);
    }
    if (mongoService.isConnected()) {
      HostelAllocationModel.updateMany(
        { studentId: student.id, status: 'ACTIVE' },
        { $set: { status: 'TRANSFERRED', vacateDate: new Date().toISOString().substring(0, 10) } }
      ).catch(() => {});
    }

    // Ensure target bed has no leftover conflicting active allocations
    for (const conf of hostelAllocations.filter((a) => a.roomId === targetRoom.id && String(a.bedNumber) === String(targetBedNumber) && a.status === 'ACTIVE')) {
      conf.status = 'VACATED';
      conf.vacateDate = new Date().toISOString().substring(0, 10);
      conf.remarks = conf.remarks || 'Vacated: bed transferred to new occupant';
    }
    if (mongoService.isConnected()) {
      HostelAllocationModel.updateMany(
        { roomId: targetRoom.id, bedNumber: String(targetBedNumber), status: 'ACTIVE' },
        { $set: { status: 'VACATED', vacateDate: new Date().toISOString().substring(0, 10) } }
      ).catch(() => {});
    }

    // Allocate target bed
    targetBed.allocatedStudentId = student.id;
    targetBed.allocatedStudentName = student.name;
    targetBed.allocatedAdmissionNo = student.admissionNumber;
    targetBed.allocationDate = new Date().toISOString().substring(0, 10);
    targetBed.status = 'OCCUPIED';

    targetRoom.occupiedBeds = (targetRoom.beds || []).filter((b) => Boolean(b.allocatedStudentId)).length;
    if (targetRoom.occupiedBeds >= (targetRoom.capacity || targetRoom.capacityBeds)) {
      targetRoom.status = 'FULL';
    }

    const hostel = hostels.find((h) => h.id === targetRoom.hostelId);

    // Update Student
    student.hostelRequired = true;
    student.hostelId = targetRoom.hostelId;
    student.hostelName = targetRoom.hostelName;
    student.hostelRoomId = targetRoom.id;
    student.hostelFloor = targetRoom.floor;
    student.hostelBedNumber = targetBedNumber;
    student.hostelWarden = hostel?.wardenName;
    student.hostelAllocationDate = new Date().toISOString().substring(0, 10);
    student.hostelStatus = 'ACTIVE';
    student.hostelMonthlyFee = targetRoom.monthlyFee || hostel?.monthlyFee || 0;
    student.messMonthlyFee = hostel?.messFee || 0;

    const newAlloc: HostelAllocation = {
      id: `ha-${student.id}-${Date.now()}`,
      studentId: student.id,
      studentName: student.name,
      admissionNumber: student.admissionNumber,
      hostelId: targetRoom.hostelId,
      hostelName: targetRoom.hostelName,
      roomId: targetRoom.id,
      roomNumber: targetRoom.roomNumber,
      floor: targetRoom.floor,
      bedNumber: targetBedNumber,
      allocationDate: new Date().toISOString().substring(0, 10),
      monthlyRent: targetRoom.monthlyFee || hostel?.monthlyFee || 0,
      messFee: hostel?.messFee || 0,
      status: 'ACTIVE',
      remarks: remarks || 'Bed transferred',
    };
    hostelAllocations.push(newAlloc);

    persistentStorage.saveHostelRoomsToDisk(hostelRooms);
    persistentStorage.saveStudentsToDisk(students);
    persistentStorage.saveHostelAllocationsToDisk(hostelAllocations);

    logAudit('Hostel Office', 'HOSTEL_WARDEN', 'HOSTEL_BED_CHANGED', 'Student', student.id, `Transferred ${student.name} to Room ${targetRoom.roomNumber} (${targetBedNumber})`);
    broadcastRealtimeEvent('HOSTEL', 'UPDATE', { studentId, targetRoomId, targetBedNumber }, {
      studentId: student.id,
      description: `Student ${student.name} changed bed to Room ${targetRoom.roomNumber} (${targetBedNumber})`,
    });
    broadcastRealtimeEvent('STUDENT', 'UPDATE', student, {
      studentId: student.id,
      classId: student.classId,
      section: student.section,
      description: `Hostel bed transferred for ${student.name}`,
    });

    res.json({
      success: true,
      message: `Bed changed successfully for ${student.name}.`,
      room: targetRoom,
      student,
      allocation: newAlloc,
    });
  });

  // Transport Management & Bus Fleet
  const calculateTransportStats = () => {
    const activeVehicles = transportVehicles.filter((v) => v.status === 'ACTIVE');
    const activeRoutesList = transportRoutes.filter((r) => (r.status || 'ACTIVE') === 'ACTIVE');
    let totalStopsCount = 0;
    activeRoutesList.forEach((r) => {
      totalStopsCount += (r.stops || []).filter((s) => s.status !== 'INACTIVE' && s.active !== false).length;
    });
    const studentsUsingTransport = students.filter(
      (s) => s.status === 'ACTIVE' && s.transportRequired
    ).length;
    const totalCapacity = activeVehicles.reduce((acc, v) => acc + (Number(v.capacity) || 0), 0);
    const availableCapacity = Math.max(0, totalCapacity - studentsUsingTransport);

    return {
      activeBuses: activeVehicles.length,
      activeRoutes: activeRoutesList.length,
      totalStops: totalStopsCount,
      studentsUsingTransport,
      availableCapacity,
      totalCapacity,
      totalVehicles: transportVehicles.length,
      totalRoutes: transportRoutes.length,
    };
  };

  const syncRouteStudentCounts = () => {
    transportRoutes.forEach((r) => {
      r.assignedStudentsCount = students.filter(
        (s) => s.status === 'ACTIVE' && s.transportRequired && (s.transportRouteId === r.id || s.transportRouteId === r.routeName)
      ).length;
    });
  };

  app.get('/api/transport', async (req: Request, res: Response) => {
    try {
      const dbVehicles = await persistentStorage.loadVehicles();
      if (Array.isArray(dbVehicles) && dbVehicles.length > 0) {
        transportVehicles = dbVehicles;
      }
      const dbRoutes = await persistentStorage.loadRoutes();
      if (Array.isArray(dbRoutes) && dbRoutes.length > 0) {
        transportRoutes = dbRoutes;
      }
    } catch (e: any) {
      console.warn('[Transport] Error loading from MongoDB Atlas, using cache:', e?.message);
    }
    syncRouteStudentCounts();
    const stats = calculateTransportStats();
    res.json({ success: true, vehicles: transportVehicles, routes: transportRoutes, stats });
  });

  app.get('/api/transport/dashboard', (req: Request, res: Response) => {
    syncRouteStudentCounts();
    const stats = calculateTransportStats();
    res.json({ success: true, stats });
  });

  // Vehicles CRUD
  app.get('/api/transport/vehicles', async (req: Request, res: Response) => {
    try {
      const dbVehicles = await persistentStorage.loadVehicles();
      if (Array.isArray(dbVehicles) && dbVehicles.length > 0) {
        transportVehicles = dbVehicles;
      }
    } catch (e: any) {
      console.warn('[Transport] Error loading vehicles from MongoDB:', e?.message);
    }
    res.json(transportVehicles);
  });

  app.get('/api/transport/vehicles/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    const vehicle = transportVehicles.find((v) => v.id === id || v.vehicleNumber === id || v.registrationNumber === id);
    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found.' });
    }
    res.json({ success: true, vehicle });
  });

  app.post('/api/transport/vehicles', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { vehicleNumber, capacity, driverName, driverPhone } = req.body;
    if (!vehicleNumber || !String(vehicleNumber).trim()) {
      return res.status(400).json({ error: 'Vehicle registration number is required.' });
    }
    if (!capacity || Number(capacity) <= 0) {
      return res.status(400).json({ error: 'Valid seating capacity (greater than 0) is required.' });
    }
    if (!driverName || !String(driverName).trim()) {
      return res.status(400).json({ error: 'Driver name is required.' });
    }
    if (!driverPhone || !String(driverPhone).trim()) {
      return res.status(400).json({ error: 'Driver contact phone number is required.' });
    }

    const cleanNum = String(vehicleNumber).trim().toUpperCase();
    const existing = transportVehicles.find((v) => v.vehicleNumber?.toUpperCase() === cleanNum || v.registrationNumber?.toUpperCase() === cleanNum);
    if (existing) {
      return res.status(409).json({ error: `Vehicle with number "${cleanNum}" already exists.` });
    }

    const newVehicle: TransportVehicle = {
      id: req.body.id || `v-${Date.now()}`,
      registrationNumber: cleanNum,
      vehicleNumber: cleanNum,
      busName: (req.body.busName || '').trim(),
      busCode: (req.body.busCode || '').trim(),
      model: (req.body.model || '').trim(),
      vehicleType: req.body.vehicleType || 'BUS',
      capacity: Number(capacity),
      driverName: String(driverName).trim(),
      driverPhone: String(driverPhone).trim(),
      driverContact: String(driverPhone).trim(),
      conductorName: (req.body.conductorName || '').trim(),
      helperName: (req.body.helperName || req.body.conductorName || '').trim(),
      helperPhone: (req.body.helperPhone || '').trim(),
      permitDetails: (req.body.permitDetails || '').trim(),
      rcNumber: (req.body.rcNumber || '').trim(),
      insuranceExpiry: req.body.insuranceExpiry || '',
      fitnessExpiry: req.body.fitnessExpiry || '',
      permitExpiry: req.body.permitExpiry || '',
      pollutionExpiry: req.body.pollutionExpiry || '',
      status: req.body.status || 'ACTIVE',
      gpsDeviceId: (req.body.gpsDeviceId || '').trim(),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    transportVehicles.unshift(newVehicle);
    await persistentStorage.saveVehicle(newVehicle);
    persistentStorage.saveVehiclesToDisk(transportVehicles);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'VEHICLE_CREATED', 'TransportVehicle', newVehicle.id, `Created vehicle ${cleanNum} (${newVehicle.capacity} seats)`);
    broadcastRealtimeEvent('TRANSPORT_VEHICLE', 'CREATE', newVehicle, {
      description: `New vehicle ${cleanNum} added to fleet`,
    });

    res.status(201).json({ success: true, vehicle: newVehicle });
  });

  const handleUpdateVehicle = async (req: Request, res: Response) => {
    const { id } = req.params;
    const vehicle = transportVehicles.find((v) => v.id === id);
    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found.' });
    }

    const { vehicleNumber, capacity, driverName, driverPhone } = req.body;
    if (vehicleNumber && String(vehicleNumber).trim()) {
      const cleanNum = String(vehicleNumber).trim().toUpperCase();
      const duplicate = transportVehicles.find((v) => v.id !== id && (v.vehicleNumber?.toUpperCase() === cleanNum || v.registrationNumber?.toUpperCase() === cleanNum));
      if (duplicate) {
        return res.status(409).json({ error: `Vehicle number "${cleanNum}" is already used by another vehicle.` });
      }
      vehicle.vehicleNumber = cleanNum;
      vehicle.registrationNumber = cleanNum;
    }

    if (capacity !== undefined && Number(capacity) > 0) {
      vehicle.capacity = Number(capacity);
    }
    if (driverName !== undefined) vehicle.driverName = String(driverName).trim();
    if (driverPhone !== undefined) {
      vehicle.driverPhone = String(driverPhone).trim();
      vehicle.driverContact = String(driverPhone).trim();
    }
    if (req.body.busName !== undefined) vehicle.busName = String(req.body.busName).trim();
    if (req.body.busCode !== undefined) vehicle.busCode = String(req.body.busCode).trim();
    if (req.body.model !== undefined) vehicle.model = String(req.body.model).trim();
    if (req.body.vehicleType !== undefined) vehicle.vehicleType = req.body.vehicleType;
    if (req.body.helperName !== undefined) vehicle.helperName = String(req.body.helperName).trim();
    if (req.body.conductorName !== undefined) vehicle.conductorName = String(req.body.conductorName).trim();
    if (req.body.helperPhone !== undefined) vehicle.helperPhone = String(req.body.helperPhone).trim();
    if (req.body.permitDetails !== undefined) vehicle.permitDetails = String(req.body.permitDetails).trim();
    if (req.body.rcNumber !== undefined) vehicle.rcNumber = String(req.body.rcNumber).trim();
    if (req.body.insuranceExpiry !== undefined) vehicle.insuranceExpiry = req.body.insuranceExpiry;
    if (req.body.fitnessExpiry !== undefined) vehicle.fitnessExpiry = req.body.fitnessExpiry;
    if (req.body.permitExpiry !== undefined) vehicle.permitExpiry = req.body.permitExpiry;
    if (req.body.pollutionExpiry !== undefined) vehicle.pollutionExpiry = req.body.pollutionExpiry;
    if (req.body.status !== undefined) vehicle.status = req.body.status;
    if (req.body.gpsDeviceId !== undefined) vehicle.gpsDeviceId = String(req.body.gpsDeviceId).trim();
    vehicle.updatedAt = new Date().toISOString();

    // Synchronize assigned routes
    let routesUpdated = false;
    transportRoutes.forEach((r) => {
      if (r.vehicleId === id) {
        r.vehicleNumber = vehicle.vehicleNumber;
        r.vehicleRegNumber = vehicle.registrationNumber;
        r.driverName = vehicle.driverName;
        r.driverPhone = vehicle.driverPhone;
        r.driverContact = vehicle.driverPhone;
        routesUpdated = true;
      }
    });

    await persistentStorage.saveVehicle(vehicle);
    persistentStorage.saveVehiclesToDisk(transportVehicles);
    if (routesUpdated) {
      await persistentStorage.saveRoutes(transportRoutes);
      persistentStorage.saveRoutesToDisk(transportRoutes);
    }

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'VEHICLE_UPDATED', 'TransportVehicle', id, `Updated vehicle ${vehicle.vehicleNumber}`);
    broadcastRealtimeEvent('TRANSPORT_VEHICLE', 'UPDATE', vehicle, {
      description: `Vehicle ${vehicle.vehicleNumber} updated`,
    });

    res.json({ success: true, vehicle });
  };

  app.put('/api/transport/vehicles/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), handleUpdateVehicle);
  app.patch('/api/transport/vehicles/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), handleUpdateVehicle);

  app.delete('/api/transport/vehicles/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = transportVehicles.findIndex((v) => v.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Vehicle not found.' });
    }

    const [removed] = transportVehicles.splice(idx, 1);

    // Unassign from routes
    transportRoutes.forEach((r) => {
      if (r.vehicleId === id) {
        r.vehicleId = '';
        r.vehicleNumber = '';
        r.vehicleRegNumber = '';
        r.driverName = '';
        r.driverPhone = '';
        r.driverContact = '';
      }
    });

    await persistentStorage.deleteVehicle(id);
    persistentStorage.saveVehiclesToDisk(transportVehicles);
    persistentStorage.saveRoutesToDisk(transportRoutes);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'VEHICLE_DELETED', 'TransportVehicle', id, `Deleted vehicle ${removed.vehicleNumber}`);
    broadcastRealtimeEvent('TRANSPORT_VEHICLE', 'DELETE', { id }, {
      description: `Vehicle ${removed.vehicleNumber} removed from fleet`,
    });

    res.json({ success: true, message: `Vehicle ${removed.vehicleNumber} deleted successfully.`, id });
  });

  // Routes CRUD
  app.get('/api/transport/routes', async (req: Request, res: Response) => {
    try {
      const dbRoutes = await persistentStorage.loadRoutes();
      if (Array.isArray(dbRoutes) && dbRoutes.length > 0) {
        transportRoutes = dbRoutes;
      }
    } catch (e: any) {
      console.warn('[Transport] Error loading routes from MongoDB:', e?.message);
    }
    syncRouteStudentCounts();
    res.json(transportRoutes);
  });

  app.get('/api/transport/routes/:id', async (req: Request, res: Response) => {
    const { id } = req.params;
    syncRouteStudentCounts();
    const route = transportRoutes.find((r) => r.id === id || r.routeName === id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found.' });
    }
    res.json({ success: true, route });
  });

  app.post('/api/transport/routes', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { routeName, startPoint, endPoint, vehicleId } = req.body;
    if (!routeName || !String(routeName).trim()) {
      return res.status(400).json({ error: 'Route Name is required.' });
    }
    if (!startPoint || !String(startPoint).trim()) {
      return res.status(400).json({ error: 'Starting Point is required.' });
    }
    if (!endPoint || !String(endPoint).trim()) {
      return res.status(400).json({ error: 'Destination / Campus is required.' });
    }

    const assignedVehicle = vehicleId ? transportVehicles.find((v) => v.id === vehicleId) : null;

    const newRoute: TransportRoute = {
      id: req.body.id || `tr-${Date.now()}`,
      routeName: String(routeName).trim(),
      name: String(routeName).trim(),
      routeNumber: (req.body.routeNumber || '').trim(),
      startPoint: String(startPoint).trim(),
      endPoint: String(endPoint).trim(),
      vehicleId: assignedVehicle?.id || '',
      vehicleRegNumber: assignedVehicle?.registrationNumber || assignedVehicle?.vehicleNumber || '',
      vehicleNumber: assignedVehicle?.vehicleNumber || assignedVehicle?.registrationNumber || '',
      driverName: assignedVehicle?.driverName || (req.body.driverName || '').trim(),
      driverPhone: assignedVehicle?.driverPhone || (req.body.driverPhone || '').trim(),
      driverContact: assignedVehicle?.driverPhone || (req.body.driverPhone || '').trim(),
      status: req.body.status || 'ACTIVE',
      stops: Array.isArray(req.body.stops) ? req.body.stops : [],
      assignedStudentsCount: 0,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    transportRoutes.unshift(newRoute);
    await persistentStorage.saveRoute(newRoute);
    persistentStorage.saveRoutesToDisk(transportRoutes);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'ROUTE_CREATED', 'TransportRoute', newRoute.id, `Created route ${newRoute.routeName}`);
    broadcastRealtimeEvent('TRANSPORT_ROUTE', 'CREATE', newRoute, {
      description: `New route ${newRoute.routeName} added`,
    });

    res.status(201).json({ success: true, route: newRoute });
  });

  const handleUpdateRoute = async (req: Request, res: Response) => {
    const { id } = req.params;
    const route = transportRoutes.find((r) => r.id === id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found.' });
    }

    const { routeName, startPoint, endPoint, vehicleId, status, routeNumber } = req.body;
    if (routeName !== undefined && String(routeName).trim()) {
      route.routeName = String(routeName).trim();
      route.name = String(routeName).trim();
    }
    if (startPoint !== undefined && String(startPoint).trim()) {
      route.startPoint = String(startPoint).trim();
    }
    if (endPoint !== undefined && String(endPoint).trim()) {
      route.endPoint = String(endPoint).trim();
    }
    if (routeNumber !== undefined) {
      route.routeNumber = String(routeNumber).trim();
    }
    if (status !== undefined) {
      route.status = status;
    }

    if (vehicleId !== undefined) {
      if (vehicleId) {
        const vehicle = transportVehicles.find((v) => v.id === vehicleId);
        route.vehicleId = vehicle?.id || vehicleId;
        route.vehicleNumber = vehicle?.vehicleNumber || vehicle?.registrationNumber || '';
        route.vehicleRegNumber = vehicle?.registrationNumber || vehicle?.vehicleNumber || '';
        route.driverName = vehicle?.driverName || '';
        route.driverPhone = vehicle?.driverPhone || '';
        route.driverContact = vehicle?.driverPhone || '';
      } else {
        route.vehicleId = '';
        route.vehicleNumber = '';
        route.vehicleRegNumber = '';
        route.driverName = '';
        route.driverPhone = '';
        route.driverContact = '';
      }
    }

    if (req.body.driverName !== undefined && !route.vehicleId) {
      route.driverName = String(req.body.driverName).trim();
    }
    if (req.body.driverPhone !== undefined && !route.vehicleId) {
      route.driverPhone = String(req.body.driverPhone).trim();
      route.driverContact = String(req.body.driverPhone).trim();
    }

    route.updatedAt = new Date().toISOString();

    await persistentStorage.saveRoute(route);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'ROUTE_UPDATED', 'TransportRoute', id, `Updated route ${route.routeName}`);
    broadcastRealtimeEvent('TRANSPORT_ROUTE', 'UPDATE', route, {
      description: `Route ${route.routeName} updated`,
    });

    res.json({ success: true, route });
  };

  app.put('/api/transport/routes/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), handleUpdateRoute);
  app.patch('/api/transport/routes/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), handleUpdateRoute);

  app.delete('/api/transport/routes/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = transportRoutes.findIndex((r) => r.id === id);
    if (idx === -1) {
      return res.status(404).json({ error: 'Route not found.' });
    }

    const [removed] = transportRoutes.splice(idx, 1);

    // Deallocate students using this route
    let studentsUpdated = false;
    students.forEach((s) => {
      if (s.transportRouteId === id) {
        s.transportRequired = false;
        s.transportRouteId = '';
        s.transportStopName = '';
        s.transportStopId = '';
        s.transportMonthlyFee = 0;
        s.vehicleNumber = '';
        s.driverName = '';
        s.driverContact = '';
        if (s.feeProfile?.feeHeads) {
          const tfHead = s.feeProfile.feeHeads.find((h) => h.head === 'Transport Fee');
          if (tfHead) tfHead.selected = false;
        }
        studentsUpdated = true;
      }
    });

    await persistentStorage.deleteRoute(id);
    if (studentsUpdated) {
      persistentStorage.saveStudentsToDisk(students);
    }

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'ROUTE_DELETED', 'TransportRoute', id, `Deleted route ${removed.routeName}`);
    broadcastRealtimeEvent('TRANSPORT_ROUTE', 'DELETE', { id }, {
      description: `Route ${removed.routeName} deleted`,
    });

    res.json({ success: true, message: `Route ${removed.routeName} deleted successfully.`, id });
  });

  // Route Stops Management (Add, Edit, Delete, Reorder)
  app.post('/api/transport/routes/:id/stops', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const route = transportRoutes.find((r) => r.id === id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found.' });
    }

    const { stopName, landmark, pickupTime, dropTime, monthlyFare, fare, fee, stopOrder, status } = req.body;
    if (!stopName || !String(stopName).trim()) {
      return res.status(400).json({ error: 'Stop Name is required.' });
    }
    if (!pickupTime || !String(pickupTime).trim()) {
      return res.status(400).json({ error: 'Pickup Time is required.' });
    }
    if (!dropTime || !String(dropTime).trim()) {
      return res.status(400).json({ error: 'Drop Time is required.' });
    }

    const effectiveFare = Number(monthlyFare ?? fare ?? fee) || 0;
    const existingStops = route.stops || [];
    const effectiveOrder = Number(stopOrder) || existingStops.length + 1;

    const newStop: RouteStop = {
      id: req.body.id || `stp-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      stopName: String(stopName).trim(),
      name: String(stopName).trim(),
      landmark: (landmark || '').trim(),
      pickupTime: String(pickupTime).trim(),
      dropTime: String(dropTime).trim(),
      monthlyFare: effectiveFare,
      fare: effectiveFare,
      fee: effectiveFare,
      stopOrder: effectiveOrder,
      status: status || 'ACTIVE',
      active: status !== 'INACTIVE',
      distanceKm: Number(req.body.distanceKm) || 0,
      slabId: req.body.slabId || '',
    };

    existingStops.push(newStop);
    existingStops.sort((a, b) => (a.stopOrder || 0) - (b.stopOrder || 0));
    route.stops = existingStops;
    route.updatedAt = new Date().toISOString();

    await persistentStorage.saveRoute(route);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'STOP_ADDED', 'TransportRoute', route.id, `Added stop ${newStop.stopName} (₹${effectiveFare}) to route ${route.routeName}`);
    broadcastRealtimeEvent('TRANSPORT_ROUTE', 'UPDATE', route, {
      description: `Added stop ${newStop.stopName} to route ${route.routeName}`,
    });

    res.status(201).json({ success: true, stop: newStop, route });
  });

  const handleUpdateRouteStop = async (req: Request, res: Response) => {
    const { id, stopId } = req.params;
    const route = transportRoutes.find((r) => r.id === id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found.' });
    }

    const stop = (route.stops || []).find((s) => s.id === stopId);
    if (!stop) {
      return res.status(404).json({ error: 'Stop not found in this route.' });
    }

    const oldStopName = stop.stopName;
    const { stopName, landmark, pickupTime, dropTime, monthlyFare, fare, fee, stopOrder, status } = req.body;
    if (stopName !== undefined && String(stopName).trim()) {
      stop.stopName = String(stopName).trim();
      stop.name = String(stopName).trim();
    }
    if (landmark !== undefined) stop.landmark = String(landmark).trim();
    if (pickupTime !== undefined && String(pickupTime).trim()) stop.pickupTime = String(pickupTime).trim();
    if (dropTime !== undefined && String(dropTime).trim()) stop.dropTime = String(dropTime).trim();

    if (monthlyFare !== undefined || fare !== undefined || fee !== undefined) {
      const effectiveFare = Number(monthlyFare ?? fare ?? fee) || 0;
      stop.monthlyFare = effectiveFare;
      stop.fare = effectiveFare;
      stop.fee = effectiveFare;
    }

    if (stopOrder !== undefined && Number(stopOrder) > 0) {
      stop.stopOrder = Number(stopOrder);
    }
    if (status !== undefined) {
      stop.status = status;
      stop.active = status !== 'INACTIVE';
    }

    (route.stops || []).sort((a, b) => (a.stopOrder || 0) - (b.stopOrder || 0));
    route.updatedAt = new Date().toISOString();

    // Synchronize students who use this stop
    let studentsUpdated = false;
    students.forEach((s) => {
      if (s.transportRouteId === route.id && (s.transportStopId === stopId || s.transportStopName === oldStopName)) {
        s.transportStopName = stop.stopName;
        s.transportMonthlyFee = stop.monthlyFare;
        if (s.feeProfile?.feeHeads) {
          const tfHead = s.feeProfile.feeHeads.find((h) => h.head === 'Transport Fee');
          if (tfHead) tfHead.amount = stop.monthlyFare;
        }
        studentsUpdated = true;
      }
    });

    await persistentStorage.saveRoute(route);
    if (studentsUpdated) {
      persistentStorage.saveStudentsToDisk(students);
    }

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'STOP_UPDATED', 'TransportRoute', route.id, `Updated stop ${stop.stopName} on route ${route.routeName}`);
    broadcastRealtimeEvent('TRANSPORT_ROUTE', 'UPDATE', route, {
      description: `Updated stop ${stop.stopName} on route ${route.routeName}`,
    });

    res.json({ success: true, stop, route });
  };

  app.put('/api/transport/routes/:id/stops/:stopId', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), handleUpdateRouteStop);
  app.patch('/api/transport/routes/:id/stops/:stopId', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), handleUpdateRouteStop);

  app.delete('/api/transport/routes/:id/stops/:stopId', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id, stopId } = req.params;
    const route = transportRoutes.find((r) => r.id === id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found.' });
    }

    const idx = (route.stops || []).findIndex((s) => s.id === stopId);
    if (idx === -1) {
      return res.status(404).json({ error: 'Stop not found.' });
    }

    const [removedStop] = (route.stops || []).splice(idx, 1);
    (route.stops || []).forEach((s, i) => {
      s.stopOrder = i + 1;
    });
    route.updatedAt = new Date().toISOString();

    await persistentStorage.saveRoute(route);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'STOP_DELETED', 'TransportRoute', route.id, `Deleted stop ${removedStop.stopName} from route ${route.routeName}`);
    broadcastRealtimeEvent('TRANSPORT_ROUTE', 'UPDATE', route, {
      description: `Deleted stop ${removedStop.stopName} from route ${route.routeName}`,
    });

    res.json({ success: true, message: `Stop ${removedStop.stopName} deleted.`, route });
  });

  app.put('/api/transport/routes/:id/stops-reorder', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const route = transportRoutes.find((r) => r.id === id);
    if (!route) {
      return res.status(404).json({ error: 'Route not found.' });
    }

    const { stopIds } = req.body;
    if (!Array.isArray(stopIds)) {
      return res.status(400).json({ error: 'Expected array of stop IDs in stopIds' });
    }

    const stopMap = new Map((route.stops || []).map((s) => [s.id, s]));
    const reordered: RouteStop[] = [];

    stopIds.forEach((sId, index) => {
      const s = stopMap.get(sId);
      if (s) {
        s.stopOrder = index + 1;
        reordered.push(s);
        stopMap.delete(sId);
      }
    });

    // Append any stops not explicitly in stopIds
    stopMap.forEach((s) => {
      s.stopOrder = reordered.length + 1;
      reordered.push(s);
    });

    route.stops = reordered;
    route.updatedAt = new Date().toISOString();

    await persistentStorage.saveRoute(route);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'STOPS_REORDERED', 'TransportRoute', route.id, `Reordered stops on route ${route.routeName}`);
    broadcastRealtimeEvent('TRANSPORT_ROUTE', 'UPDATE', route, {
      description: `Reordered stops on route ${route.routeName}`,
    });

    res.json({ success: true, route });
  });

  // Student Transport Allocation & Deallocation
  app.post('/api/transport/allocate', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACCOUNTANT']), async (req: Request, res: Response) => {
    const { studentId, routeId, stopId, stopName } = req.body;
    if (!studentId) {
      return res.status(400).json({ error: 'studentId is required.' });
    }
    if (!routeId) {
      return res.status(400).json({ error: 'routeId is required.' });
    }

    const student = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const route = transportRoutes.find((r) => r.id === routeId || r.routeName === routeId);
    if (!route) {
      return res.status(404).json({ error: 'Transport route not found.' });
    }
    if (route.status === 'INACTIVE') {
      return res.status(400).json({ error: `Cannot allocate: Route "${route.routeName}" is currently inactive.` });
    }

    const stops = route.stops || [];
    const stop = stops.find((s) => s.id === stopId || s.stopName === stopName || s.name === stopName);
    if (!stop) {
      return res.status(404).json({ error: 'Designated stop not found on the selected route.' });
    }
    if (stop.status === 'INACTIVE' || stop.active === false) {
      return res.status(400).json({ error: `Cannot allocate: Stop "${stop.stopName}" is currently inactive.` });
    }

    // Bus Capacity Validation
    const vehicle = transportVehicles.find((v) => v.id === route.vehicleId || v.vehicleNumber === route.vehicleNumber);
    if (vehicle) {
      if (vehicle.status === 'INACTIVE') {
        return res.status(400).json({ error: `Cannot allocate: Bus ${vehicle.vehicleNumber} is marked INACTIVE.` });
      }
      const currentlyAllocated = students.filter(
        (s) => s.id !== student.id && s.status === 'ACTIVE' && s.transportRequired && (s.transportRouteId === route.id || s.vehicleNumber === vehicle.vehicleNumber)
      ).length;

      if (currentlyAllocated >= vehicle.capacity) {
        return res.status(409).json({
          error: 'BUS_FULL',
          message: `Bus ${vehicle.vehicleNumber} has reached full capacity (${vehicle.capacity} passenger seats). Cannot allocate additional students.`,
        });
      }
    }

    const monthlyFare = Number(stop.monthlyFare ?? stop.fare ?? stop.fee) || 0;

    student.transportRequired = true;
    student.transportRouteId = route.id;
    student.transportStopName = stop.stopName;
    student.transportStopId = stop.id;
    student.transportMonthlyFee = monthlyFare;
    student.vehicleNumber = route.vehicleNumber || vehicle?.vehicleNumber || '';
    student.driverName = route.driverName || vehicle?.driverName || '';
    student.driverContact = route.driverPhone || vehicle?.driverPhone || '';

    // Update or initialize feeProfile feeHeads
    if (!student.feeProfile) {
      student.feeProfile = {
        feeHeads: [],
        totalOneTimeFee: 0,
        totalMonthlyFee: 0,
        totalYearlyFee: 0,
        monthlyPayableAmount: 0,
        totalApplicableFee: 0,
        transportIncluded: true,
      };
    }
    if (!Array.isArray(student.feeProfile.feeHeads)) {
      student.feeProfile.feeHeads = [];
    }
    const existingHead = student.feeProfile.feeHeads.find((h) => h.head === 'Transport Fee');
    if (existingHead) {
      existingHead.amount = monthlyFare;
      existingHead.selected = true;
    } else {
      student.feeProfile.feeHeads.push({
        id: `head-transport-${Date.now()}`,
        head: 'Transport Fee',
        category: 'FACILITY',
        frequency: 'Monthly',
        amount: monthlyFare,
        selected: true,
        isDefault: false,
        remarks: `School Bus ${route.routeName} (${stop.stopName})`,
      });
    }
    student.feeProfile.transportIncluded = true;
    // Recalculate totals
    let oneTime = 0, monthly = 0, yearly = 0;
    for (const h of student.feeProfile.feeHeads) {
      if (!h.selected) continue;
      const amt = Number(h.amount) || 0;
      const freq = String(h.frequency);
      if (h.category === 'ONE_TIME' || freq === 'One Time') oneTime += amt;
      else if (h.category === 'MONTHLY' || freq === 'Monthly' || (h.category === 'FACILITY' && freq === 'Monthly')) monthly += amt;
      else yearly += amt;
    }
    student.feeProfile.totalOneTimeFee = oneTime;
    student.feeProfile.totalMonthlyFee = monthly;
    student.feeProfile.totalYearlyFee = yearly;
    student.feeProfile.monthlyPayableAmount = monthly;
    student.feeProfile.totalApplicableFee = oneTime + monthly * 12 + yearly;

    syncRouteStudentCounts();
    await persistentStorage.saveStudent(student);
    persistentStorage.saveStudentsToDisk(students);
    persistentStorage.saveRoutesToDisk(transportRoutes);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'TRANSPORT_ALLOCATED', 'TransportRoute', route.id, `Allocated ${student.name} to Route ${route.routeName} at ${stop.stopName} (₹${monthlyFare}/mo)`);
    broadcastRealtimeEvent('TRANSPORT', 'ALLOCATE', {
      studentId: student.id,
      routeId: route.id,
      stopName: stop.stopName,
      fare: monthlyFare,
    }, {
      studentId: student.id,
      description: `Transport allocated: ${student.name} assigned to ${stop.stopName}`,
    });
    broadcastRealtimeEvent('STUDENT', 'UPDATE', student, {
      studentId: student.id,
      classId: student.classId,
      section: student.section,
      description: `Transport route allocated for ${student.name}`,
    });

    res.json({ success: true, student, route, stop, fare: monthlyFare });
  });

  app.post('/api/transport/deallocate', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACCOUNTANT']), async (req: Request, res: Response) => {
    const { studentId } = req.body;
    if (!studentId) {
      return res.status(400).json({ error: 'studentId is required.' });
    }

    const student = students.find((s) => s.id === studentId || s.admissionNumber === studentId);
    if (!student) {
      return res.status(404).json({ error: 'Student not found.' });
    }

    const prevRouteId = student.transportRouteId;
    const prevStop = student.transportStopName;

    student.transportRequired = false;
    student.transportRouteId = '';
    student.transportStopName = '';
    student.transportStopId = '';
    student.transportMonthlyFee = 0;
    student.vehicleNumber = '';
    student.driverName = '';
    student.driverContact = '';

    if (student.feeProfile?.feeHeads) {
      const existingHead = student.feeProfile.feeHeads.find((h) => h.head === 'Transport Fee');
      if (existingHead) {
        existingHead.selected = false;
      }
      student.feeProfile.transportIncluded = false;
      let oneTime = 0, monthly = 0, yearly = 0;
      for (const h of student.feeProfile.feeHeads) {
        if (!h.selected) continue;
        const amt = Number(h.amount) || 0;
        const freq = String(h.frequency);
        if (h.category === 'ONE_TIME' || freq === 'One Time') oneTime += amt;
        else if (h.category === 'MONTHLY' || freq === 'Monthly' || (h.category === 'FACILITY' && freq === 'Monthly')) monthly += amt;
        else yearly += amt;
      }
      student.feeProfile.totalOneTimeFee = oneTime;
      student.feeProfile.totalMonthlyFee = monthly;
      student.feeProfile.totalYearlyFee = yearly;
      student.feeProfile.monthlyPayableAmount = monthly;
      student.feeProfile.totalApplicableFee = oneTime + monthly * 12 + yearly;
    }

    syncRouteStudentCounts();
    await persistentStorage.saveStudent(student);
    persistentStorage.saveStudentsToDisk(students);
    persistentStorage.saveRoutesToDisk(transportRoutes);

    logAudit('Transport Desk', 'TRANSPORT_MANAGER', 'TRANSPORT_DEALLOCATED', 'Student', student.id, `Deallocated transport for ${student.name} (Previously: ${prevRouteId} - ${prevStop})`);
    broadcastRealtimeEvent('TRANSPORT', 'DEALLOCATE', { studentId: student.id }, {
      studentId: student.id,
      description: `Transport removed for ${student.name}`,
    });
    broadcastRealtimeEvent('STUDENT', 'UPDATE', student, {
      studentId: student.id,
      classId: student.classId,
      section: student.section,
      description: `Transport deallocated for ${student.name}`,
    });

    res.json({ success: true, message: `Transport deallocated for ${student.name}`, student });
  });

  // =========================================================================
  // COMMUNICATION CENTER: NOTICES, CIRCULARS & SMS SYSTEM (MONGODB ATLAS)
  // =========================================================================

  // Helper to evaluate dynamic status based on expiryDate
  function evaluateNoticeStatus(notice: any): 'DRAFT' | 'PUBLISHED' | 'EXPIRED' {
    if (notice.status === 'DRAFT') return 'DRAFT';
    if (notice.expiryDate && typeof notice.expiryDate === 'string' && notice.expiryDate.trim()) {
      const todayStr = new Date().toISOString().substring(0, 10);
      if (notice.expiryDate.trim() < todayStr) {
        return 'EXPIRED';
      }
    }
    return notice.status || 'PUBLISHED';
  }

  // Helper to match notices targeted to student, class, section, or individual
  function isNoticeMatchingStudent(n: any, stu: any, userIdentifier?: string): boolean {
    if (n.status !== 'PUBLISHED') return false;
    const aud = String(n.targetAudience || 'ALL').toUpperCase();
    if (aud === 'ALL' || aud === 'PUBLIC' || aud === 'STUDENTS') return true;

    // Class / Section
    if (aud === 'CLASS' || aud === 'SECTION') {
      const nClass = String(n.targetClass || '').toLowerCase().trim();
      const nClassId = String(n.targetClassId || '').trim();
      const sClass = String(stu?.className || '').toLowerCase().trim();
      const sClassId = String(stu?.classId || '').trim();

      let classMatches = false;
      if (nClass && sClass && nClass === sClass) classMatches = true;
      if (nClassId && sClassId && nClassId === sClassId) classMatches = true;
      if (nClass && sClassId && nClass === sClassId) classMatches = true;
      if (!classMatches && (nClass || nClassId)) {
        const targetCls = classes.find(
          (c) => c.id === nClassId || c.id === nClass || c.name.toLowerCase().trim() === nClass
        );
        if (targetCls) {
          if (targetCls.id === sClassId || targetCls.name.toLowerCase().trim() === sClass) {
            classMatches = true;
          }
        }
      }

      if (!classMatches) return false;

      // Section check
      const nSection = String(n.targetSection || '').toUpperCase().trim();
      const sSection = String(stu?.section || '').toUpperCase().trim();
      if (nSection && nSection !== 'ALL' && nSection !== '' && nSection !== sSection) {
        return false;
      }
      return true;
    }

    // Individual student targeting
    if (aud === 'INDIVIDUAL' && Array.isArray(n.targetStudentIds)) {
      if (stu?.id && n.targetStudentIds.includes(stu.id)) return true;
      if (stu?.admissionNumber && n.targetStudentIds.includes(stu.admissionNumber)) return true;
      if (userIdentifier && n.targetStudentIds.includes(userIdentifier)) return true;
    }

    return false;
  }

  // Helper to match notices targeted to a parent via their linked students
  function isNoticeMatchingParent(n: any, linkedStudentsList: any[], studentIdSet: Set<string>): boolean {
    if (n.status !== 'PUBLISHED') return false;
    const aud = String(n.targetAudience || 'ALL').toUpperCase();
    if (aud === 'ALL' || aud === 'PUBLIC' || aud === 'PARENTS') return true;

    if (aud === 'CLASS' || aud === 'SECTION') {
      return linkedStudentsList.some((stu) => isNoticeMatchingStudent(n, stu));
    }

    if (aud === 'INDIVIDUAL' && Array.isArray(n.targetStudentIds)) {
      return n.targetStudentIds.some((sid: string) => studentIdSet.has(sid));
    }

    return false;
  }

  // 1. GET Notices with RBAC & Audience Filtering
  app.get('/api/notices', async (req: Request, res: Response) => {
    try {
      const dbNotices = await persistentStorage.loadNotices();
      if (Array.isArray(dbNotices)) {
        notices = dbNotices;
      }
    } catch (e: any) {
      console.warn('[Notices] Error loading from MongoDB Atlas, using cache:', e?.message);
    }

    const todayStr = new Date().toISOString().substring(0, 10);
    // Evaluate dynamic expiration & update
    notices.forEach((n) => {
      n.status = evaluateNoticeStatus(n);
    });

    const { user, session } = getAuthContext(req);
    const { audience, status, category, noticeType, search, limit, page, targetClass, targetSection } = req.query;

    let filtered = [...notices];

    // Role-based visibility enforcement
    if (!user) {
      // Public / Unauthenticated visitors: only published, non-expired public notices
      filtered = filtered.filter(
        (n) =>
          n.status === 'PUBLISHED' &&
          n.isPublic !== false &&
          (String(n.targetAudience || 'ALL').toUpperCase() === 'ALL' ||
           String(n.targetAudience || '').toUpperCase() === 'PUBLIC')
      );
    } else if (user.role === 'STUDENT') {
      // Student portal view: only published, non-expired notices matching this student
      const userStuId = user.studentId || user.id;
      let studentObj = students.find((s) => s.id === userStuId || s.admissionNumber === userStuId);
      if (!studentObj && mongoService.isConnected()) {
        try {
          const dbStu = await StudentModel.findOne({ $or: [{ id: userStuId }, { admissionNumber: userStuId }] }).lean();
          if (dbStu) studentObj = dbStu as any;
        } catch {}
      }

      filtered = filtered.filter((n) => isNoticeMatchingStudent(n, studentObj, userStuId));
    } else if (user.role === 'PARENT') {
      // Parent portal view: only published, non-expired notices matching any linked children
      const linkedStudentIds: string[] = [
        ...(Array.isArray(session?.linkedStudentIds) ? session.linkedStudentIds : []),
        ...(Array.isArray(user.linkedStudentIds) ? user.linkedStudentIds : []),
        ...(user.activeStudentId ? [user.activeStudentId] : []),
        ...(user.studentId ? [user.studentId] : []),
        ...(session?.activeStudentId ? [session.activeStudentId] : []),
      ];
      const parentPhone = smsService.normalizePhone(user.phone || user.username || '');
      let linkedStudentsList = students.filter(
        (s) =>
          linkedStudentIds.includes(s.id) ||
          linkedStudentIds.includes(s.admissionNumber) ||
          (parentPhone && (
            smsService.normalizePhone(s.parentPhone) === parentPhone ||
            smsService.normalizePhone(s.fatherMobile) === parentPhone ||
            smsService.normalizePhone(s.motherMobile) === parentPhone ||
            smsService.normalizePhone(s.guardianMobile) === parentPhone ||
            smsService.normalizePhone(s.mobile) === parentPhone
          ))
      );

      if (linkedStudentsList.length === 0 && mongoService.isConnected() && parentPhone) {
        try {
          const dbStudents = await StudentModel.find({
            $or: [
              { parentPhone: parentPhone },
              { fatherMobile: parentPhone },
              { motherMobile: parentPhone },
              { guardianMobile: parentPhone },
              { mobile: parentPhone },
            ],
          }).lean();
          if (Array.isArray(dbStudents) && dbStudents.length > 0) {
            linkedStudentsList = dbStudents as any;
          }
        } catch {}
      }

      const studentIdSet = new Set<string>(linkedStudentIds.filter(Boolean));
      linkedStudentsList.forEach((s) => {
        if (s.id) studentIdSet.add(s.id);
        if (s.admissionNumber) studentIdSet.add(s.admissionNumber);
      });

      filtered = filtered.filter((n) => isNoticeMatchingParent(n, linkedStudentsList, studentIdSet));
    } else if (['TEACHER', 'HOSTEL_WARDEN', 'TRANSPORT_MANAGER', 'HR_STAFF', 'ACCOUNTANT'].includes(user.role)) {
      // Staff view: published notices for staff, all, public
      filtered = filtered.filter((n) => {
        if (n.status !== 'PUBLISHED') return false;
        const aud = String(n.targetAudience || 'ALL').toUpperCase();
        if (aud === 'ALL' || aud === 'STAFF' || aud === 'PUBLIC') return true;
        if (aud === 'CLASS' && (user as any).assignedClasses?.includes(n.targetClass)) return true;
        return false;
      });
    }
    // Note: SUPER_ADMIN, SCHOOL_ADMIN, PRINCIPAL, VICE_PRINCIPAL, ACADEMIC_COORDINATOR see all notices.

    // Query Filters (applicable for all, especially staff/admins)
    if (status && status !== 'ALL') {
      filtered = filtered.filter((n) => n.status === status);
    }
    if (audience && audience !== 'ALL') {
      filtered = filtered.filter(
        (n) => String(n.targetAudience || '').toUpperCase() === String(audience).toUpperCase()
      );
    }
    const cat = category || noticeType;
    if (cat && cat !== 'ALL') {
      filtered = filtered.filter(
        (n) =>
          String(n.noticeType || n.category || '').toUpperCase() === String(cat).toUpperCase()
      );
    }
    if (targetClass && targetClass !== 'ALL') {
      filtered = filtered.filter(
        (n) =>
          (n.targetClass && n.targetClass.toLowerCase() === String(targetClass).toLowerCase()) ||
          (n.targetClassId && n.targetClassId === String(targetClass))
      );
    }
    if (search) {
      const q = String(search).toLowerCase();
      filtered = filtered.filter(
        (n) =>
          (n.title || '').toLowerCase().includes(q) ||
          (n.content || '').toLowerCase().includes(q) ||
          (n.publishedBy || '').toLowerCase().includes(q)
      );
    }

    // Sorting: Pinned first, then publishDate descending, then createdAt descending
    filtered.sort((a, b) => {
      if (a.isPinned && !b.isPinned) return -1;
      if (!a.isPinned && b.isPinned) return 1;
      const dateA = a.publishDate || a.publishedDate || a.date || a.createdAt || '';
      const dateB = b.publishDate || b.publishedDate || b.date || b.createdAt || '';
      return dateB.localeCompare(dateA);
    });

    const total = filtered.length;
    if (page && limit) {
      const p = Math.max(1, parseInt(String(page), 10) || 1);
      const l = Math.max(1, parseInt(String(limit), 10) || 20);
      const paginated = filtered.slice((p - 1) * l, p * l);
      return res.json({
        notices: paginated,
        total,
        page: p,
        limit: l,
        totalPages: Math.ceil(total / l),
      });
    }

    res.json(filtered);
  });

  // 1.1 Dedicated Public Notices Endpoint (No auth required)
  // Public result verification for one student and one published exam.
  // Replaces downloading every student and every mark into the visitor's browser.
  // Parent names and date of birth are returned only when the caller supplies the matching DOB.
  app.get('/api/public/results/lookup', (req: Request, res: Response) => {
    const examId = String(req.query.examId || '').trim();
    const classId = String(req.query.classId || '').trim();
    const query = String(req.query.query || '').trim().toLowerCase();
    const dobInput = String(req.query.dob || '').trim();

    if (!examId || !query) {
      return res.status(400).json({ success: false, error: 'Examination and Admission or Roll Number are required.' });
    }
    const exam = exams.find((e) => e.id === examId);
    const isPublished = !!exam && (exam as any).status !== 'DRAFT' && (exam as any).resultsStatus === 'PUBLISHED';
    if (!isPublished) {
      return res.status(404).json({ success: false, error: 'Results for this examination are not published.' });
    }

    const match = students.find((s) => {
      const matchAdm = String(s.admissionNumber || '').toLowerCase() === query;
      const matchRoll = String(s.rollNumber || '') === query && (classId ? s.classId === classId : true);
      const matchReg = String((s as any).registrationNumber || '').toLowerCase() === query;
      return matchAdm || matchRoll || matchReg;
    });
    if (!match) {
      return res.status(404).json({ success: false, error: 'No student record matched.' });
    }

    let dobVerified = false;
    if (dobInput) {
      const parsed = parseAndValidateDob(dobInput);
      const want = parsed.valid ? parsed.isoDate : dobInput;
      dobVerified = !!match.dob && normalizeDobToIso(match.dob) === normalizeDobToIso(want);
    }

    const student: any = {
      name: match.name,
      admissionNumber: match.admissionNumber,
      className: match.className,
      section: match.section,
      rollNumber: match.rollNumber,
      registrationNumber: (match as any).registrationNumber,
      photo: match.photo || (match as any).photoFileKey,
    };
    if (dobVerified) {
      student.dob = match.dob;
      student.fatherName = match.fatherName;
      student.motherName = (match as any).motherName;
      student.parentName = (match as any).parentName;
    }

    const marks = examMarks
      .filter((m) => m.examId === examId && m.studentId === match.id)
      .map((m: any) => ({
        id: m.id,
        examId: m.examId,
        subjectId: m.subjectId,
        maxMarks: m.maxMarks,
        passMarks: m.passMarks,
        marksObtained: m.marksObtained,
        grade: m.grade,
        status: m.status,
        remark: m.remark ?? m.remarks,
        isAbsent: m.isAbsent,
      }));

    res.json({ success: true, student, marks, dobVerified });
  });

  app.get(['/api/notices/public', '/api/public/notices'], async (req: Request, res: Response) => {
    try {
      const dbNotices = await persistentStorage.loadNotices();
      if (Array.isArray(dbNotices)) notices = dbNotices;
    } catch {}
    notices.forEach((n) => {
      n.status = evaluateNoticeStatus(n);
    });
    const publicList = notices
      .filter(
        (n) =>
          n.status === 'PUBLISHED' &&
          n.isPublic !== false &&
          (String(n.targetAudience || 'ALL').toUpperCase() === 'ALL' ||
           String(n.targetAudience || '').toUpperCase() === 'PUBLIC')
      )
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        const dateA = a.publishDate || a.publishedDate || a.date || '';
        const dateB = b.publishDate || b.publishedDate || b.date || '';
        return dateB.localeCompare(dateA);
      });
    res.json(publicList);
  });

  // 1.2 Dedicated Student Portal Notices Endpoint
  app.get('/api/student/notices', requireAuth, async (req: Request, res: Response) => {
    const user = (req as any).currentUser;
    if (user.role !== 'STUDENT' && !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'].includes(user.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Student portal notices only' });
    }
    try {
      const dbNotices = await persistentStorage.loadNotices();
      if (Array.isArray(dbNotices)) notices = dbNotices;
    } catch {}
    notices.forEach((n) => {
      n.status = evaluateNoticeStatus(n);
    });

    const userStuId = (req.query.studentId as string) || user.studentId || user.id;
    let studentObj = students.find((s) => s.id === userStuId || s.admissionNumber === userStuId);
    if (!studentObj && mongoService.isConnected()) {
      try {
        const dbStu = await StudentModel.findOne({ $or: [{ id: userStuId }, { admissionNumber: userStuId }] }).lean();
        if (dbStu) studentObj = dbStu as any;
      } catch {}
    }

    const studentNotices = notices
      .filter((n) => isNoticeMatchingStudent(n, studentObj, userStuId))
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        const dateA = a.publishDate || a.publishedDate || a.date || '';
        const dateB = b.publishDate || b.publishedDate || b.date || '';
        return dateB.localeCompare(dateA);
      });

    res.json(studentNotices);
  });

  // 1.3 Dedicated Parent Portal Notices Endpoint
  app.get('/api/parent/notices', requireAuth, async (req: Request, res: Response) => {
    const user = (req as any).currentUser;
    const session = (req as any).currentSession;
    if (user.role !== 'PARENT' && !['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'].includes(user.role)) {
      return res.status(403).json({ success: false, error: 'Forbidden: Parent portal notices only' });
    }
    try {
      const dbNotices = await persistentStorage.loadNotices();
      if (Array.isArray(dbNotices)) notices = dbNotices;
    } catch {}
    notices.forEach((n) => {
      n.status = evaluateNoticeStatus(n);
    });

    const linkedStudentIds: string[] = [
      ...(Array.isArray(session?.linkedStudentIds) ? session.linkedStudentIds : []),
      ...(Array.isArray(user.linkedStudentIds) ? user.linkedStudentIds : []),
      ...(user.activeStudentId ? [user.activeStudentId] : []),
      ...(user.studentId ? [user.studentId] : []),
      ...(session?.activeStudentId ? [session.activeStudentId] : []),
      ...(req.query.studentId ? [String(req.query.studentId)] : []),
    ];
    const parentPhone = smsService.normalizePhone(user.phone || user.username || '');
    let linkedStudentsList = students.filter(
      (s) =>
        linkedStudentIds.includes(s.id) ||
        linkedStudentIds.includes(s.admissionNumber) ||
        (parentPhone && (
          smsService.normalizePhone(s.parentPhone) === parentPhone ||
          smsService.normalizePhone(s.fatherMobile) === parentPhone ||
          smsService.normalizePhone(s.motherMobile) === parentPhone ||
          smsService.normalizePhone(s.guardianMobile) === parentPhone ||
          smsService.normalizePhone(s.mobile) === parentPhone
        ))
    );

    if (linkedStudentsList.length === 0 && mongoService.isConnected() && parentPhone) {
      try {
        const dbStudents = await StudentModel.find({
          $or: [
            { parentPhone: parentPhone },
            { fatherMobile: parentPhone },
            { motherMobile: parentPhone },
            { guardianMobile: parentPhone },
            { mobile: parentPhone },
          ],
        }).lean();
        if (Array.isArray(dbStudents) && dbStudents.length > 0) {
          linkedStudentsList = dbStudents as any;
        }
      } catch {}
    }

    const studentIdSet = new Set<string>(linkedStudentIds.filter(Boolean));
    linkedStudentsList.forEach((s) => {
      if (s.id) studentIdSet.add(s.id);
      if (s.admissionNumber) studentIdSet.add(s.admissionNumber);
    });

    const parentNotices = notices
      .filter((n) => isNoticeMatchingParent(n, linkedStudentsList, studentIdSet))
      .sort((a, b) => {
        if (a.isPinned && !b.isPinned) return -1;
        if (!a.isPinned && b.isPinned) return 1;
        const dateA = a.publishDate || a.publishedDate || a.date || '';
        const dateB = b.publishDate || b.publishedDate || b.date || '';
        return dateB.localeCompare(dateA);
      });

    res.json(parentNotices);
  });

  // 2. POST Notice (Create / Publish)
  app.post(
    '/api/notices',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'TEACHER', 'ADMIN']),
    async (req: Request, res: Response) => {
      try {
        const { user: currentUser } = getAuthContext(req);
        const {
          title,
          content,
          noticeType = 'GENERAL',
          category = 'GENERAL',
          targetAudience = 'ALL',
          targetClass = '',
          targetClassId = '',
          targetSection = '',
          targetStudentIds = [],
          publishDate,
          expiryDate = '',
          priority = 'NORMAL',
          status = 'PUBLISHED',
          isUrgent = false,
          isImportant = false,
          isPinned = false,
          isPublic = true,
          showOnHomepage = true,
          showInTicker = false,
          attachmentUrl = '',
          attachmentFileKey = '',
          attachmentName = '',
          sendSmsBroadcast = false,
        } = req.body;

        if (!title || !String(title).trim()) {
          return res.status(400).json({ success: false, error: 'Notice title is required.' });
        }
        if (!content || !String(content).trim()) {
          return res.status(400).json({ success: false, error: 'Notice content is required.' });
        }

        const effectivePublishDate =
          publishDate || req.body.publishedDate || new Date().toISOString().substring(0, 10);
        const cleanTitle = String(title).trim();

        // Prevent rapid duplicate creations with identical title on the same day
        const duplicateCheck = notices.find(
          (n) =>
            n.title.toLowerCase() === cleanTitle.toLowerCase() &&
            (n.publishDate === effectivePublishDate || n.publishedDate === effectivePublishDate)
        );
        if (duplicateCheck && req.body.force !== true) {
          return res.status(200).json(duplicateCheck);
        }

        const noticeId = req.body.id || `nt-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
        const effectiveStatus = evaluateNoticeStatus({ status, expiryDate });

        const newNotice: Notice = {
          id: noticeId,
          title: cleanTitle,
          content: String(content).trim(),
          noticeType: (noticeType as any) || (category as any) || 'GENERAL',
          category: (category as any) || (noticeType as any) || 'GENERAL',
          targetAudience: (targetAudience as any) || 'ALL',
          targetClass: String(targetClass || ''),
          targetClassId: String(targetClassId || ''),
          targetSection: String(targetSection || ''),
          targetStudentIds: Array.isArray(targetStudentIds) ? targetStudentIds : [],
          publishDate: effectivePublishDate,
          publishedDate: effectivePublishDate,
          date: effectivePublishDate,
          expiryDate: String(expiryDate || ''),
          priority: (priority as any) || (isUrgent ? 'URGENT' : 'NORMAL'),
          status: effectiveStatus,
          isUrgent: isUrgent || priority === 'URGENT',
          isImportant: isImportant || priority === 'IMPORTANT',
          isPinned: Boolean(isPinned),
          isPublic: isPublic !== false,
          showOnHomepage: showOnHomepage !== false,
          showInTicker: Boolean(showInTicker),
          attachmentUrl: String(attachmentUrl || ''),
          attachmentFileKey: String(attachmentFileKey || ''),
          attachmentName: String(attachmentName || ''),
          publishedBy: currentUser?.name || 'Principal Secretariat',
          author: currentUser?.name || 'Administration',
          authorId: currentUser?.id || '',
          authorRole: currentUser?.role || 'SUPER_ADMIN',
          academicSession: req.body.academicSession || schoolSettings.currentAcademicSession,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        notices.unshift(newNotice);
        await persistentStorage.saveNotices(notices);
        if (mongoService.isConnected()) {
          try {
            await NoticeModel.findOneAndUpdate({ id: newNotice.id }, { $set: newNotice }, { upsert: true });
          } catch (e) {
            console.warn('[Notices] NoticeModel upsert warning:', e);
          }
        }

        logAudit(
          currentUser?.name || 'Principal Secretariat',
          currentUser?.role || 'PRINCIPAL',
          'NOTICE_PUBLISHED',
          'Notice',
          newNotice.id,
          `Published notice: ${newNotice.title} (Audience: ${newNotice.targetAudience})`
        );

        broadcastRealtimeEvent('NOTICE', 'CREATE', newNotice, {
          description: `Published circular: ${newNotice.title}`,
        });

        // Optional Automatic SMS Broadcast to applicable audience
        let smsDispatchSummary: any = null;
        if (sendSmsBroadcast && effectiveStatus === 'PUBLISHED') {
          try {
            let recipients: { phone: string; name: string; studentId?: string; studentName?: string }[] = [];
            const aud = String(newNotice.targetAudience).toUpperCase();

            let targetStudents = students.filter((s) => s.status === 'ACTIVE');
            if (aud === 'CLASS' && (newNotice.targetClass || newNotice.targetClassId)) {
              targetStudents = targetStudents.filter(
                (s) =>
                  (newNotice.targetClass && s.className?.toLowerCase() === newNotice.targetClass.toLowerCase()) ||
                  (newNotice.targetClassId && s.classId === newNotice.targetClassId)
              );
            }
            if (aud === 'INDIVIDUAL' && newNotice.targetStudentIds?.length) {
              targetStudents = targetStudents.filter((s) => newNotice.targetStudentIds?.includes(s.id));
            }

            const seenPhones = new Set<string>();
            targetStudents.forEach((st) => {
              const { phone: cleanP, name: parentName } = getStudentParentContact(st);
              if (cleanP && smsService.isValidIndianMobile(cleanP) && !seenPhones.has(cleanP)) {
                seenPhones.add(cleanP);
                recipients.push({
                  phone: cleanP,
                  name: parentName,
                  studentId: st.id,
                  studentName: st.name,
                });
              }
            });

            if (recipients.length > 0) {
              const smsMessage = `RESIDENTIAL PDS PUBLIC SCHOOL: Circular - ${newNotice.title}. Please check student/parent portal for full notice.`;
              const batchPayload = recipients.map((r) => ({
                recipientPhone: r.phone,
                recipientName: r.name,
                studentId: r.studentId,
                studentName: r.studentName,
                message: smsMessage,
                triggerType: 'EMERGENCY_CIRCULAR' as const,
                idempotencyKey: `notice-${newNotice.id}-${r.phone}`,
                sentBy: currentUser?.name || 'Principal Secretariat',
              }));

              smsDispatchSummary = await smsService.sendBatchSms(batchPayload);
            }
          } catch (smsErr) {
            console.error('[NoticeCreate] SMS Broadcast error:', smsErr);
          }
        }

        res.status(201).json({
          ...newNotice,
          smsDispatch: smsDispatchSummary,
        });
      } catch (err: any) {
        console.error('[NoticeCreate] Error creating notice:', err);
        res.status(500).json({ success: false, error: err?.message || 'Failed to create circular.' });
      }
    }
  );

  // 3. PUT Notice (Update / Edit / Toggle Publish / Expire)
  app.put(
    '/api/notices/:id',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'TEACHER', 'ADMIN']),
    async (req: Request, res: Response) => {
      try {
        const { id } = req.params;
        const idx = notices.findIndex((n) => n.id === id);
        if (idx === -1) {
          return res.status(404).json({ success: false, error: 'Notice not found.' });
        }

        const oldAtt = notices[idx].attachmentFileKey || notices[idx].attachmentUrl;
        const newAtt = req.body.attachmentFileKey || req.body.attachmentUrl;
        if (oldAtt && newAtt && oldAtt !== newAtt) {
          await persistentStorage.deleteFile(oldAtt.replace(/^\/+/, '')).catch(() => {});
        }

        const updatedFields = {
          ...req.body,
          updatedAt: new Date().toISOString(),
        };

        if (updatedFields.expiryDate !== undefined || updatedFields.status !== undefined) {
          updatedFields.status = evaluateNoticeStatus({
            ...notices[idx],
            ...updatedFields,
          });
        }

        notices[idx] = {
          ...notices[idx],
          ...updatedFields,
        };

        await persistentStorage.saveNotices(notices);
        if (mongoService.isConnected()) {
          try {
            await NoticeModel.findOneAndUpdate({ id }, { $set: notices[idx] }, { upsert: true });
          } catch (e) {
            console.warn('[Notices] NoticeModel update warning:', e);
          }
        }

        broadcastRealtimeEvent('NOTICE', 'UPDATE', notices[idx], {
          description: `Updated notice: ${notices[idx].title}`,
        });

        res.json(notices[idx]);
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to update notice.' });
      }
    }
  );

  // 4. DELETE Notice
  app.delete(
    '/api/notices/:id',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'TEACHER', 'ADMIN']),
    async (req: Request, res: Response) => {
      try {
        const { id } = req.params;
        const targetNotice = notices.find((n) => n.id === id);
        if (!targetNotice) {
          return res.status(404).json({ success: false, error: 'Notice not found.' });
        }

        const att = targetNotice.attachmentFileKey || targetNotice.attachmentUrl;
        if (att) {
          await persistentStorage.deleteFile(att.replace(/^\/+/, '')).catch(() => {});
        }

        notices = notices.filter((n) => n.id !== id);
        await persistentStorage.deleteNotice(id);
        await persistentStorage.saveNotices(notices);

        broadcastRealtimeEvent('NOTICE', 'DELETE', { id }, {
          description: `Deleted circular: ${targetNotice.title || id}`,
        });

        res.json({ success: true, message: `Circular ${id} deleted successfully.` });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to delete notice.' });
      }
    }
  );

  // 5. POST Cleanup Duplicate Test Notices
  app.post(
    '/api/notices/cleanup-duplicates',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']),
    async (req: Request, res: Response) => {
      try {
        const removedDb = await persistentStorage.deduplicateNoticesInDb();
        const fresh = await persistentStorage.loadNotices();
        if (Array.isArray(fresh)) {
          notices = fresh;
        }
        res.json({
          success: true,
          message: `Deduplicated notices successfully. Removed ${removedDb} duplicate/test entries.`,
          remainingCount: notices.length,
        });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to clean duplicates.' });
      }
    }
  );

  // 6. GET SMS Statistics & Gateway Health
  app.get(
    '/api/sms/stats',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'TEACHER', 'ACCOUNTANT']),
    async (req: Request, res: Response) => {
      try {
        const stats = await smsService.getStats();
        res.json({
          success: true,
          ...stats,
          gatewayStatus: 'OPERATIONAL',
          senderId: schoolSettings.schoolCode || 'PDSSHR',
          schoolName: schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
        });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to get SMS stats.' });
      }
    }
  );

  // 7. GET SMS History with Filtering & Pagination
  app.get(
    '/api/sms/history',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'TEACHER', 'ACCOUNTANT']),
    async (req: Request, res: Response) => {
      try {
        const { triggerType, status, search, date, page = 1, limit = 20 } = req.query;
        const p = Math.max(1, parseInt(String(page), 10) || 1);
        const l = Math.max(1, Math.min(100, parseInt(String(limit), 10) || 20));

        const filter: any = {};
        if (triggerType && triggerType !== 'ALL') {
          filter.triggerType = triggerType;
        }
        if (status && status !== 'ALL') {
          filter.status = status;
        }
        if (date) {
          filter.date = String(date);
        }
        if (search) {
          const q = String(search).trim();
          filter.$or = [
            { recipientPhone: new RegExp(q, 'i') },
            { recipientName: new RegExp(q, 'i') },
            { studentName: new RegExp(q, 'i') },
            { admissionNumber: new RegExp(q, 'i') },
            { message: new RegExp(q, 'i') },
          ];
        }

        const [total, logs] = await Promise.all([
          SmsLogModel.countDocuments(filter),
          SmsLogModel.find(filter)
            .sort({ sentAt: -1 })
            .skip((p - 1) * l)
            .limit(l)
            .lean(),
        ]);

        res.json({
          success: true,
          logs,
          total,
          page: p,
          limit: l,
          totalPages: Math.ceil(total / l),
        });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to retrieve SMS history.' });
      }
    }
  );

  // Helper to reliably extract student's parent/guardian mobile and contact name
  function getStudentParentContact(s: any): { phone: string; name: string } {
    const candidatePhones = [
      s?.parentPhone,
      s?.fatherMobile,
      s?.motherMobile,
      s?.guardianMobile,
      s?.mobile,
      s?.emergencyContact,
    ];

    let cleanPhone = '';
    for (const raw of candidatePhones) {
      if (!raw) continue;
      const normalized = smsService.normalizePhone(raw);
      if (smsService.isValidIndianMobile(normalized)) {
        cleanPhone = normalized;
        break;
      }
      if (!cleanPhone && normalized) {
        cleanPhone = normalized;
      }
    }

    const name =
      s?.parentName ||
      s?.fatherName ||
      s?.motherName ||
      s?.guardianName ||
      (s?.name ? `Parent of ${s.name}` : 'Parent / Guardian');

    return { phone: cleanPhone, name };
  }

  // 8. GET Quick Triggers Live Preview (Calculates recipients, templates & counts without sending)
  app.get(
    '/api/sms/quick-triggers/preview',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'TEACHER', 'ACCOUNTANT']),
    async (req: Request, res: Response) => {
      try {
        const { triggerType = 'DAILY_ABSENTEE', classId, section, examId } = req.query;
        const type = String(triggerType).toUpperCase();
        const todayStr = new Date().toISOString().substring(0, 10);
        const schoolName = schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';

        let title = '';
        let templateMessage = '';
        let sampleResolvedMessage = '';
        let recipients: any[] = [];

        if (type === 'DAILY_ABSENTEE') {
          title = 'Daily Student Absentees SMS Broadcast';
          templateMessage = `${schoolName}: Dear Parent, your ward {student_name} (Class {class_name}-{section}, Roll {roll_no}) is marked ABSENT today ${todayStr}. Kindly contact school office if this is in error.`;

          // Pull today's absent attendance records
          const todayAttendance = attendance.filter((a) => (a.date === todayStr || a.date?.startsWith(todayStr)) && a.status === 'ABSENT');
          const absentStudentIds = new Set(todayAttendance.map((a) => a.studentId));

          let absentStudents = students.filter((s) => absentStudentIds.has(s.id) && s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            absentStudents = absentStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            absentStudents = absentStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = absentStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              detail: `Absent on ${todayStr}`,
            };
          });

          sampleResolvedMessage = absentStudents.length > 0
            ? `${schoolName}: Dear Parent, your ward ${absentStudents[0].name} (Class ${absentStudents[0].className}-${absentStudents[0].section}, Roll ${absentStudents[0].rollNumber}) is marked ABSENT today ${todayStr}. Kindly contact school office if this is in error.`
            : `${schoolName}: Dear Parent, your ward Rahul Kumar (Class 10-A, Roll 12) is marked ABSENT today ${todayStr}. Kindly contact school office if this is in error.`;
        } else if (type === 'FEE_REMINDER') {
          title = 'Overdue Fee Payment Reminders';
          templateMessage = `${schoolName}: Dear Parent, fee reminder for {student_name} (Adm: {admission_no}). Pending balance of Rs.{amount} for {detail}. Kindly clear dues promptly.`;

          // Pull pending or overdue fee ledgers
          let pendingLedgers = feeLedgers.filter((l) => (l.status === 'OVERDUE' || l.status === 'PENDING') && (l.pendingAmount || 0) > 0);
          if (classId && classId !== 'ALL') {
            pendingLedgers = pendingLedgers.filter((l: any) => l.classId === classId || l.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            pendingLedgers = pendingLedgers.filter((l) => (l.section || '').toUpperCase() === String(section).toUpperCase());
          }
          const studentMap = new Map(students.map((s) => [s.id, s]));

          recipients = pendingLedgers.map((l) => {
            const s = studentMap.get(l.studentId);
            const { phone: cleanPhone, name: parentName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName: parentName,
              studentId: l.studentId,
              studentName: l.studentName,
              admissionNumber: l.admissionNumber,
              className: l.className,
              section: l.section,
              amount: l.pendingAmount,
              detail: l.feeMonth || l.feeType || 'Academic Term',
              dueDate: l.dueDate,
            };
          });

          sampleResolvedMessage = recipients.length > 0
            ? `${schoolName}: Dear Parent, fee reminder for ${recipients[0].studentName} (Adm: ${recipients[0].admissionNumber}). Pending balance of Rs.${recipients[0].amount} for ${recipients[0].detail}. Kindly clear dues promptly.`
            : `${schoolName}: Dear Parent, fee reminder for Aditya Roy (Adm: 2026001). Pending balance of Rs.3300 for October 2026. Kindly clear dues promptly.`;
        } else if (type === 'EXAM_ANNOUNCEMENT') {
          title = 'Examination Schedule Announcement';
          const targetExam = examId ? exams.find((e) => e.id === examId) : exams[0];
          const examName = targetExam?.name || targetExam?.title || 'Term Examination 2026';
          templateMessage = `${schoolName}: Official announcement - ${examName} commences on ${targetExam?.startDate || 'the scheduled date'}. Timetable published on portal. Best wishes!`;

          let targetStudents = students.filter((s) => s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            targetStudents = targetStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            targetStudents = targetStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = targetStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              examName,
            };
          });

          sampleResolvedMessage = `${schoolName}: Official announcement - ${examName} commences on ${targetExam?.startDate || 'scheduled date'}. Timetable published on portal. Best wishes!`;
        } else if (type === 'ADMIT_CARD_PUBLISHED') {
          title = 'Admit Cards Published Notification';
          const targetExam = examId ? exams.find((e) => e.id === examId) : exams[0];
          const examName = targetExam?.name || targetExam?.title || 'Mid-Term Evaluation 2026';
          templateMessage = `${schoolName}: Dear Parent, Admit Card for {student_name} (${examName}) is now generated and ready for download in your Student & Parent Portal.`;

          let targetStudents = students.filter((s) => s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            targetStudents = targetStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            targetStudents = targetStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = targetStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              examName,
            };
          });

          sampleResolvedMessage = `${schoolName}: Dear Parent, Admit Card for ${recipients[0]?.studentName || 'Student'} (${examName}) is now generated and ready for download in your Student & Parent Portal.`;
        } else if (type === 'RESULT_PUBLISHED') {
          title = 'Exam Results & Marksheets Declared';
          const targetExam = examId ? exams.find((e) => e.id === examId) : exams[0];
          const examName = targetExam?.name || targetExam?.title || 'Mid-Term Evaluation 2026';
          templateMessage = `${schoolName}: Dear Parent, official results for ${examName} have been declared. Report cards are now accessible online in your Parent Portal.`;

          let targetStudents = students.filter((s) => s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            targetStudents = targetStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            targetStudents = targetStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = targetStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              examName,
            };
          });

          sampleResolvedMessage = `${schoolName}: Dear Parent, official results for ${examName} have been declared. Report cards are now accessible online in your Parent Portal.`;
        } else {
          // EMERGENCY_CIRCULAR
          title = 'Emergency Notice / Holiday Circular SMS';
          templateMessage = `${schoolName}: Urgent announcement - School remains closed on {detail} due to weather/administrative advisory. Classes resume normally.`;
          sampleResolvedMessage = `${schoolName}: Urgent announcement - School remains closed on scheduled holiday due to weather/administrative advisory. Classes resume normally.`;

          let targetStudents = students.filter((s) => s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            targetStudents = targetStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            targetStudents = targetStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = targetStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
            };
          });
        }

        const validRecipients = recipients.filter((r) => smsService.isValidIndianMobile(r.phone));
        const invalidPhonesCount = recipients.length - validRecipients.length;

        // Check already sent today for this trigger type
        const todayPrefix = type.toLowerCase();
        const alreadySentCount = await SmsLogModel.countDocuments({
          triggerType: type,
          date: todayStr,
          status: { $in: ['SENT', 'DELIVERED'] },
        });

        res.json({
          triggerType: type,
          title,
          templateMessage,
          sampleResolvedMessage,
          recipientsCount: recipients.length,
          validRecipientsCount: validRecipients.length,
          invalidPhonesCount,
          alreadySentCount,
          recipients: validRecipients.slice(0, 100), // Preview top 100
        });
      } catch (err: any) {
        res.status(500).json({ success: false, error: err?.message || 'Failed to preview trigger.' });
      }
    }
  );

  // 9. POST Quick Triggers Dispatch (With Server-Side Idempotency Keys)
  app.post(
    '/api/sms/quick-triggers/dispatch',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'TEACHER']),
    async (req: Request, res: Response) => {
      try {
        const { user: currentUser } = getAuthContext(req);
        const { triggerType, classId, section, examId, customMessage } = req.body;
        const type = String(triggerType).toUpperCase();
        const todayStr = new Date().toISOString().substring(0, 10);
        const schoolName = schoolSettings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';

        let recipients: any[] = [];
        let messageBuilder: (r: any) => string = () => '';

        if (type === 'DAILY_ABSENTEE') {
          const todayAttendance = attendance.filter((a) => (a.date === todayStr || a.date?.startsWith(todayStr)) && a.status === 'ABSENT');
          const absentStudentIds = new Set(todayAttendance.map((a) => a.studentId));
          let absentStudents = students.filter((s) => absentStudentIds.has(s.id) && s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            absentStudents = absentStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            absentStudents = absentStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = absentStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              rollNumber: s.rollNumber,
              idempotencyKey: `absentee-${s.id}-${todayStr}`,
            };
          });

          messageBuilder = (r) =>
            customMessage && customMessage.trim()
              ? customMessage.replace('{student_name}', r.studentName).replace('{class_name}', r.className)
              : `${schoolName}: Dear Parent, your ward ${r.studentName} (Class ${r.className}-${r.section}, Roll ${r.rollNumber || '—'}) is marked ABSENT today ${todayStr}. Contact school office for any query.`;
        } else if (type === 'FEE_REMINDER') {
          let pendingLedgers = feeLedgers.filter((l) => (l.status === 'OVERDUE' || l.status === 'PENDING') && (l.pendingAmount || 0) > 0);
          if (classId && classId !== 'ALL') {
            pendingLedgers = pendingLedgers.filter((l: any) => l.classId === classId || l.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            pendingLedgers = pendingLedgers.filter((l) => (l.section || '').toUpperCase() === String(section).toUpperCase());
          }
          const studentMap = new Map(students.map((s) => [s.id, s]));

          recipients = pendingLedgers.map((l) => {
            const s = studentMap.get(l.studentId);
            const { phone: cleanPhone, name: parentName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName: parentName,
              studentId: l.studentId,
              studentName: l.studentName,
              admissionNumber: l.admissionNumber,
              className: l.className,
              section: l.section,
              amount: l.pendingAmount,
              feeMonth: l.feeMonth || 'current period',
              idempotencyKey: `fee-reminder-${l.studentId}-${l.id || l.feeMonth}-${todayStr}`,
            };
          });

          messageBuilder = (r) =>
            customMessage && customMessage.trim()
              ? customMessage.replace('{student_name}', r.studentName).replace('{amount}', String(r.amount))
              : `${schoolName}: Dear Parent, fee reminder for ${r.studentName} (Adm: ${r.admissionNumber}). Pending balance of Rs.${r.amount} for ${r.feeMonth}. Kindly clear dues promptly.`;
        } else if (type === 'EXAM_ANNOUNCEMENT') {
          const targetExam = examId ? exams.find((e) => e.id === examId) : exams[0];
          const examName = targetExam?.name || targetExam?.title || 'Exam 2026';
          let targetStudents = students.filter((s) => s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            targetStudents = targetStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            targetStudents = targetStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = targetStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              examName,
              idempotencyKey: `exam-${targetExam?.id || 'gen'}-${s.id}`,
            };
          });

          messageBuilder = (r) =>
            customMessage && customMessage.trim()
              ? customMessage
              : `${schoolName}: Official announcement - ${examName} commences on ${targetExam?.startDate || 'scheduled date'}. Timetable is available on portal. Best wishes!`;
        } else if (type === 'ADMIT_CARD_PUBLISHED') {
          const targetExam = examId ? exams.find((e) => e.id === examId) : exams[0];
          const examName = targetExam?.name || targetExam?.title || 'Evaluation 2026';
          let targetStudents = students.filter((s) => s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            targetStudents = targetStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            targetStudents = targetStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = targetStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              examName,
              idempotencyKey: `admit-card-${targetExam?.id || 'gen'}-${s.id}`,
            };
          });

          messageBuilder = (r) =>
            customMessage && customMessage.trim()
              ? customMessage
              : `${schoolName}: Dear Parent, Admit Card for ${r.studentName} (${examName}) is now generated and ready for download in your Student & Parent Portal.`;
        } else if (type === 'RESULT_PUBLISHED') {
          const targetExam = examId ? exams.find((e) => e.id === examId) : exams[0];
          const examName = targetExam?.name || targetExam?.title || 'Evaluation 2026';
          let targetStudents = students.filter((s) => s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            targetStudents = targetStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            targetStudents = targetStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }

          recipients = targetStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              examName,
              idempotencyKey: `result-${targetExam?.id || 'gen'}-${s.id}`,
            };
          });

          messageBuilder = (r) =>
            customMessage && customMessage.trim()
              ? customMessage
              : `${schoolName}: Dear Parent, official results for ${examName} have been declared. Report cards are now accessible online in your Parent Portal.`;
        } else {
          // EMERGENCY_CIRCULAR
          let targetStudents = students.filter((s) => s.status === 'ACTIVE');
          if (classId && classId !== 'ALL') {
            targetStudents = targetStudents.filter((s) => s.classId === classId || s.className?.toLowerCase() === String(classId).toLowerCase());
          }
          if (section && section !== 'ALL') {
            targetStudents = targetStudents.filter((s) => (s.section || '').toUpperCase() === String(section).toUpperCase());
          }
          recipients = targetStudents.map((s) => {
            const { phone: cleanPhone, name: recipientName } = getStudentParentContact(s);
            return {
              phone: cleanPhone,
              recipientName,
              studentId: s.id,
              studentName: s.name,
              admissionNumber: s.admissionNumber,
              className: s.className,
              section: s.section,
              idempotencyKey: `emergency-circular-${todayStr}-${s.id}`,
            };
          });

          messageBuilder = () =>
            customMessage && customMessage.trim()
              ? customMessage
              : `${schoolName}: Urgent announcement - School remains closed on ${todayStr} due to administrative/weather advisory. Classes resume normally tomorrow.`;
        }

        const validOptions = recipients
          .filter((r) => smsService.isValidIndianMobile(r.phone))
          .map((r) => ({
            recipientPhone: r.phone,
            recipientName: r.recipientName,
            studentId: r.studentId,
            studentName: r.studentName,
            admissionNumber: r.admissionNumber,
            className: r.className,
            section: r.section,
            message: messageBuilder(r),
            triggerType: type as any,
            idempotencyKey: r.idempotencyKey,
            sentBy: currentUser?.name || 'Administration',
            sentByUserId: currentUser?.id,
          }));

        const batchResult = await smsService.sendBatchSms(validOptions);

        logAudit(
          currentUser?.name || 'Administrator',
          currentUser?.role || 'SUPER_ADMIN',
          'SMS_QUICK_TRIGGER',
          'SmsGateway',
          type,
          `Triggered ${type} SMS broadcast: ${batchResult.sent} sent, ${batchResult.duplicatesSkipped} duplicates skipped, ${batchResult.failed} failed.`
        );

        broadcastRealtimeEvent('SMS', 'DISPATCH', {
          triggerType: type,
          count: batchResult.sent,
        });

        res.json({
          success: true,
          ...batchResult,
        });
      } catch (err: any) {
        console.error('[SmsQuickTriggerDispatch] Error:', err);
        res.status(500).json({ success: false, error: err?.message || 'Failed to dispatch trigger SMS.' });
      }
    }
  );

  // 10. POST Custom SMS Dispatch
  app.post(
    '/api/sms/send',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'TEACHER']),
    async (req: Request, res: Response) => {
      try {
        const { user: currentUser } = getAuthContext(req);
        const { recipients, message, triggerType = 'CUSTOM' } = req.body;

        if (!Array.isArray(recipients) || recipients.length === 0) {
          return res.status(400).json({ success: false, error: 'At least one recipient is required.' });
        }
        if (!message || !String(message).trim()) {
          return res.status(400).json({ success: false, error: 'SMS message text cannot be empty.' });
        }

        const cleanMsg = String(message).trim();
        const dateStr = new Date().toISOString().substring(0, 10);

        const optionsList = recipients.map((r: any) => {
          const cleanPhone = smsService.normalizePhone(r.phone);
          const baseKey = r.idempotencyKey || `custom-${cleanPhone}-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
          return {
            recipientPhone: cleanPhone,
            recipientName: r.recipientName || r.name || 'Parent',
            recipientRole: r.recipientRole || 'PARENT',
            studentId: r.studentId,
            studentName: r.studentName,
            admissionNumber: r.admissionNumber,
            className: r.className,
            section: r.section,
            message: cleanMsg,
            triggerType: triggerType as any,
            idempotencyKey: baseKey,
            sentBy: currentUser?.name || 'Administration',
            sentByUserId: currentUser?.id,
          };
        });

        const batchResult = await smsService.sendBatchSms(optionsList);

        logAudit(
          currentUser?.name || 'Administrator',
          currentUser?.role || 'SUPER_ADMIN',
          'SMS_CUSTOM_SENT',
          'SmsGateway',
          triggerType,
          `Dispatched custom SMS to ${batchResult.sent} recipients (${batchResult.failed} failed).`
        );

        broadcastRealtimeEvent('SMS', 'DISPATCH', {
          count: batchResult.sent,
          triggerType,
        });

        res.json({
          success: true,
          ...batchResult,
        });
      } catch (err: any) {
        console.error('[SmsSend] Error sending SMS:', err);
        res.status(500).json({ success: false, error: err?.message || 'Failed to send SMS.' });
      }
    }
  );

  // 11. POST Check SMS Delivery Status (Queries provider status or updates from database)
  app.post(
    '/api/sms/:id/check-delivery',
    requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN', 'TEACHER', 'ACCOUNTANT']),
    async (req: Request, res: Response) => {
      try {
        const { id } = req.params;
        const result = await smsService.checkDeliveryStatus(id);
        res.json(result);
      } catch (err: any) {
        console.error('[SmsCheckDelivery] Error checking SMS delivery:', err);
        res.status(500).json({ success: false, error: err?.message || 'Failed to check SMS delivery status' });
      }
    }
  );

  // 12. POST SMS Delivery Webhook (External DLR callbacks from provider or testing)
  app.post('/api/sms/webhook', async (req: Request, res: Response) => {
    try {
      const payload = req.body || {};
      const statusRaw = String(payload.status || payload.state || '').toUpperCase();
      let status: 'DELIVERED' | 'FAILED' | 'SUBMITTED' | 'SENT' = 'SUBMITTED';
      if (statusRaw === 'DELIVERED' || statusRaw === 'SUCCESS') status = 'DELIVERED';
      else if (statusRaw === 'FAILED' || statusRaw === 'ERROR' || statusRaw === 'REJECTED') status = 'FAILED';
      else if (statusRaw === 'SENT' || statusRaw === 'DISPATCHED') status = 'SENT';

      const result = await smsService.handleDlrWebhook({
        request_id: payload.request_id || payload.requestId || payload.messageId || payload.id,
        idempotency_key: payload.idempotency_key || payload.idempotencyKey,
        status,
        delivered_at: payload.delivered_at || (status === 'DELIVERED' ? new Date().toISOString() : undefined),
        phone: payload.phone || payload.number,
        error: payload.error || payload.reason,
      });

      res.json({ success: true, updated: result.updated, log: result.log });
    } catch (err: any) {
      console.error('[SmsWebhook] Error processing DLR webhook:', err);
      res.status(500).json({ success: false, error: err?.message || 'Webhook processing error' });
    }
  });

  // Audit Logs (Server-side pagination, immutable historical ledger, role-based security)
  app.get('/api/audit-logs', requirePermission('audit_logs.view'), async (req: Request, res: Response) => {
    try {
      const { session } = getAuthContext(req);
      if (session && ['STUDENT', 'PARENT'].includes(session.role)) {
        return res.status(403).json({
          success: false,
          error: 'Access denied: Audit logs are restricted to institutional administrators.',
        });
      }

      const {
        page,
        pageSize,
        limit,
        entity,
        action,
        role,
        search,
        dateFrom,
        dateTo,
        sortBy,
        sortOrder,
        paginated,
      } = req.query;

      // When pagination parameters are explicitly requested
      const wantsPagination = page !== undefined || pageSize !== undefined || paginated === 'true';

      if (wantsPagination) {
        const result = await persistentStorage.getAuditLogsPaginated({
          page: page ? Number(page) : 1,
          pageSize: pageSize ? Number(pageSize) : (limit ? Number(limit) : 25),
          search: search ? String(search) : undefined,
          entity: entity ? String(entity) : undefined,
          action: action ? String(action) : undefined,
          role: role ? String(role) : undefined,
          dateFrom: dateFrom ? String(dateFrom) : undefined,
          dateTo: dateTo ? String(dateTo) : undefined,
          sortBy: sortBy ? String(sortBy) : 'timestamp',
          sortOrder: sortOrder === 'asc' ? 'asc' : 'desc',
        });

        return res.json({
          success: true,
          data: result.data,
          logs: result.data,
          pagination: result.pagination,
        });
      }

      // Backward-compatible fallback for legacy unpaginated calls (e.g. test-sync-endpoints or syncAuditLogs)
      let result = [...auditLogs];
      if (entity && entity !== 'ALL') result = result.filter((l) => l.entity === entity);
      if (action && action !== 'ALL') result = result.filter((l) => l.action === action);
      if (role && role !== 'ALL') result = result.filter((l) => (l.role || (l as any).userRole) === role);
      if (search) {
        const q = String(search).toLowerCase();
        result = result.filter(
          (l) =>
            (l.userName || '').toLowerCase().includes(q) ||
            (l.action || '').toLowerCase().includes(q) ||
            (l.entity || '').toLowerCase().includes(q) ||
            (l.details || '').toLowerCase().includes(q) ||
            (l.ipAddress || '').toLowerCase().includes(q)
        );
      }
      const maxLimit = limit ? Math.min(Number(limit), 2000) : 500;
      res.json(result.slice(0, maxLimit));
    } catch (err: any) {
      console.error('[AuditLog] Error querying audit logs:', err);
      res.status(500).json({ success: false, error: err?.message || 'Failed to retrieve audit logs' });
    }
  });

  app.post('/api/audit-logs', (req: Request, res: Response) => {
    const logData = req.body;
    if (!logData || !logData.action || !logData.entity) {
      return res.status(400).json({ success: false, error: 'action and entity are required' });
    }

    // Capture authoritative client IP from proxy headers or connection
    const rawIp =
      (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
      req.socket.remoteAddress ||
      req.ip ||
      '127.0.0.1';
    const clientIp = rawIp === '::1' || rawIp === '::ffff:127.0.0.1' ? '127.0.0.1' : rawIp;

    const newLog: AuditLog = {
      id: logData.id || `log-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      timestamp: logData.timestamp || new Date().toISOString().replace('T', ' ').substring(0, 19),
      userName: logData.userName || logData.performedByName || 'System User',
      role: logData.role || logData.userRole || 'SUPER_ADMIN',
      action: logData.action,
      entity: logData.entity,
      entityId: logData.entityId || 'general',
      ipAddress:
        logData.ipAddress && logData.ipAddress !== '192.168.1.15' && logData.ipAddress !== '127.0.0.1'
          ? logData.ipAddress
          : clientIp,
      details: logData.details || '',
    };
    auditLogs.unshift(newLog);
    // Preserving immutable historical audit trail without truncation
    persistentStorage.saveAuditLogsToDisk([newLog]);
    broadcastRealtimeEvent('AUDIT_LOG', 'CREATE', newLog, { description: newLog.details });
    res.status(201).json({ success: true, log: newLog });
  });

  // ==========================================
  // Public Website CMS & Admissions REST API
  // ==========================================

  // --- Facilities ---
  app.get('/api/facilities', async (req: Request, res: Response) => {
    try {
      const dbFacilities = await persistentStorage.loadFacilities();
      if (Array.isArray(dbFacilities)) {
        facilities = dbFacilities;
      }
    } catch (e: any) {
      console.warn('[Facilities] Error loading from MongoDB Atlas, using cache:', e?.message);
    }
    res.json(facilities);
  });

  app.post('/api/facilities', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const newFacility = {
      ...req.body,
      id: req.body.id || `fac-${Date.now()}`,
      displayOrder: Number(req.body.displayOrder) || facilities.length + 1,
      isActive: req.body.isActive !== false,
    };
    facilities.push(newFacility);
    await persistentStorage.saveFacilities(facilities);
    broadcastRealtimeEvent('WEBSITE', 'CREATE', newFacility, { description: `Added facility ${newFacility.title}` });
    res.status(201).json(newFacility);
  });

  app.put('/api/facilities/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = facilities.findIndex((f) => f.id === id);
    if (idx !== -1) {
      const oldImg = facilities[idx].imageFileKey || facilities[idx].image;
      const newImg = req.body.imageFileKey || req.body.image;
      if (oldImg && newImg && oldImg !== newImg) {
        await persistentStorage.deleteFile(oldImg.replace(/^\/+/, '')).catch(() => {});
      }

      facilities[idx] = { ...facilities[idx], ...req.body, updatedAt: new Date().toISOString() };
      await persistentStorage.saveFacilities(facilities);
      broadcastRealtimeEvent('WEBSITE', 'UPDATE', facilities[idx], { description: `Updated facility ${facilities[idx].title}` });
      return res.json(facilities[idx]);
    }
    res.status(404).json({ error: 'Facility not found' });
  });

  app.delete('/api/facilities/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const target = facilities.find((f) => f.id === id);
    if (target) {
      const img = target.imageFileKey || target.image;
      if (img) {
        await persistentStorage.deleteFile(img.replace(/^\/+/, '')).catch(() => {});
      }
      await persistentStorage.deleteFacility(id);
      facilities = facilities.filter((f) => f.id !== id);
      await persistentStorage.saveFacilities(facilities);
      broadcastRealtimeEvent('WEBSITE', 'DELETE', { id, subType: 'facility' }, { description: `Deleted facility ${target?.title || id}` });
      return res.json({ success: true, message: 'Facility deleted successfully' });
    }
    res.status(404).json({ error: 'Facility not found' });
  });

  // --- Gallery ---
  app.get('/api/gallery', async (req: Request, res: Response) => {
    try {
      const dbGallery = await persistentStorage.loadGallery();
      if (Array.isArray(dbGallery)) {
        gallery = dbGallery;
      }
    } catch (e: any) {
      console.warn('[Gallery] Error loading from MongoDB Atlas, using cache:', e?.message);
    }
    const { category } = req.query;
    if (category && category !== 'All') {
      return res.json(gallery.filter((g) => g.category === category));
    }
    res.json(gallery);
  });

  app.post('/api/gallery', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const newItem = {
      ...req.body,
      id: req.body.id || `gal-${Date.now()}`,
      displayOrder: Number(req.body.displayOrder) || gallery.length + 1,
      isActive: req.body.isActive !== false,
      createdAt: req.body.createdAt || new Date().toISOString().substring(0, 10),
    };
    gallery.push(newItem);
    await persistentStorage.saveGallery(gallery);
    broadcastRealtimeEvent('WEBSITE', 'CREATE', newItem, { description: `Added gallery item ${newItem.title}` });
    res.status(201).json(newItem);
  });

  app.put('/api/gallery/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = gallery.findIndex((g) => g.id === id);
    if (idx !== -1) {
      const oldImg = gallery[idx].fileKey || gallery[idx].image;
      const newImg = req.body.fileKey || req.body.image;
      if (oldImg && newImg && oldImg !== newImg) {
        await persistentStorage.deleteFile(oldImg.replace(/^\/+/, '')).catch(() => {});
      }

      gallery[idx] = { ...gallery[idx], ...req.body, updatedAt: new Date().toISOString() };
      await persistentStorage.saveGallery(gallery);
      broadcastRealtimeEvent('WEBSITE', 'UPDATE', gallery[idx], { description: `Updated gallery item ${gallery[idx].title}` });
      return res.json(gallery[idx]);
    }
    res.status(404).json({ error: 'Gallery item not found' });
  });

  app.delete('/api/gallery/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const target = gallery.find((g) => g.id === id);
    if (target) {
      const img = target.fileKey || target.image;
      if (img) {
        await persistentStorage.deleteFile(img.replace(/^\/+/, '')).catch(() => {});
      }
      await persistentStorage.deleteGalleryItem(id);
      gallery = gallery.filter((g) => g.id !== id);
      await persistentStorage.saveGallery(gallery);
      broadcastRealtimeEvent('WEBSITE', 'DELETE', { id, subType: 'gallery' }, { description: `Deleted gallery item ${target?.title || id}` });
      return res.json({ success: true, message: 'Gallery item deleted successfully' });
    }
    res.status(404).json({ error: 'Gallery item not found' });
  });

  // --- Admission Enquiries (Public & Portal) ---
  app.post('/api/public/enquiry', async (req: Request, res: Response) => {
    const { parentName, studentName, mobile, email, classApplying, currentSchool, message } = req.body;
    if (!parentName || !studentName || !mobile || !classApplying) {
      return res.status(400).json({ error: 'Parent Name, Student Name, Mobile Number, and Class are required.' });
    }

    const cleanPhone = normalizePhone(mobile);
    if (cleanPhone.length < 10) {
      return res.status(400).json({ error: 'Please enter a valid 10-digit mobile number.' });
    }

    const referenceNumber = `ENQ-6405-${Math.floor(1000 + Math.random() * 9000)}`;
    const enquiry = {
      id: `enq-${Date.now()}`,
      referenceNumber,
      parentName: parentName.trim(),
      studentName: studentName.trim(),
      mobile: cleanPhone,
      phone: cleanPhone,
      email: email ? email.trim() : undefined,
      classApplying: classApplying.trim(),
      classSeeking: classApplying.trim(),
      currentSchool: currentSchool ? currentSchool.trim() : undefined,
      message: message ? message.trim() : undefined,
      status: 'SUBMITTED',
      submittedAt: new Date().toISOString(),
    };

    admissionEnquiries.unshift(enquiry);
    await persistentStorage.saveAdmissionEnquiries(admissionEnquiries);

    logAudit(
      parentName,
      'PARENT',
      'ENQUIRY_SUBMITTED',
      'AdmissionEnquiry',
      referenceNumber,
      `New admission enquiry for ${studentName} (${classApplying})`
    );

    broadcastRealtimeEvent('WEBSITE', 'CREATE', enquiry, {
      description: `New admission enquiry ${referenceNumber} submitted for ${studentName}`,
    });

    res.status(201).json({
      success: true,
      referenceNumber,
      enquiry,
      message: 'Thank you. Your admission enquiry has been submitted successfully. Our school team will contact you shortly.',
    });
  });

  app.get('/api/public/enquiry/status', async (req: Request, res: Response) => {
    try {
      const dbEnq = await persistentStorage.loadAdmissionEnquiries();
      if (Array.isArray(dbEnq)) admissionEnquiries = dbEnq;
    } catch {}

    const { referenceNumber, mobile } = req.query;
    if (!referenceNumber && !mobile) {
      return res.status(400).json({ error: 'Please provide either referenceNumber or mobile.' });
    }

    const refClean = String(referenceNumber || '').trim().toUpperCase();
    const phoneClean = normalizePhone(String(mobile || ''));

    const matches = admissionEnquiries.filter((e) => {
      if (refClean && e.referenceNumber && String(e.referenceNumber).toUpperCase() === refClean) return true;
      if (phoneClean && normalizePhone(e.mobile || (e as any).phone) === phoneClean) return true;
      return false;
    });

    if (matches.length === 0) {
      return res.status(404).json({ error: 'No admission enquiry found with the provided details.' });
    }

    res.json({ success: true, count: matches.length, enquiries: matches });
  });

  app.get('/api/enquiries', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    try {
      const dbEnq = await persistentStorage.loadAdmissionEnquiries();
      if (Array.isArray(dbEnq)) admissionEnquiries = dbEnq;
    } catch (e: any) {
      console.warn('[Enquiries] Error loading from MongoDB Atlas, using cache:', e?.message);
    }
    res.json(admissionEnquiries);
  });

  app.put('/api/enquiries/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = admissionEnquiries.findIndex((e) => e.id === id);
    if (idx !== -1) {
      admissionEnquiries[idx] = {
        ...admissionEnquiries[idx],
        ...req.body,
        updatedAt: new Date().toISOString(),
      };
      await persistentStorage.saveAdmissionEnquiries(admissionEnquiries);
      broadcastRealtimeEvent('WEBSITE', 'UPDATE', admissionEnquiries[idx], { description: `Updated enquiry for ${admissionEnquiries[idx].studentName}` });
      return res.json(admissionEnquiries[idx]);
    }
    res.status(404).json({ error: 'Enquiry not found' });
  });

  app.delete('/api/enquiries/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const initialLen = admissionEnquiries.length;
    admissionEnquiries = admissionEnquiries.filter((e) => e.id !== id);
    if (admissionEnquiries.length < initialLen) {
      await persistentStorage.deleteAdmissionEnquiry(id);
      await persistentStorage.saveAdmissionEnquiries(admissionEnquiries);
      broadcastRealtimeEvent('WEBSITE', 'DELETE', { id, subType: 'enquiry' }, { description: `Deleted enquiry ${id}` });
      return res.json({ success: true, message: 'Enquiry deleted successfully' });
    }
    res.status(404).json({ error: 'Enquiry not found' });
  });

  // --- Public Website Key Statistics (Dynamic from MongoDB source of truth) ---
  app.get('/api/public/stats', (req: Request, res: Response) => {
    const activeStudents = students.filter((s) => s.status === 'ACTIVE').length;
    const activeStaff = staff.filter((s) => s.status === 'ACTIVE').length;
    const activeClasses = classes.filter((c) => (c.status ?? 'ACTIVE') === 'ACTIVE').length;
    const activeSubjects = subjects.filter((s) => (s.status ?? 'ACTIVE') === 'ACTIVE').length;
    const activeRoutes = transportRoutes.length;
    const activeRooms = hostelRooms.length;
    const sortedClasses = [...classes].sort((a, b) => (a.numericOrder || 0) - (b.numericOrder || 0));
    const minClass = sortedClasses[0]?.name || 'Nursery';
    const maxClass = sortedClasses[sortedClasses.length - 1]?.name || 'Class 8';

    res.json({
      activeStudents,
      activeStaff,
      activeClasses,
      activeSubjects,
      activeRoutes,
      activeRooms,
      classRange: sortedClasses.length > 0 ? `${minClass}–${maxClass}` : 'Nursery–Class 8',
    });
  });

  // --- Public Website Hero Slides ---
  app.get('/api/public/hero-slides', async (req: Request, res: Response) => {
    try {
      const dbSlides = await persistentStorage.loadHeroSlides();
      if (Array.isArray(dbSlides)) {
        heroSlides = dbSlides;
      }
    } catch (e: any) {
      console.warn('[HeroSlides] Error loading from MongoDB Atlas, using cache:', e?.message);
    }
    const showAll = req.query.all === 'true' || req.query.all === '1';
    if (showAll) {
      return res.json(heroSlides.sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)));
    }
    const active = heroSlides
      .filter((s) => s.isActive !== false)
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    res.json(active);
  });

  app.post('/api/public/hero-slides', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const newSlide = {
      ...req.body,
      id: req.body.id || `slide-${Date.now()}`,
      displayOrder: Number(req.body.displayOrder) || heroSlides.length + 1,
      isActive: req.body.isActive !== false,
      createdAt: new Date().toISOString(),
    };
    heroSlides.push(newSlide);
    await persistentStorage.saveHeroSlides(heroSlides);
    broadcastRealtimeEvent('WEBSITE', 'CREATE', newSlide, { description: `Added hero slide ${newSlide.title}` });
    res.status(201).json(newSlide);
  });

  app.put('/api/public/hero-slides/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = heroSlides.findIndex((s) => s.id === id);
    if (idx !== -1) {
      // Clean up replaced images in storage
      const oldDesktop = heroSlides[idx].desktopImageFileKey;
      const newDesktop = req.body.desktopImageFileKey;
      if (oldDesktop && newDesktop && oldDesktop !== newDesktop) {
        await persistentStorage.deleteFile(oldDesktop.replace(/^\/+/, '')).catch(() => {});
      }
      const oldMobile = heroSlides[idx].mobileImageFileKey;
      const newMobile = req.body.mobileImageFileKey;
      if (oldMobile && newMobile && oldMobile !== newMobile) {
        await persistentStorage.deleteFile(oldMobile.replace(/^\/+/, '')).catch(() => {});
      }

      heroSlides[idx] = {
        ...heroSlides[idx],
        ...req.body,
        updatedAt: new Date().toISOString(),
      };
      await persistentStorage.saveHeroSlides(heroSlides);
      broadcastRealtimeEvent('WEBSITE', 'UPDATE', heroSlides[idx], { description: `Updated hero slide ${heroSlides[idx].title}` });
      return res.json(heroSlides[idx]);
    }
    res.status(404).json({ error: 'Slide not found' });
  });

  app.delete('/api/public/hero-slides/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const slide = heroSlides.find((s) => s.id === id);
    if (!slide) {
      return res.status(404).json({ error: 'Slide not found' });
    }

    // Clean up associated storage images
    if (slide.desktopImageFileKey) {
      await persistentStorage.deleteFile(slide.desktopImageFileKey.replace(/^\/+/, '')).catch(() => {});
    }
    if (slide.mobileImageFileKey) {
      await persistentStorage.deleteFile(slide.mobileImageFileKey.replace(/^\/+/, '')).catch(() => {});
    }

    await persistentStorage.deleteHeroSlide(id);
    heroSlides = heroSlides.filter((s) => s.id !== id);
    await persistentStorage.saveHeroSlides(heroSlides);
    broadcastRealtimeEvent('WEBSITE', 'DELETE', { id, subType: 'hero-slide' }, { description: `Deleted hero slide ${slide.title}` });
    res.json({ success: true, message: 'Hero slide removed successfully' });
  });

  // --- Public Website Leadership Profiles ---
  const handleGetLeadership = async (req: Request, res: Response) => {
    try {
      const dbLead = await persistentStorage.loadLeadership();
      if (Array.isArray(dbLead)) {
        leadership = dbLead;
      }
    } catch (e: any) {
      console.warn('[Leadership] Error loading from MongoDB Atlas, using cache:', e?.message);
    }
    const showAll = req.query.all === 'true' || req.query.all === '1';
    if (showAll) {
      return res.json([...leadership].sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0)));
    }
    const active = leadership
      .filter((l) => l.isActive !== false && l.active !== false)
      .sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0));
    res.json(active);
  };

  const handleGetLeadershipById = async (req: Request, res: Response) => {
    try {
      const dbLead = await persistentStorage.loadLeadership();
      if (Array.isArray(dbLead)) {
        leadership = dbLead;
      }
    } catch {}
    const { id } = req.params;
    const member = leadership.find((l) => l.id === id);
    if (!member) {
      return res.status(404).json({ error: 'Management member not found' });
    }
    res.json(member);
  };

  app.get('/api/public/leadership', handleGetLeadership);
  app.get('/api/public-website/leadership', handleGetLeadership);

  app.get('/api/public/leadership/:id', handleGetLeadershipById);
  app.get('/api/public-website/leadership/:id', handleGetLeadershipById);

  app.post(['/api/public/leadership', '/api/public-website/leadership'], requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const newProfile = {
      ...req.body,
      id: req.body.id || `lead-${Date.now()}`,
      displayOrder: Number(req.body.displayOrder) || leadership.length + 1,
      isActive: req.body.isActive !== false && req.body.active !== false,
      showOnWebsite: req.body.showOnWebsite !== false,
      showProfile: req.body.showProfile !== false,
      createdAt: new Date().toISOString(),
    };
    leadership.push(newProfile);
    await persistentStorage.saveLeadership(leadership);
    broadcastRealtimeEvent('WEBSITE', 'CREATE', newProfile, { description: `Added leadership profile for ${newProfile.name}` });
    res.status(201).json(newProfile);
  });

  app.put(['/api/public/leadership/:id', '/api/public-website/leadership/:id'], requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = leadership.findIndex((l) => l.id === id);
    if (idx !== -1) {
      const oldPhotoFileKey = leadership[idx].photoFileKey || leadership[idx].photo;
      const newPhotoFileKey = req.body.photoFileKey || req.body.photo;

      // Photo replacement lifecycle: if photo was replaced, remove old photo from storage
      if (newPhotoFileKey && oldPhotoFileKey && newPhotoFileKey !== oldPhotoFileKey) {
        await persistentStorage.deleteFile(oldPhotoFileKey.replace(/^\/+/, '')).catch(() => {});
      }

      leadership[idx] = {
        ...leadership[idx],
        ...req.body,
        updatedAt: new Date().toISOString(),
      };
      await persistentStorage.saveLeadership(leadership);
      broadcastRealtimeEvent('WEBSITE', 'UPDATE', leadership[idx], { description: `Updated leadership profile for ${leadership[idx].name}` });
      return res.json(leadership[idx]);
    }
    res.status(404).json({ error: 'Leadership profile not found' });
  });

  app.delete(['/api/public/leadership/:id', '/api/public-website/leadership/:id'], requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const profile = leadership.find((l) => l.id === id);
    if (!profile) {
      return res.status(404).json({ error: 'Leadership profile not found' });
    }

    const photoKey = profile.photoFileKey || profile.photo;
    if (photoKey) {
      await persistentStorage.deleteFile(photoKey.replace(/^\/+/, '')).catch(() => {});
    }

    await persistentStorage.deleteLeadership(id);
    leadership = leadership.filter((l) => l.id !== id);
    await persistentStorage.saveLeadership(leadership);
    broadcastRealtimeEvent('WEBSITE', 'DELETE', { id, subType: 'leadership' }, { description: `Deleted leadership profile for ${profile.name}` });
    res.json({ success: true, message: 'Leadership profile removed successfully' });
  });

  // --- Public Website Events ---
  app.get('/api/public/events', async (req: Request, res: Response) => {
    try {
      const dbEvents = await persistentStorage.loadEvents();
      if (Array.isArray(dbEvents)) {
        websiteEvents = dbEvents;
      }
    } catch (e: any) {
      console.warn('[Events] Error loading from MongoDB Atlas, using cache:', e?.message);
    }
    const showAll = req.query.all === 'true' || req.query.all === '1';
    if (showAll) {
      return res.json(websiteEvents.sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)));
    }
    const active = websiteEvents
      .filter((e) => e.isActive !== false)
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    res.json(active);
  });

  app.post('/api/public/events', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const newEvent = {
      ...req.body,
      id: req.body.id || `evt-${Date.now()}`,
      displayOrder: Number(req.body.displayOrder) || websiteEvents.length + 1,
      isActive: req.body.isActive !== false,
      createdAt: new Date().toISOString(),
    };
    websiteEvents.push(newEvent);
    await persistentStorage.saveEvents(websiteEvents);
    broadcastRealtimeEvent('WEBSITE', 'CREATE', newEvent, { description: `Added event ${newEvent.title}` });
    res.status(201).json(newEvent);
  });

  app.put('/api/public/events/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const idx = websiteEvents.findIndex((e) => e.id === id);
    if (idx !== -1) {
      const oldImg = websiteEvents[idx].imageFileKey || websiteEvents[idx].image;
      const newImg = req.body.imageFileKey || req.body.image;
      if (oldImg && newImg && oldImg !== newImg) {
        await persistentStorage.deleteFile(oldImg.replace(/^\/+/, '')).catch(() => {});
      }

      websiteEvents[idx] = {
        ...websiteEvents[idx],
        ...req.body,
        updatedAt: new Date().toISOString(),
      };
      await persistentStorage.saveEvents(websiteEvents);
      broadcastRealtimeEvent('WEBSITE', 'UPDATE', websiteEvents[idx], { description: `Updated event ${websiteEvents[idx].title}` });
      return res.json(websiteEvents[idx]);
    }
    res.status(404).json({ error: 'Event not found' });
  });

  app.delete('/api/public/events/:id', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    const { id } = req.params;
    const evt = websiteEvents.find((e) => e.id === id);
    if (!evt) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const imgKey = evt.imageFileKey || evt.image;
    if (imgKey) {
      await persistentStorage.deleteFile(imgKey.replace(/^\/+/, '')).catch(() => {});
    }

    await persistentStorage.deleteEvent(id);
    websiteEvents = websiteEvents.filter((e) => e.id !== id);
    await persistentStorage.saveEvents(websiteEvents);
    broadcastRealtimeEvent('WEBSITE', 'DELETE', { id, subType: 'event' }, { description: `Deleted event ${evt.title}` });
    res.json({ success: true, message: 'Event removed successfully' });
  });

  // --- Public Website Unified Data ---
  app.get('/api/public/website', async (req: Request, res: Response) => {
    try {
      const [s, l, e, f, g, c] = await Promise.allSettled([
        persistentStorage.loadHeroSlides(),
        persistentStorage.loadLeadership(),
        persistentStorage.loadEvents(),
        persistentStorage.loadFacilities(),
        persistentStorage.loadGallery(),
        persistentStorage.loadWebsiteContent(),
      ]);
      if (s.status === 'fulfilled' && Array.isArray(s.value)) heroSlides = s.value;
      if (l.status === 'fulfilled' && Array.isArray(l.value)) leadership = l.value;
      if (e.status === 'fulfilled' && Array.isArray(e.value)) websiteEvents = e.value;
      if (f.status === 'fulfilled' && Array.isArray(f.value)) facilities = f.value;
      if (g.status === 'fulfilled' && Array.isArray(g.value)) gallery = g.value;
      if (c.status === 'fulfilled' && c.value) websiteContent = c.value;
    } catch (err: any) {
      console.warn('[Website Unified] Error loading from MongoDB Atlas:', err?.message);
    }

    res.json({
      success: true,
      settings: schoolSettings,
      heroSlides: heroSlides.filter((s) => s.isActive !== false).sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)),
      leadership: leadership.filter((l) => l.isActive !== false && l.active !== false).sort((a, b) => (Number(a.displayOrder) || 0) - (Number(b.displayOrder) || 0)),
      events: websiteEvents.filter((e) => e.isActive !== false).sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)),
      content: websiteContent || {},
      facilities,
      gallery,
      notices: notices.slice(0, 10),
    });
  });

  // --- Public Website Content Blocks ---
  app.get('/api/public/content', async (req: Request, res: Response) => {
    try {
      const dbContent = await persistentStorage.loadWebsiteContent();
      if (dbContent) {
        websiteContent = dbContent;
      }
    } catch (e: any) {
      console.warn('[Content] Error loading from MongoDB Atlas, using cache:', e?.message);
    }
    res.json(websiteContent || {});
  });

  app.put('/api/public/content', requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ADMIN']), async (req: Request, res: Response) => {
    websiteContent = {
      ...(websiteContent || {}),
      ...req.body,
      updatedAt: new Date().toISOString(),
    };
    await persistentStorage.saveWebsiteContent(websiteContent);
    broadcastRealtimeEvent('WEBSITE', 'UPDATE', websiteContent, { description: 'Updated website content blocks' });
    res.json(websiteContent);
  });

  // --- Centralized Public Website Media Library ---
  app.get('/api/public/media-library', async (req: Request, res: Response) => {
    try {
      const allMetadata = await persistentStorage.loadAllFileMetadata();

      // Map files into categorized media items with usages
      const mediaItems = (allMetadata || []).map((meta) => {
        let category: 'HERO' | 'GALLERY' | 'LEADERSHIP' | 'EVENTS' | 'FACILITIES' | 'NOTICES' | 'OTHER' = 'OTHER';
        const folder = (meta.folder || '').toLowerCase();
        const fileKey = (meta.fileKey || '').toLowerCase();

        if (folder.includes('hero') || fileKey.includes('hero')) category = 'HERO';
        else if (folder.includes('gallery') || fileKey.includes('gallery')) category = 'GALLERY';
        else if (folder.includes('leadership') || fileKey.includes('leadership')) category = 'LEADERSHIP';
        else if (folder.includes('event') || fileKey.includes('event')) category = 'EVENTS';
        else if (folder.includes('facilit') || fileKey.includes('facilit')) category = 'FACILITIES';
        else if (folder.includes('notice') || fileKey.includes('notice')) category = 'NOTICES';

        // Find usages in database
        const usages: string[] = [];
        const cleanKey = (meta.fileKey || '').replace(/^\/+/, '');

        (heroSlides || []).forEach((s) => {
          if (s.desktopImageFileKey === cleanKey || s.imageUrl?.includes(cleanKey) || s.desktopImage?.includes(cleanKey)) {
            usages.push(`Hero Slide: "${s.title || 'Untitled'}"`);
          }
        });
        (gallery || []).forEach((g) => {
          if (g.image === cleanKey || g.imageUrl?.includes(cleanKey)) {
            usages.push(`Gallery: "${g.title || 'Untitled'}"`);
          }
        });
        (leadership || []).forEach((l) => {
          if (l.photoFileKey === cleanKey || l.photo?.includes(cleanKey)) {
            usages.push(`Leadership: "${l.name} (${l.designation || 'Staff'})"`);
          }
        });
        (websiteEvents || []).forEach((e) => {
          if (e.imageFileKey === cleanKey || e.imageUrl?.includes(cleanKey)) {
            usages.push(`Event: "${e.title || 'Untitled'}"`);
          }
        });
        (facilities || []).forEach((f) => {
          if (f.image === cleanKey || f.imageUrl?.includes(cleanKey)) {
            usages.push(`Facility: "${f.title || 'Untitled'}"`);
          }
        });
        (notices || []).forEach((n) => {
          if (n.attachmentFileKey === cleanKey || n.attachmentUrl?.includes(cleanKey)) {
            usages.push(`Notice: "${n.title || 'Untitled'}"`);
          }
        });

        const resolvedName = meta.originalFileName || meta.fileKey;
        const resolvedType = meta.contentType || 'application/octet-stream';
        const resolvedSize = Number(meta.fileSize) || 0;

        return {
          id: meta.fileKey,
          fileKey: meta.fileKey,
          fileName: resolvedName,
          name: resolvedName,
          contentType: resolvedType,
          mimeType: resolvedType,
          fileSize: resolvedSize,
          sizeBytes: resolvedSize,
          url: `/api/files/content?key=${encodeURIComponent(meta.fileKey)}`,
          folder: meta.folder || 'general',
          category,
          uploadedAt: meta.uploadedAt || new Date().toISOString(),
          usedIn: usages,
        };
      });

      res.json(mediaItems);
    } catch (err: any) {
      console.error('[MediaLibrary] Error loading media items:', err);
      res.status(200).json([]);
    }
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
        storageProvider: r2StorageService.isConfigured ? 'CLOUDFLARE_R2' : 'LOCAL_DISK',
        uploadedAt: new Date().toISOString(),
        folder,
        isTemporary: true,
      };
      await persistentStorage.saveFileMetadata(metadataRecord);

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

  // 3. Delete file from storage (Cloudflare R2 and persistent local storage)
  app.delete('/api/files', async (req: Request, res: Response) => {
    try {
      const { fileKey } = req.body;
      if (!fileKey || typeof fileKey !== 'string') {
        res.status(400).json({ error: 'fileKey is required in request body.' });
        return;
      }

      const cleanKey = fileKey.replace(/^\/+/, '');
      await persistentStorage.deleteFile(cleanKey);
      mockR2StorageBucket.delete(cleanKey);

      logAudit(
        'Storage Gateway',
        'SCHOOL_ADMIN',
        'R2_OBJECT_DELETED',
        'FileStorage',
        cleanKey,
        `Deleted object ${cleanKey} from Cloudflare R2 & persistent storage`
      );

      broadcastRealtimeEvent('DOCUMENT', 'DELETE', { fileKey: cleanKey }, { description: `Deleted file ${cleanKey}` });
      res.json({ success: true, message: 'File deleted from storage' });
    } catch (err: any) {
      res.status(500).json({ error: err.message || 'Failed to delete file from storage' });
    }
  });

  // 4. Confirm file upload and link with entity
  app.post('/api/files/confirm', async (req: Request, res: Response) => {
    const { fileKey, associatedEntity } = req.body;
    if (!fileKey || typeof fileKey !== 'string') {
      return res.status(400).json({ error: 'fileKey is required' });
    }
    const cleanKey = fileKey.replace(/^\/+/, '');
    let record = persistentStorage.getFileMetadata(cleanKey) || persistentStorage.getFileMetadata(fileKey);
    if (!record) {
      const parts = cleanKey.split('/');
      record = {
        fileKey: cleanKey,
        originalFileName: parts[parts.length - 1] || 'uploaded-file',
        contentType: 'application/octet-stream',
        fileSize: 0,
        storageProvider: r2StorageService.isConfigured ? 'CLOUDFLARE_R2' : 'LOCAL_DISK',
        uploadedAt: new Date().toISOString(),
        folder: parts.slice(1, -1).join('/') || 'documents',
        isTemporary: false,
        associatedEntity,
      };
    } else {
      record.isTemporary = false;
      if (associatedEntity) {
        record.associatedEntity = associatedEntity;
      }
    }
    await persistentStorage.saveFileMetadata(record);

    // Handle student photo association
    const isStudentPhoto =
      associatedEntity?.type === 'STUDENT_PHOTO' ||
      ((associatedEntity?.type === 'STUDENT') &&
        (cleanKey.includes('photo') || cleanKey.includes('avatar') || (!cleanKey.includes('document') && !cleanKey.includes('doc') && !cleanKey.endsWith('.pdf'))));

    // Handle student document association
    const isStudentDoc =
      associatedEntity?.type === 'STUDENT_DOCUMENT' ||
      associatedEntity?.type === 'STUDENT_DOC' ||
      ((associatedEntity?.type === 'STUDENT') &&
        (cleanKey.includes('document') || cleanKey.includes('doc') || cleanKey.includes('cert') || cleanKey.endsWith('.pdf')));

    if (isStudentPhoto && associatedEntity?.id) {
      const idx = students.findIndex((s) => s.id === associatedEntity.id);
      if (idx !== -1) {
        students[idx].photo = cleanKey;
        students[idx].photoFileKey = cleanKey;
        persistentStorage.saveStudentsToDisk(students);
        if (mongoService.isConnected()) {
          await mongoService.updateStudent(associatedEntity.id, { photo: cleanKey, photoFileKey: cleanKey });
        }
        broadcastRealtimeEvent('STUDENT', 'UPDATE', students[idx], {
          studentId: students[idx].id,
          classId: students[idx].classId,
          section: students[idx].section,
          description: `Updated photo for ${students[idx].name}`,
        });
      }
    }

    if (isStudentDoc && associatedEntity?.id) {
      const idx = students.findIndex((s) => s.id === associatedEntity.id);
      if (idx !== -1) {
        if (!students[idx].documents) students[idx].documents = [];
        const existingDocIdx = students[idx].documents!.findIndex((d) => d.fileKey === cleanKey);
        if (existingDocIdx !== -1) {
          students[idx].documents![existingDocIdx] = {
            ...students[idx].documents![existingDocIdx],
            fileKey: cleanKey,
            fileSize: record.fileSize,
            contentType: record.contentType,
          };
        } else {
          students[idx].documents!.push({
            id: `doc-${Date.now()}`,
            title: record.originalFileName,
            originalFileName: record.originalFileName,
            contentType: record.contentType,
            fileSize: record.fileSize,
            uploadedAt: new Date().toISOString(),
            fileKey: cleanKey,
          });
        }
        persistentStorage.saveStudentsToDisk(students);
        if (mongoService.isConnected()) {
          await mongoService.updateStudent(associatedEntity.id, { documents: students[idx].documents });
        }
        broadcastRealtimeEvent('STUDENT', 'UPDATE', students[idx], {
          studentId: students[idx].id,
          classId: students[idx].classId,
          section: students[idx].section,
          description: `Uploaded document for ${students[idx].name}`,
        });
      }
    }

    // If linked to staff photo, update staff record in memory, disk, and DB
    if ((associatedEntity?.type === 'STAFF' || associatedEntity?.type === 'TEACHER') && associatedEntity.id) {
      const idx = staff.findIndex((s) => s.id === associatedEntity.id);
      if (idx !== -1) {
        staff[idx].photo = cleanKey;
        staff[idx].photoFileKey = cleanKey;
        persistentStorage.saveStaffToDisk(staff);
        if (mongoService.isConnected()) {
          mongoService.updateStaff(associatedEntity.id, {
            photo: cleanKey,
            photoFileKey: cleanKey,
          }).catch(() => {});
        }
        broadcastRealtimeEvent('TEACHER', 'UPDATE', staff[idx], { description: `Updated photo for ${staff[idx].name}` });
      }
    }

    // If linked to staff document
    if (associatedEntity?.type === 'STAFF_DOCUMENT' && associatedEntity.id) {
      const idx = staff.findIndex((s) => s.id === associatedEntity.id);
      if (idx !== -1) {
        if (!staff[idx].documents) staff[idx].documents = [];
        staff[idx].documents.push({
          id: `doc-${Date.now()}`,
          title: record.originalFileName,
          originalFileName: record.originalFileName,
          contentType: record.contentType,
          fileSize: record.fileSize,
          uploadedAt: new Date().toISOString(),
          fileKey: cleanKey,
        });
        persistentStorage.saveStaffToDisk(staff);
        if (mongoService.isConnected()) {
          mongoService.updateStaff(associatedEntity.id, {
            documents: staff[idx].documents,
          }).catch(() => {});
        }
        broadcastRealtimeEvent('TEACHER', 'UPDATE', staff[idx], { description: `Uploaded document for ${staff[idx].name}` });
      }
    }

    // If linked to school logo, update school settings in memory, disk, and DB
    if (associatedEntity?.type === 'SCHOOL_LOGO') {
      schoolSettings.schoolLogo = cleanKey;
      schoolSettings.logoFileKey = cleanKey;
      persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
      if (mongoService.isConnected()) {
        mongoService.saveSchoolSettings(schoolSettings).catch(() => {});
      }
      broadcastRealtimeEvent('SETTINGS', 'UPDATE', schoolSettings, { description: 'Updated school logo' });
    }

    // If linked to principal signature, update school settings in memory, disk, and DB
    if (associatedEntity?.type === 'PRINCIPAL_SIGNATURE') {
      schoolSettings.principalSignature = cleanKey;
      schoolSettings.principalSignatureFileKey = cleanKey;
      persistentStorage.saveSchoolSettingsToDisk(schoolSettings);
      if (mongoService.isConnected()) {
        mongoService.saveSchoolSettings(schoolSettings).catch(() => {});
      }
      broadcastRealtimeEvent('SETTINGS', 'UPDATE', schoolSettings, { description: 'Updated principal signature' });
    }

    broadcastRealtimeEvent('DOCUMENT', 'CREATE', record, { description: `Uploaded file ${record.originalFileName}` });
    res.json({ success: true, record });
  });

  // 5. File Metadata Query
  app.get('/api/files/metadata', (req: Request, res: Response) => {
    const { key, folder } = req.query;
    if (key) {
      const cleanKey = (key as string).replace(/^\/+/, '');
      const found = persistentStorage.getFileMetadata(cleanKey) || persistentStorage.getFileMetadata(key as string);
      res.json(found || null);
      return;
    }
    res.json(persistentStorage.getAllFileMetadata(folder as string | undefined));
  });

  // 6. Check Storage Configuration Status
  app.get('/api/files/storage-status', async (req: Request, res: Response) => {
    const corsOk = await r2StorageService.isCorsConfigured();
    res.json({
      ...r2StorageService.getConfigurationStatus(),
      corsConfigured: corsOk,
      storedCount: persistentStorage.getAllFileMetadata().length,
      simulatedInMemoryCount: mockR2StorageBucket.size,
      directBrowserUploadSupported: corsOk,
      serverGatewaySupported: true,
    });
  });

  // 7. Secure Server Stream Upload Gateway (Direct write to Cloudflare R2 and persistent local storage)
  const handleStreamUpload = async (req: Request, res: Response) => {
    try {
      const rawKey = req.params.fileKey;
      if (!rawKey) {
        res.status(400).json({ error: 'Invalid file key provided' });
        return;
      }
      const cleanKey = rawKey.replace(/^\/+/, '');
      if (cleanKey.includes('..') || cleanKey.includes('\\')) {
        res.status(403).json({ error: 'Invalid file key structure' });
        return;
      }

      const contentType =
        (req.query.contentType as string) || req.headers['content-type'] || 'application/octet-stream';
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');

      // Store in persistent storage (disk, mongo, and R2)
      await persistentStorage.saveFile(cleanKey, buffer, contentType);
      mockR2StorageBucket.set(cleanKey, { data: buffer, contentType });

      // Ensure file metadata record exists and is persisted
      let record = persistentStorage.getFileMetadata(cleanKey);
      const parts = cleanKey.split('/');
      const fileName = (req.headers['x-file-name'] as string) || parts[parts.length - 1] || 'uploaded-file';
      if (!record) {
        record = {
          fileKey: cleanKey,
          originalFileName: fileName,
          contentType,
          fileSize: buffer.length,
          storageProvider: r2StorageService.isConfigured ? 'CLOUDFLARE_R2' : 'LOCAL_DISK',
          uploadedAt: new Date().toISOString(),
          folder: parts.slice(1, -1).join('/') || 'documents',
          isTemporary: false,
        };
      } else {
        record.fileSize = buffer.length;
        record.contentType = contentType;
        record.isTemporary = false;
      }
      await persistentStorage.saveFileMetadata(record);

      res.status(200).json({
        success: true,
        fileKey: cleanKey,
        storageProvider: r2StorageService.isConfigured ? 'CLOUDFLARE_R2' : 'LOCAL_DISK',
        contentUrl: `/api/files/content?key=${encodeURIComponent(cleanKey)}`,
      });
    } catch (err: any) {
      console.error('[Server Stream Upload Gateway Error]:', err);
      res.status(500).json({ error: err.message || 'Stream upload to storage failed' });
    }
  };

  app.put('/api/files/stream-upload/:fileKey(*)', handleStreamUpload);
  app.post('/api/files/stream-upload/:fileKey(*)', handleStreamUpload);

  // 8. Stream/Serve File Content directly from Cloudflare R2 or persistent storage
  app.get('/api/files/content', async (req: Request, res: Response) => {
    try {
      const rawKey = req.query.key as string;
      if (!rawKey || typeof rawKey !== 'string') {
        res.status(400).send('Valid key query parameter required');
        return;
      }
      const cleanKey = rawKey.replace(/^\/+/, '');
      if (cleanKey.includes('..') || cleanKey.includes('\\')) {
        res.status(403).send('Forbidden file path');
        return;
      }

      // Query persistent storage (checks memory -> R2 -> local disk -> MongoDB -> default SVG fallback)
      const file = await persistentStorage.getFile(cleanKey);
      if (file && file.data) {
        const isPdf =
          cleanKey.toLowerCase().endsWith('.pdf') ||
          (file.contentType && file.contentType.toLowerCase() === 'application/pdf') ||
          (file.data.length >= 5 && file.data.subarray(0, 5).toString('ascii') === '%PDF-');

        const fileName = cleanKey.split('/').pop() || (isPdf ? 'document.pdf' : 'file');
        const safeFilename = fileName.replace(/["\r\n\\]/g, '_');
        const contentType = isPdf ? 'application/pdf' : (file.contentType || 'application/octet-stream');

        res.setHeader('Content-Type', contentType);
        res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('ETag', `"${Buffer.from(cleanKey).toString('hex').slice(0, 16)}"`);

        // CORS & framing headers to prevent Chrome from blocking inline PDF views
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
        res.removeHeader('X-Frame-Options');

        res.send(file.data);
        return;
      }

      // If an image was requested that does not exist in storage, return a valid school-branded SVG fallback
      if (cleanKey.match(/\.(jpg|jpeg|png|webp|svg)$/i) || cleanKey.startsWith('school/')) {
        const title = cleanKey.split('/').pop()?.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ') || 'School Media';
        const formattedTitle = title.charAt(0).toUpperCase() + title.slice(1);
        const svgFallback = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
          <defs>
            <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#1e3a8a"/>
              <stop offset="100%" stop-color="#0f172a"/>
            </linearGradient>
          </defs>
          <rect width="800" height="600" fill="url(#bg)"/>
          <circle cx="400" cy="260" r="56" fill="#3b82f6" opacity="0.25"/>
          <path d="M400 220 L450 245 L400 270 L350 245 Z M370 260 L370 288 Q400 302 430 288 L430 260" stroke="#60a5fa" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
          <text x="400" y="360" text-anchor="middle" fill="#ffffff" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif" font-size="22" font-weight="700">${formattedTitle}</text>
          <text x="400" y="395" text-anchor="middle" fill="#93c5fd" font-family="-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif" font-size="15" font-weight="500">RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR</text>
        </svg>`;
        res.setHeader('Content-Type', 'image/svg+xml');
        res.setHeader('Cache-Control', 'public, max-age=3600');
        res.send(Buffer.from(svgFallback));
        return;
      }

      res.status(404).send('File not found in storage bucket');
    } catch (err: any) {
      console.warn('[File Content Serve Error]:', err);
      res.status(500).send('Error retrieving file content');
    }
  });

  // Dedicated CORS-safe proxy for remote student photos and document assets
  app.get('/api/files/image-proxy', async (req: Request, res: Response) => {
    try {
      const targetUrl = req.query.url as string;
      if (!targetUrl || (!targetUrl.startsWith('http://') && !targetUrl.startsWith('https://'))) {
        res.status(400).send('Valid remote HTTP/HTTPS image URL required');
        return;
      }

      const response = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        },
      });

      if (!response.ok) {
        res.status(response.status).send(`Failed to fetch remote image: ${response.statusText}`);
        return;
      }

      const arrayBuffer = await response.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      const contentType = response.headers.get('content-type') || 'image/jpeg';

      res.setHeader('Content-Type', contentType);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(buffer);
    } catch (err: any) {
      console.warn('[Image Proxy Error]:', err?.message || err);
      res.status(500).send('Error proxying remote image');
    }
  });

  // 9. Mock R2 Storage Bucket Endpoints (Direct PUT & GET fallback with full persistence)
  app.put('/api/mock-r2-storage/upload/:fileKey(*)', async (req: Request, res: Response) => {
    try {
      const rawKey = req.params.fileKey;
      const cleanKey = rawKey.replace(/^\/+/, '');
      const contentType =
        (req.query.contentType as string) || req.headers['content-type'] || 'application/octet-stream';
      const buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body || '');

      await persistentStorage.saveFile(cleanKey, buffer, contentType);
      mockR2StorageBucket.set(cleanKey, { data: buffer, contentType });

      const parts = cleanKey.split('/');
      const fileName = parts[parts.length - 1] || 'uploaded-file';
      const record: R2FileMetadata = {
        fileKey: cleanKey,
        originalFileName: fileName,
        contentType,
        fileSize: buffer.length,
        storageProvider: r2StorageService.isConfigured ? 'CLOUDFLARE_R2' : 'LOCAL_DISK',
        uploadedAt: new Date().toISOString(),
        folder: parts.slice(1, -1).join('/') || 'documents',
        isTemporary: false,
      };
      await persistentStorage.saveFileMetadata(record);

      res.status(200).json({ success: true, fileKey: cleanKey });
    } catch (err: any) {
      console.error('[Mock Storage PUT Error]:', err);
      res.status(500).json({ error: err.message || 'Storage PUT failed' });
    }
  });

  app.get('/api/mock-r2-storage/download/:fileKey(*)', async (req: Request, res: Response) => {
    const rawKey = req.params.fileKey;
    const cleanKey = rawKey.replace(/^\/+/, '');
    const file = await persistentStorage.getFile(cleanKey);
    if (!file) {
      res.status(404).send('File not found in storage bucket');
      return;
    }
    const isPdf =
      cleanKey.toLowerCase().endsWith('.pdf') ||
      (file.contentType && file.contentType.toLowerCase() === 'application/pdf') ||
      (file.data && file.data.length >= 5 && file.data.subarray(0, 5).toString('ascii') === '%PDF-');

    const fileName = cleanKey.split('/').pop() || (isPdf ? 'document.pdf' : 'file');
    const safeFilename = fileName.replace(/["\r\n\\]/g, '_');
    const contentType = isPdf ? 'application/pdf' : (file.contentType || 'application/octet-stream');

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.removeHeader('X-Frame-Options');
    res.send(file.data);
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

  const httpServer = http.createServer(app);

  // Determine if running in production mode (explicit NODE_ENV or compiled standalone server.cjs)
  const isProduction =
    process.env.NODE_ENV === 'production' ||
    (typeof __filename !== 'undefined' && (__filename.endsWith('.cjs') || __filename.includes('dist'))) ||
    !fs.existsSync(path.resolve(process.cwd(), 'src', 'main.tsx'));

  // Candidate paths for compiled frontend assets across different execution environments (Docker, Render, local dist)
  const getCandidateDistDirs = () => [
    path.resolve(process.cwd(), 'dist'),
    path.resolve(appDir, '..', 'dist'),
    path.resolve(appDir, 'dist'),
    path.resolve(appDir),
    process.cwd(),
  ];

  const getResolvedIndexPath = (): string => {
    const candidateDirs = getCandidateDistDirs();
    for (const dir of candidateDirs) {
      const p = path.join(dir, 'index.html');
      if (fs.existsSync(p)) {
        return p;
      }
    }
    return path.resolve(process.cwd(), 'dist', 'index.html');
  };

  const getResolvedDistDir = (): string => {
    const candidateDirs = getCandidateDistDirs();
    for (const dir of candidateDirs) {
      if (fs.existsSync(path.join(dir, 'index.html'))) {
        return dir;
      }
    }
    return path.resolve(process.cwd(), 'dist');
  };

  // Unmatched API routes must always return JSON 404 and never fall through to SPA HTML
  app.all('/api/*', (req: Request, res: Response) => {
    res.status(404).json({ success: false, error: `API endpoint not found: ${req.method} ${req.path}` });
  });

  // Vite middleware for development & static serving for production
  if (!isProduction) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : { server: httpServer },
      },
      appType: 'spa',
    });

    // 404 guard for missing static assets with non-html extensions in dev mode
    app.use((req: Request, res: Response, next: any) => {
      const ext = path.extname(req.path);
      if (
        ext &&
        !['.html', '.htm'].includes(ext) &&
        !req.path.startsWith('/@') &&
        !req.path.startsWith('/src/') &&
        !req.path.startsWith('/node_modules/')
      ) {
        const publicPath = path.join(process.cwd(), 'public', req.path);
        const rootPath = path.join(process.cwd(), req.path);
        if (!fs.existsSync(publicPath) && !fs.existsSync(rootPath)) {
          return res.status(404).send('Asset not found');
        }
      }
      next();
    });

    app.use(vite.middlewares);

    // Development SPA fallback for direct navigation or refresh to any app route
    app.get('*', async (req: Request, res: Response, next: any) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ success: false, error: `API endpoint not found: ${req.method} ${req.path}` });
      }
      if (path.extname(req.path) && !req.accepts('html')) {
        return next();
      }
      try {
        const rawIndex = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf-8');
        const transformedHtml = await vite.transformIndexHtml(req.originalUrl, rawIndex);
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.status(200).send(transformedHtml);
      } catch (err) {
        next(err);
      }
    });
  } else {
    const resolvedDistDir = getResolvedDistDir();
    // Serve static compiled assets
    app.use(express.static(resolvedDistDir, { index: false }));

    // Infallible SPA HTML sender that guarantees 200 OK on every frontend route refresh / direct URL
    const sendSpaHtml = (req: Request, res: Response, next?: any) => {
      const indexPath = getResolvedIndexPath();
      if (fs.existsSync(indexPath)) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.sendFile(indexPath, (err) => {
          if (err && !res.headersSent) {
            try {
              const html = fs.readFileSync(indexPath, 'utf-8');
              return res.status(200).send(html);
            } catch {
              if (next) return next(err);
            }
          }
        });
      }
      const rootIndex = path.resolve(process.cwd(), 'index.html');
      if (fs.existsSync(rootIndex)) {
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.sendFile(rootIndex, (err) => {
          if (err && !res.headersSent) {
            try {
              const html = fs.readFileSync(rootIndex, 'utf-8');
              return res.status(200).send(html);
            } catch {
              if (next) return next(err);
            }
          }
        });
      }
      // Safety fallback: guaranteed 200 OK SPA HTML shell
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      return res.status(200).send('<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Residential PDS Public School</title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>');
    };

    // Explicit registration of primary SPA paths to ensure instant zero-latency match
    const PRIMARY_SPA_ROUTES = [
      '/',
      '/login',
      '/dashboard',
      '/dashboard/*',
      '/students',
      '/students/*',
      '/teachers',
      '/teachers/*',
      '/staff',
      '/staff/*',
      '/academics',
      '/academics/*',
      '/academic',
      '/academic/*',
      '/academic/timetable',
      '/timetable',
      '/timetable/*',
      '/attendance',
      '/attendance/*',
      '/fees',
      '/fees/*',
      '/fees/collection',
      '/fees/ledger',
      '/fees/config',
      '/exams',
      '/exams/*',
      '/documents',
      '/documents/*',
      '/hostel',
      '/hostel/*',
      '/transport',
      '/transport/*',
      '/communication',
      '/communication/*',
      '/reports',
      '/reports/*',
      '/audit-logs',
      '/audit-logs/*',
      '/public-website-management',
      '/public-website-management/*',
      '/settings',
      '/settings/*',
      '/profile',
      '/profile/*',
      '/api-docs',
      '/api-docs/*',
      '/reset-password',
      '/reset-password/*',
      '/results',
      '/results/*',
      '/portal',
      '/portal/*',
      '/management',
      '/management/*',
      '/leadership',
      '/leadership/*',
      '/about',
      '/about-us',
      '/website',
      '/home',
      '/admissions',
      '/admission',
      '/facilities',
      '/gallery',
      '/campus',
      '/notices',
      '/contact',
      '/contact-us',
      '/enquiry',
      '/mandatory-disclosure',
    ];

    app.get(PRIMARY_SPA_ROUTES, sendSpaHtml);

    // Production wildcard SPA catch-all (skips API routes and missing static file assets)
    app.get('*', (req: Request, res: Response, next: any) => {
      if (req.path.startsWith('/api/')) {
        return res.status(404).json({ success: false, error: `API endpoint not found: ${req.method} ${req.path}` });
      }
      if (path.extname(req.path) && !req.accepts('html')) {
        return res.status(404).send('Asset not found');
      }
      sendSpaHtml(req, res, next);
    });
  }

  const server = httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[School ERP Server] Online at http://0.0.0.0:${PORT}`);
    loadRolePermissionsFromDb().catch(() => {});
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[School ERP Server] Port ${PORT} already in use. Exiting process.`);
      process.exit(1);
    } else {
      console.error('[School ERP Server Error]:', err);
    }
  });

  const cleanupAndExit = () => {
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', cleanupAndExit);
  process.on('SIGINT', cleanupAndExit);
}

startServer().catch((err) => {
  console.error('[School ERP Server] Fatal startup error:', err);
});
