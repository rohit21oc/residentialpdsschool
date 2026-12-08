/** npx tsx mobile/test/verify-student-list-sessions.ts */
import assert from 'node:assert/strict';
import { STUDENT_STATUS_FILTERS, isUpcomingSession, sessionStartYear, statusAfterSessionPick } from '../src/utils/studentListRules';

let n = 0;
const t = (name: string, fn: () => void) => { fn(); n++; console.log('PASS', name); };

t('session names in any spelling give their start year', () => {
  assert.equal(sessionStartYear('2027-2028'), 2027);
  assert.equal(sessionStartYear('2027-28'), 2027);
  assert.equal(sessionStartYear('session-2027-28'), 2027);
  assert.equal(sessionStartYear(''), null);
});
t('a session after the current one is upcoming; current and past are not', () => {
  assert.equal(isUpcomingSession('2027-2028', '2026-27'), true);
  assert.equal(isUpcomingSession('2028-2029', '2026-2027'), true);
  assert.equal(isUpcomingSession('2026-2027', '2026-27'), false);
  assert.equal(isUpcomingSession('2025-2026', '2026-27'), false);
  assert.equal(isUpcomingSession('2027-2028', ''), false);
});
t('picking an upcoming session while on Active switches to All (advance admissions are ADMITTED, not ACTIVE)', () => {
  assert.equal(statusAfterSessionPick('ACTIVE', '2027-2028', '2026-27'), 'ALL');
});
t('other choices are kept', () => {
  assert.equal(statusAfterSessionPick('ACTIVE', '2026-2027', '2026-27'), 'ACTIVE');
  assert.equal(statusAfterSessionPick('ADMITTED', '2027-2028', '2026-27'), 'ADMITTED');
  assert.equal(statusAfterSessionPick('NOT_ACTIVE', '2027-2028', '2026-27'), 'NOT_ACTIVE');
  assert.equal(statusAfterSessionPick('ACTIVE', '2027-2028', null), 'ACTIVE');
});
t('the status chips include Admitted, sent to the server as ADMITTED', () => {
  assert.deepEqual(STUDENT_STATUS_FILTERS.map((s) => s.id), ['ACTIVE', 'ADMITTED', 'NOT_ACTIVE', 'ALL']);
});
console.log(`\nSTUDENT LIST SESSIONS: ${n} passed`);
