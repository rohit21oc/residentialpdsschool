import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Rows-per-page choices used by long lists. */
export const PAGE_SIZE_OPTIONS = [20, 40, 50, 100];

/** Reads / saves a list's rows-per-page choice in the browser (falls back to 20). */
export function loadPageSize(key: string): number {
  try {
    const v = Number(localStorage.getItem(key));
    return PAGE_SIZE_OPTIONS.includes(v) ? v : 20;
  } catch {
    return 20;
  }
}
export function savePageSize(key: string, n: number) {
  try {
    localStorage.setItem(key, String(n));
  } catch {
    /* not saved */
  }
}

interface PagerProps {
  total: number;
  page: number;
  pageSize: number;
  onPage: (p: number) => void;
  onPageSize: (n: number) => void;
  /** e.g. "invoices" */
  noun?: string;
}

/** "Showing 1–20 of 700 · Rows [20] · « Prev Page 1 of 35 Next »" */
export const Pager: React.FC<PagerProps> = ({ total, page, pageSize, onPage, onPageSize, noun = 'rows' }) => {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const p = Math.min(Math.max(1, page), pageCount);
  const btn = 'px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40 inline-flex items-center gap-1';
  return (
    <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
      <span>
        {total > 0 ? (
          <>
            Showing <strong className="text-slate-800">{(p - 1) * pageSize + 1}–{Math.min(p * pageSize, total)}</strong> of <strong className="text-slate-800">{total}</strong> {noun}
          </>
        ) : (
          <>No {noun}</>
        )}
      </span>
      <nav className="flex flex-wrap items-center gap-2" aria-label={`${noun} pages`}>
        <label className="flex items-center gap-1.5">
          <span>Rows</span>
          <select value={pageSize} onChange={(e) => onPageSize(Number(e.target.value))} className="px-2 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-semibold text-slate-800" aria-label="Rows per page">
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <button type="button" onClick={() => onPage(1)} disabled={p <= 1} className={btn} aria-label="First page">
          «
        </button>
        <button type="button" onClick={() => onPage(p - 1)} disabled={p <= 1} className={btn}>
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <span className="px-1 font-semibold text-slate-800 whitespace-nowrap">
          Page {p} of {pageCount}
        </span>
        <button type="button" onClick={() => onPage(p + 1)} disabled={p >= pageCount} className={btn}>
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => onPage(pageCount)} disabled={p >= pageCount} className={btn} aria-label="Last page">
          »
        </button>
      </nav>
    </div>
  );
};
