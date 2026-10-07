# RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR - Exam Management System

## Architectural Overview
The Examination Management module provides end-to-end examination lifecycle management backed by MongoDB as the single source of truth, real-time synchronization, and strict Role-Based Access Control (RBAC).

### Key Components & Capabilities
1. **Target Class Multi-Select**
   - Options include all individual ACTIVE classes plus an **All Active Classes** one-click toggle.
   - Strictly filters `status === 'ACTIVE'`; inactive classes are never displayed or scheduled.
   - Allows assigning one or multiple target classes to any examination.

2. **Class-Wise & Subject-Wise Timetable Builder**
   - Each selected class maintains its own independent subject timetable (`ExamScheduleItem`).
   - For any selected class, only active subjects belonging to that class are loaded. Subjects mapped to another class are strictly excluded.
   - For every paper scheduled, the user can configure:
     - Exam Date (`date`)
     - Start Time (`startTime`, e.g. "10:00 AM")
     - End Time (`endTime`, e.g. "01:00 PM")
     - Maximum Marks (`maxMarks`)
     - Pass Marks (`passMarks`)
     - Room / Venue (`roomNumber`)
   - Convenient "Auto-Populate Active Subjects" per class or "Auto-Populate All Classes" with staggered dates.

3. **Exam Types & MongoDB Persistence**
   - Built-in types: `Quarterly Examination`, `Half-Yearly Examination`, `Annual Examination` (plus unit tests and assessments).
   - "Add New Exam Type" workflow:
     - Allows creating custom exam types directly in the modal.
     - Persists to MongoDB via `POST /api/settings/exam-types` (`SchoolSettings.customExamTypes`).
     - Immediately selectable and permanently available for future examinations.

4. **Edit & Delete Lifecycle (Frontend → API → server.ts → MongoDB → UI)**
   - **Edit Exam**:
     - Pre-populates all existing data including multiple class targets, class-wise timetable schedules, room venues, instructions, and visibility statuses.
     - Commits via `PUT /api/exams/:id`, persisting to MongoDB `ExamModel`, synchronizing notices, and broadcasting real-time updates.
   - **Delete Exam**:
     - Accessible only to authorized admin roles.
     - Features an in-app confirmation modal warning of cascade deletion of scheduled papers and recorded marks.
     - Executes `DELETE /api/exams/:id`, safely removing the exam from `ExamModel`, marks from `ExamMarkModel`, and related notices from `NoticeModel` in MongoDB.
     - Instantly refreshes UI state and cache.

5. **Role-Based Access Control (RBAC)**
   - Authorized Admin Roles: `SUPER_ADMIN`, `SCHOOL_ADMIN`, `PRINCIPAL`, `ACADEMIC_COORDINATOR`, `VICE_PRINCIPAL`.
   - UI controls for Create, Edit, Delete, Publish, Revoke Admit Cards, and Publish Results are strictly hidden from non-admin roles (e.g. Teachers, Students, Parents).
   - Backend endpoints in `server.ts` enforce `requireRole(['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'ACADEMIC_COORDINATOR', 'VICE_PRINCIPAL'])` with 401/403 guards.

6. **Preserved Integrations**
   - Admit Cards (`PrintableAdmitCardModal`): filters student's specific class schedule and timetable.
   - Marks Entry & Evaluation (`calculateEvaluation` using official CBSE grading scale).
   - Report Cards (`PrintableReportCardModal`): verified report cards generated from recorded marks.
   - Student & Parent Portals: controlled visibility (drafts hidden until published).
   - Public Website Notices: `syncExamNotice` synchronizes official exam schedule and result circulars.

---

## Management Team Carousel System (`src/components/public/PublicManagementTeamSection.tsx`)
- **Architecture:** Responsive carousel/slider displaying 3 member cards on desktop, 2 on tablet, 1 on mobile in a single overflow-hidden row.
- **Auto-Advance:** Automatically advances every 3 seconds; pauses on hover, touch swipe, mouse drag, and pagination click; resumes after 4 seconds of inactivity.
- **Dynamic Pagination:** Generates exactly N clickable dots for N active members; each dot navigates to that member's leading position.
- **Gestures & Controls:** Touch swipe, mouse drag with delta threshold (50px), previous/next arrow buttons, and keyboard arrow navigation.
- **Single Source of Truth:** Backed dynamically by MongoDB (`leadership` collection) via `/api/public/leadership` with real-time SSE sync.
- **Preserved Invariants:** No hardcoded arrays, no duplicate vertical rows, cards retain exact 4:5 portrait photo ratio, badges, qualifications, quotes, short bios, and "More Info" profile routes (`/management/:id`, `/leadership/:id`).
