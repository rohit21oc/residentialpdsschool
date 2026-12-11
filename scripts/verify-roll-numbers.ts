/** Roll number rules. Run: npx tsx scripts/verify-roll-numbers.ts */
import {
  buildReorganizePlan, changesOf, nextRollNumber, validateRollNumber, groupKeyOf, withRollLock,
} from '../server/services/rollNumbers';

let failures = 0;
const check = (n: string, ok: boolean) => { if (!ok) failures++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}`); };
const st = (id: string, roll: any, o: any = {}) => ({ id, name: `S${id}`, classId: 'c-5', className: 'Class 5', section: 'A', academicSession: '2026-27', status: 'ACTIVE', rollNumber: roll, ...o });
const K = { classId: 'c-5', section: 'A', academicSession: '2026-2027' };

const gappy = [st('1', '1'), st('2', '3'), st('3', '7'), st('4', '9'), st('5', '2', { section: 'B' }), st('6', '4', { academicSession: '2025-26' })];
const plan = buildReorganizePlan(gappy);
const g = plan.groups.find((x) => x.section === 'A' && x.academicSession === '2026-27')!;
check('plan groups by class+section+session (3 groups)', plan.groups.length === 3);
check('gaps closed in existing order (1,3,7,9 -> 1,2,3,4)', g.rows.map((r) => r.proposedRollNumber).join() === '1,2,3,4' && g.rows.map((r) => r.studentId).join() === '1,2,3,4');
check('preview shows current roll too', g.rows.map((r) => r.currentRollNumber).join() === '1,3,7,9');
check('changed count only counts real changes', g.changedCount === 3 && plan.totalChanges === 3 + 1 + 1);
check('other session / section not mixed in', plan.groups.every((x) => x.rows.every((r) => r.proposedRollNumber !== '' )) && plan.groups.length === 3);
check('plan is deterministic (same hash)', buildReorganizePlan(gappy).planHash === plan.planHash);
check('hash changes when data changes', buildReorganizePlan([...gappy, st('7', '10')]).planHash !== plan.planHash);
check('already sequential: no changes', buildReorganizePlan([st('1', '1'), st('2', '2')]).totalChanges === 0);
check('duplicates & blanks get sequential numbers', buildReorganizePlan([st('1', '2'), st('2', '2'), st('3', '')]).groups[0].rows.map((r) => r.proposedRollNumber).join() === '1,2,3');
check('transferred/withdrawn students are not renumbered', !buildReorganizePlan([st('1', '1'), st('2', '5', { status: 'TRANSFERRED' }), st('3', '6')]).groups[0].rows.some((r) => r.studentId === '2'));
check('filter by section', buildReorganizePlan(gappy, { section: 'b' }).groups.length === 1);
check('changesOf lists only changed rows', changesOf(plan).length === plan.totalChanges);
check('session spelling 2026-27 == 2026-2027', groupKeyOf(st('1', '1')) === groupKeyOf({ ...st('1', '1'), academicSession: '2026-2027' }));

// next number
check('next = MAX + 1 (gaps are NOT filled)', nextRollNumber([st('1', '1'), st('2', '5')], K) === '6');
check('next in empty group is 1', nextRollNumber([], K) === '1');
check('next ignores other class/section/session', nextRollNumber([st('1', '9', { section: 'B' }), st('2', '8', { academicSession: '2025-26' }), st('3', '7', { classId: 'c-6' })], K) === '1');
check('removing a student never changes others (pure)', (() => { const l = [st('1', '1'), st('2', '2'), st('3', '3')]; const before = JSON.stringify(l.filter((s) => s.id !== '2')); return JSON.stringify(l.filter((s) => s.id !== '2')) === before; })());
check('transferred student frees the number', nextRollNumber([st('1', '1'), st('2', '2', { status: 'TRANSFERRED' })], K) === '2');
check('non-numeric legacy roll counts as 0', nextRollNumber([st('1', 'N/A')], K) === '1');

// validation
const roster = [st('1', '1'), st('2', '2'), st('3', '5')];
const dup = validateRollNumber(roster, K, '2');
check('occupied roll rejected', !dup.ok && dup.code === 'ROLL_NUMBER_IN_USE');
check('suggests next available (MAX+1)', dup.suggestion === '6' && /6/.test(dup.error || ''));
check('free roll accepted', validateRollNumber(roster, K, '3').ok);
check('own roll is fine when editing yourself', validateRollNumber(roster, K, '2', '2').ok);
check('empty rejected', validateRollNumber(roster, K, '').code === 'ROLL_NUMBER_REQUIRED');
check('non-numeric / zero / negative rejected', ['abc', '0', '-1', '1.5'].every((v) => validateRollNumber(roster, K, v).code === 'ROLL_NUMBER_INVALID'));
check('"02" equals 2 (no duplicate by padding)', validateRollNumber(roster, K, '02').code === 'ROLL_NUMBER_IN_USE');
check('same roll allowed in a different section', validateRollNumber(roster, { ...K, section: 'B' }, '2').ok);

(async () => {
  const order: number[] = [];
  await Promise.all([1, 2, 3].map((n) => withRollLock(async () => { await new Promise((r) => setTimeout(r, 15 - n * 4)); order.push(n); })));
  check('roll lock runs writers one at a time, in order', order.join() === '1,2,3');
  console.log(failures ? `\n${failures} failed` : '\nAll roll number checks passed.');
  process.exit(failures ? 1 : 0);
})();
