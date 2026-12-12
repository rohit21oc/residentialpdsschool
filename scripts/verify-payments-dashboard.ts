/**
 * Verifies the Payments dashboard aggregation against a REAL MongoDB (never the production database).
 *   MONGODB_TEST_URI=mongodb://127.0.0.1:27017 npm run verify:payments-dashboard
 * It creates a throw-away database, seeds known receipts/orders/refunds, asserts every figure, then drops it.
 */
import mongoose from 'mongoose';
import { unzipSync, strFromU8 } from 'fflate';
import * as D from '../server/services/paymentsDashboard.ts';
import * as X from '../server/services/paymentsExport.ts';
import { FeePaymentModel, FeeLedgerModel, PaymentOrderModel, AuditLogModel } from '../server/models/index.ts';

const uri = process.env.MONGODB_TEST_URI;
if (!uri) { console.log('MONGODB_TEST_URI not set: skipped (point it at a throw-away MongoDB).'); process.exit(0); }
let failed = 0, passed = 0;
const canon = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = canon(got) === canon(want);
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : `\n      got:  ${JSON.stringify(got)}\n      want: ${JSON.stringify(want)}`}`);
};

const now = new Date('2026-12-12T10:00:00+05:30'); // a Saturday
const dbName = `pds_verify_${Date.now()}`;

async function main() {
  // ── pure range rules (IST) ──
  const r = (p: string, a?: string, b?: string) => { const x = D.resolveRange(p, a, b, { startDate: '2026-04-01', endDate: '2027-03-31' }, now); return `${x.from}..${x.to}`; };
  eq('today', r('today'), '2026-12-12..2026-12-12');
  eq('yesterday', r('yesterday'), '2026-12-11..2026-12-11');
  eq('this week (Mon start)', r('this_week'), '2026-12-07..2026-12-12');
  eq('this month', r('this_month'), '2026-12-01..2026-12-12');
  eq('last month', r('last_month'), '2026-11-01..2026-11-30');
  eq('this quarter', r('this_quarter'), '2026-10-01..2026-12-12');
  eq('academic year clamps to today', r('this_academic_year'), '2026-04-01..2026-12-12');
  eq('custom', r('custom', '2026-12-01', '2026-12-05'), '2026-12-01..2026-12-05');
  let threw = 0;
  for (const [a, b] of [['2026-12-09', '2026-12-01'], ['bad', '2026-12-01'], ['2020-01-01', '2026-12-01']]) { try { r('custom', a, b); } catch (e) { if (e instanceof RangeError) threw++; } }
  eq('invalid custom ranges rejected', threw, 3);
  eq('just before midnight IST is still "today"', D.istToday(new Date('2026-12-12T23:59:00+05:30')), '2026-12-12');
  eq('00:30 IST is the new day (UTC is the previous day)', D.istToday(new Date('2026-12-13T00:30:00+05:30')), '2026-12-13');
  eq('fee head categories', ['Monthly School Fee', 'Admission Fee', 'Transport Fee (Stop A)', 'Hostel Accommodation (H1)', 'Mess & Dining Charges', 'Books & Stationery - 2026', 'Exam Fee - Annual', 'Late fee'].map(D.feeHeadCategory),
    ['Tuition Fees', 'Admission Fee', 'Transport', 'Hostel & Mess', 'Hostel & Mess', 'Books & Uniform', 'Exam Fee', 'Other Charges']);

  await mongoose.connect(uri!, { dbName });
  try {
    const rc = (n: string, studentId: string, cls: string, sec: string, date: string, amount: number, method: string, by: string, extra: any = {}) => ({
      id: `fp-${n}`, receiptNumber: `REC-2026-${n}`, studentId, studentName: `Student ${studentId}`, admissionNumber: `ADM-${studentId}`,
      className: cls, section: sec, amount, feeType: 'Monthly Fee', feeMonth: 'December 2026', paymentMethod: method, paymentDate: date,
      collectedBy: by, transactionReference: `TX-${n}`, ledgerId: `led-${studentId}`, createdAt: `${date}T05:00:00.000Z`, ...extra,
    });
    await FeePaymentModel.collection.insertMany([
      rc('0001', 's1', 'Nursery', 'C', '2026-12-12', 650, 'CASH', 'Ram'),
      rc('0002', 's2', '1', 'A', '2026-12-12', 1100, 'UPI', 'Ram'),
      rc('0003', 's3', 'Class 1', 'A', '2026-12-11', 700, 'CASH', 'Sita'),
      rc('0004', 's4', 'Nursery', 'C', '2026-12-10', 2000, 'ONLINE', 'PhonePe Online', { paymentMode: 'ONLINE', gateway: 'PHONEPE', merchantOrderId: 'MO-1', status: 'SUCCESS' }),
      rc('0005', 's5', 'UKG', 'B', '2026-11-30', 500, 'CHEQUE', 'Ram'),
      // same receipt written twice: must count once
      rc('0003', 's3', 'Class 1', 'A', '2026-12-11', 700, 'CASH', 'Sita', { id: 'fp-0003-dup' }),
      // a stray receipt carrying a non-success status must never count as collection
      rc('0006', 's6', 'UKG', 'B', '2026-12-12', 999, 'CASH', 'Ram', { status: 'FAILED' }),
      // multi-bill gateway receipt: one line per bill
      rc('0007', 's7', 'Class 2', 'A', '2026-12-12', 3000, 'ONLINE', 'PhonePe Online', { merchantOrderId: 'MO-2', ledgerId: 'led-s7a', breakdown: [{ head: 'November 2026', amount: 1000 }, { head: 'December 2026', amount: 2000 }] }),
    ]);
    await FeeLedgerModel.collection.insertMany([
      { id: 'led-s2', studentId: 's2', feeMonth: 'December 2026', breakdown: [{ head: 'Tuition Fee', amount: 800 }, { head: 'Transport Fee (Stop A)', amount: 200 }] },
      { id: 'led-s7a', studentId: 's7', feeMonth: 'November 2026', breakdown: [{ head: 'Tuition Fee', amount: 1000 }] },
      { id: 'led-s7b', studentId: 's7', feeMonth: 'December 2026', breakdown: [{ head: 'Admission Fee', amount: 2000 }] },
    ]);
    await mongoose.connection.collection('students').insertMany([{ id: 's8', className: 'Nursery', section: 'C', admissionNumber: 'ADM-s8' }]);
    const o = (id: string, status: string, day: string, extra: any = {}) => ({ id: `po-${id}`, orderId: id, studentId: 's8', studentName: 'Student s8', status, amountPaise: 150000, createdAt: `${day}T06:00:00.000Z`, ledgerIds: ['led-s2'], ...extra });
    await PaymentOrderModel.collection.insertMany([
      o('MO-1', 'SUCCESS', '2026-12-10', { receiptNumber: 'REC-2026-0004', studentId: 's4' }), // settled: has a receipt → not counted again
      o('MO-P1', 'PENDING', '2026-12-12'),
      o('MO-P2', 'INITIATED', '2026-12-12'),
      o('MO-F1', 'FAILED', '2026-12-12'),
      o('MO-F2', 'CANCELLED', '2026-12-11'),
      o('MO-F3', 'EXPIRED', '2026-12-11'),
      o('MO-S0', 'SUCCESS', '2026-12-12', { reconciliationRequired: true }), // paid at gateway, no receipt → pending reconciliation
      o('MO-OLD', 'FAILED', '2026-10-01'), // out of range
      o('MO-R', 'REFUNDED', '2026-12-05', { receiptNumber: 'REC-2026-0009', ledgerIds: ['led-s9'], refund: { amountPaise: 120000, state: 'COMPLETED', at: '2026-12-09T06:00:00.000Z' } }),
      // 2026-12-11 18:45 UTC == 2026-12-12 00:15 IST → belongs to Dec 12 in IST
      o('MO-TZ', 'FAILED', '2026-12-11', { createdAt: '2026-12-11T18:45:00.000Z' }),
    ]);
    await AuditLogModel.collection.insertMany([
      { id: 'a1', timestamp: '2026-12-09 07:00:00', userName: 'Ram', action: 'FEE_REFUND_PROCESSED', entityId: 'led-s9', metadata: { after: { refunded: 1200 } } }, // same money as MO-R → once
      { id: 'a2', timestamp: '2026-12-10 07:00:00', userName: 'Ram', action: 'FEE_REFUND_PROCESSED', entityId: 'led-x', metadata: { after: { refunded: 300 } } },
      { id: 'a3', timestamp: '2026-10-10 07:00:00', userName: 'Ram', action: 'FEE_REFUND_PROCESSED', entityId: 'led-y', metadata: { after: { refunded: 999 } } }, // out of range
    ]);

    const F = (extra: Record<string, string> = {}) => D.parseFilters({ range: 'this_month', ...extra });
    // parseFilters uses the real clock; pin the range to the seeded week so the test is date-independent
    const pin = (f: D.Filters, from = '2026-12-01', to = '2026-12-12'): D.Filters => ({ ...f, range: { ...f.range, from, to } });

    const s = await D.getSummary(pin(F()));
    eq('total collection counts receipts once, excludes failed/pending/duplicates', s.totalCollection, 650 + 1100 + 700 + 2000 + 3000);
    eq('successful payments', s.successCount, 5);
    eq('pending = INITIATED + PENDING + paid-but-unreconciled', s.pendingCount, 3);
    eq('failed = FAILED/CANCELLED/EXPIRED orders + a FAILED-status receipt (never collection)', s.failedCount, 5);
    eq('pending amount', s.pendingAmount, 4500);
    eq('settled SUCCESS order is not double counted', s.totalTransactions, 5 + 3 + 5);
    eq('refunds: gateway + unmatched ledger refund; matched ledger refund counted once', [s.refundedAmount, s.refundCount], [1500, 2]);
    eq('previous-period totals present', typeof s.previous.totalCollection, 'number');

    const day = await D.getSummary(pin(F(), '2026-12-12', '2026-12-12'));
    eq('IST day: 00:15 IST order counted on 12 Dec, not 11 Dec', day.failedCount, 3);
    eq('IST day before: only the two 11 Dec orders', (await D.getSummary(pin(F(), '2026-12-11', '2026-12-11'))).failedCount, 2);
    eq('IST day collection', day.totalCollection, 650 + 1100 + 3000);

    const a = await D.getAnalytics(pin(F()), 'daily');
    eq('trend is zero-filled for every day', a.trend.length, 12);
    eq('trend 12 Dec', a.trend.at(-1)!.amount, 650 + 1100 + 3000);
    eq('trend total equals card total', a.trend.reduce((x, p) => x + p.amount, 0), s.totalCollection);
    eq('weekly buckets (Mon start)', (await D.getAnalytics(pin(F()), 'weekly')).trend.map((p) => p.key), ['2026-11-30', '2026-12-07']);
    eq('monthly bucket', (await D.getAnalytics(pin(F(), '2026-11-01', '2026-12-12'), 'monthly')).trend.map((p) => [p.key, p.amount]), [['2026-11', 500], ['2026-12', 7450]]);
    eq('method distribution', Object.fromEntries(a.methods.map((m) => [m.method, m.amount])), { ONLINE: 5000, UPI: 1100, CASH: 1350 });
    eq('percent sums to 100', Math.round(a.methods.reduce((x, m) => x + m.percent, 0)), 100);
    eq('class-wise merges "1" and "Class 1"', Object.fromEntries(a.classes.map((c) => [c.label, c.amount])), { Nursery: 2650, 'Class 1': 1800, 'Class 2': 3000 });
    eq('fee heads split by bill heads; multi-bill resolved per bill', Object.fromEntries(a.feeHeads.map((h) => [h.label, h.amount])),
      { 'Admission Fee': 2000, 'Tuition Fees': 1000 + 880 + 650 + 700 + 2000 /* s1,s3,s4 have no ledger → feeType; s2: 1100*.8 */, Transport: 220 });
    eq('fee head total equals collection', Math.round(a.feeHeads.reduce((x, h) => x + h.amount, 0)), s.totalCollection);

    const t = await D.getTransactions(pin(F()), 1, 5);
    eq('table total rows = successes + pending + failed', t.total, 13);
    eq('table is paginated server-side', t.rows.length, 5);
    eq('table newest first', t.rows[0].date, '2026-12-12');
    eq('page 3 has the remainder', (await D.getTransactions(pin(F()), 3, 5)).rows.length, 3);
    eq('limit is capped at 100', (await D.getTransactions(pin(F()), 1, 5000)).limit, 100);
    eq('status filter: failed only', (await D.getTransactions(pin(F({ status: 'FAILED' })), 1, 50)).total, 5);
    eq('status filter: success only', (await D.getTransactions(pin(F({ status: 'SUCCESS' })), 1, 50)).total, 5);
    eq('class filter "1" finds "Class 1" and "1"', (await D.getTransactions(pin(F({ className: 'Class 1', status: 'SUCCESS' })), 1, 50)).total, 2);
    eq('section filter', (await D.getTransactions(pin(F({ className: 'Nursery', section: 'c', status: 'SUCCESS' })), 1, 50)).total, 2);
    eq('method filter', (await D.getTransactions(pin(F({ method: 'UPI' })), 1, 50)).total, 1);
    eq('received-by filter', (await D.getTransactions(pin(F({ receivedBy: 'Sita' })), 1, 50)).total, 1);
    eq('search by receipt no.', (await D.getTransactions(pin(F({ q: 'REC-2026-0002' })), 1, 50)).rows[0]?.studentName, 'Student s2');
    eq('search by student name', (await D.getTransactions(pin(F({ q: 'student s7' })), 1, 50)).total, 1);
    eq('regex characters in search are literal', (await D.getTransactions(pin(F({ q: '.*' })), 1, 50)).total, 0);
    eq('cards ignore the status filter but honour class', (await D.getSummary(pin(F({ status: 'FAILED', className: 'Nursery' })))).successCount, 2);
    eq('filter options list collectors', (await D.getFilterOptions()).receivedBy, ['PhonePe Online', 'Ram', 'Sita']);

    // reports + exports
    const dw = await D.buildReport('date-wise', pin(F()));
    eq('date-wise rows', dw.rows.length, 13);
    eq('date-wise total = successful only', dw.totals![7], s.totalCollection);
    const dly = await D.buildReport('daily', pin(F()));
    eq('daily total = card total', dly.totals![2], s.totalCollection);
    const mon = await D.buildReport('monthly', pin(F(), '2026-11-01', '2026-12-12'));
    eq('monthly rows', mon.rows.map((x) => x[0]), ['2026-11', '2026-12']);
    const cw = await D.buildReport('class-wise', pin(F()));
    eq('class-wise share sums to 100', Math.round(cw.rows.reduce((x, r) => x + Number(r[3]), 0)), 100);

    const evil = { ...dw, rows: [['=HYPERLINK("http://x")', 'a,b', 'say "hi"', 1, 2, 3, 4, 5, 6, 7]] };
    const csv = X.toCsv(evil as any).toString('utf8');
    eq('csv neutralises formulas, escapes commas and quotes', csv.includes(`"'=HYPERLINK(""http://x"")"`) && csv.includes('"a,b"') && csv.includes('"say ""hi"""'), true);
    const xlsx = X.toXlsx(dly);
    const files = unzipSync(new Uint8Array(xlsx));
    eq('xlsx is a valid package with a sheet', ['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'].every((n) => n in files), true);
    eq('xlsx keeps numbers numeric', /<c r="C2"><v>\d/.test(strFromU8(files['xl/worksheets/sheet1.xml'])), true);
    eq('pdf has a PDF header', X.toPdf(dw, { name: 'Test School' }, 'tester').subarray(0, 5).toString(), '%PDF-');
  } finally {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
