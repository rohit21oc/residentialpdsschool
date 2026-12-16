import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { PersonAvatar } from './PersonAvatar';
import { filterTeachers, teacherSubtitle, type PickableTeacher } from '../../utils/teacherSearch';

interface Props {
  teachers: PickableTeacher[];
  /** The chosen teacher's id ('' when none). */
  value: string;
  onChange: (teacherId: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * A drop-in replacement for a teacher <select>: each teacher shows with their round photo (initials when there is
 * none), name, employee ID and designation / department, and the list can be searched by any of those.
 * Arrow keys move, Enter picks, Escape closes.
 */
export const TeacherSearchPicker: React.FC<Props> = ({ teachers, value, onChange, disabled, placeholder = 'Select teacher' }) => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [hi, setHi] = useState(0);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();

  const selected = useMemo(() => teachers.find((t) => t.id === value), [teachers, value]);
  const results = useMemo(() => filterTeachers(teachers, q), [teachers, q]);

  // Opening starts on the current teacher; typing starts on the best match.
  useEffect(() => {
    if (!open) return;
    const at = q.trim() ? 0 : Math.max(0, results.findIndex((t) => t.id === value));
    setHi(at);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, q]);
  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  useEffect(() => {
    // keep the highlighted row visible while arrowing through a long list
    (listRef.current?.querySelector('[aria-selected="true"]') as HTMLElement | null)?.scrollIntoView?.({ block: 'nearest' });
  }, [hi, open]);

  const pick = (t: PickableTeacher) => {
    onChange(t.id);
    setOpen(false);
    setQ('');
  };

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={selected ? `Assigned teacher: ${selected.name}` : 'Choose a teacher'}
        className="w-full flex items-center gap-3 px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-left focus:ring-2 focus:ring-blue-600 focus:outline-hidden disabled:opacity-60"
      >
        {selected ? (
          <>
            <PersonAvatar name={selected.name} photo={selected.photo} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900 truncate">{selected.name}</span>
              <span className="block text-xs text-slate-500 truncate">
                {[selected.employeeId, teacherSubtitle(selected)].filter(Boolean).join(' · ')}
              </span>
            </span>
          </>
        ) : (
          <span className="flex-1 text-slate-500 font-semibold">{placeholder}</span>
        )}
        <ChevronDown className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>

      {open && (
        <div className="absolute z-50 mt-1 w-full rounded-xl border border-slate-200 bg-white shadow-xl">
          <div className="flex items-center gap-2 px-3 border-b border-slate-100">
            <Search className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setHi((h) => Math.min(h + 1, results.length - 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setHi((h) => Math.max(h - 1, 0));
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (results[hi]) pick(results[hi]);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation(); // do not close the whole dialog
                  setOpen(false);
                } else if (e.key === 'Tab') setOpen(false);
              }}
              placeholder="Search by name, employee ID or subject"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-autocomplete="list"
              className="flex-1 min-w-0 py-2.5 text-sm bg-transparent focus:outline-none"
            />
            {q && (
              <button type="button" onClick={() => { setQ(''); inputRef.current?.focus(); }} className="p-1 rounded-md text-slate-400 hover:text-slate-700" aria-label="Clear search">
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <div id={listId} ref={listRef} role="listbox" className="max-h-64 overflow-y-auto">
            {results.length === 0 ? (
              <p className="px-4 py-3 text-sm text-slate-500">No teacher matches “{q.trim()}”.</p>
            ) : (
              results.map((t, i) => (
                <button
                  key={t.id}
                  type="button"
                  role="option"
                  aria-selected={i === hi}
                  onMouseEnter={() => setHi(i)}
                  onClick={() => pick(t)}
                  className={`w-full text-left flex items-center gap-3 px-3 py-2 ${i === hi ? 'bg-blue-50' : 'hover:bg-slate-50'}`}
                >
                  <PersonAvatar name={t.name} photo={t.photo} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-slate-900 truncate">{t.name}</span>
                    <span className="block text-xs text-slate-500 truncate">
                      {t.employeeId && <span className="font-mono font-semibold text-slate-600">{t.employeeId}</span>}
                      {t.employeeId && teacherSubtitle(t) ? ' · ' : ''}
                      {teacherSubtitle(t)}
                    </span>
                  </span>
                  {t.id === value && <span className="text-xs font-bold text-blue-700 shrink-0">Selected</span>}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
