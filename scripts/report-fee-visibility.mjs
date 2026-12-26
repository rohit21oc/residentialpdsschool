/**
 * READ-ONLY report (only find() queries): which invoices the old fee audit was hiding, and what needs a human check.
 * Run BEFORE deploying the fix:   npm run report:fees     (uses MONGODB_URI from the environment or .env)
 */
import 'dotenv/config';
import { MongoClient } from 'mongodb';

if (!process.env.MONGODB_URI) { console.error('Set MONGODB_URI (or add it to .env).'); process.exit(2); }
const client = await MongoClient.connect(process.env.MONGODB_URI);
try {
  const named = client.options.dbName;
  const db = client.db(named && named !== 'test' ? named : 'pds_school_erp');
  const students = new Map((await db.collection('students').find().toArray()).map((s) => [s.id, s]));
  const ledgers = await db.collection('fee_ledgers').find().toArray();

  const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
  const monthNo = (l) => {
    const m = /([a-z]+)\s+(\d{4})/i.exec(l.feeMonth || l.monthYear || '');
    const i = m ? months.indexOf(m[1].toLowerCase()) : -1;
    return i < 0 ? 0 : Number(m[2]) * 12 + i + 1;
  };
  const isFeeBill = (l) => l.billKind !== 'EXTRA' && (l.billKind === 'MONTHLY_FEE' || /^monthly school fee/i.test(l.feeType || ''));
  const row = (l) => `  ${l.admissionNumber || l.studentId} | ${l.invoiceNumber || l.id} | ${l.feeMonth || l.feeType} | total ${l.total ?? l.amount} | paid ${l.paidAmount || 0}`;
  const print = (title, rows) => console.log(`\n${title}: ${rows.length}\n${rows.map(row).join('\n')}`);

  const groups = new Map();
  for (const l of ledgers) {
    if (!isFeeBill(l) || !monthNo(l)) continue;
    const key = `${l.studentId}|${monthNo(l)}`;
    groups.set(key, [...(groups.get(key) || []), l]);
  }
  print('Months with MORE THAN ONE monthly fee bill (all will be visible; check before collecting)', [...groups.values()].filter((g) => g.length > 1).flat());
  print('Unpaid monthly fee bills dated before the student\'s "Fees From" month (will be visible)', ledgers.filter((l) => {
    const s = students.get(l.studentId);
    const from = String(s?.feeStartDate || s?.enrollmentDate || s?.admissionDate || '');
    const m = /^(\d{4})-(\d{2})/.exec(from);
    return m && isFeeBill(l) && !Number(l.paidAmount) && monthNo(l) > 0 && monthNo(l) < Number(m[1]) * 12 + Number(m[2]);
  }));
  print('Bills added by hand (billKind EXTRA)', ledgers.filter((l) => l.billKind === 'EXTRA' && !l.examFeeSession && !l.booksFeeSession && !l.examId));
  print('Bills whose studentId matches no student (not fixed automatically)', ledgers.filter((l) => !students.has(l.studentId)));

  const noHeads = [...students.values()].filter((s) => s.status === 'ACTIVE' && s.feeProfile?.feeHeads?.length &&
    !s.feeProfile.feeHeads.some((h) => h.selected && Number(h.amount) > 0 && (h.category === 'MONTHLY' || h.frequency === 'Monthly' || /monthly|tuition/i.test(h.head))) &&
    !s.transportRequired && !s.hostelRequired);
  console.log(`\nActive students with NO monthly fee head switched on (no monthly bill is ever made): ${noHeads.length}`);
  for (const s of noHeads) console.log(`  ${s.admissionNumber} | ${s.name}`);
  const now = new Date(Date.now() + 5.5 * 3600e3);
  const thisMonth = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1;
  const firstMonth = [...students.values()].filter((s) => {
    const from = /^(\d{4})-(\d{2})/.exec(String(s.feeStartDate || s.enrollmentDate || s.admissionDate || '2026-04-01'));
    if (!from || Number(from[1]) < 2026 || !['ACTIVE', 'SUSPENDED'].includes(s.status)) return false;
    const n = Number(from[1]) * 12 + Number(from[2]);
    const own = ledgers.filter((l) => l.studentId === s.id);
    return n <= thisMonth && !noHeads.includes(s) && !(s.skippedFeeMonths || []).includes(`${from[1]}-${from[2]}`) &&
      !own.some((l) => l.billKind !== 'EXTRA' && monthNo(l) === n) &&
      !own.some((l) => /admission/i.test(l.feeType || '') && (l.breakdown || []).some((b) => /monthly|tuition/i.test(b.head)));
  });
  console.log(`\nStudents whose "Fees From" month has no bill and WILL get one after deploying (estimate): ${firstMonth.length}`);
  for (const s of firstMonth) console.log(`  ${s.admissionNumber} | ${s.name} | Fees From ${s.feeStartDate || s.enrollmentDate || s.admissionDate}`);
  console.log(`\nStudents: ${students.size}, invoices stored: ${ledgers.length}. Nothing was changed.`);
} finally {
  await client.close();
}
