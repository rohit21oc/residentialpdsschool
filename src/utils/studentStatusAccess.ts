import { hasPermission } from './rbac';
import { DIRECT_APPROVAL_ROLES } from './studentStatus';

export interface StatusAccess {
  /** May make a status change (applied at once if `canApprove`, otherwise sent for approval). */
  canChange: boolean;
  /** May make changes take effect at once and approve or reject requests. */
  canApprove: boolean;
  /** May read status histories. */
  canView: boolean;
}

/**
 * What a user may do with student status. Used by the server (to enforce) and the web app (to show the
 * right buttons). Roles saved before these permissions existed fall back to their built-in default
 * (Principal and above approve; Vice Principal requests) unless the permission was denied on purpose.
 */
export function statusAccessFor(user: any): StatusAccess {
  if (!user) return { canChange: false, canApprove: false, canView: false };
  const role = String(user.role || '').toUpperCase();
  const denied: string[] = Array.isArray(user.deniedPermissions) ? user.deniedPermissions : [];
  const canApprove =
    !denied.includes('students.status.approve') &&
    (hasPermission(user, 'students.status.approve') || DIRECT_APPROVAL_ROLES.includes(role));
  const canChange =
    canApprove ||
    (!denied.includes('students.status.change') && (hasPermission(user, 'students.status.change') || role === 'VICE_PRINCIPAL'));
  const officeRole = !['STUDENT', 'PARENT', 'TEACHER'].includes(role);
  return { canChange, canApprove, canView: officeRole && (canChange || hasPermission(user, 'students.view')) };
}
