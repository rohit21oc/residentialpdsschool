import React from 'react';
import { Check } from 'lucide-react';

interface QualifiedClassesPickerProps {
  /** Active classes from the Academic Structure. */
  classes: Array<{ id: string; name: string }>;
  /** Selected class names. */
  value: string[];
  onToggle: (className: string) => void;
}

/**
 * Multi-select for "Classes Qualified to Teach": one teacher can be qualified for any number of active classes.
 * A class already saved on the teacher that is no longer active stays visible (marked inactive) so it can be removed.
 */
export const QualifiedClassesPicker: React.FC<QualifiedClassesPickerProps> = ({ classes, value, onToggle }) => {
  const activeNames = new Set(classes.map((c) => c.name.toLowerCase()));
  const staleSelected = value.filter((v) => !activeNames.has(v.toLowerCase()));

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="block text-xs font-bold text-slate-700">
          Classes Qualified to Teach{' '}
          <span className="text-[11px] text-slate-400 font-normal">(Select every class this teacher can teach)</span>
        </label>
        <span className="text-[11px] font-bold text-purple-800 bg-purple-50 px-2 py-0.5 rounded border border-purple-200 shrink-0">
          {value.length} Selected
        </span>
      </div>
      <div className="flex flex-wrap gap-2 p-3 bg-slate-50 border border-slate-200 rounded-xl min-h-[48px]" role="group" aria-label="Classes qualified to teach">
        {classes.length === 0 && staleSelected.length === 0 ? (
          <span className="text-xs text-amber-700">No active classes found. Create classes in Academics first.</span>
        ) : (
          <>
            {classes.map((cls) => {
              const selected = value.some((v) => v.toLowerCase() === cls.name.toLowerCase());
              return (
                <button
                  key={cls.id}
                  type="button"
                  onClick={() => onToggle(cls.name)}
                  aria-pressed={selected}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border flex items-center gap-1.5 ${
                    selected
                      ? 'bg-purple-700 text-white border-purple-700 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  {selected && <Check className="w-3.5 h-3.5" />}
                  {cls.name}
                </button>
              );
            })}
            {staleSelected.map((name) => (
              <button
                key={`stale-${name}`}
                type="button"
                onClick={() => onToggle(name)}
                aria-pressed
                title="This class is no longer active. Click to remove it."
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-amber-300 bg-amber-50 text-amber-900 flex items-center gap-1.5"
              >
                {name} (inactive)
              </button>
            ))}
          </>
        )}
      </div>
    </div>
  );
};
