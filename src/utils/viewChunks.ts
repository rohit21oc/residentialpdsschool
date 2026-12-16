/**
 * One place that knows how to load each page's code.
 *
 * App.tsx builds its `lazy()` components from these loaders, so a prefetch started elsewhere (sidebar hover, the
 * very first navigation) downloads the exact same chunk the page will need: the browser fetches it once.
 * Loading code early never changes what a user is allowed to see: access checks still happen in App.tsx.
 */
type Loader = () => Promise<unknown>;

export const VIEW_LOADERS = {
  dashboard: () => import('../components/views/DashboardView'),
  wardenDesk: () => import('../components/views/WardenDeskView'),
  students: () => import('../components/views/StudentsView'),
  teachers: () => import('../components/views/TeachersView'),
  staffSalary: () => import('../components/views/StaffSalaryView'),
  academics: () => import('../components/views/AcademicsView'),
  timetable: () => import('../components/views/TimetableView'),
  homework: () => import('../components/views/HomeworkView'),
  attendance: () => import('../components/views/AttendanceView'),
  fees: () => import('../components/views/FeesView'),
  exams: () => import('../components/views/ExamsView'),
  documents: () => import('../components/views/DocumentsView'),
  hostel: () => import('../components/views/HostelView'),
  transport: () => import('../components/views/TransportView'),
  communication: () => import('../components/views/CommunicationView'),
  messages: () => import('../components/views/MessagesView'),
  reports: () => import('../components/views/ReportsView'),
  auditLogs: () => import('../components/views/AuditLogsView'),
  settings: () => import('../components/views/SettingsView'),
  publicWebsiteManagement: () => import('../components/views/PublicWebsiteManagementView'),
  permissions: () => import('../components/views/UserRolePermissionsView'),
  // Public site and sign-in screens: signed-in staff never need them, so they stay out of the main bundle.
  publicLanding: () => import('../components/public/PublicLandingPage'),
  publicResults: () => import('../components/public/PublicResultCheckPage'),
  publicNotices: () => import('../components/public/PublicAllNoticesPage'),
  publicLegal: () => import('../components/public/PublicLegalPage'),
  login: () => import('../components/auth/LoginView'),
  resetPassword: () => import('../components/auth/ResetPasswordPage'),
  myProfileModal: () => import('../components/modals/MyProfileModal'),
} satisfies Record<string, Loader>;

export type ViewKey = keyof typeof VIEW_LOADERS;

/** Sidebar / URL module id → the view that renders it. */
export const MODULE_TO_VIEW: Record<string, ViewKey> = {
  dashboard: 'dashboard',
  students: 'students', admission: 'students', 'student-admission': 'students',
  teachers: 'teachers',
  salary: 'staffSalary', payroll: 'staffSalary', 'staff-salary': 'staffSalary',
  academics: 'academics', academic: 'academics',
  timetable: 'timetable',
  homework: 'homework',
  attendance: 'attendance',
  fees: 'fees',
  exams: 'exams',
  documents: 'documents',
  hostel: 'hostel',
  transport: 'transport',
  communication: 'communication',
  messages: 'messages',
  reports: 'reports',
  'audit-logs': 'auditLogs',
  settings: 'settings',
  'public-website-management': 'publicWebsiteManagement',
  permissions: 'permissions', rbac: 'permissions',
};

const started = new Set<ViewKey>();

/** Starts downloading a view's code (idempotent). Errors are ignored: the page's own lazy() load will retry. */
export function prefetchView(key: ViewKey | undefined): void {
  if (!key || started.has(key)) return;
  started.add(key);
  VIEW_LOADERS[key]().catch(() => started.delete(key));
}

export function prefetchModule(moduleId: string): void {
  prefetchView(MODULE_TO_VIEW[moduleId]);
}

/** Skips prefetching on data-saver / very slow connections, where speculative downloads cost the user real money. */
export function connectionAllowsPrefetch(): boolean {
  const c = (typeof navigator !== 'undefined' ? (navigator as any).connection : undefined) as
    | { saveData?: boolean; effectiveType?: string }
    | undefined;
  return !(c?.saveData || /(^|-)2g$/.test(c?.effectiveType || ''));
}

/**
 * Called once before React renders: begins fetching the chunk the current URL will need, in parallel with the app's
 * start-up work, instead of waiting until the router has decided what to draw. `route` is routerService's result.
 */
export function preloadForRoute(route: { type: string; view?: string; module?: string }): void {
  switch (route.view) {
    case 'reset-password': return prefetchView('resetPassword');
    case 'login': return prefetchView('login');
    case 'results': return prefetchView('publicResults');
    case 'notices': return prefetchView('publicNotices');
    case 'privacy':
    case 'cookies': return prefetchView('publicLegal');
  }
  if (route.type === 'public') return prefetchView('publicLanding');
  if (route.type === 'portal' && route.module) prefetchModule(route.module);
}

/** Warms the likeliest next screens once the browser is idle after sign-in. */
export function prefetchLikelyViews(keys: ViewKey[]): void {
  if (!connectionAllowsPrefetch()) return;
  const run = () => keys.forEach(prefetchView);
  const w = window as any;
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 2000);
}
