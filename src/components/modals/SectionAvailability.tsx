import React from 'react';
import type { AcademicClass } from '../../types';
import { classSectionOptions, classesWithoutSection } from '../../utils/classSections';

/** The active sections of each selected class, and which classes the chosen section leaves out. */
export const SectionAvailability: React.FC<{ classes: AcademicClass[]; classIds: string[]; section: string }> = ({ classes, classIds, section }) => {
  const selected = classes.filter((c) => classIds.includes(c.id));
  if (!selected.length) return null;
  const without = classesWithoutSection(selected, classIds, section);
  return (
    <div className="text-xs text-slate-600 space-y-1">
      <p>Active sections: {selected.map((c) => `${c.name}: ${classSectionOptions(c).join(', ') || 'none set up'}`).join(' · ')}</p>
      {without.length > 0 && (
        <p role="alert" className="text-amber-700 font-semibold">
          {without.map((c) => c.name).join(', ')} {without.length === 1 ? 'has' : 'have'} no section {section}, so none of {without.length === 1 ? 'its' : 'their'} students are included.
        </p>
      )}
    </div>
  );
};
