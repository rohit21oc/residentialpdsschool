/** Unit tests for the two-stage examination rules. No server or database. Run: npm run verify:exam-two-stage */
import { examStage, scheduleGaps, scheduleWindow } from '../src/utils/examStage';
import { buildExamBill, checkTwoStageChange, parseAnnouncement, planAnnouncement, stripServerExamFields } from '../server/services/examAnnouncement';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean) => { ok ? passed++ : failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };

const classes = [{ id: 'c1', name: 'Class 1', sections: ['A', 'B'] }];
const paper = (section = 'ALL') => ({ classId: 'c1', className: 'Class 1', section, subjectName: 'Maths', date: '2027-03-02', startTime: '10:00 AM', endTime: '01:00 PM', roomNumber: 'R1' });
const draft: any = { id: 'ex-1', workflow: 'TWO_STAGE', status: 'DRAFT', admitCardStatus: 'DRAFT', classIds: ['c1'], section: 'ALL', examType: 'Unit Test', academicSession: '2026-2027', examFee: 200, schedule: [] };
const live = { ...draft, status: 'PUBLISHED', announcedAt: '2026-12-25T00:00:00Z' };

check('draft stage', examStage(draft, classes) === 'DRAFT');
check('announced without dates', examStage(live, classes) === 'ANNOUNCED');
check('one section only = schedule pending', examStage({ ...live, schedule: [paper('A')] }, classes) === 'SCHEDULE_PENDING');
check('every section covered = scheduled', examStage({ ...live, schedule: [paper('A'), paper('B')] }, classes) === 'SCHEDULED');
check('admit cards published', examStage({ ...live, schedule: [paper()], admitCardStatus: 'PUBLISHED' }, classes) === 'ADMIT_CARDS_PUBLISHED');
check('missing room is a gap', scheduleGaps({ ...live, roomVenue: '', schedule: [{ ...paper(), roomNumber: '' }] }, classes).length === 1);
check('old exams keep their meaning', examStage({ status: 'PUBLISHED', schedule: [paper()] }, classes) === 'SCHEDULED' && examStage({ status: 'DRAFT' }, classes) === 'DRAFT');
check('window follows papers', scheduleWindow([paper(), { ...paper(), date: '2027-03-01' }]).startDate === '2027-03-01' && scheduleWindow([]).endDate === '');

check('announcement needs no dates', !!parseAnnouncement({ name: 'UT', examType: 'Unit Test', academicSession: '2026-2027', classIds: ['c1'], examFee: '200' }).value);
check('blank or negative fee refused', ['', -1, 'abc'].every((examFee) => !!parseAnnouncement({ name: 'UT', examType: 'Unit Test', academicSession: 's', classIds: ['c1'], examFee }).error));
check('clients cannot set server fields', Object.keys(stripServerExamFields({ workflow: 'X', announcedAt: 'y', examFee: 1, name: 'n' })).join() === 'name');

check('draft cannot be published by the old routes', !!checkTwoStageChange(draft, { status: 'PUBLISHED' }, classes));
check('fee locked after announcing', !!checkTwoStageChange(live, { examFee: 300 }, classes));
check('classes locked after announcing', !!checkTwoStageChange(live, { classIds: ['c2'] }, classes));
check('cannot return to draft', !!checkTwoStageChange(live, { status: 'DRAFT' }, classes));
check('admit cards blocked while incomplete', !!checkTwoStageChange(live, { admitCardStatus: 'PUBLISHED' }, classes));
check('admit cards allowed when complete', checkTwoStageChange(live, { schedule: [paper()], admitCardStatus: 'PUBLISHED' }, classes) === null);
check('old exams are not restricted', checkTwoStageChange({ status: 'DRAFT' }, { admitCardStatus: 'PUBLISHED' }, classes) === null);

const stu = (id: string, extra: any = {}) => ({ id, name: id, admissionNumber: `A-${id}`, classId: 'c1', className: 'Class 1', section: 'A', ...extra });
const plan = planAnnouncement(live, {
  students: [stu('new'), stu('billed'), stu('exempt'), stu('left', { gone: true }), stu('other', { classId: 'c9', className: 'Class 9' })],
  classes, ledgers: [{ examId: 'ex-1', studentId: 'billed', total: 200 }], isAnnual: false,
  canBill: (s) => !s.gone, isExempt: (s) => s.id === 'exempt', sessionExamBill: () => ({ total: 999 }),
});
check('preview splits eligible / exempt / existing', plan.eligible.map((r) => r.studentId).join() === 'new' && plan.exempt.length === 1 && plan.existing.length === 1 && plan.totalAmount === 200);
const bill = buildExamBill(live, plan.eligible[0], { dueDate: '2027-01-01', isAnnual: false, now: 'n' });
check('bill id is stable per exam and student', bill.id === 'fl-exam-ex-1-new' && bill.examId === 'ex-1' && !bill.examFeeSession);
check('annual announcement marks the yearly fee', buildExamBill(live, plan.eligible[0], { dueDate: 'd', isAnnual: true, now: 'n' }).examFeeSession === '2026-2027');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
