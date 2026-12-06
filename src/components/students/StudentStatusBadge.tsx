import React from 'react';
import { StudentStatus } from '../../types';
import { STATUS_LABELS, normalizeStatus } from '../../utils/studentStatus';

/** Colour classes for each status badge (same palette the Students module already used). */
export const STATUS_BADGE_CLASS: Record<StudentStatus, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  ADMITTED: 'bg-sky-50 text-sky-800 border-sky-200',
  ON_LEAVE: 'bg-blue-50 text-blue-800 border-blue-200',
  SUSPENDED: 'bg-amber-50 text-amber-800 border-amber-200',
  WITHDRAWN: 'bg-rose-50 text-rose-800 border-rose-200',
  INACTIVE: 'bg-slate-100 text-slate-700 border-slate-300',
  GRADUATED: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  TRANSFERRED: 'bg-purple-50 text-purple-800 border-purple-200',
};

export function statusBadgeClass(status?: string): string {
  const s = normalizeStatus(status) as StudentStatus | null;
  return STATUS_BADGE_CLASS[s || 'ACTIVE'] || STATUS_BADGE_CLASS.ACTIVE;
}

export function statusLabel(status?: string): string {
  const s = normalizeStatus(status);
  return s ? STATUS_LABELS[s] : String(status || 'Active');
}

interface Props {
  status?: string;
  /** Shown on hover, e.g. the suspension end date. */
  title?: string;
  className?: string;
}

export const StudentStatusBadge: React.FC<Props> = ({ status, title, className = '' }) => (
  <span
    title={title}
    className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wide border ${statusBadgeClass(status)} ${className}`}
  >
    {statusLabel(status)}
  </span>
);

export default StudentStatusBadge;
