/**
 * Parent Messages: every teacher profile stays listed, each person once.
 *   npx tsx test/verify-parent-chat-sections.ts
 */
import { splitChatContacts } from '../src/utils/messagesRules';

let fail = 0;
const check = (name: string, ok: boolean, got: unknown = '') => {
  if (!ok) fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `  → ${JSON.stringify(got)}`}`);
};
const ids = (list: Array<{ staffId: string }>) => list.map((c) => c.staffId).join();

const fresh = [
  { staffId: 'ct', group: 'TEACHER' },
  { staffId: 'math', group: 'TEACHER' },
  { staffId: 'bus', group: 'TRANSPORT' },
  { staffId: 'pr', group: 'LEADERSHIP' },
];
const chatted = fresh.map((c) => (c.staffId === 'math' || c.staffId === 'pr' ? { ...c, lastAt: '2026-12-01T10:00:00Z' } : c));

const a = splitChatContacts(fresh);
const b = splitChatContacts(chatted);
check('A parent with no chats sees both teachers', ids(a.teachers) === 'ct,math', a.teachers);
check('A parent who chatted sees the same teachers', ids(b.teachers) === 'math,ct', b.teachers);
check('A teacher is not repeated under Recent messages', ids(b.recent) === 'pr', b.recent);
check('Leadership and transport stay grouped', ids(a.leaders) === 'pr' && ids(a.transport) === 'bus' && ids(b.leaders) === '');
check('Duplicate rows collapse to one profile', ids(splitChatContacts([...fresh, fresh[0]]).teachers) === 'ct,math');

process.exit(fail ? 1 : 0);
