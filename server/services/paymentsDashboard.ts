/**
 * Fees & Accounts → Payments dashboard: server-side filtering, aggregation and report rows.
 *
 * Source of truth is MongoDB only:
 *  - `fee_payments`   : every verified receipt. A receipt exists only after payment success, so these are the
 *                       ONLY rows counted as collection (status SUCCESS).
 *  - `payment_orders` : gateway orders. Only their unsettled states are read (pending / failed). A SUCCESS order
 *                       already has a receipt and is skipped, so one payment is never counted twice.
 *  - `fee_ledgers`    : bill heads, used to split a receipt into fee heads.
 *  - `audit_logs`     : manual refunds (FEE_REFUND_PROCESSED), de-duplicated against gateway refunds.
 * All dates are Asia/Kolkata.
 */
import {
  FeePaymentModel,
  FeeLedgerModel,
  PaymentOrderModel,
  AuditLogModel,
} from '../models/index.ts';

export const IST = 'Asia/Kolkata';
const IST_OFFSET = '+05:30';
const MAX_RANGE_DAYS = 800;

export type RangePreset =
  | 'today' | 'yesterday' | 'this_week' | 'this_month' | 'last_month'
  | 'this_quarter' | 'this_academic_year' | 'custom';
export const RANGE_PRESETS: RangePreset[] = [
  'today', 'yesterday', 'this_week', 'this_month', 'last_month', 'this_quarter', 'this_academic_year', 'custom',
];

export type TxStatus = 'SUCCESS' | 'PENDING' | 'FAILED';
export type MethodKey = 'CASH' | 'UPI' | 'ONLINE' | 'BANK_TRANSFER' | 'CHEQUE' | 'OTHER';
export const METHOD_KEYS: MethodKey[] = ['CASH', 'UPI', 'ONLINE', 'BANK_TRANSFER', 'CHEQUE', 'OTHER'];

export interface DateRange { from: string; to: string; preset: RangePreset; label: string }
export interface Filters {
  range: DateRange;
  className?: string;
  section?: string;
  method?: MethodKey;
  status?: TxStatus | 'REFUNDED';
  receivedBy?: string;
  q?: string;
}

// ───────────────────────── dates (IST) ─────────────────────────
export const istToday = (now = new Date()): string => now.toLocaleDateString('en-CA', { timeZone: IST });
const isoDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
/** First instant of an IST calendar day, as a UTC ISO string (orders store UTC ISO timestamps). */
export const istDayStartUtc = (day: string): string => new Date(`${day}T00:00:00${IST_OFFSET}`).toISOString();
/** 'YYYY-MM-DD HH:mm:ss' in UTC — the format audit_logs.timestamp uses. */
export const istDayStartAudit = (day: string): string => istDayStartUtc(day).replace('T', ' ').slice(0, 19);

export function resolveRange(
  preset: string | undefined,
  from: string | undefined,
  to: string | undefined,
  session?: { startDate?: string; endDate?: string },
  now = new Date()
): DateRange {
  const today = istToday(now);
  const p = (RANGE_PRESETS as string[]).includes(String(preset)) ? (preset as RangePreset) : 'this_month';
  const [y, m] = today.split('-').map(Number);
  const pad = (n: number) => String(n).padStart(2, '0');
  const monthStart = `${y}-${pad(m)}-01`;
  let r: { from: string; to: string; label: string };
  switch (p) {
    case 'today': r = { from: today, to: today, label: 'Today' }; break;
    case 'yesterday': { const d = addDays(today, -1); r = { from: d, to: d, label: 'Yesterday' }; break; }
    case 'this_week': {
      const dow = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7; // Monday = 0
      r = { from: addDays(today, -dow), to: today, label: 'This week' }; break;
    }
    case 'last_month': {
      const ly = m === 1 ? y - 1 : y; const lm = m === 1 ? 12 : m - 1;
      r = { from: `${ly}-${pad(lm)}-01`, to: addDays(monthStart, -1), label: 'Last month' }; break;
    }
    case 'this_quarter': {
      const qm = Math.floor((m - 1) / 3) * 3 + 1;
      r = { from: `${y}-${pad(qm)}-01`, to: today, label: 'This quarter' }; break;
    }
    case 'this_academic_year': {
      const s = isoDay(session?.startDate?.slice(0, 10)) ? session!.startDate!.slice(0, 10) : (m >= 4 ? `${y}-04-01` : `${y - 1}-04-01`);
      const e = isoDay(session?.endDate?.slice(0, 10)) ? session!.endDate!.slice(0, 10) : addDays(s, 364);
      r = { from: s, to: e < today ? e : today, label: 'This academic year' }; break;
    }
    case 'custom': {
      if (!isoDay(from) || !isoDay(to)) throw new RangeError('Custom range needs valid From and To dates (YYYY-MM-DD).');
      if (from > to) throw new RangeError('From date cannot be after To date.');
      if (daysBetween(from, to) > MAX_RANGE_DAYS) throw new RangeError(`Date range is too long (max ${MAX_RANGE_DAYS} days).`);
      r = { from, to, label: 'Custom range' }; break;
    }
    default: r = { from: monthStart, to: today, label: 'This month' };
  }
  if (r.from > r.to) r.from = r.to; // e.g. academic year not started yet
  return { ...r, preset: p };
}

/** Same-length period immediately before `r`, for "vs previous period" arrows. */
export function previousRange(r: DateRange): DateRange {
  const len = daysBetween(r.from, r.to) + 1;
  return { ...r, from: addDays(r.from, -len), to: addDays(r.from, -1), label: 'Previous period' };
}

// ───────────────────────── filters ─────────────────────────
const clean = (v: unknown, max = 80): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "Class 1", "1" and "1st"-style names stored for the same class all match one filter value. */
export function classNameVariants(name: string): string[] {
  const n = name.trim();
  const num = n.match(/^(?:class\s*)?(\d{1,2})$/i);
  return num ? [n, num[1], `Class ${num[1]}`, `class ${num[1]}`, `CLASS ${num[1]}`] : [n];
}
/** Display label used by the UI everywhere ("Class 2", "Nursery"). */
export function classDisplay(raw?: string): string {
  const r = String(raw || '').trim();
  return !r ? 'Class not set' : /^\d+$/.test(r) ? `Class ${r}` : r.replace(/^class\s+(\d+)$/i, 'Class $1');
}

export function parseFilters(q: Record<string, unknown>, session?: { startDate?: string; endDate?: string }): Filters {
  const range = resolveRange(clean(q.range) || undefined, clean(q.from), clean(q.to), session);
  const method = clean(q.method).toUpperCase();
  const status = clean(q.status).toUpperCase();
  return {
    range,
    className: clean(q.className) || undefined,
    section: clean(q.section) || undefined,
    method: (METHOD_KEYS as string[]).includes(method) ? (method as MethodKey) : undefined,
    status: ['SUCCESS', 'PENDING', 'FAILED', 'REFUNDED'].includes(status) ? (status as Filters['status']) : undefined,
    receivedBy: clean(q.receivedBy, 120) || undefined,
    q: clean(q.q, 80) || undefined,
  };
}

// ───────────────────────── pipelines ─────────────────────────
const upper = (e: any) => ({ $toUpper: { $ifNull: [e, ''] } });

/** One normalised payment method from whatever the receipt stored. */
const METHOD_EXPR = (() => {
  const m = upper({ $ifNull: ['$paymentMethod', '$paymentMode'] });
  return {
    $switch: {
      branches: [
        { case: { $eq: [m, 'CASH'] }, then: 'CASH' },
        { case: { $in: [m, ['UPI', 'ONLINE_UPI']] }, then: 'UPI' },
        { case: { $in: [m, ['CHEQUE', 'DD']] }, then: 'CHEQUE' },
        { case: { $in: [m, ['BANK_TRANSFER', 'NEFT', 'RTGS', 'IMPS']] }, then: 'BANK_TRANSFER' },
        { case: { $in: [m, ['ONLINE', 'PHONEPE', 'RAZORPAY', 'CARD', 'NET_BANKING', 'NETBANKING']] }, then: 'ONLINE' },
      ],
      default: 'OTHER',
    },
  };
})();

/** Receipts: a status other than SUCCESS (never written today, tolerated if present) is never collection. */
function receiptStage(r: DateRange): any[] {
  return [
    { $match: { paymentDate: { $gte: r.from, $lte: r.to } } },
    // Duplicate guard: one row per receipt number even if a document was written twice.
    { $group: { _id: { $ifNull: ['$receiptNumber', '$id'] }, d: { $first: '$$ROOT' } } },
    { $replaceRoot: { newRoot: '$d' } },
    {
      $project: {
        _id: 0,
        source: { $literal: 'RECEIPT' },
        receiptNumber: { $ifNull: ['$receiptNumber', ''] },
        orderId: { $ifNull: ['$merchantOrderId', ''] },
        studentId: 1,
        studentName: { $ifNull: ['$studentName', ''] },
        admissionNumber: { $ifNull: ['$admissionNumber', ''] },
        className: { $ifNull: ['$className', ''] },
        section: { $ifNull: ['$section', ''] },
        date: '$paymentDate',
        feeHead: { $ifNull: ['$feeMonth', { $ifNull: ['$feeType', ''] }] },
        feeType: { $ifNull: ['$feeType', ''] },
        ledgerId: { $ifNull: ['$ledgerId', ''] },
        breakdown: { $ifNull: ['$breakdown', []] },
        method: METHOD_EXPR,
        amount: { $convert: { input: '$amount', to: 'double', onError: 0, onNull: 0 } },
        receivedBy: { $ifNull: ['$collectedBy', ''] },
        reference: { $ifNull: ['$transactionReference', ''] },
        status: {
          $switch: {
            branches: [
              { case: { $in: [upper('$status'), ['FAILED']] }, then: 'FAILED' },
              { case: { $in: [upper('$status'), ['PENDING', 'REVERSED']] }, then: 'PENDING' },
            ],
            default: 'SUCCESS',
          },
        },
        ts: { $ifNull: ['$createdAt', '$paymentDate'] },
      },
    },
  ];
}

/** Orders that did NOT turn into a receipt: open ones are Pending, dead ones are Failed. */
function orderStage(r: DateRange, studentsColl: string, ledgersColl: string): any[] {
  return [
    {
      $match: {
        createdAt: { $gte: istDayStartUtc(r.from), $lt: istDayStartUtc(addDays(r.to, 1)) },
        $or: [
          { status: { $in: ['INITIATED', 'PENDING', 'FAILED', 'CANCELLED', 'EXPIRED'] } },
          // Money confirmed by the gateway but no receipt booked: needs reconciliation, never "collected".
          { status: 'SUCCESS', $or: [{ receiptNumber: { $exists: false } }, { receiptNumber: null }, { receiptNumber: '' }] },
        ],
      },
    },
    { $lookup: { from: studentsColl, localField: 'studentId', foreignField: 'id', as: 'stu', pipeline: [{ $project: { _id: 0, className: 1, section: 1, admissionNumber: 1 } }] } },
    { $lookup: { from: ledgersColl, let: { lid: { $arrayElemAt: [{ $ifNull: ['$ledgerIds', []] }, 0] } }, as: 'led', pipeline: [{ $match: { $expr: { $eq: ['$id', '$$lid'] } } }, { $project: { _id: 0, feeMonth: 1, feeType: 1, className: 1, section: 1, admissionNumber: 1 } }, { $limit: 1 }] } },
    { $addFields: { s: { $arrayElemAt: ['$stu', 0] }, l: { $arrayElemAt: ['$led', 0] } } },
    {
      $project: {
        _id: 0,
        source: { $literal: 'ORDER' },
        receiptNumber: { $literal: '' },
        orderId: '$orderId',
        studentId: 1,
        studentName: { $ifNull: ['$studentName', ''] },
        admissionNumber: { $ifNull: ['$s.admissionNumber', { $ifNull: ['$l.admissionNumber', ''] }] },
        className: { $ifNull: ['$s.className', { $ifNull: ['$l.className', ''] }] },
        section: { $ifNull: ['$s.section', { $ifNull: ['$l.section', ''] }] },
        date: { $dateToString: { format: '%Y-%m-%d', date: { $toDate: '$createdAt' }, timezone: IST } },
        feeHead: { $cond: ['$payAll', 'All pending fees', { $ifNull: ['$l.feeMonth', { $ifNull: ['$l.feeType', ''] }] }] },
        feeType: { $ifNull: ['$l.feeType', ''] },
        ledgerId: { $literal: '' },
        breakdown: { $literal: [] },
        method: { $literal: 'ONLINE' },
        amount: { $divide: [{ $convert: { input: '$amountPaise', to: 'double', onError: 0, onNull: 0 } }, 100] },
        receivedBy: { $literal: 'PhonePe Online' },
        reference: '$orderId',
        status: { $cond: [{ $in: ['$status', ['FAILED', 'CANCELLED', 'EXPIRED']] }, 'FAILED', 'PENDING'] },
        gatewayStatus: '$status',
        ts: '$createdAt',
      },
    },
  ];
}

const collName = (m: any): string => m.collection.name;

/** Receipts ∪ unsettled orders, normalised to one shape. */
export function unifiedPipeline(r: DateRange): any[] {
  return [
    ...receiptStage(r),
    { $unionWith: { coll: collName(PaymentOrderModel), pipeline: orderStage(r, 'students', collName(FeeLedgerModel)) } },
  ];
}

/** Everything except the status filter (cards and charts are about the filtered population, not one status). */
export function scopeMatch(f: Filters, withStatus: boolean): any {
  const m: any = {};
  if (f.className) m.className = { $in: classNameVariants(f.className) };
  if (f.section) m.section = { $regex: `^${escapeRegex(f.section)}$`, $options: 'i' };
  if (f.method) m.method = f.method;
  if (f.receivedBy) m.receivedBy = f.receivedBy;
  if (withStatus && f.status && f.status !== 'REFUNDED') m.status = f.status;
  if (f.q) {
    const rx = { $regex: escapeRegex(f.q), $options: 'i' };
    m.$or = [{ studentName: rx }, { receiptNumber: rx }, { admissionNumber: rx }, { reference: rx }];
  }
  return m;
}

const pipelineFor = (f: Filters, withStatus: boolean, range = f.range): any[] => {
  const m = scopeMatch(f, withStatus);
  return [...unifiedPipeline(range), ...(Object.keys(m).length ? [{ $match: m }] : [])];
};

const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;

// ───────────────────────── summary ─────────────────────────
export interface Summary {
  totalCollection: number; successCount: number;
  pendingCount: number; pendingAmount: number;
  failedCount: number; failedAmount: number;
  refundedAmount: number; refundCount: number;
  totalTransactions: number;
  previous: { totalCollection: number; successCount: number; pendingCount: number; failedCount: number; refundedAmount: number; totalTransactions: number };
}

async function statusTotals(f: Filters, range: DateRange) {
  const rows: any[] = await FeePaymentModel.aggregate([
    ...pipelineFor(f, false, range),
    { $group: { _id: '$status', count: { $sum: 1 }, amount: { $sum: '$amount' } } },
  ]);
  const get = (s: string) => rows.find((x) => x._id === s) || { count: 0, amount: 0 };
  return { ok: get('SUCCESS'), pend: get('PENDING'), fail: get('FAILED') };
}

/** Refunds in range: gateway refunds (payment_orders) + manual ledger refunds (audit_logs), counted once. */
export async function refundsInRange(r: DateRange): Promise<{ amount: number; count: number; items: { amount: number; at: string; ref: string; via: string }[] }> {
  const lo = istDayStartUtc(r.from), hi = istDayStartUtc(addDays(r.to, 1));
  const orders: any[] = await PaymentOrderModel.find({ status: 'REFUNDED', 'refund.at': { $gte: lo, $lt: hi } }, { orderId: 1, ledgerIds: 1, refund: 1, receiptNumber: 1 }).lean();
  const audits: any[] = await AuditLogModel.find(
    { action: 'FEE_REFUND_PROCESSED', timestamp: { $gte: istDayStartAudit(r.from), $lt: istDayStartAudit(addDays(r.to, 1)) } },
    { entityId: 1, timestamp: 1, metadata: 1 }
  ).lean();
  const items = orders.map((o) => ({ amount: round2((o.refund?.amountPaise || 0) / 100), at: o.refund?.at || '', ref: o.receiptNumber || o.orderId, via: 'Gateway', ledgerIds: o.ledgerIds || [] }));
  for (const a of audits) {
    const amt = round2(Number(a.metadata?.after?.refunded) || 0);
    if (amt <= 0) continue;
    // The office books the ledger reversal of a gateway refund separately: the same money, counted once.
    if (items.some((o) => o.via === 'Gateway' && o.ledgerIds.includes(a.entityId) && Math.abs(o.amount - amt) < 0.5)) continue;
    items.push({ amount: amt, at: a.timestamp, ref: a.entityId, via: 'Ledger', ledgerIds: [a.entityId] });
  }
  return { amount: round2(items.reduce((s, i) => s + i.amount, 0)), count: items.length, items: items.map(({ ledgerIds, ...i }) => i) };
}

export async function getSummary(f: Filters): Promise<Summary> {
  const prevR = previousRange(f.range);
  const [cur, prev, ref, prevRef] = await Promise.all([
    statusTotals(f, f.range), statusTotals(f, prevR), refundsInRange(f.range), refundsInRange(prevR),
  ]);
  const tx = (t: Awaited<ReturnType<typeof statusTotals>>) => t.ok.count + t.pend.count + t.fail.count;
  return {
    totalCollection: round2(cur.ok.amount), successCount: cur.ok.count,
    pendingCount: cur.pend.count, pendingAmount: round2(cur.pend.amount),
    failedCount: cur.fail.count, failedAmount: round2(cur.fail.amount),
    refundedAmount: ref.amount, refundCount: ref.count,
    totalTransactions: tx(cur),
    previous: {
      totalCollection: round2(prev.ok.amount), successCount: prev.ok.count, pendingCount: prev.pend.count,
      failedCount: prev.fail.count, refundedAmount: prevRef.amount, totalTransactions: tx(prev),
    },
  };
}

// ───────────────────────── analytics ─────────────────────────
export type Granularity = 'daily' | 'weekly' | 'monthly';
export interface TrendPoint { key: string; label: string; amount: number; count: number }

/** Monday of the week containing `day`. */
const weekStart = (day: string) => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));

export function buildTrend(daily: { _id: string; amount: number; count: number }[], r: DateRange, g: Granularity): TrendPoint[] {
  const byDay = new Map(daily.map((d) => [d._id, d]));
  const buckets = new Map<string, TrendPoint>();
  const keyOf = (day: string) => (g === 'daily' ? day : g === 'weekly' ? weekStart(day) : day.slice(0, 7));
  const labelOf = (key: string) => {
    const dt = new Date(`${g === 'monthly' ? key + '-01' : key}T00:00:00Z`);
    return g === 'monthly'
      ? dt.toLocaleDateString('en-IN', { month: 'short', year: '2-digit', timeZone: 'UTC' })
      : dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', timeZone: 'UTC' });
  };
  for (let d = r.from; d <= r.to; d = addDays(d, 1)) { // zero-filled so the line is continuous
    const k = keyOf(d);
    if (!buckets.has(k)) buckets.set(k, { key: k, label: labelOf(k), amount: 0, count: 0 });
    const hit = byDay.get(d);
    if (hit) { const b = buckets.get(k)!; b.amount = round2(b.amount + hit.amount); b.count += hit.count; }
  }
  return [...buckets.values()];
}

/** Fee-head grouping: one rule, applied to the free-text head names bills carry. */
export const FEE_HEAD_CATEGORIES: { label: string; test: RegExp }[] = [
  { label: 'Admission Fee', test: /admission/i },
  { label: 'Transport', test: /transport|bus/i },
  { label: 'Hostel & Mess', test: /hostel|mess|dining|accommodation/i },
  { label: 'Books & Uniform', test: /book|stationery|uniform|dress|diary|id card/i },
  { label: 'Exam Fee', test: /exam/i },
  { label: 'Tuition Fees', test: /tuition|school fee|monthly|computer|smart class|sports|lab|library/i },
];
export const feeHeadCategory = (head?: string): string => FEE_HEAD_CATEGORIES.find((c) => c.test.test(String(head || '')))?.label || 'Other Charges';

/**
 * Splits receipts into fee heads. A receipt's amount is spread over its bill's heads in proportion to the
 * head amounts, so a part-payment of a ₹3,000 bill (₹2,500 tuition + ₹500 transport) is split the same way.
 * A multi-bill gateway receipt lists one line per bill (head = bill label), each resolved to its own bill.
 */
export async function feeHeadBreakdown(f: Filters): Promise<{ label: string; amount: number }[]> {
  const rows: any[] = await FeePaymentModel.aggregate([
    ...pipelineFor(f, false), { $match: { status: 'SUCCESS' } },
    { $project: { studentId: 1, ledgerId: 1, feeType: 1, amount: 1, breakdown: 1 } },
  ]);
  if (!rows.length) return [];
  const ids = [...new Set(rows.map((r) => r.ledgerId).filter(Boolean))];
  const multi = rows.filter((r) => Array.isArray(r.breakdown) && r.breakdown.length > 1);
  const ledgers: any[] = await FeeLedgerModel.find(
    { $or: [{ id: { $in: ids } }, ...(multi.length ? [{ studentId: { $in: [...new Set(multi.map((r) => r.studentId))] } }] : [])] },
    { id: 1, studentId: 1, feeMonth: 1, feeType: 1, monthYear: 1, breakdown: 1 }
  ).lean();
  const byId = new Map(ledgers.map((l) => [l.id, l]));
  const byLabel = new Map<string, any>();
  for (const l of ledgers) for (const k of [l.feeMonth, l.monthYear, l.feeType]) if (k) byLabel.set(`${l.studentId}|${k}`, l);

  const totals = new Map<string, number>();
  const add = (label: string, amt: number) => totals.set(label, (totals.get(label) || 0) + amt);
  const spread = (ledger: any, fallbackType: string, amt: number) => {
    const heads: { head: string; amount: number }[] = (ledger?.breakdown || []).filter((h: any) => Number(h?.amount) > 0);
    const sum = heads.reduce((s, h) => s + Number(h.amount), 0);
    if (!heads.length || sum <= 0) return add(feeHeadCategory(fallbackType || ledger?.feeType), amt);
    for (const h of heads) add(feeHeadCategory(h.head), (amt * Number(h.amount)) / sum);
  };
  for (const r of rows) {
    if (Array.isArray(r.breakdown) && r.breakdown.length > 1) {
      for (const part of r.breakdown) spread(byLabel.get(`${r.studentId}|${part.head}`) || byId.get(r.ledgerId), part.head, Number(part.amount) || 0);
    } else spread(byId.get(r.ledgerId), r.feeType, Number(r.amount) || 0);
  }
  return [...totals.entries()].map(([label, amount]) => ({ label, amount: round2(amount) })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount);
}

export async function getAnalytics(f: Filters, g: Granularity) {
  const ok = [...pipelineFor(f, false), { $match: { status: 'SUCCESS' } }];
  const [daily, methods, classes, feeHeads] = await Promise.all([
    FeePaymentModel.aggregate([...ok, { $group: { _id: '$date', amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    FeePaymentModel.aggregate([...ok, { $group: { _id: '$method', amount: { $sum: '$amount' }, count: { $sum: 1 } } }, { $sort: { amount: -1 } }]),
    FeePaymentModel.aggregate([...ok, { $group: { _id: '$className', amount: { $sum: '$amount' }, count: { $sum: 1 } } }]),
    feeHeadBreakdown(f),
  ]);
  const total = methods.reduce((s: number, m: any) => s + m.amount, 0);
  const merged = new Map<string, { label: string; amount: number; count: number }>();
  for (const c of classes) {
    const label = classDisplay(c._id);
    const cur = merged.get(label) || { label, amount: 0, count: 0 };
    cur.amount = round2(cur.amount + c.amount); cur.count += c.count; merged.set(label, cur);
  }
  return {
    trend: buildTrend(daily, f.range, g),
    methods: methods.map((m: any) => ({ method: m._id as MethodKey, amount: round2(m.amount), count: m.count, percent: total ? Math.round((m.amount / total) * 1000) / 10 : 0 })),
    classes: [...merged.values()],
    feeHeads,
  };
}

// ───────────────────────── transactions & reports ─────────────────────────
export interface TxRow {
  source: 'RECEIPT' | 'ORDER'; receiptNumber: string; orderId: string; studentId?: string; studentName: string;
  admissionNumber: string; className: string; section: string; date: string; feeHead: string;
  method: MethodKey; amount: number; receivedBy: string; status: TxStatus; reference: string;
}

export async function getTransactions(f: Filters, page: number, limit: number): Promise<{ rows: TxRow[]; total: number; page: number; limit: number }> {
  const p = Math.max(1, Math.floor(page) || 1);
  const l = Math.min(100, Math.max(1, Math.floor(limit) || 20));
  const [res]: any[] = await FeePaymentModel.aggregate([
    ...pipelineFor(f, true),
    { $sort: { date: -1, ts: -1, receiptNumber: -1 } },
    { $facet: { rows: [{ $skip: (p - 1) * l }, { $limit: l }, { $project: { breakdown: 0, ledgerId: 0, ts: 0, feeType: 0, gatewayStatus: 0 } }], total: [{ $count: 'n' }] } },
  ]);
  return { rows: res?.rows || [], total: res?.total?.[0]?.n || 0, page: p, limit: l };
}

export const REPORT_TYPES = ['date-wise', 'daily', 'monthly', 'class-wise'] as const;
export type ReportType = (typeof REPORT_TYPES)[number];
export interface ReportTable { title: string; columns: string[]; rows: (string | number)[][]; totals?: (string | number)[]; align: ('l' | 'r')[] }
const MAX_REPORT_ROWS = 20000;

const METHOD_LABEL: Record<string, string> = { CASH: 'Cash', UPI: 'UPI', ONLINE: 'Online', BANK_TRANSFER: 'Bank transfer', CHEQUE: 'Cheque / DD', OTHER: 'Other' };
export const methodText = (m: string) => METHOD_LABEL[m] || m;
const STATUS_LABEL: Record<string, string> = { SUCCESS: 'Success', PENDING: 'Pending', FAILED: 'Failed' };

export async function buildReport(type: ReportType, f: Filters): Promise<ReportTable> {
  const period = `${f.range.from} to ${f.range.to}`;
  if (type === 'date-wise') {
    const rows: TxRow[] = await FeePaymentModel.aggregate([
      ...pipelineFor(f, true), { $sort: { date: 1, ts: 1, receiptNumber: 1 } }, { $limit: MAX_REPORT_ROWS },
      { $project: { breakdown: 0, ledgerId: 0, ts: 0, feeType: 0 } },
    ]);
    const sum = rows.filter((r) => r.status === 'SUCCESS').reduce((s, r) => s + r.amount, 0);
    return {
      title: `Date-wise payments (${period})`,
      columns: ['Date', 'Receipt No.', 'Student', 'Adm. No.', 'Class', 'Fee Head', 'Method', 'Amount (₹)', 'Received By', 'Status'],
      rows: rows.map((r) => [r.date, r.receiptNumber || '—', r.studentName, r.admissionNumber, `${classDisplay(r.className)}${r.section ? ' ' + r.section : ''}`, r.feeHead, methodText(r.method), round2(r.amount), r.receivedBy, STATUS_LABEL[r.status] || r.status]),
      totals: ['', '', '', '', '', '', 'Successful total', round2(sum), '', ''],
      align: ['l', 'l', 'l', 'l', 'l', 'l', 'l', 'r', 'l', 'l'],
    };
  }
  if (type === 'class-wise') {
    const a = await getAnalytics(f, 'daily');
    const total = a.classes.reduce((s, c) => s + c.amount, 0);
    const sorted = [...a.classes].sort((x, y) => y.amount - x.amount);
    return {
      title: `Class-wise collection (${period})`, columns: ['Class', 'Receipts', 'Collection (₹)', 'Share %'],
      rows: sorted.map((c) => [c.label, c.count, c.amount, total ? round2((c.amount / total) * 100) : 0]),
      totals: ['Total', sorted.reduce((s, c) => s + c.count, 0), round2(total), total ? 100 : 0], align: ['l', 'r', 'r', 'r'],
    };
  }
  const key = type === 'daily' ? '$date' : { $substrBytes: ['$date', 0, 7] };
  const g: any[] = await FeePaymentModel.aggregate([
    ...pipelineFor(f, false),
    { $group: { _id: key, ok: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, '$amount', 0] } }, okN: { $sum: { $cond: [{ $eq: ['$status', 'SUCCESS'] }, 1, 0] } },
        cash: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'SUCCESS'] }, { $eq: ['$method', 'CASH'] }] }, '$amount', 0] } },
        upi: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'SUCCESS'] }, { $eq: ['$method', 'UPI'] }] }, '$amount', 0] } },
        online: { $sum: { $cond: [{ $and: [{ $eq: ['$status', 'SUCCESS'] }, { $eq: ['$method', 'ONLINE'] }] }, '$amount', 0] } },
        pend: { $sum: { $cond: [{ $eq: ['$status', 'PENDING'] }, 1, 0] } }, fail: { $sum: { $cond: [{ $eq: ['$status', 'FAILED'] }, 1, 0] } } } },
    { $sort: { _id: 1 } },
  ]);
  const t = g.reduce((s, x) => ({ ok: s.ok + x.ok, okN: s.okN + x.okN, cash: s.cash + x.cash, upi: s.upi + x.upi, online: s.online + x.online, pend: s.pend + x.pend, fail: s.fail + x.fail }), { ok: 0, okN: 0, cash: 0, upi: 0, online: 0, pend: 0, fail: 0 });
  const other = (x: any) => round2(x.ok - x.cash - x.upi - x.online);
  return {
    title: `${type === 'daily' ? 'Daily' : 'Monthly'} collection (${period})`,
    columns: [type === 'daily' ? 'Date' : 'Month', 'Receipts', 'Collection (₹)', 'Cash (₹)', 'UPI (₹)', 'Online (₹)', 'Other (₹)', 'Pending', 'Failed'],
    rows: g.map((x) => [x._id, x.okN, round2(x.ok), round2(x.cash), round2(x.upi), round2(x.online), other(x), x.pend, x.fail]),
    totals: ['Total', t.okN, round2(t.ok), round2(t.cash), round2(t.upi), round2(t.online), other(t), t.pend, t.fail],
    align: ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
  };
}

export async function getFilterOptions(): Promise<{ receivedBy: string[] }> {
  const v: string[] = await FeePaymentModel.distinct('collectedBy');
  return { receivedBy: [...new Set(v.map((s) => String(s || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)) };
}
