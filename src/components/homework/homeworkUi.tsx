import React from 'react';
import { Archive, BookOpen, Calculator, CalendarClock, CheckCircle2, FlaskConical, Globe2, Languages, Laptop, Palette, PenLine, Music, Trophy, Atom, Landmark, Paperclip } from 'lucide-react';
import { Homework } from '../../types';
import { homeworkRowState } from '../../utils/homeworkLifecycle';
import { fileUploadService } from '../../services/fileUploadService';
import { formatDisplayDate } from '../../utils/parentPortalRules';

/**
 * Presentation pieces shared by the Teacher, Student and Parent homework screens, so the three designs
 * look the same (navy / royal blue / gold) and the status words never drift apart.
 */

export type HomeworkTab = 'ALL' | 'ACTIVE' | 'PENDING' | 'DUE_TODAY' | 'COMPLETED' | 'ARCHIVED';

/** What a card shows. Completed = due time reached (automatic); Archived = hand-archived. */
export type CardStatus = 'ACTIVE' | 'DUE_TODAY' | 'COMPLETED' | 'ARCHIVED';

export const cardStatus = (h: Homework): CardStatus => {
  const state = h.state || homeworkRowState(h, Date.now());
  if (state === 'ARCHIVED') return h.completed || (h.archived !== true) ? 'COMPLETED' : 'ARCHIVED';
  return state === 'DUE_TODAY' ? 'DUE_TODAY' : 'ACTIVE';
};

export const STATUS_PILL: Record<CardStatus, { label: string; cls: string; dot: string; edge: string }> = {
  ACTIVE: { label: 'Active', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500', edge: 'border-l-emerald-500' },
  DUE_TODAY: { label: 'Due Today', cls: 'bg-amber-50 text-amber-900 border-amber-200', dot: 'bg-[#D9A441]', edge: 'border-l-[#D9A441]' },
  COMPLETED: { label: 'Completed', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-600', edge: 'border-l-emerald-600' },
  ARCHIVED: { label: 'Archived', cls: 'bg-slate-100 text-slate-700 border-slate-200', dot: 'bg-slate-400', edge: 'border-l-slate-400' },
};

export const StatusPill: React.FC<{ status: CardStatus }> = ({ status }) => {
  const ui = STATUS_PILL[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[11px] font-bold px-2.5 py-1 rounded-full border whitespace-nowrap ${ui.cls}`}>
      {status === 'COMPLETED' ? <CheckCircle2 className="w-3 h-3" aria-hidden="true" /> : <span className={`w-1.5 h-1.5 rounded-full ${ui.dot}`} aria-hidden="true" />}
      {ui.label}
    </span>
  );
};

/** Subject -> icon, by name only (no stored data is changed). Falls back to a book. */
export const SubjectIcon: React.FC<{ name?: string; className?: string }> = ({ name, className = 'w-5 h-5' }) => {
  const n = String(name || '').toLowerCase();
  const Icon =
    /math/.test(n) ? Calculator
    : /computer|it\b|coding/.test(n) ? Laptop
    : /science|chem|bio|physic|lab/.test(n) ? (/physic/.test(n) ? Atom : FlaskConical)
    : /essay|writing|compos/.test(n) ? PenLine
    : /hindi|english|sanskrit|urdu|grammar|language/.test(n) ? Languages
    : /social|history|civics|geograph|evs/.test(n) ? (/geograph|evs/.test(n) ? Globe2 : Landmark)
    : /art|draw|craft/.test(n) ? Palette
    : /music|dance/.test(n) ? Music
    : /sport|games|physical/.test(n) ? Trophy
    : BookOpen;
  return <Icon className={className} aria-hidden="true" />;
};

/** Pill-shaped tab bar: All / Active / Pending / Completed / Archived (teacher) and the learner variant. */
export const TabBar: React.FC<{
  tabs: { id: HomeworkTab; label: string; count?: number }[];
  value: HomeworkTab;
  onChange: (t: HomeworkTab) => void;
}> = ({ tabs, value, onChange }) => (
  <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1" role="tablist" aria-label="Homework status">
    {tabs.map((t) => {
      const on = t.id === value;
      return (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={on}
          onClick={() => onChange(t.id)}
          className={`shrink-0 min-h-[40px] px-4 rounded-full border text-sm font-semibold transition-colors ${
            on ? 'bg-[#184A9A] border-[#184A9A] text-white shadow-sm' : 'bg-white border-slate-200 text-slate-800 hover:border-[#184A9A]/40'
          }`}
        >
          {t.label}
          {typeof t.count === 'number' && <span className={`ml-1.5 text-[11px] font-bold ${on ? 'text-white/80' : 'text-slate-500'}`}>{t.count}</span>}
        </button>
      );
    })}
  </div>
);

export const StatTile: React.FC<{
  label: string;
  value: number | string;
  tone: 'blue' | 'amber' | 'green' | 'red' | 'slate';
  icon: React.ReactNode;
  onClick?: () => void;
  active?: boolean;
}> = ({ label, value, tone, icon, onClick, active }) => {
  const tones = {
    blue: ['bg-blue-50', 'text-[#184A9A]', 'border-[#184A9A]'],
    amber: ['bg-amber-50', 'text-amber-600', 'border-[#D9A441]'],
    green: ['bg-emerald-50', 'text-emerald-600', 'border-emerald-500'],
    red: ['bg-rose-50', 'text-rose-600', 'border-rose-400'],
    slate: ['bg-slate-50', 'text-slate-600', 'border-[#0B1F4B]'],
  }[tone];
  const body = (
    <>
      <span className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 bg-white/80 ${tones[1]}`}>{icon}</span>
      <span className="text-2xl font-extrabold text-[#0B1F4B] leading-none">{value}</span>
      <span className="text-xs font-semibold text-slate-700 text-center leading-tight">{label}</span>
    </>
  );
  const cls = `rounded-2xl border-b-4 ${tones[2]} ${tones[0]} p-3 flex flex-col items-center justify-center gap-1.5 min-h-[104px] shadow-xs transition ${active ? 'ring-2 ring-[#184A9A]/30' : ''}`;
  return onClick ? (
    <button type="button" onClick={onClick} aria-pressed={!!active} className={`${cls} hover:brightness-[0.98]`}>{body}</button>
  ) : (
    <div className={cls}>{body}</div>
  );
};

export const StatIcons = { CheckCircle2, CalendarClock, Archive, BookOpen };

/** Attachment chip: a link when the file is stored, plain text otherwise. View-only: it only opens the file. */
export const AttachmentChip: React.FC<{ h: Homework }> = ({ h }) => {
  if (!h.attachmentName) return null;
  const size = h.attachmentSize ? ` (${h.attachmentSize >= 1048576 ? `${(h.attachmentSize / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(h.attachmentSize / 1024))} KB`})` : '';
  const inner = (
    <>
      <Paperclip className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span className="truncate">{h.attachmentName}{size}</span>
    </>
  );
  return h.attachmentFileKey ? (
    <a href={fileUploadService.getFileUrl(h.attachmentFileKey)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#184A9A] hover:underline max-w-full">
      {inner}
    </a>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 max-w-full">{inner}</span>
  );
};

export const DateLine: React.FC<{ h: Homework; /** Parent / student screens: the due date goes on its own line below. */ stacked?: boolean }> = ({ h, stacked }) => (
  <div className={stacked ? 'flex flex-col items-start gap-y-1 text-xs text-slate-700' : 'flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-700'}>
    <span className="inline-flex items-center gap-1.5">
      <CalendarClock className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
      Assigned: {formatDisplayDate(h.assignedDate)}
    </span>
    {!stacked && <span className="text-slate-300" aria-hidden="true">|</span>}
    <span className="inline-flex items-center gap-1.5 text-rose-700 font-semibold">
      <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
      Due: {formatDisplayDate(h.dueDate)}
    </span>
  </div>
);

/** Read-only details dialog shared by all three roles (no submit, upload or submissions anywhere). */
export const HomeworkDetailsDialog: React.FC<{ h: Homework | null; onClose: () => void; showClass?: boolean }> = ({ h, onClose, showClass }) => {
  if (!h) return null;
  const st = cardStatus(h);
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="hw-detail-title" onClick={onClose}>
      <div className="bg-white w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-2xl sm:rounded-2xl shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="bg-[#0B1F4B] text-white px-5 py-4 rounded-t-2xl flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-[#D9A441]">{h.subjectName || 'Subject'}{showClass ? ` · ${h.className} ${h.section}` : ''}</p>
            <h2 id="hw-detail-title" className="text-base font-bold mt-0.5 break-words">{h.title}</h2>
          </div>
          <StatusPill status={st} />
        </div>
        <div className="p-5 space-y-4 text-sm">
          <div>
            <p className="text-[11px] font-bold uppercase text-slate-500">Instructions</p>
            <p className="mt-1 text-slate-800 whitespace-pre-line break-words">{h.instructions || 'No instructions were added.'}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div><dt className="font-bold text-slate-500">Assigned</dt><dd className="text-slate-900 font-semibold mt-0.5">{formatDisplayDate(h.assignedDate)}</dd></div>
            <div><dt className="font-bold text-slate-500">Due</dt><dd className="text-slate-900 font-semibold mt-0.5">{formatDisplayDate(h.dueDate)}</dd></div>
            <div><dt className="font-bold text-slate-500">Teacher</dt><dd className="text-slate-900 font-semibold mt-0.5">{h.teacherName || '—'}</dd></div>
            <div><dt className="font-bold text-slate-500">Class</dt><dd className="text-slate-900 font-semibold mt-0.5">{h.className} {h.section}</dd></div>
          </dl>
          {h.attachmentName && (
            <div>
              <p className="text-[11px] font-bold uppercase text-slate-500 mb-1">Attachment</p>
              <AttachmentChip h={h} />
            </div>
          )}
          {h.state === 'ARCHIVED' && h.autoDeleteOn && (
            <p className="text-[11px] text-slate-500">Kept in the archive until {formatDisplayDate(h.autoDeleteOn)}, then removed.</p>
          )}
        </div>
        <div className="px-5 pb-5">
          <button type="button" onClick={onClose} className="w-full min-h-[44px] rounded-xl bg-[#184A9A] hover:bg-[#0B1F4B] text-white text-sm font-bold">Close</button>
        </div>
      </div>
    </div>
  );
};
