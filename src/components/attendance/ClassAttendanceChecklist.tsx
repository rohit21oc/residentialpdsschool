import React, { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { api } from '../../services/api';
import { classLabel } from '../../utils/classLabel';

interface ClassAttendanceChecklistProps {
  /** Bump this number to recompute (Dashboard passes its realtime revision). */
  revision?: number;
  /** When false the rows are shown read-only (user cannot open the Attendance module). */
  canOpen?: boolean;
  onOpenClass: (classId: string, section: string) => void;
}

/** Today's date in India (YYYY-MM-DD). */
const todayIST = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();

/**
 * Compact 2-column "class-wise attendance status" list for the Dashboard.
 * Status is derived on the fly from the existing attendance records for today
 * (a class-section is "done" once it has at least one record dated today).
 * Nothing is stored; at midnight (IST) the date changes and every class is pending again.
 */
export const ClassAttendanceChecklist: React.FC<ClassAttendanceChecklistProps> = ({
  revision = 0,
  canOpen = true,
  onOpenClass,
}) => {
  const [today, setToday] = useState<string>(todayIST);

  // Roll over automatically when the day changes (tab left open overnight).
  useEffect(() => {
    const tick = () => setToday((prev) => {
      const now = todayIST();
      return now !== prev ? now : prev;
    });
    const id = window.setInterval(tick, 60_000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, []);

  const rows = useMemo(() => {
    const activeStudents = api.getStudents().filter((s) => s.status === 'ACTIVE');
    const classes = api
      .getActiveClasses()
      .filter((c) => c.status === 'ACTIVE' && (c as any).isActive !== false && c.name !== 'ELP')
      .sort((a, b) => (a.numericOrder || 0) - (b.numericOrder || 0));

    // Class-sections that actually have active students.
    const hasStudents = new Set<string>();
    for (const s of activeStudents) {
      const cls = classes.find((c) => c.id === s.classId || c.name === s.className);
      if (cls) hasStudents.add(`${cls.id}|${norm(s.section)}`);
    }

    // Class-sections with an attendance record dated today (holiday markers are not attendance).
    const marked = new Set<string>();
    for (const a of api.getAttendance(undefined, undefined, today)) {
      if (String(a.status).toUpperCase() === 'HOLIDAY') continue;
      marked.add(`${a.classId}|${norm(a.section)}`);
    }

    const list: { key: string; classId: string; section: string; label: string; done: boolean }[] = [];
    for (const cls of classes) {
      const sections =
        cls.detailedSections && cls.detailedSections.length > 0
          ? cls.detailedSections.filter((ds) => (ds.status || 'ACTIVE') === 'ACTIVE').map((ds) => ds.name)
          : cls.sections && cls.sections.length > 0
            ? cls.sections
            : ['A'];
      for (const sec of sections) {
        const key = `${cls.id}|${norm(sec)}`;
        if (!hasStudents.has(key)) continue;
        list.push({
          key,
          classId: cls.id,
          section: sec,
          label: `${classLabel(cls.name)}-${sec}`,
          done: marked.has(key),
        });
      }
    }
    return list;
  }, [revision, today]);

  if (rows.length === 0) return null;
  const doneCount = rows.filter((r) => r.done).length;

  return (
    <div className="mt-4 rounded-xl border border-slate-200/90 bg-slate-50/60 p-3">
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs font-bold text-slate-800">Classes Attendance Status</span>
        <span className="text-[11px] font-semibold text-slate-500">
          {doneCount}/{rows.length} done
        </span>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 max-h-52 overflow-y-auto pr-1">
        {rows.map((r) => {
          const box = r.done ? (
            <span className="w-4 h-4 shrink-0 rounded bg-emerald-600 flex items-center justify-center">
              <Check className="w-3 h-3 text-white" strokeWidth={3} />
            </span>
          ) : (
            <span className="w-4 h-4 shrink-0 rounded border border-slate-300 bg-white" />
          );
          if (r.done || !canOpen) {
            return (
              <div
                key={r.key}
                className={`flex items-center gap-2 px-1.5 py-1 text-xs ${r.done ? 'text-slate-800 font-medium' : 'text-slate-500'}`}
              >
                {box}
                <span className="truncate">{r.label}</span>
              </div>
            );
          }
          return (
            <button
              key={r.key}
              type="button"
              onClick={() => onOpenClass(r.classId, r.section)}
              title={`Mark attendance for ${r.label}`}
              className="flex items-center gap-2 px-1.5 py-1 rounded-md text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer text-left transition-colors"
            >
              {box}
              <span className="truncate">{r.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
