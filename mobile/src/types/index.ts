export type UserRole =
  | 'SUPER_ADMIN'
  | 'SCHOOL_ADMIN'
  | 'PRINCIPAL'
  | 'VICE_PRINCIPAL'
  | 'ACADEMIC_COORDINATOR'
  | 'ACCOUNTANT'
  | 'TEACHER'
  | 'HOSTEL_WARDEN'
  | 'TRANSPORT_MANAGER'
  | 'HR_STAFF'
  | 'PARENT'
  | 'STUDENT';

export type PermissionKey =
  | 'students.view'
  | 'students.create'
  | 'students.edit'
  | 'students.delete'
  | 'students.admit'
  | 'attendance.view'
  | 'attendance.mark'
  | 'attendance.edit'
  | 'attendance.approve'
  | 'exams.view'
  | 'exams.create'
  | 'exams.edit'
  | 'exams.marks.enter'
  | 'exams.marks.edit'
  | 'results.publish'
  | 'fees.view'
  | 'fees.structure.manage'
  | 'fees.collect'
  | 'fees.refund'
  | 'fees.waive'
  | 'fees.export'
  | 'staff.view'
  | 'staff.manage'
  | 'hr.manage'
  | 'payroll.view'
  | 'payroll.manage'
  | 'academics.view'
  | 'academics.manage'
  | 'timetable.view'
  | 'timetable.manage'
  | 'hostel.view'
  | 'hostel.manage'
  | 'transport.view'
  | 'transport.manage'
  | 'communication.view'
  | 'communication.manage'
  | 'notices.publish'
  | 'sms.send'
  | 'documents.view'
  | 'documents.generate'
  | 'reports.view'
  | 'reports.export'
  | 'website.view'
  | 'website.manage'
  | 'users.view'
  | 'users.create'
  | 'users.manage'
  | 'roles.manage'
  | 'permissions.manage'
  | 'settings.view'
  | 'settings.manage'
  | 'audit_logs.view';

export interface User {
  id: string;
  name: string;
  username: string;
  email?: string;
  phone?: string;
  role: UserRole;
  employeeId?: string;
  studentId?: string;
  activeStudentId?: string;
  linkedStudentIds?: string[];
  permissions?: PermissionKey[];
  customPermissions?: PermissionKey[];
  deniedPermissions?: PermissionKey[];
  avatar?: string;
  status?: string;
  gender?: string;
  address?: string;
  createdAt?: string;
}

export interface SchoolSettings {
  schoolName: string;
  schoolCode: string;
  affiliationNumber: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  academicYear: string;
  logoFileKey?: string;
  schoolLogo?: string;
}

export interface Student {
  id: string;
  admissionNumber: string;
  name: string;
  firstName?: string;
  lastName?: string;
  rollNumber?: string;
  classId: string;
  className: string;
  section: string;
  dob: string;
  gender: 'MALE' | 'FEMALE' | 'OTHER';
  fatherName?: string;
  motherName?: string;
  parentPhone?: string;
  fatherMobile?: string;
  photo?: string;
  photoFileKey?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ALUMNI' | 'SUSPENDED';
  academicSession: string;
  attendancePercentage?: number;
  totalDue?: number;
}

export interface Staff {
  id: string;
  employeeId: string;
  name: string;
  role: UserRole;
  designation: string;
  department: string;
  phone: string;
  email: string;
  qualification?: string;
  experience?: string;
  photo?: string;
  photoFileKey?: string;
  status: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE';
  classesQualifiedToTeach?: string | string[];
}

export interface LoginResponse {
  success: boolean;
  token?: string;
  user?: User;
  error?: string;
  school?: {
    name: string;
    code: string;
    session: string;
  };
  expiresAt?: number;
}

export interface MobileModule {
  id: string;
  title: string;
  description: string;
  iconName: string;
  roles: UserRole[];
  permission?: PermissionKey;
  badge?: string;
  color: string;
  isImplementedInPhase1: boolean;
}

export type LoginTabType = 'staff' | 'student' | 'parent';
