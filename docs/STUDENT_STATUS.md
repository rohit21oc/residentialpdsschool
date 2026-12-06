# Student Status Management

How a student's status works in the Students module: the six statuses, who can change them, what each status switches off, and where the history is kept.

Code: `src/utils/studentStatus.ts` (rules, shared by server and web app), `src/utils/studentStatusAccess.ts` (permissions), `server/routes/studentStatusRoutes.ts` (API and service), models `StudentStatusHistory`, `StudentEnrollment`, `StudentStatusRequest`, web components in `src/components/students/`.

## The six statuses

| Status | Meaning | Enrollment | Attendance | Fee generation | Hostel bed / van seat | Lists, class strength |
|---|---|---|---|---|---|---|
| ACTIVE | Enrolled, normal operations | Open | Yes | Yes | Kept | Yes |
| SUSPENDED | Enrolled, participation restricted for a period | Open | No | **Yes** | Hostel bed kept | Counted under Suspended, not in class strength |
| WITHDRAWN | Left the school | **Closed** | No | No | Released | No |
| INACTIVE | Administratively deactivated / kept for history | Left open (reversible) | No | No | Released | No |
| GRADUATED | Completed the highest class | **Closed** | No | No | Released | No |
| TRANSFERRED | Moved to another school (TC details kept) | **Closed** | No | No | Released | No |

`ADMITTED` (advance admission for an upcoming session) and `ON_LEAVE` already existed and keep working as before; the Change Status form does not offer them.

A record with no status is treated as ACTIVE.

## Allowed changes

- ACTIVE → Suspended, Withdrawn, Inactive, Graduated, Transferred
- SUSPENDED → Active, Withdrawn, Inactive, Transferred
- INACTIVE → Active, Withdrawn, Transferred
- WITHDRAWN, GRADUATED, TRANSFERRED → no direct change. The student comes back through **Re-admit**, which opens a new enrollment.
- GRADUATED is accepted only for a student of the highest active class (largest `numericOrder`).

## Confirmation form (all changes)

Required: new status, **reason**, **effective date** (a date that is not in the future). Optional: remarks.
Extra fields:
- Suspended: end / review date, approving authority, and "reactivate automatically after the end date" (default on).
- Transferred: destination school (required), TC number, TC issue date.
- Re-admit: class, section, session, re-admission date, reason, remarks.

The server validates every field again. Status can no longer be edited through the normal student edit form or `PUT /api/students/:id` (answer: HTTP 400, code `USE_STATUS_ACTION`).

## Approval and RBAC

New permissions (Students module, marked sensitive):
- `students.status.change`: make a status change or file a request.
- `students.status.approve`: make a change take effect at once, and approve or reject requests.

Defaults: Super Admin, School Admin and Principal hold both. Vice Principal holds `students.status.change` only. Accountant and Academic Coordinator can read histories but not change. Teacher, Student and Parent can neither read histories nor change status.

Roles saved before these permissions existed (customised role templates) keep working: Principal and above can approve and Vice Principal can request, unless the permission was denied on purpose for that user.

Rules:
- A user who can approve applies the change at once and is recorded as both changer and approver.
- Anyone else files a **request** (HTTP 202). The student stays as is until an approver approves it. One pending request per student.
- An approval checks the student again: if the status changed in the meantime the request is refused (HTTP 409) and should be rejected and raised again. Rejecting needs a reason. The person who raised a request can cancel it.

## Status history and audit

- `student_status_history`: one append-only row per change: old status, new status, reason, remarks, effective date, changed by (name, id, role), approved by, timestamp, source (MANUAL, REQUEST_APPROVAL, READMISSION, SYSTEM), the enrollment it closed or opened, suspension / transfer details. Rows are never edited or deleted.
- The audit log gets `STUDENT_STATUS_CHANGE`, `STUDENT_READMISSION`, `STUDENT_STATUS_REQUEST`, `STUDENT_STATUS_APPROVED`, `STUDENT_STATUS_REJECTED`, `STUDENT_STATUS_CANCELLED`.
- The student's activity timeline gets an entry for each change.

## Enrollment history (separate from the profile)

`student_enrollments` holds one row per stay in a class for a session: session, class, section, roll number, start and end date, state (OPEN / CLOSED), outcome (PROMOTED, CLASS_CHANGED, WITHDRAWN, GRADUATED, TRANSFERRED, READMITTED), transfer details, and a sequence number (1, then 2 after the first re-admission).

- Opened at admission; closed and re-opened by promotion, a class or section change, or a move to another session (`syncEnrollment`).
- Closed by Withdrawn, Graduated and Transferred. The student profile keeps only the current class.
- Students that existed before this feature get their rows filled automatically (shortly after server start, and when their history is opened): one row for the current session plus one closed row for each earlier session in their academic history.

## Re-admission

`POST /api/students/:id/readmit`. Allowed from Withdrawn, Graduated, Transferred and Inactive. It closes any open enrollment, opens a new one (sequence + 1), sets the student Active in the chosen class / section / session with the next free roll number, and restarts fees from the re-admission date (`enrollmentDate` and `feeStartDate`). Earlier enrollments, history, attendance, fees, payments, marks and documents are not touched. Hostel and transport must be allocated again.

## Suspension expiry

When the end date has passed:
- with "reactivate automatically" on, the system makes the student Active (history source SYSTEM, approver = the original approving authority);
- otherwise the student stays suspended and is counted as "past the review date" for the office to decide.

It runs when status counts are read, every 10 minutes, and on `POST /api/student-status/process-expiry` (approvers).

## Data is never deleted

A status change updates only the student's current status fields and adds history and enrollment rows. Attendance, fee ledgers, payments, marks and documents are keyed by student id and are not modified. A Withdrawn or Transferred student's unpaid bills stay on the account; the change response reports the number and amount of unpaid bills and the bills dated after the effective date so the office can review them. A student with records still cannot be deleted (HTTP 409, as before).

## Where status shows

- Students list: coloured badge, status filter (all six plus Admitted), a count per status (click to filter), pending-approval button.
- Student profile: Change Status / Re-admit, and a **Status & Enrollment** tab (current details, enrollments by session, status changes).
- Dashboard: a "Students by status" strip; `GET /api/dashboard` returns `studentOverview.statusCounts`.
- `GET /api/students/stats` returns `statusCounts` as well.

## API

| Method and path | Who | Purpose |
|---|---|---|
| `POST /api/students/:id/status-change` | change | Change status (applied, or HTTP 202 with a pending request) |
| `PATCH /api/students/:id/status` | change | Same, for older clients; reason is required, date defaults to today |
| `POST /api/students/:id/readmit` | change | Re-admit |
| `GET /api/students/:id/status-history` | view | History, enrollments, pending request |
| `GET /api/students/:id/enrollments` | view | Enrollments |
| `GET /api/students/status-summary` | view | Counts per status (`academicSession`, `classId` optional) |
| `GET /api/student-status/history` | view | School-wide log (`status`, `from`, `to`, `studentId`, `limit`) |
| `GET /api/student-status/requests` | view | Requests (approvers see all, others their own) |
| `POST /api/student-status/requests/:id/approve` / `reject` | approve | Decide |
| `POST /api/student-status/requests/:id/cancel` | change | Cancel |
| `POST /api/student-status/process-expiry` | approve | Run suspension expiry now |

"view" = any office role with `students.view` (not Teacher, Student, Parent).

## Behaviour notes

- Student portal login is still blocked for INACTIVE and SUSPENDED students only (unchanged). Withdrawn, Transferred and Graduated accounts can still sign in, for example to see records and pay dues.
- The strength report's "Withdrawn" column still counts Inactive, Withdrawn and Transferred students. Active-only counts (class strength, attendance, fee dues) automatically exclude every other status.
- Existing deployments need no data migration: new collections are created on first write and old records read as before.

## Tests

`npm run verify:student-status` (no database needed): the rules, RBAC, validation, approval, history, enrollments, re-admission, suspension expiry and "nothing is deleted".
