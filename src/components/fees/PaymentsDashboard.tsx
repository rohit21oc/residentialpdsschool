import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Wallet, CheckCircle2, Clock, XCircle, RotateCcw, ListChecks, Search, Filter, RefreshCw, Download,
  Eye, Printer, TrendingUp, PieChart, GraduationCap, Layers, ChevronDown, AlertTriangle, ArrowUpRight, ArrowDownRight,
} from 'lucide-react';
import type { AcademicClass } from '../../types';
import { Pager, loadPageSize, savePageSize } from '../common/Pager';
import { useRealtimeListener } from '../../hooks/useRealtime';
import {
  paymentsDashboardApi as dashApi,
  type DashFilters, type Overview, type RangePreset, type Granularity, type TxRow, type ReportType, type ExportFormat,
} from '../../services/paymentsDashboardApi';
import { inr, formatDate, classLabel, methodLabel } from './feeFormat';
import { TrendChart, Donut, Bars, type Slice } from './PaymentsCharts';

const PRESETS: { id: RangePreset; label: string }[] = [
  { id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' }, { id: 'this_week', label: 'This Week' },
  { id: 'this_month', label: 'This Month' }, { id: 'last_month', label: 'Last Month' }, { id: 'this_quarter', label: 'This Quarter' },
  { id: 'this_academic_year', label: 'This Academic Year' },
];
const METHODS = [['CASH', 'Cash'], ['UPI', 'UPI'], ['ONLINE', 'Online (gateway)'], ['BANK_TRANSFER', 'Bank transfer'], ['CHEQUE', 'Cheque / DD'], ['OTHER', 'Other']];
const STATUSES = [['SUCCESS', 'Success'], ['PENDING', 'Pending'], ['FAILED', 'Failed']];
const METHOD_COLORS: Record<string, string> = { ONLINE: '#1d6bf3', UPI: '#0ea5a4', CASH: '#f5a524', BANK_TRANSFER: '#7c5cf0', CHEQUE: '#94a3b8', OTHER: '#c084fc' };
const HEAD_COLORS = ['#0b2a5b', '#f5a524', '#7c5cf0', '#1d6bf3', '#0ea5a4', '#94a3b8', '#e11d48'];
const REPORTS: [ReportType, string][] = [['date-wise', 'Date-wise (all transactions)'], ['daily', 'Daily collection'], ['monthly', 'Monthly collection'], ['class-wise', 'Class-wise collection']];
const PAGE_KEY = 'fees.payments.pageSize';
const DEFAULT_FILTERS: DashFilters = { range: 'this_month' };

const STATUS_STYLE: Record<string, string> = {
  SUCCESS: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  FAILED: 'bg-red-50 text-red-700 border-red-200',
};
const STATUS_TEXT: Record<string, string> = { SUCCESS: 'Success', PENDING: 'Pending', FAILED: 'Failed' };

const Delta: React.FC<{ now: number; before: number; invert?: boolean }> = ({ now, before, invert }) => {
  if (!before && !now) return null;
  if (!before) return <span className="text-[11px] text-slate-500">new</span>;
  const pct = Math.round(((now - before) / before) * 100);
  if (pct === 0) return <span className="text-[11px] text-slate-500">0%</span>;
  const good = invert ? pct < 0 : pct > 0;
  const Icon = pct > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={`inline-flex items-center text-[11px] font-semibold ${good ? 'text-emerald-600' : 'text-red-600'}`} title="vs previous period of the same length"><Icon className="w-3 h-3" />{Math.abs(pct)}%</span>;
};

const selectCls = 'h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#1d6bf3]/40 focus:border-[#1d6bf3] min-w-0';
const Card: React.FC<{ title: string; icon: React.ReactNode; right?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ title, icon, right, children, className = '' }) => (
  <section className={`rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm ${className}`}>
    <div className="mb-3 flex items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-[15px] font-bold text-[#0b2a5b]"><span className="text-[#1d6bf3]">{icon}</span>{title}</h3>
      {right}
    </div>
    {children}
  </section>
);

interface Props {
  classes: AcademicClass[];
  onViewReceipt: (receiptNumber: string) => void;
  onOpenStudent?: (studentId: string) => void;
}

export const PaymentsDashboard: React.FC<Props> = ({ classes, onViewReceipt, onOpenStudent }) => {
  const [applied, setApplied] = useState<DashFilters>(DEFAULT_FILTERS);
  const [draft, setDraft] = useState<DashFilters>(DEFAULT_FILTERS);
  const [gran, setGran] = useState<Granularity>('daily');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(() => loadPageSize(PAGE_KEY));
  const [overview, setOverview] = useState<Overview | null>(null);
  const [rows, setRows] = useState<TxRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [receivedBy, setReceivedBy] = useState<string[]>([]);
  const [tick, setTick] = useState(0);
  const [exportOpen, setExportOpen] = useState(false);
  const [exporting, setExporting] = useState('');
  const [exportErr, setExportErr] = useState('');
  const seq = useRef(0);

  const sortedClasses = useMemo(() => [...classes].sort((a, b) => (a.numericOrder ?? 0) - (b.numericOrder ?? 0)), [classes]);
  const sectionOptions = useMemo(() => {
    const sel = sortedClasses.find((c) => c.name === draft.className);
    return sel ? sel.sections || [] : [...new Set(sortedClasses.flatMap((c) => c.sections || []))].sort();
  }, [sortedClasses, draft.className]);

  useEffect(() => { dashApi.filterOptions().then((o) => setReceivedBy(o.receivedBy)).catch(() => undefined); }, []);

  // Live refresh when a payment is recorded elsewhere.
  useRealtimeListener(['FEE_PAYMENT', 'FEE'], () => setTick((t) => t + 1));

  const load = useCallback(async () => {
    const id = ++seq.current;
    const ctl = new AbortController();
    setLoading(true); setError('');
    try {
      const [ov, tx] = await Promise.all([
        dashApi.overview(applied, gran, ctl.signal),
        dashApi.transactions(applied, page, pageSize, ctl.signal),
      ]);
      if (id !== seq.current) return; // a newer request superseded this one
      setOverview(ov); setRows(tx.rows); setTotal(tx.total);
    } catch (e: any) {
      if (id === seq.current) setError(e?.message || 'Could not load payments.');
    } finally {
      if (id === seq.current) setLoading(false);
    }
  }, [applied, gran, page, pageSize, tick]);
  useEffect(() => { load(); }, [load]);

  // Debounced search: typing filters the table without pressing Apply.
  useEffect(() => {
    const t = setTimeout(() => { if ((draft.q || '') !== (applied.q || '')) { setApplied((a) => ({ ...a, q: draft.q || undefined })); setPage(1); } }, 400);
    return () => clearTimeout(t);
  }, [draft.q]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickPreset = (range: RangePreset) => {
    const next = { ...applied, range, from: undefined, to: undefined };
    setApplied(next); setDraft((d) => ({ ...d, range, from: undefined, to: undefined })); setPage(1);
  };
  const customValid = !!draft.from && !!draft.to && draft.from <= draft.to;
  const applyAll = () => {
    if (draft.range === 'custom' && !customValid) return;
    setApplied({ ...draft }); setPage(1);
  };
  const reset = () => { setDraft(DEFAULT_FILTERS); setApplied(DEFAULT_FILTERS); setPage(1); };
  const openCustom = () => setDraft((d) => ({ ...d, range: 'custom', from: d.from || overview?.range.from, to: d.to || overview?.range.to }));

  const runExport = async (type: ReportType, format: ExportFormat) => {
    setExportOpen(false); setExportErr(''); setExporting(`${type}-${format}`);
    try { await dashApi.downloadReport(type, format, applied); }
    catch (e: any) { setExportErr(e?.message || 'Export failed.'); }
    finally { setExporting(''); }
  };

  const s = overview?.summary;
  const dateLabel = overview ? `${formatDate(overview.range.from)}${overview.range.from === overview.range.to ? '' : ` – ${formatDate(overview.range.to)}`}` : '';
  const methodSlices: Slice[] = (overview?.methods || []).map((m) => ({ label: methodLabelFor(m.method), value: m.amount, color: METHOD_COLORS[m.method] || '#94a3b8' }));
  const topMethod = overview?.methods?.[0];
  const headSlices: Slice[] = (overview?.feeHeads || []).map((h, i) => ({ label: h.label, value: h.amount, color: HEAD_COLORS[i % HEAD_COLORS.length] }));
  const headTotal = headSlices.reduce((a, b) => a + b.value, 0);
  const classBars = useMemo(() => {
    const order = new Map<string, number>(sortedClasses.map((c, i): [string, number] => [classLabel(c.name), i]));
    return [...(overview?.classes || [])].sort((a, b) => (order.get(a.label) ?? 999) - (order.get(b.label) ?? 999) || b.amount - a.amount).map((c) => ({ label: c.label, value: c.amount }));
  }, [overview, sortedClasses]);

  const kpis = s ? [
    { k: 'Total Collection', v: inr(s.totalCollection), icon: <Wallet className="w-5 h-5" />, tone: 'from-blue-50 to-white border-blue-200', ic: 'bg-[#1d6bf3] text-white', d: <Delta now={s.totalCollection} before={s.previous.totalCollection} />, hint: 'Verified receipts only' },
    { k: 'Successful Payments', v: String(s.successCount), icon: <CheckCircle2 className="w-5 h-5" />, tone: 'from-emerald-50 to-white border-emerald-200', ic: 'bg-emerald-500 text-white', d: <Delta now={s.successCount} before={s.previous.successCount} />, hint: 'Receipts issued' },
    { k: 'Pending Payments', v: String(s.pendingCount), icon: <Clock className="w-5 h-5" />, tone: 'from-amber-50 to-white border-amber-200', ic: 'bg-amber-500 text-white', d: <Delta now={s.pendingCount} before={s.previous.pendingCount} invert />, hint: s.pendingAmount ? `${inr(s.pendingAmount)} awaiting` : 'Not collected yet' },
    { k: 'Failed Payments', v: String(s.failedCount).padStart(2, '0'), icon: <XCircle className="w-5 h-5" />, tone: 'from-red-50 to-white border-red-200', ic: 'bg-red-500 text-white', d: <Delta now={s.failedCount} before={s.previous.failedCount} invert />, hint: 'Failed, cancelled or expired' },
    { k: 'Refunded Amount', v: inr(s.refundedAmount), icon: <RotateCcw className="w-5 h-5" />, tone: 'from-violet-50 to-white border-violet-200', ic: 'bg-violet-500 text-white', d: <Delta now={s.refundedAmount} before={s.previous.refundedAmount} invert />, hint: `${s.refundCount} refund${s.refundCount === 1 ? '' : 's'}` },
    { k: 'Total Transactions', v: String(s.totalTransactions), icon: <ListChecks className="w-5 h-5" />, tone: 'from-slate-50 to-white border-slate-200', ic: 'bg-[#0b2a5b] text-white', d: <Delta now={s.totalTransactions} before={s.previous.totalTransactions} />, hint: 'Success + pending + failed' },
  ] : [];

  return (
    <div className="space-y-4" data-testid="payments-dashboard">
      {/* Date filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 shadow-sm space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          {PRESETS.map((p) => (
            <button key={p.id} type="button" onClick={() => pickPreset(p.id)} aria-pressed={applied.range === p.id}
              className={`h-9 rounded-full px-3.5 text-sm font-medium border transition-colors ${applied.range === p.id ? 'bg-[#1d6bf3] border-[#1d6bf3] text-white shadow-sm' : 'bg-white border-slate-300 text-slate-700 hover:border-[#1d6bf3] hover:text-[#1d6bf3]'}`}>
              {p.label}
            </button>
          ))}
          <button type="button" onClick={openCustom} aria-pressed={draft.range === 'custom'}
            className={`h-9 rounded-full px-3.5 text-sm font-medium border ${draft.range === 'custom' ? 'border-[#1d6bf3] text-[#1d6bf3] bg-blue-50' : 'border-slate-300 text-slate-700 hover:border-[#1d6bf3]'}`}>
            Custom Range
          </button>
          {draft.range === 'custom' && (
            <div className="flex flex-wrap items-center gap-2">
              <input type="date" aria-label="From date" value={draft.from || ''} max={draft.to || undefined} onChange={(e) => setDraft({ ...draft, from: e.target.value })} className={selectCls} />
              <span className="text-slate-400">–</span>
              <input type="date" aria-label="To date" value={draft.to || ''} min={draft.from || undefined} onChange={(e) => setDraft({ ...draft, to: e.target.value })} className={selectCls} />
              {!customValid && draft.from && draft.to && <span className="text-xs text-red-600">From must be on or before To</span>}
            </div>
          )}
        </div>

        {/* Advanced filters */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-[repeat(5,minmax(0,1fr))_minmax(0,1.6fr)_auto_auto] gap-2">
          <select aria-label="Class" className={selectCls} value={draft.className || ''} onChange={(e) => setDraft({ ...draft, className: e.target.value || undefined, section: undefined })}>
            <option value="">All Classes</option>{sortedClasses.map((c) => <option key={c.id} value={c.name}>{classLabel(c.name)}</option>)}
          </select>
          <select aria-label="Section" className={selectCls} value={draft.section || ''} onChange={(e) => setDraft({ ...draft, section: e.target.value || undefined })}>
            <option value="">All Sections</option>{sectionOptions.map((x) => <option key={x} value={x}>{x}</option>)}
          </select>
          <select aria-label="Payment method" className={selectCls} value={draft.method || ''} onChange={(e) => setDraft({ ...draft, method: e.target.value || undefined })}>
            <option value="">All Payment Methods</option>{METHODS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select aria-label="Payment status" className={selectCls} value={draft.status || ''} onChange={(e) => setDraft({ ...draft, status: e.target.value || undefined })}>
            <option value="">All Status</option>{STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          <select aria-label="Received by" className={selectCls} value={draft.receivedBy || ''} onChange={(e) => setDraft({ ...draft, receivedBy: e.target.value || undefined })}>
            <option value="">All Received By</option>{receivedBy.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
          <label className="relative col-span-2 md:col-span-2 xl:col-span-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input type="search" value={draft.q || ''} onChange={(e) => setDraft({ ...draft, q: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && applyAll()}
              placeholder="Search by Receipt No., Student Name…" aria-label="Search payments" className={`${selectCls} w-full pl-9`} />
          </label>
          <button type="button" onClick={applyAll} disabled={draft.range === 'custom' && !customValid} className="h-10 inline-flex items-center justify-center gap-2 rounded-lg bg-[#0b2a5b] px-4 text-sm font-semibold text-white hover:bg-[#0a2350] disabled:opacity-50">
            <Filter className="w-4 h-4" />Apply Filter
          </button>
          <button type="button" onClick={reset} className="h-10 inline-flex items-center justify-center gap-2 rounded-lg border border-[#1d6bf3] px-4 text-sm font-semibold text-[#1d6bf3] hover:bg-blue-50">
            <RefreshCw className="w-4 h-4" />Reset
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span>{overview ? <>Showing <strong className="text-slate-700">{overview.range.label}</strong> · {dateLabel} · IST</> : 'Loading…'}</span>
          <div className="relative">
            <button type="button" onClick={() => setExportOpen((o) => !o)} disabled={!!exporting} aria-haspopup="menu" aria-expanded={exportOpen}
              className="h-9 inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-[#0b2a5b] hover:bg-slate-50 disabled:opacity-60">
              <Download className="w-4 h-4" />{exporting ? 'Preparing…' : 'Export reports'}<ChevronDown className="w-4 h-4" />
            </button>
            {exportOpen && (
              <div role="menu" className="absolute right-0 z-20 mt-1 w-72 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                {REPORTS.map(([type, label]) => (
                  <div key={type} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                    <span className="text-sm text-slate-700">{label}</span>
                    <span className="flex gap-1">
                      {(['xlsx', 'csv', 'pdf'] as ExportFormat[]).map((f) => (
                        <button key={f} role="menuitem" type="button" onClick={() => runExport(type, f)} className="rounded-md border border-slate-300 px-2 py-0.5 text-[11px] font-bold uppercase text-[#1d6bf3] hover:bg-blue-50">{f === 'xlsx' ? 'Excel' : f}</button>
                      ))}
                    </span>
                  </div>
                ))}
                <p className="px-2 pt-1 text-[11px] text-slate-400">Exports use the filters currently applied.</p>
              </div>
            )}
          </div>
        </div>
        {exportErr && <div role="alert" className="text-sm text-red-600">{exportErr}</div>}
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4" />{error}</span>
          <button type="button" onClick={load} className="font-semibold underline">Retry</button>
        </div>
      )}

      {/* KPI cards */}
      <div className={`grid grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 gap-3 ${loading && !overview ? 'animate-pulse' : ''}`} aria-busy={loading}>
        {(kpis.length ? kpis : Array.from({ length: 6 }, () => null)).map((c, i) => c ? (
          <div key={c.k} className={`rounded-2xl border bg-gradient-to-br p-3.5 shadow-sm ${c.tone} ${loading ? 'opacity-70' : ''}`}>
            <div className="flex items-start gap-3">
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${c.ic}`}>{c.icon}</span>
              <div className="min-w-0">
                <div className="truncate text-xs font-medium text-slate-600">{c.k}</div>
                <div className="flex items-baseline gap-2"><span className="text-xl font-bold tabular-nums text-[#0b2a5b]">{c.v}</span>{c.d}</div>
                <div className="truncate text-[11px] text-slate-500">{c.hint}</div>
              </div>
            </div>
          </div>
        ) : <div key={i} className="h-[88px] rounded-2xl bg-slate-100" />)}
      </div>

      {/* Analytics */}
      <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
        <Card className="xl:col-span-3" title="Collection Trend" icon={<TrendingUp className="w-5 h-5" />}
          right={<div className="inline-flex rounded-lg border border-slate-200 p-0.5 text-xs font-semibold" role="group" aria-label="Trend granularity">
            {(['daily', 'weekly', 'monthly'] as Granularity[]).map((g) => (
              <button key={g} type="button" onClick={() => setGran(g)} aria-pressed={gran === g} className={`rounded-md px-3 py-1 capitalize ${gran === g ? 'bg-[#1d6bf3] text-white' : 'text-slate-600 hover:bg-slate-100'}`}>{g}</button>
            ))}
          </div>}>
          {overview?.trend.length && overview.summary.totalCollection > 0 ? <TrendChart points={overview.trend} /> : <Empty loading={loading} text="No collection in this period." />}
        </Card>
        <Card className="xl:col-span-2" title="Payment Method Distribution" icon={<PieChart className="w-5 h-5" />}>
          {methodSlices.length ? (
            <div className="flex flex-col sm:flex-row xl:flex-col 2xl:flex-row items-center gap-4">
              <Donut slices={methodSlices} centerTop={`${Math.round(topMethod?.percent || 0)}%`} centerBottom={topMethod ? methodLabelFor(topMethod.method).replace(/ \(.*\)/, '') : ''} />
              <ul className="w-full space-y-2 text-sm">
                {overview!.methods.map((m) => (
                  <li key={m.method} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-slate-700"><i className="h-2.5 w-2.5 rounded-full" style={{ background: METHOD_COLORS[m.method] || '#94a3b8' }} />{methodLabelFor(m.method)}</span>
                    <span className="tabular-nums font-semibold text-slate-800">{inr(m.amount)} <span className="ml-1 text-xs font-normal text-slate-500">{Math.round(m.percent)}%</span></span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <Empty loading={loading} text="No payments to show." />}
        </Card>
        <Card className="xl:col-span-2" title="Class-wise Collection" icon={<GraduationCap className="w-5 h-5" />}>
          {classBars.length ? <Bars items={classBars} /> : <Empty loading={loading} text="No class data in this period." />}
        </Card>
        <Card className="xl:col-span-3" title="Fee Head Breakdown" icon={<Layers className="w-5 h-5" />}>
          {headSlices.length ? (
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <Donut slices={headSlices} centerTop={inrCompact(headTotal)} centerBottom="Collected" />
              <ul className="w-full space-y-2 text-sm">
                {headSlices.map((h) => (
                  <li key={h.label} className="flex items-center justify-between gap-3">
                    <span className="flex items-center gap-2 text-slate-700"><i className="h-2.5 w-2.5 rounded-full" style={{ background: h.color }} />{h.label}</span>
                    <span className="tabular-nums font-semibold text-slate-800">{inr(h.value)} <span className="ml-1 text-xs font-normal text-slate-500">{headTotal ? Math.round((h.value / headTotal) * 100) : 0}%</span></span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <Empty loading={loading} text="No fee heads in this period." />}
        </Card>
      </div>

      {/* Transactions */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 py-3 sm:px-5">
          <h3 className="flex items-center gap-2 text-[15px] font-bold text-[#0b2a5b]"><ListChecks className="w-5 h-5 text-[#1d6bf3]" />Transactions</h3>
          <span className="text-xs text-slate-500">{total.toLocaleString('en-IN')} found</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead className="bg-slate-50 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">
              <tr>{['#', 'Receipt No.', 'Student', 'Adm. No.', 'Class', 'Date', 'Fee Head', 'Method', 'Amount', 'Received By', 'Status', 'Actions'].map((h) => <th key={h} className={`px-3 py-2.5 ${h === 'Amount' ? 'text-right' : ''}`}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r, i) => (
                <tr key={`${r.receiptNumber || r.orderId}-${i}`} className="hover:bg-blue-50/40">
                  <td className="px-3 py-2.5 text-slate-400 tabular-nums">{(page - 1) * pageSize + i + 1}</td>
                  <td className="px-3 py-2.5 font-medium text-slate-800 whitespace-nowrap">{r.receiptNumber || <span className="text-slate-400" title={r.orderId}>No receipt</span>}</td>
                  <td className="px-3 py-2.5">
                    {onOpenStudent && r.studentId ? <button type="button" onClick={() => onOpenStudent(r.studentId!)} className="font-medium text-[#1d6bf3] hover:underline text-left">{r.studentName}</button> : <span className="font-medium text-slate-800">{r.studentName}</span>}
                  </td>
                  <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{r.admissionNumber || '—'}</td>
                  <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{classLabel(r.className, r.section) || '—'}</td>
                  <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{formatDate(r.date)}</td>
                  <td className="px-3 py-2.5 text-slate-600">{r.feeHead || '—'}</td>
                  <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{methodLabelFor(r.method)}</td>
                  <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-slate-900">{inr(r.amount)}</td>
                  <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">{r.receivedBy || '—'}</td>
                  <td className="px-3 py-2.5"><span className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[r.status]}`}>{STATUS_TEXT[r.status]}</span></td>
                  <td className="px-3 py-2.5">
                    {r.source === 'RECEIPT' && r.receiptNumber && r.status === 'SUCCESS' ? (
                      <span className="flex gap-1">
                        <button type="button" onClick={() => onViewReceipt(r.receiptNumber)} title="View receipt" aria-label={`View receipt ${r.receiptNumber}`} className="rounded-md p-1.5 text-[#1d6bf3] hover:bg-blue-50"><Eye className="w-4 h-4" /></button>
                        <button type="button" onClick={() => onViewReceipt(r.receiptNumber)} title="Print receipt" aria-label={`Print receipt ${r.receiptNumber}`} className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"><Printer className="w-4 h-4" /></button>
                      </span>
                    ) : <span className="text-slate-300">—</span>}
                  </td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={12} className="px-4 py-12 text-center text-slate-500">{loading ? 'Loading payments…' : 'No payments match these filters.'}</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <Pager total={total} page={page} pageSize={pageSize} onPage={setPage} onPageSize={(n) => { setPageSize(n); savePageSize(PAGE_KEY, n); setPage(1); }} noun="payments" />
      </section>
    </div>
  );
};

const Empty: React.FC<{ loading: boolean; text: string }> = ({ loading, text }) => (
  <div className="flex h-40 items-center justify-center text-sm text-slate-500">{loading ? 'Loading…' : text}</div>
);

function methodLabelFor(m: string): string {
  return m === 'ONLINE' ? 'Online (gateway)' : methodLabel(m) || m;
}
function inrCompact(n: number): string {
  return n >= 100000 ? `₹${+(n / 100000).toFixed(2)}L` : inr(n);
}
