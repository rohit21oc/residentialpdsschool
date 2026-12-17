import React, { useEffect, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { api } from '../../services/api';
import { classLabel } from '../../utils/classLabel';
import { isAttendanceEligible } from '../../utils/academicSession';

interface ClassAttendanceChecklistProps {
  /** Bump this number to recompute (Dashboard passes its realtime revision). */
  revision?: number;
  /** When false the rows are shown read-only (user cannot open the Attendance module). */
  canOpen?: boolean;
  /** Day to show (YYYY-MM-DD). Omit for today. */
  date?: string;
  onOpenClass: (classId: string, section: string, date: string) => void;
}

/** Today's date in India (YYYY-MM-DD). */
const todayIST = (): string => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });

const norm = (v: unknown) => String(v ?? '').trim().toUpperCase();

/**
 * Compact 2-column "class-wise attendance status" list for the Dashboard.
 * Status is derived on the fly from the existing attendance records for today.
 * A class-section is "done" only when EVERY active student of it has a record today;
 * a partly marked class shows how many students are left.
 * Active students who do not belong to any listed class-section (so no teacher can ever mark them)
 * are shown in their own row. Nothing is stored; at midnight (IST) every class is pending again.
 */
export const ClassAttendanceChecklist: React.FC<ClassAttendanceChecklistProps> = ({
  revision = 0,
  canOpen = true,
  date,
  onOpenClass,
}) => {
  const [today, setToday] = useState<string>(todayIST);
  // The day shown: the chosen day, or today (which rolls over by itself at midnight).
  const viewDate = date || today;
  const isToday = viewDate === today;
  // Bumped when the records of a past day have been loaded into the cache.
  const [loadedTick, setLoadedTick] = useState(0);

  // Past days may not be in the phone/browser cache yet: load that day's records, then recompute.
  useEffect(() => {
    if (isToday) return;
    let ok = true;
    api.fetchAttendance({ date: viewDate }).then(() => {
      if (ok) setLoadedTick((n) => n + 1);
    });
    return () => {
      ok = false;
    };
  }, [viewDate, isToday]);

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

  const { rows, orphanLeft, totalLeft } = useMemo(() => {
    const currentSession = api.getActiveAcademicSession().name;
    // ACTIVE and enrolled in the current session: students promoted into a later session are not expected today.
    const activeStudents = api.getStudents().filter((s) => s.status === 'ACTIVE' && isAttendanceEligible(s, currentSession));
    const classes = api
      .getActiveClasses()
      .filter((c) => c.status === 'ACTIVE' && (c as any).isActive !== false)
      .sort((a, b) => (a.numericOrder || 0) - (b.numericOrder || 0));

    // Students with a record dated today (holiday markers are not attendance).
    const markedIds = new Set<string>();
    for (const a of api.getAttendance(undefined, undefined, viewDate)) {
      if (String(a.status).toUpperCase() === 'HOLIDAY') continue;
      markedIds.add(a.studentId);
    }

    const sectionsOf = (cls: (typeof classes)[number]): string[] =>
      cls.detailedSections && cls.detailedSections.length > 0
        ? cls.detailedSections.filter((ds) => (ds.status || 'ACTIVE') === 'ACTIVE').map((ds) => ds.name)
        : cls.sections && cls.sections.length > 0
          ? cls.sections
          : ['A'];

    // Every listed class-section starts empty; students are dropped into the one they belong to.
    const bucket = new Map<string, { classId: string; section: string; label: string; total: number; marked: number }>();
    const order: string[] = [];
    for (const cls of classes) {
      for (const sec of sectionsOf(cls)) {
        const key = `${cls.id}|${norm(sec)}`;
        bucket.set(key, { classId: cls.id, section: sec, label: `${classLabel(cls.name)}-${sec}`, total: 0, marked: 0 });
        order.push(key);
      }
    }

    let orphanLeft = 0;
    for (const s of activeStudents) {
      const cls = classes.find((c) => c.id === s.classId || c.name === s.className);
      // A student with no section counts as "A" (same rule the attendance screens use).
      const key = cls ? `${cls.id}|${norm(s.section || 'A')}` : '';
      const b = key ? bucket.get(key) : undefined;
      if (!b) {
        if (!markedIds.has(s.id)) orphanLeft++;
        continue;
      }
      b.total++;
      if (markedIds.has(s.id)) b.marked++;
    }

    const rows = order
      .map((k) => bucket.get(k)!)
      .filter((b) => b.total > 0)
      .map((b) => ({ ...b, key: `${b.classId}|${norm(b.section)}`, left: b.total - b.marked, done: b.marked >= b.total }));
    const totalLeft = rows.reduce((n, r) => n + r.left, 0) + orphanLeft;
    return { rows, orphanLeft, totalLeft };
  }, [revision, viewDate, loadedTick]);

  if (rows.length === 0 && orphanLeft === 0) return null;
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
          const partial = !r.done && r.marked > 0;
          const text = (
            <>
              <span className="truncate">{r.label}</span>
              {partial && <span className="shrink-0 text-[10px] font-semibold text-amber-700">{r.left} left</span>}
            </>
          );
          if (!canOpen) {
            return (
              <div
                key={r.key}
                className={`flex items-center gap-2 px-1.5 py-1 text-xs ${r.done ? 'text-slate-800 font-medium' : 'text-slate-500'}`}
              >
                {box}
                {text}
              </div>
            );
          }
          // Every class opens its attendance page: pending ones to mark, completed ones to view / edit.
          return (
            <button
              key={r.key}
              type="button"
              onClick={() => onOpenClass(r.classId, r.section, viewDate)}
              title={r.done ? `Open ${r.label} attendance (view / edit)` : `Mark attendance for ${r.label}`}
              className={`flex items-center gap-2 px-1.5 py-1 rounded-md text-xs hover:bg-emerald-50 hover:text-emerald-800 cursor-pointer text-left transition-colors ${r.done ? 'text-slate-800 font-medium' : 'text-slate-700'}`}
            >
              {box}
              {text}
            </button>
          );
        })}
      </div>
      {orphanLeft > 0 && (
        <p className="mt-2 text-[11px] leading-snug text-amber-800 bg-amber-50 border border-amber-200/70 rounded-lg px-2 py-1.5">
          {orphanLeft} active student{orphanLeft === 1 ? '' : 's'} not in any class section listed here (class or section
          missing/mismatched), so no teacher can mark them. Fix their class/section in Students.
        </p>
      )}
      {totalLeft > 0 && (
        <p className="mt-1.5 text-[11px] text-slate-500">
          {totalLeft} students {isToday ? 'still unmarked today' : `were unmarked on ${viewDate}`}.
        </p>
      )}
    </div>
  );
};
