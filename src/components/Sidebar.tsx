import React from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  Bus,
  CalendarCheck,
  CalendarDays,
  Contact,
  CreditCard,
  FileCheck,
  GraduationCap,
  History,
  Home,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { UserRole } from '../types';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: UserRole[];
}

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    icon: LayoutDashboard,
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'ACCOUNTANT',
      'TEACHER',
      'HOSTEL_WARDEN',
      'TRANSPORT_MANAGER',
      'HR_STAFF',
      'PARENT',
      'STUDENT',
    ],
  },
  {
    id: 'students',
    label: 'Students',
    icon: GraduationCap,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'TEACHER', 'PARENT', 'ACCOUNTANT'],
  },
  {
    id: 'teachers',
    label: 'Teachers & Staff',
    icon: Users,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HR_STAFF', 'ACCOUNTANT'],
  },
  {
    id: 'academics',
    label: 'Academics',
    icon: BookOpen,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'TEACHER'],
  },
  {
    id: 'timetable',
    label: 'Timetable',
    icon: CalendarDays,
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'TEACHER',
      'STUDENT',
      'PARENT',
    ],
  },
  {
    id: 'attendance',
    label: 'Attendance',
    icon: CalendarCheck,
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'TEACHER',
      'PARENT',
      'STUDENT',
      'HR_STAFF',
    ],
  },
  {
    id: 'fees',
    label: 'Fees & Accounts',
    icon: CreditCard,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'PARENT'],
  },
  {
    id: 'exams',
    label: 'Exams & Marks',
    icon: FileCheck,
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'TEACHER',
      'PARENT',
      'STUDENT',
    ],
  },
  {
    id: 'documents',
    label: 'Report & ID Cards',
    icon: ShieldCheck,
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'TEACHER',
      'PARENT',
      'STUDENT',
    ],
  },
  {
    id: 'hostel',
    label: 'Hostel',
    icon: Building2,
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'HOSTEL_WARDEN',
      'PARENT',
      'STUDENT',
    ],
  },
  {
    id: 'transport',
    label: 'Transport',
    icon: Bus,
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'TRANSPORT_MANAGER',
      'PARENT',
      'STUDENT',
    ],
  },
  {
    id: 'communication',
    label: 'Notice & SMS',
    icon: MessageSquareText,
    roles: [
      'SUPER_ADMIN',
      'SCHOOL_ADMIN',
      'PRINCIPAL',
      'TEACHER',
      'PARENT',
      'STUDENT',
    ],
  },
  {
    id: 'reports',
    label: 'Reports',
    icon: BarChart3,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'HR_STAFF'],
  },
  {
    id: 'audit-logs',
    label: 'Audit Logs',
    icon: History,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'],
  },
  {
    id: 'settings',
    label: 'School Settings',
    icon: Settings,
    roles: ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'],
  },
];

interface SidebarProps {
  activeModule: string;
  onSelectModule: (id: string) => void;
  userRole: UserRole;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeModule,
  onSelectModule,
  userRole,
}) => {
  const allowedItems = NAV_ITEMS.filter((item) => item.roles.includes(userRole));

  return (
    <aside className="w-64 bg-slate-900 text-slate-300 flex-shrink-0 flex flex-col justify-between select-none print:hidden">
      <div className="py-4 px-3">
        {/* Navigation title */}
        <div className="px-3 mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Main Modules
        </div>

        <nav className="space-y-1">
          {allowedItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeModule === item.id;
            return (
              <button
                key={item.id}
                id={`sidebar-link-${item.id}`}
                onClick={() => onSelectModule(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                  isActive
                    ? 'bg-blue-700 text-white shadow-xs'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon
                  className={`w-4 h-4 flex-shrink-0 ${
                    isActive ? 'text-white' : 'text-slate-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Footer Info */}
      <div className="p-3 border-t border-slate-800 text-[11px] text-slate-400">
        <div className="flex items-center justify-between">
          <span>Single School Edition</span>
          <span className="text-emerald-400 font-semibold">Online</span>
        </div>
        <div className="text-[10px] text-slate-400 mt-1">
          No multi-tenancy • Direct DB
        </div>
      </div>
    </aside>
  );
};
