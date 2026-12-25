import React, { useState } from 'react';
import { Clock, Plus } from 'lucide-react';
import type { ExamScheduleItem } from '../../types';
import { ExamShift, hasShiftName, MAX_SHIFT_NAME, normalizeShiftName, shiftTimingsDiffer } from '../../utils/examShift';

interface ExamShiftPanelProps {
  shifts: ExamShift[];
  schedule: ExamScheduleItem[];
  onAdd: (name: string) => void;
  onRetime: (name: string, field: 'startTime' | 'endTime', value: string) => void;
  onApply: (name: string) => void;
}

/** Shift names and their timings. Only shifts used by a paper are saved (on that paper). */
export const ExamShiftPanel: React.FC<ExamShiftPanelProps> = ({ shifts, schedule, onAdd, onRetime, onApply }) => {
  const [customName, setCustomName] = useState('');
  const name = normalizeShiftName(customName);
  const canAdd = !!name && !hasShiftName(shifts, name);

  const add = () => {
    if (!canAdd) return;
    onAdd(name);
    setCustomName('');
  };

  return (
    <div className="border border-slate-200 rounded-xl p-3 bg-slate-50 space-y-2">
      <h5 className="text-[11px] font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
        <Clock className="w-3.5 h-3.5 text-blue-700" />
        <span>Exam Shifts &amp; Timings</span>
      </h5>
      <p className="text-[11px] text-slate-500">
        Set each shift’s timing, then choose the shift on a paper. Changing a timing here updates every paper in that shift.
      </p>

      {shifts.map((shift) => (
        <div key={shift.name} className="flex flex-wrap items-center gap-2">
          <span className="w-28 font-bold text-slate-800 truncate" title={shift.name}>{shift.name}</span>
          {(['startTime', 'endTime'] as const).map((field) => (
            <input
              key={field}
              type="text"
              aria-label={`${shift.name} ${field === 'startTime' ? 'start' : 'end'} time`}
              placeholder={field === 'startTime' ? 'Start time' : 'End time'}
              value={shift[field]}
              onChange={(e) => onRetime(shift.name, field, e.target.value)}
              className="w-24 px-2 py-1 bg-white border border-slate-300 rounded text-center font-medium"
            />
          ))}
          <button
            type="button"
            onClick={() => onApply(shift.name)}
            disabled={!shift.startTime || !shift.endTime || schedule.length === 0}
            className="px-2 py-1 rounded-lg text-blue-700 hover:bg-blue-50 disabled:opacity-40 font-semibold cursor-pointer"
          >
            Apply to shown papers
          </button>
          {shiftTimingsDiffer(schedule, shift.name) && (
            <span className="text-[11px] text-amber-700">Some papers have a different timing.</span>
          )}
        </div>
      ))}

      <div className="flex items-center gap-2 pt-1">
        <input
          type="text"
          aria-label="Custom shift name"
          placeholder="Custom shift name"
          maxLength={MAX_SHIFT_NAME}
          value={customName}
          onChange={(e) => setCustomName(e.target.value)}
          onKeyDown={(e) => {
            // Enter adds the shift instead of submitting the whole examination.
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          className="w-48 px-2 py-1 bg-white border border-slate-300 rounded font-medium"
        />
        <button
          type="button"
          onClick={add}
          disabled={!canAdd}
          className="px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white font-semibold flex items-center gap-1 cursor-pointer"
        >
          <Plus className="w-3 h-3" />
          <span>Add Shift</span>
        </button>
      </div>
    </div>
  );
};
