/**
 * Student status rules shared by the server and the web app.
 *
 * One place decides what each status means, which changes are allowed, what the office must enter
 * for a change, and which school operations stay open. The server enforces these rules; the web app
 * uses them to show the right form and badges. Pure functions only: no I/O, no clock except where a
 * `today` value is passed in.
 */

export type StudentLifecycleStatus =
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'WITHDRAWN'
  | 'INACTIVE'
  | 'GRADUATED'
  | 'TRANSFERRED';

/** Statuses that existed before this feature (kept so old records and flows keep working). */
export type LegacyStudentStatus = 'ADMITTED' | 'ON_LEAVE';

export type AnyStudentStatus = StudentLifecycleStatus | LegacyStudentStatus;

export const LIFECYCLE_STATUSES: StudentLifecycleStatus[] = [
  'ACTIVE',
  'SUSPENDED',
  'WITHDRAWN',
  'INACTIVE',
  'GRADUATED',
  'TRANSFERRED',
];

export const ALL_STUDENT_STATUSES: AnyStudentStatus[] = [...LIFECYCLE_STATUSES, 'ADMITTED', 'ON_LEAVE'];

export const STATUS_LABELS: Record<AnyStudentStatus, string> = {
  ACTIVE: 'Active',
  SUSPENDED: 'Suspended',
  WITHDRAWN: 'Withdrawn',
  INACTIVE: 'Inactive',
  GRADUATED: 'Graduated',
  TRANSFERRED: 'Transferred',
  ADMITTED: 'Admitted (upcoming session)',
  ON_LEAVE: 'On leave',
};

export const STATUS_DESCRIPTIONS: Record<StudentLifecycleStatus, string> = {
  ACTIVE: 'Enrolled. Takes part in all normal school operations.',
  SUSPENDED: 'Still enrolled, but school participation is temporarily restricted.',
  WITHDRAWN: 'Left the school. The enrollment is closed and future fees and attendance stop.',
  INACTIVE: 'Record deactivated or kept for history. Hidden from operational lists.',
  GRADUATED: 'Completed the highest class. The enrollment is closed and all records are kept.',
  TRANSFERRED: 'Moved to another school. The enrollment is closed and the TC details are kept.',
};

/** Statuses that close the current enrollment. */
export const ENROLLMENT_CLOSING_STATUSES: AnyStudentStatus[] = ['WITHDRAWN', 'GRADUATED', 'TRANSFERRED'];

export function normalizeStatus(value: unknown): AnyStudentStatus | null {
  const v = String(value ?? '').trim().toUpperCase().replace(/[\s-]+/g, '_');
  return (ALL_STUDENT_STATUSES as string[]).includes(v) ? (v as AnyStudentStatus) : null;
}

/** A record with no status is treated as ACTIVE (older records). */
export function statusOf(student: { status?: unknown } | null | undefined): AnyStudentStatus {
  return normalizeStatus(student?.status) || 'ACTIVE';
}

// ---------------------------------------------------------------------------------------------
// What each status allows
// ---------------------------------------------------------------------------------------------

export type StudentOperation =
  /** Daily attendance can be marked. */
  | 'attendance'
  /** Monthly / recurring fee bills are generated. */
  | 'feeGeneration'
  /** Exam marks can be entered and the student is added to new exams. */
  | 'academics'
  /** Can be promoted to the next class. */
  | 'promotion'
  /** New hostel bed or transport seat can be allocated. */
  | 'newAllocation'
  /** The student appears in operational lists (class strength, rosters, SMS and notice audiences). */
  | 'operationalLists'
  /** Counted in class strength (students taking part in the class). */
  | 'classStrength';

const ALL_OPS: Record<StudentOperation, boolean> = {
  attendance: true,
  feeGeneration: true,
  academics: true,
  promotion: true,
  newAllocation: true,
  operationalLists: true,
  classStrength: true,
};
const NO_OPS: Record<StudentOperation, boolean> = {
  attendance: false,
  feeGeneration: false,
  academics: false,
  promotion: false,
  newAllocation: false,
  operationalLists: false,
  classStrength: false,
};

export const STATUS_OPERATIONS: Record<AnyStudentStatus, Record<StudentOperation, boolean>> = {
  ACTIVE: { ...ALL_OPS },
  // Still enrolled: keeps being billed and keeps notices and the hostel bed, but cannot attend or take part.
  // Not part of class strength (students taking part); counted under Suspended instead.
  SUSPENDED: {
    ...NO_OPS,
    feeGeneration: true,
    operationalLists: true,
  },
  WITHDRAWN: { ...NO_OPS },
  INACTIVE: { ...NO_OPS },
  GRADUATED: { ...NO_OPS },
  TRANSFERRED: { ...NO_OPS },
  // Legacy statuses behave as before: only ACTIVE students take part in operations.
  ADMITTED: { ...NO_OPS },
  ON_LEAVE: { ...NO_OPS },
};

export function canStudentDo(student: { status?: unknown } | AnyStudentStatus | null | undefined, op: StudentOperation): boolean {
  const status = typeof student === 'string' ? normalizeStatus(student) || 'ACTIVE' : statusOf(student as any);
  return STATUS_OPERATIONS[status][op];
}

/** Statuses whose students are released from the hostel bed and the van list. */
export const RELEASING_STATUSES: AnyStudentStatus[] = ['WITHDRAWN', 'TRANSFERRED', 'INACTIVE', 'GRADUATED'];
export function releasesHostelAndTransport(status: AnyStudentStatus): boolean {
  return RELEASING_STATUSES.includes(status);
}

// ---------------------------------------------------------------------------------------------
// Allowed changes
// ---------------------------------------------------------------------------------------------

/**
 * Status changes the office can make from the Change Status form.
 * A student whose enrollment is closed (withdrawn, graduated, transferred) comes back only through
 * re-admission, which opens a NEW enrollment and never rewrites the closed one.
 */
export const ALLOWED_TRANSITIONS: Record<AnyStudentStatus, AnyStudentStatus[]> = {
  ACTIVE: ['SUSPENDED', 'WITHDRAWN', 'INACTIVE', 'GRADUATED', 'TRANSFERRED'],
  SUSPENDED: ['ACTIVE', 'WITHDRAWN', 'INACTIVE', 'TRANSFERRED'],
  INACTIVE: ['ACTIVE', 'WITHDRAWN', 'TRANSFERRED'],
  WITHDRAWN: [],
  GRADUATED: [],
  TRANSFERRED: [],
  ADMITTED: ['ACTIVE', 'WITHDRAWN', 'INACTIVE'],
  ON_LEAVE: ['ACTIVE', 'SUSPENDED', 'WITHDRAWN', 'INACTIVE', 'TRANSFERRED'],
};

/** Statuses a student can be re-admitted from. */
export const READMITTABLE_STATUSES: AnyStudentStatus[] = ['WITHDRAWN', 'GRADUATED', 'TRANSFERRED', 'INACTIVE'];

export function allowedTargets(from: AnyStudentStatus): AnyStudentStatus[] {
  return ALLOWED_TRANSITIONS[from] || [];
}

export function isTransitionAllowed(from: AnyStudentStatus, to: AnyStudentStatus): boolean {
  return from !== to && allowedTargets(from).includes(to);
}

// ---------------------------------------------------------------------------------------------
// Input and validation
// ---------------------------------------------------------------------------------------------

export interface StatusChangeInput {
  status: string;
  reason?: string;
  /** YYYY-MM-DD: the day the change takes effect. */
  effectiveDate?: string;
  remarks?: string;
  // Suspension
  suspensionStartDate?: string;
  /** Day the suspension ends or is reviewed (YYYY-MM-DD). */
  suspensionEndDate?: string;
  /** True (default): the student is reactivated automatically after the end date. */
  autoReactivate?: boolean;
  approvingAuthority?: string;
  // Transfer
  destinationSchool?: string;
  tcNumber?: string;
  tcIssueDate?: string;
  // Re-admission
  classId?: string;
  section?: string;
  academicSession?: string;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const MAX_REASON_LENGTH = 500;
export const MAX_REMARKS_LENGTH = 1000;

/**
 * Checks the fields of a status change. `from` is the student's current status and `today` the school's
 * date (YYYY-MM-DD, India time). `isHighestClass` tells whether the student is in the final class.
 */
export function validateStatusChange(
  from: AnyStudentStatus,
  input: StatusChangeInput,
  ctx: { today: string; isHighestClass?: boolean }
): ValidationResult {
  const errors: string[] = [];
  const to = normalizeStatus(input.status);
  if (!to || !LIFECYCLE_STATUSES.includes(to as StudentLifecycleStatus)) {
    errors.push(`Status must be one of: ${LIFECYCLE_STATUSES.join(', ')}.`);
    return { ok: false, errors };
  }
  if (from === to) {
    errors.push(`The student is already ${STATUS_LABELS[from]}.`);
  } else if (!isTransitionAllowed(from, to)) {
    const closed = ENROLLMENT_CLOSING_STATUSES.includes(from);
    errors.push(
      closed
        ? `A ${STATUS_LABELS[from].toLowerCase()} student cannot be changed to ${STATUS_LABELS[to]}. Use Re-admit to enroll the student again.`
        : `A change from ${STATUS_LABELS[from]} to ${STATUS_LABELS[to]} is not allowed.`
    );
  }

  const reason = String(input.reason ?? '').trim();
  if (!reason) errors.push('Reason is required.');
  else if (reason.length > MAX_REASON_LENGTH) errors.push(`Reason must be ${MAX_REASON_LENGTH} characters or fewer.`);
  if (String(input.remarks ?? '').length > MAX_REMARKS_LENGTH) errors.push(`Remarks must be ${MAX_REMARKS_LENGTH} characters or fewer.`);

  const effective = input.effectiveDate;
  if (!effective) errors.push('Effective date is required.');
  else if (!isIsoDate(effective)) errors.push('Effective date must be a valid date (YYYY-MM-DD).');
  else if (effective > ctx.today) errors.push('Effective date cannot be in the future.');

  if (to === 'SUSPENDED') {
    const start = input.suspensionStartDate || effective;
    if (!isIsoDate(start)) errors.push('Suspension start date must be a valid date.');
    if (!input.suspensionEndDate) errors.push('Suspension end / review date is required.');
    else if (!isIsoDate(input.suspensionEndDate)) errors.push('Suspension end / review date must be a valid date.');
    else if (isIsoDate(start) && input.suspensionEndDate < start) errors.push('Suspension end / review date cannot be before the start date.');
    if (!String(input.approvingAuthority ?? '').trim()) errors.push('Approving authority is required for a suspension.');
  }
  if (to === 'TRANSFERRED') {
    if (!String(input.destinationSchool ?? '').trim()) errors.push('Name of the school the student is moving to is required.');
    if (input.tcIssueDate && !isIsoDate(input.tcIssueDate)) errors.push('TC issue date must be a valid date.');
  }
  if (to === 'GRADUATED' && ctx.isHighestClass === false) {
    errors.push('Only a student of the highest class can be marked Graduated. Promote the student, or choose another status.');
  }
  return { ok: errors.length === 0, errors };
}

// ---------------------------------------------------------------------------------------------
// Approval
// ---------------------------------------------------------------------------------------------

/**
 * Roles that can make a status change take effect at once (they hold `students.status.approve`).
 * Everyone else with `students.status.change` files a request that one of these roles approves.
 */
export const DIRECT_APPROVAL_ROLES = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL'];

export type RequestState = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface ApprovalDecision {
  /** The change is applied now. */
  applyNow: boolean;
  /** Who is recorded as the approver when applied now. */
  approvedBy?: string;
}

/**
 * Decides whether a change takes effect now or waits for approval.
 * - A user who can approve applies the change directly and is recorded as the approver.
 * - Anyone else files a PENDING request.
 */
export function decideApproval(actor: { name: string; canApprove: boolean }): ApprovalDecision {
  return actor.canApprove ? { applyNow: true, approvedBy: actor.name } : { applyNow: false };
}

/** An approver cannot approve a request they raised unless they hold direct approval anyway. */
export function canDecideRequest(
  actor: { id: string; canApprove: boolean },
  request: { requestedById?: string; state: RequestState }
): { ok: boolean; reason?: string } {
  if (request.state !== 'PENDING') return { ok: false, reason: `This request is already ${request.state.toLowerCase()}.` };
  if (!actor.canApprove) return { ok: false, reason: 'You do not have permission to approve status changes.' };
  return { ok: true };
}

// ---------------------------------------------------------------------------------------------
// Suspension expiry
// ---------------------------------------------------------------------------------------------

export interface SuspensionLike {
  status?: unknown;
  suspension?: { endDate?: string; autoReactivate?: boolean; reviewedAt?: string } | null;
}

/** Suspended students whose end / review date has passed. */
export function suspensionDue(student: SuspensionLike, today: string): boolean {
  if (statusOf(student) !== 'SUSPENDED') return false;
  const end = student.suspension?.endDate;
  return !!end && isIsoDate(end) && end < today;
}

/** True when the system should reactivate the student by itself. */
export function shouldAutoReactivate(student: SuspensionLike, today: string): boolean {
  return suspensionDue(student, today) && student.suspension?.autoReactivate !== false;
}

// ---------------------------------------------------------------------------------------------
// Counting
// ---------------------------------------------------------------------------------------------

export type StatusCounts = Record<AnyStudentStatus, number> & {
  total: number;
  /** ACTIVE + SUSPENDED: students whose enrollment is open. */
  enrolled: number;
  /** Suspended students whose review date has passed and who still need a decision. */
  suspensionReviewDue: number;
};

export function emptyCounts(): StatusCounts {
  return {
    ACTIVE: 0,
    SUSPENDED: 0,
    WITHDRAWN: 0,
    INACTIVE: 0,
    GRADUATED: 0,
    TRANSFERRED: 0,
    ADMITTED: 0,
    ON_LEAVE: 0,
    total: 0,
    enrolled: 0,
    suspensionReviewDue: 0,
  };
}

export function countByStatus(students: Array<SuspensionLike>, today: string): StatusCounts {
  const counts = emptyCounts();
  for (const s of students) {
    const st = statusOf(s);
    counts[st] += 1;
    counts.total += 1;
    if (st === 'ACTIVE' || st === 'SUSPENDED') counts.enrolled += 1;
    if (suspensionDue(s, today)) counts.suspensionReviewDue += 1;
  }
  return counts;
}

// ---------------------------------------------------------------------------------------------
// History records
// ---------------------------------------------------------------------------------------------

export interface StatusHistoryRecord {
  id: string;
  studentId: string;
  studentName: string;
  admissionNumber?: string;
  oldStatus: AnyStudentStatus;
  newStatus: AnyStudentStatus;
  reason: string;
  remarks?: string;
  effectiveDate: string;
  changedBy: string;
  changedById?: string;
  changedByRole?: string;
  approvedBy?: string;
  approvedByRole?: string;
  /** ISO timestamp when the change was made. */
  timestamp: string;
  /** Who made the change: a person, the system (suspension expiry) or a re-admission. */
  source: 'MANUAL' | 'SYSTEM' | 'READMISSION' | 'REQUEST_APPROVAL';
  /** The enrollment that was closed or opened by this change. */
  enrollmentId?: string;
  requestId?: string;
  details?: Record<string, unknown>;
}

/** Short text for lists and audit lines. */
export function describeChange(r: Pick<StatusHistoryRecord, 'oldStatus' | 'newStatus' | 'reason'>): string {
  return `${STATUS_LABELS[r.oldStatus]} → ${STATUS_LABELS[r.newStatus]}${r.reason ? ` (${r.reason})` : ''}`;
}

export type EnrollmentOutcome = 'PROMOTED' | 'WITHDRAWN' | 'GRADUATED' | 'TRANSFERRED' | 'CLASS_CHANGED' | 'READMITTED';

/** Outcome stored on a closed enrollment for the status that closed it. */
export function outcomeForStatus(status: AnyStudentStatus): EnrollmentOutcome | null {
  if (status === 'WITHDRAWN' || status === 'GRADUATED' || status === 'TRANSFERRED') return status;
  return null;
}
