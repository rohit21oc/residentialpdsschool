/**
 * Offline checks for the parent starting password (server/services/parentCredentials.ts).
 * Usage: npx tsx scripts/verify-parent-credentials.ts
 */
import bcrypt from 'bcryptjs';
import { dobPassword, dobPasswordHash, newParentPasswordHash } from '../server/services/parentCredentials.ts';

let failures = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  — ${detail}` : ''}`);
};
const unusable = () => bcrypt.hashSync(Math.random().toString(36) + Date.now(), 4);

check('ISO date -> DD-MM-YYYY', dobPassword('2019-04-20') === '20-04-2019');
check('ISO with time part -> DD-MM-YYYY', dobPassword('2019-04-20T00:00:00.000Z') === '20-04-2019');
check('single-digit month/day are padded', dobPassword('2019/4/5') === '05-04-2019' && dobPassword('5-4-2019') === '05-04-2019');
check('DD-MM-YYYY and DD/MM/YYYY are kept', dobPassword('20-04-2019') === '20-04-2019' && dobPassword('20/4/2019') === '20-04-2019');
check('leap day: 2016-02-29 ok, 2015-02-29 rejected', dobPassword('2016-02-29') === '29-02-2016' && dobPassword('2015-02-29') === null);
check('impossible dates are rejected', dobPassword('2019-02-30') === null && dobPassword('31-04-2019') === null && dobPassword('2019-13-01') === null);
check('empty / junk are rejected', dobPassword('') === null && dobPassword(undefined) === null && dobPassword('abc') === null && dobPassword('20042019') === null);

const h = dobPasswordHash('2019-04-20');
check('stored value is a bcrypt hash, never the date', !!h && /^\$2[aby]\$/.test(h) && !h.includes('20-04-2019'));
check('the hash accepts the DOB the parent types (DD-MM-YYYY)', !!h && bcrypt.compareSync('20-04-2019', h));
check('the hash rejects other dates and the old defaults', !!h && !bcrypt.compareSync('21-04-2019', h) && !bcrypt.compareSync('PDS123', h) && !bcrypt.compareSync('2019-04-20', h));
check('no DOB -> no hash', dobPasswordHash('') === null && dobPasswordHash('2019-02-30') === null);

const a = newParentPasswordHash('2019-04-20', unusable);
check('new parent hash = child DOB', bcrypt.compareSync('20-04-2019', a));
const b1 = newParentPasswordHash('', unusable);
const b2 = newParentPasswordHash('', unusable);
check('without a valid DOB the account gets a random unknown hash, never a shared default', b1 !== b2 && !bcrypt.compareSync('PDS123', b1) && !bcrypt.compareSync('', b1));

console.log(failures ? `\n${failures} check(s) FAILED` : '\nAll parent credential checks passed.');
process.exit(failures ? 1 : 0);
