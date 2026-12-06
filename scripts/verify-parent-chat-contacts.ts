/**
 * Parent chat contacts and access, against the real engagement + hostel warden routes with in-memory data
 * (no database, no running server):
 *   - a day scholar's parent sees the transport manager; a hosteler's parent sees the warden of that hostel
 *   - parents see the teachers who teach their child (class teacher first, subject named)
 *   - the transport manager chats with parents of day scholars only; the warden with parents of own hostel only
 *
 * Usage: npx tsx scripts/verify-parent-chat-contacts.ts
 */
import express from 'express';
import type { AddressInfo } from 'node:net';
import { registerEngagementRoutes } from '../server/routes/engagementRoutes.ts';
import { registerHostelWardenRoutes } from '../server/routes/hostelWardenRoutes.ts';
import {
  PARENT_CHAT_STAFF_ROLES,
  isDayScholar,
  portalRoleOf,
  teacherChatTitle,
} from '../server/services/engagementRules.ts';
import { hostelIdsOfWarden } from '../server/services/hostelWardenRules.ts';

let failures = 0;
const check = (name: string, ok: boolean, detail: unknown = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  → ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`}`);
};

// ---------- pure rules ----------
check('Transport manager may use parent chat', PARENT_CHAT_STAFF_ROLES.includes('TRANSPORT_MANAGER'));
check('Hostel warden may still use parent chat', PARENT_CHAT_STAFF_ROLES.includes('HOSTEL_WARDEN'));
check('Accounts / HR staff roles are unchanged (HR_STAFF still has no parent chat)', !PARENT_CHAT_STAFF_ROLES.includes('HR_STAFF'));
check('Active student without a bed is a day scholar', isDayScholar({ status: 'ACTIVE' }, false) && isDayScholar({}, false));
check('Hosteler is not a day scholar', !isDayScholar({ status: 'ACTIVE' }, true));
check('Inactive student is not offered as a day scholar', !isDayScholar({ status: 'INACTIVE' }, false));
check('Class teacher title', teacherChatTitle(true, ['Maths'], 'PGT') === 'Class teacher');
check('Subject teacher title names the subject', teacherChatTitle(false, ['Maths'], 'PGT') === 'Maths teacher');
check('Several subjects are joined, duplicates dropped', teacherChatTitle(false, ['Maths', 'Maths', 'Physics'], '') === 'Maths, Physics teacher');
check('No subject → designation, else Teacher', teacherChatTitle(false, [], 'PRT') === 'PRT' && teacherChatTitle(false, [], '') === 'Teacher');
check('Portal role follows the login order (systemRole first)', portalRoleOf({ role: 'X', portalRole: 'Y', systemRole: 'hostel_warden' }) === 'HOSTEL_WARDEN' && portalRoleOf({ role: 'teacher' }) === 'TEACHER');
const norm = (p?: string) => String(p || '').replace(/\D/g, '').slice(-10);
const hostels = [
  { id: 'h1', name: 'Boys Hostel', wardenPhone: '9811111111', wardenName: 'Someone Else' },
  { id: 'h2', name: 'Girls Hostel', wardenPhone: '', wardenName: 'Sunita Devi' },
  { id: 'h3', name: 'Junior Hostel' },
];
check('Warden by staff-record assignment id', [...hostelIdsOfWarden({ hostelAssignment: { hostelId: 'h3' } }, undefined, hostels, norm)].join() === 'h3');
check('Warden by assignment name', [...hostelIdsOfWarden({ hostelAssignment: { hostelName: 'girls hostel' } }, undefined, hostels, norm)].join() === 'h2');
check('Warden by phone on the hostel record', [...hostelIdsOfWarden({ phone: '+91 98111 11111' }, undefined, hostels, norm)].join() === 'h1');
check('Warden by name on the hostel record', [...hostelIdsOfWarden({ name: 'sunita devi' }, undefined, hostels, norm)].join() === 'h2');
check('Unknown warden gets no hostel', hostelIdsOfWarden({ name: 'Nobody', phone: '9000000000' }, undefined, hostels, norm).size === 0);

// ---------- routes ----------
const staff: any[] = [
  { id: 'st-ct', name: 'Asha Class', role: 'TEACHER', systemRole: 'TEACHER', designation: 'PRT' },
  { id: 'st-math', name: 'Mohan Maths', role: 'TEACHER', systemRole: 'TEACHER', designation: 'TGT' },
  { id: 'st-w1', name: 'Warden One', role: 'HOSTEL_WARDEN', systemRole: 'HOSTEL_WARDEN', designation: 'Warden', hostelAssignment: { hostelId: 'h1', hostelName: 'Boys Hostel' }, phone: '9822222221' },
  { id: 'st-w2', name: 'Warden Two', role: 'HOSTEL_WARDEN', systemRole: 'HOSTEL_WARDEN', designation: 'Warden', hostelAssignment: { hostelId: 'h2', hostelName: 'Girls Hostel' } },
  { id: 'st-w1x', name: 'Resigned Warden', role: 'HOSTEL_WARDEN', systemRole: 'HOSTEL_WARDEN', status: 'RESIGNED', hostelAssignment: { hostelId: 'h1' } },
  { id: 'st-tm', name: 'Transport Boss', role: 'TRANSPORT_MANAGER', systemRole: 'TRANSPORT_MANAGER', designation: 'Transport Manager', phone: '9833333331' },
  { id: 'st-tmx', name: 'Old Transport', role: 'TRANSPORT_MANAGER', systemRole: 'TRANSPORT_MANAGER', accountStatus: 'INACTIVE' },
  { id: 'st-pr', name: 'Prof Principal', role: 'PRINCIPAL', systemRole: 'PRINCIPAL', designation: 'Principal' },
  { id: 'st-acc', name: 'Account Bhai', role: 'ACCOUNTANT', systemRole: 'ACCOUNTANT' },
];
const stu = (id: string, name: string, phone: string, extra: any = {}) => ({
  id, name, admissionNumber: `A-${id}`, classId: 'c5', className: 'Class 5', section: 'A', status: 'ACTIVE',
  parentName: `${name} Parent`, parentPhone: phone, fatherName: `${name} Father`, ...extra,
});
const students: any[] = [
  stu('s-day', 'Day Scholar', '9000000001'),
  stu('s-host', 'Hosteler One', '9000000002', { hostelRequired: true, hostelId: 'h1' }),
  stu('s-host2', 'Hosteler Girl', '9000000003', { hostelRequired: true, hostelId: 'h2' }),
  stu('s-vac', 'Vacated Hosteler', '9000000004', { hostelRequired: true, hostelId: 'h1', hostelStatus: 'VACATED' }),
  stu('s-off', 'Left Student', '9000000005', { status: 'INACTIVE' }),
];
const allocations = [{ id: 'al1', studentId: 's-host', hostelId: 'h1', status: 'ACTIVE' }, { id: 'al2', studentId: 's-host2', hostelId: 'h2', status: 'ACTIVE' }];

const ADMIN_TIER = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'HR_STAFF', 'ACADEMIC_COORDINATOR', 'ACCOUNTANT'];
const app = express();
app.use(express.json());
// "Signed in" is a header: who:<id>:<role>. Parents are identified by their phone number.
const authCtx = (req: any) => {
  const [, id, role] = String(req.headers['x-who'] || '').split(':');
  if (!id) return { user: null, session: null };
  const phone = role === 'PARENT' ? id : undefined;
  return { user: { id, name: id, phone, username: phone }, session: { role } };
};
const findStaffForUser = (u: any) => staff.find((s) => s.id === u?.id);
const normalizePhone = norm;
let wardenScope: ((a: any) => Set<string>) | null = null;
let isResident: ((s: any) => boolean) | null = null;
let wardensOf: ((s: any, l: any[]) => any[]) | null = null;
registerEngagementRoutes(app, {
  getAuthContext: authCtx as any,
  isStaffAdminTier: (r) => ADMIN_TIER.includes(String(r || '').toUpperCase()),
  findStaffForUser,
  isClassAndSectionAssignedToTeacher: (t: any) => ['st-ct', 'st-math'].includes(t?.id),
  normalizePhone,
  getStudents: () => students,
  getFeeLedgers: () => [],
  getHolidays: () => [],
  getAttendance: () => [],
  setAttendance: () => undefined,
  saveAttendance: async () => undefined,
  getEvents: () => [],
  saveEvents: async () => undefined,
  getSchoolName: () => 'PDS',
  getAcademicSession: () => '2026-2027',
  logAudit: () => undefined,
  sms: { isConfigured: () => false, isValidIndianMobile: () => true, sendBatchSms: async () => ({ sent: 0, failed: 0 }) },
  getParentContact: (s: any) => ({ phone: s.parentPhone, name: s.parentName }),
  getStaff: () => staff,
  teachersForStudent: () => [
    { staff: staff[1], isClassTeacher: false, subjects: ['Maths'] },
    { staff: staff[0], isClassTeacher: true, subjects: [] },
  ],
  hostelStudentIdsFor: (a) => (wardenScope ? wardenScope(a) : new Set<string>()),
  isHostelResident: (s) => (isResident ? isResident(s) : false),
  wardensForStudent: (s, l) => (wardensOf ? wardensOf(s, l) : []),
});
const hw = registerHostelWardenRoutes(app, {
  getAuthContext: authCtx as any,
  isStaffAdminTier: (r) => ADMIN_TIER.includes(String(r || '').toUpperCase()),
  findStaffForUser,
  normalizePhone,
  getStudents: () => students,
  getHostels: () => hostels,
  getHostelAllocations: () => allocations,
  getParentContact: (s: any) => ({ phone: s.parentPhone, name: s.parentName }),
  logAudit: () => undefined,
  allStudentLeaves: async () => [],
  leaveApprovalRoles: ['PRINCIPAL'],
});
wardenScope = hw.hostelStudentIdsFor;
isResident = hw.isHostelResident;
wardensOf = hw.wardensForStudent;

const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
const call = async (who: string, method: string, path: string, body?: any) => {
  const r = await fetch(base + path, { method, headers: { 'content-type': 'application/json', 'x-who': who }, body: body ? JSON.stringify(body) : undefined });
  let j: any = null;
  try { j = await r.json(); } catch { /* empty */ }
  return { s: r.status, j };
};
const PDAY = 'who:9000000001:PARENT';
const PHOST = 'who:9000000002:PARENT';
const PGIRL = 'who:9000000003:PARENT';
const PVAC = 'who:9000000004:PARENT';
const TM = 'who:st-tm:TRANSPORT_MANAGER';
const W1 = 'who:st-w1:HOSTEL_WARDEN';
const W2 = 'who:st-w2:HOSTEL_WARDEN';
const TEACHER = 'who:st-math:TEACHER';
const ACC = 'who:st-acc:ACCOUNTANT';

try {
  // ----- day scholar's parent -----
  let r = await call(PDAY, 'GET', '/api/parent-chat/contacts?studentId=s-day');
  const day = r.j?.data || [];
  const byGroup = (g: string) => day.filter((c: any) => c.group === g);
  check('Day scholar parent: contacts load', r.s === 200 && day.length > 0, r);
  check('Day scholar parent sees the transport manager', byGroup('TRANSPORT').length === 1 && byGroup('TRANSPORT')[0].staffId === 'st-tm' && byGroup('TRANSPORT')[0].title === 'Transport Manager', day);
  check('Inactive transport manager is not shown', !day.some((c: any) => c.staffId === 'st-tmx'));
  check('Day scholar parent sees no hostel warden', byGroup('HOSTEL').length === 0 && !day.some((c: any) => /warden/i.test(c.title)));
  check('Teachers listed: class teacher first, then subject teacher by subject', byGroup('TEACHER').map((c: any) => `${c.name}|${c.title}`).join() === 'Asha Class|Class teacher,Mohan Maths|Maths teacher', byGroup('TEACHER'));
  check('Principal still listed', day.some((c: any) => c.staffId === 'st-pr' && c.group === 'LEADERSHIP'));
  check('Accountant is not a chat contact', !day.some((c: any) => c.staffId === 'st-acc'));
  check('Transport manager phone is passed for calling', byGroup('TRANSPORT')[0]?.phone === '9833333331');

  // ----- hosteler's parent -----
  r = await call(PHOST, 'GET', '/api/parent-chat/contacts?studentId=s-host');
  const host = r.j?.data || [];
  check('Hosteler parent sees the warden of the child\'s hostel', host.filter((c: any) => c.group === 'HOSTEL').map((c: any) => c.staffId).join() === 'st-w1' && host.find((c: any) => c.staffId === 'st-w1')?.title === 'Hostel Warden', host);
  check('Hosteler parent does not see the resigned warden', !host.some((c: any) => c.staffId === 'st-w1x'));
  check('Hosteler parent does not see the transport manager', !host.some((c: any) => c.group === 'TRANSPORT'));
  check('Hosteler parent does not see another hostel\'s warden', !host.some((c: any) => c.staffId === 'st-w2'));
  r = await call(PGIRL, 'GET', '/api/parent-chat/contacts?studentId=s-host2');
  check('Girls hostel parent sees Warden Two only', (r.j?.data || []).filter((c: any) => c.group === 'HOSTEL').map((c: any) => c.staffId).join() === 'st-w2', r.j?.data);
  r = await call(PVAC, 'GET', '/api/parent-chat/contacts?studentId=s-vac');
  check('A student who vacated the hostel counts as a day scholar', (r.j?.data || []).some((c: any) => c.group === 'TRANSPORT') && !(r.j?.data || []).some((c: any) => c.group === 'HOSTEL'), r.j?.data);

  // ----- thread access (parent side) -----
  r = await call(PDAY, 'POST', '/api/parent-chat/threads/s-day::st-tm/messages', { text: 'Bus kab aayegi?' });
  check('Day scholar parent can message the transport manager', r.s === 201, r);
  r = await call(PDAY, 'POST', '/api/parent-chat/threads/s-day::st-w1/messages', { text: 'hello' });
  check('Day scholar parent cannot message a hostel warden', r.s === 403, r);
  r = await call(PHOST, 'POST', '/api/parent-chat/threads/s-host::st-tm/messages', { text: 'hello' });
  check('Hosteler parent cannot message the transport manager', r.s === 403, r);
  r = await call(PHOST, 'POST', '/api/parent-chat/threads/s-host::st-w1/messages', { text: 'Beta se baat karni hai' });
  check('Hosteler parent can message the warden', r.s === 201, r);
  r = await call(PHOST, 'POST', '/api/parent-chat/threads/s-host::st-w2/messages', { text: 'hello' });
  check('Hosteler parent cannot message another hostel\'s warden', r.s === 403, r);

  // ----- transport manager -----
  r = await call(TM, 'GET', '/api/parent-chat/threads');
  check('Transport manager sees the parent\'s message', r.s === 200 && (r.j?.data || []).length === 1 && r.j.data[0].threadId === 's-day::st-tm' && r.j.data[0].unread === 1, r);
  r = await call(TM, 'GET', '/api/parent-chat/threads/s-day::st-tm/messages');
  check('Transport manager opens the thread and gets the parent card', r.s === 200 && r.j?.parent?.name === 'Day Scholar Parent' && r.j.data.length === 1, r);
  r = await call(TM, 'POST', '/api/parent-chat/threads/s-day::st-tm/messages', { text: 'Bus 7:30 par aayegi' });
  check('Transport manager can reply', r.s === 201, r);
  r = await call(PDAY, 'GET', '/api/parent-chat/threads/s-day::st-tm/messages');
  check('Parent sees the reply', r.s === 200 && r.j.data.length === 2 && r.j.data[1].senderSide === 'SCHOOL', r);
  r = await call(TM, 'GET', '/api/parent-chat/students');
  const ids = (r.j?.data || []).map((x: any) => x.id).sort().join();
  check('Transport manager\'s picker lists active day scholars only', r.s === 200 && ids === 's-day,s-vac', r.j);
  check('Picker does not leak phone numbers', !JSON.stringify(r.j).includes('9000000001'));
  r = await call(TM, 'GET', '/api/parent-chat/start?studentId=s-day');
  check('Transport manager can start a chat with a day scholar\'s parent', r.s === 200 && r.j?.threadId === 's-day::st-tm', r);
  r = await call(TM, 'GET', '/api/parent-chat/start?studentId=s-host');
  check('Transport manager cannot start a chat with a hosteler\'s parent', r.s === 403, r);
  r = await call(TM, 'GET', '/api/parent-chat/threads/s-host::st-w1/messages');
  check('Transport manager cannot read the warden\'s thread', r.s === 403, r);
  r = await call(TM, 'GET', '/api/parent-chat/threads/s-day::st-pr/messages');
  check('Transport manager cannot read the principal\'s thread', r.s === 403, r);

  // ----- warden -----
  r = await call(W1, 'GET', '/api/parent-chat/threads');
  check('Warden One sees the hosteler parent\'s message', r.s === 200 && (r.j?.data || []).map((t: any) => t.threadId).join() === 's-host::st-w1', r);
  r = await call(W2, 'GET', '/api/parent-chat/threads');
  check('Warden Two does not see Warden One\'s thread', r.s === 200 && (r.j?.data || []).length === 0, r);
  r = await call(W1, 'POST', '/api/parent-chat/threads/s-host::st-w1/messages', { text: 'Theek hai, kal baat karaunga' });
  check('Warden can reply', r.s === 201, r);
  r = await call(W1, 'GET', '/api/parent-chat/start?studentId=s-day');
  check('Warden cannot start a chat with a day scholar\'s parent', r.s === 403, r);
  r = await call(W1, 'GET', '/api/parent-chat/start?studentId=s-host2');
  check('Warden cannot start a chat with another hostel\'s parent', r.s === 403, r);
  r = await call(W1, 'GET', '/api/parent-chat/students');
  check('Warden picker lists only the own hostel\'s student', (r.j?.data || []).map((x: any) => x.id).join() === 's-host', r.j);

  // ----- other roles unchanged -----
  r = await call(TEACHER, 'GET', '/api/parent-chat/students');
  check('Teacher picker still works (own students)', r.s === 200 && (r.j?.data || []).length >= 1, r);
  r = await call(ACC, 'GET', '/api/parent-chat/start?studentId=s-host');
  check('Admin tier can still start any chat', r.s === 200, r);
  r = await call('who:hr:HR_STAFF', 'GET', '/api/parent-chat/students');
  check('HR staff still has no parent chat', r.s === 403, r);
  r = await call(PDAY, 'GET', '/api/parent-chat/students');
  check('A parent cannot use the staff picker', r.s === 403, r);
  r = await call('', 'GET', '/api/parent-chat/students');
  check('Signed-out request is refused', r.s === 401, r);
} finally {
  server.close();
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll parent chat contact checks passed.');
process.exit(failures ? 1 : 0);
