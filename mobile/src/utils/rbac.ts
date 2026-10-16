import { User, UserRole, PermissionKey, MobileModule } from '../types';

export const MOBILE_MODULES: MobileModule[] = [
  {
    id: 'dashboard',
    title: 'Dashboard',
    description: 'Overview & quick statistics',
    iconName: 'grid',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'ACCOUNTANT',
      'TEACHER',
      'HOSTEL_WARDEN',
      'TRANSPORT_MANAGER',
      'HR_STAFF',
      'PARENT',
      'STUDENT',
    ],
    color: '#1D5FD1',
    isImplementedInPhase1: true,
  },
  {
    id: 'students',
    title: 'Student Directory',
    description: 'Student profiles & assigned rosters',
    iconName: 'users',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'TEACHER',
      'ACCOUNTANT',
    ],
    permission: 'students.view',
    color: '#0B1F4B',
    isImplementedInPhase1: true,
  },
  {
    id: 'teachers',
    title: 'Teachers & Staff',
    description: 'Faculty profiles & designations',
    iconName: 'briefcase',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'HR_STAFF',
      'ACCOUNTANT',
    ],
    permission: 'staff.view',
    color: '#7C3AED',
    isImplementedInPhase1: true,
  },
  {
    id: 'attendance',
    title: 'Attendance',
    description: 'Daily classroom & faculty attendance',
    iconName: 'calendar-check',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'TEACHER',
      'HR_STAFF',
      'PARENT',
      'STUDENT',
    ],
    permission: 'attendance.view',
    color: '#059669',
    isImplementedInPhase1: true,
  },
  {
    id: 'academics',
    title: 'Academic Structure',
    description: 'Classes, sections & curriculum',
    iconName: 'book-open',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'TEACHER',
    ],
    permission: 'academics.view',
    color: '#2563EB',
    isImplementedInPhase1: true,
  },
  {
    id: 'timetable',
    title: 'Master Timetable',
    description: 'Weekly period schedule & matrix',
    iconName: 'clock',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'TEACHER',
      'STUDENT',
      'PARENT',
    ],
    permission: 'timetable.view',
    color: '#D97706',
    isImplementedInPhase1: true,
  },
  {
    id: 'fees',
    title: 'Fees & Accounts',
    description: 'Fee collection, ledgers & receipts',
    iconName: 'credit-card',
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'PARENT', 'STUDENT'],
    permission: 'fees.view',
    color: '#0D9488',
    isImplementedInPhase1: true,
  },
  {
    id: 'exams',
    title: 'Exams & Marks',
    description: 'Assessments, grading & admit cards',
    iconName: 'file-text',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'TEACHER',
      'PARENT',
      'STUDENT',
    ],
    permission: 'exams.view',
    color: '#DC2626',
    isImplementedInPhase1: true,
  },
  {
    id: 'salary',
    title: 'Staff Payroll',
    description: 'Monthly payroll & salary slips',
    iconName: 'dollar-sign',
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'HR_STAFF'],
    permission: 'payroll.view',
    color: '#4F46E5',
    isImplementedInPhase1: false,
  },
  {
    id: 'documents',
    title: 'Documents & ID Cards',
    description: 'Official student ID cards & certificates',
    iconName: 'shield',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'TEACHER',
      'PARENT',
      'STUDENT',
    ],
    permission: 'documents.view',
    color: '#475569',
    isImplementedInPhase1: true,
  },
  {
    id: 'communication',
    title: 'Notices & Circulars',
    description: 'Campus broadcasts & official alerts',
    iconName: 'bell',
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'VICE_PRINCIPAL',
      'ACADEMIC_COORDINATOR',
      'TEACHER',
      'PARENT',
      'STUDENT',
    ],
    permission: 'communication.view',
    color: '#EA580C',
    isImplementedInPhase1: true,
  },
  {
    id: 'hostel',
    title: 'Hostel Management',
    description: 'Dormitories, rooms & bed allocations',
    iconName: 'home',
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN'],
    permission: 'hostel.view',
    color: '#0891B2',
    isImplementedInPhase1: false,
  },
  {
    id: 'transport',
    title: 'Transport System',
    description: 'Buses, drivers & pickup routes',
    iconName: 'truck',
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'TRANSPORT_MANAGER'],
    permission: 'transport.view',
    color: '#CA8A04',
    isImplementedInPhase1: false,
  },
  {
    id: 'reports',
    title: 'Institutional Reports',
    description: 'Comprehensive operational reports',
    iconName: 'bar-chart-2',
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'ACCOUNTANT', 'HR_STAFF'],
    permission: 'reports.view',
    color: '#64748B',
    isImplementedInPhase1: false,
  },
  {
    id: 'settings',
    title: 'School Settings',
    description: 'Campus profile & CBSE parameters',
    iconName: 'settings',
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'],
    permission: 'settings.view',
    color: '#334155',
    isImplementedInPhase1: true,
  },
  {
    id: 'permissions',
    title: 'Roles & Access Control',
    description: 'User accounts & permission matrix',
    iconName: 'lock',
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'],
    permission: 'users.view',
    color: '#991B1B',
    isImplementedInPhase1: false,
  },
  {
    id: 'audit-logs',
    title: 'System Audit Logs',
    description: 'Immutable record of modifications',
    iconName: 'activity',
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'],
    permission: 'audit_logs.view',
    color: '#1E293B',
    isImplementedInPhase1: false,
  },
];

/**
 * Checks if a user has a specific permission key.
 */
export function hasUserPermission(user: User, permission: PermissionKey): boolean {
  if (user.role === 'SUPER_ADMIN') return true;

  // Check explicit denied permissions
  if (user.deniedPermissions && user.deniedPermissions.includes(permission)) {
    return false;
  }

  // Check custom granted permissions
  if (user.customPermissions && user.customPermissions.includes(permission)) {
    return true;
  }

  // Check backend provided permissions array
  if (user.permissions && user.permissions.includes(permission)) {
    return true;
  }

  return false;
}

/**
 * Returns strictly the authorized modules for a given user role & permissions.
 */
export function getAuthorizedModulesForUser(user: User): MobileModule[] {
  return MOBILE_MODULES.filter((module) => {
    // SUPER_ADMIN has access to all modules
    if (user.role === 'SUPER_ADMIN') return true;

    // Must be listed in permitted roles for the module
    if (!module.roles.includes(user.role)) return false;

    // If permission key is specified, check against user's actual permissions
    if (module.permission && !hasUserPermission(user, module.permission)) {
      return false;
    }

    return true;
  });
}

/**
 * Human-readable role label
 */
export function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case 'SUPER_ADMIN':
      return 'Super Administrator';
    case 'SCHOOL_ADMIN':
      return 'School Administrator';
    case 'PRINCIPAL':
      return 'Principal';
    case 'VICE_PRINCIPAL':
      return 'Vice Principal';
    case 'ACADEMIC_COORDINATOR':
      return 'Academic Coordinator';
    case 'ACCOUNTANT':
      return 'Accountant';
    case 'TEACHER':
      return 'Faculty / Teacher';
    case 'HOSTEL_WARDEN':
      return 'Hostel Warden';
    case 'TRANSPORT_MANAGER':
      return 'Transport Manager';
    case 'HR_STAFF':
      return 'HR Staff';
    case 'PARENT':
      return 'Parent / Guardian';
    case 'STUDENT':
      return 'Student';
    default:
      return role;
  }
}
