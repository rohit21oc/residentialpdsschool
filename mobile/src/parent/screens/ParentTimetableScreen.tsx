import React, { useMemo, useState } from 'react';
import { Card, CardMessage } from '../../components/teacher-home/ListParts';
import { apiService } from '../../services/apiService';
import { useChildData, useParentChildren, NoActiveChild } from '../ParentChildContext';
import { ChoiceRow, ParentHeader, Screen, SkeletonList, StateBlock } from '../ui';
import { classSectionLabel, timetableForChild, todayWeekDay, WEEK_DAYS, WeekDay } from '../../utils/parentRules';
import { DayScheduleRows } from '../../components/timetable/DayScheduleRows';
import { buildDaySchedule, periodsFromSlots } from '../../utils/timetableRules';
import type { TimetablePeriod, TimetableSlot } from '../../types';

export const ParentTimetableScreen: React.FC<{ onBack: () => void; onOpenChildren: () => void; session?: string }> = ({ onBack, onOpenChildren, session }) => {
  const { activeChild } = useParentChildren();
  const today = todayWeekDay();
  const [day, setDay] = useState<WeekDay>(today || 'Monday');

  // Slots and the period list configured in the Web ERP travel together: names, order, breaks come from the ERP.
  const slots = useChildData<{ slots: TimetableSlot[]; periods: TimetablePeriod[] }>(async (c, { fresh }) => {
    const [r, p] = await Promise.all([
      apiService.getTimetables({ classId: c.classId, section: c.section, academicSession: session }),
      apiService.getTimetablePeriods({ skipCache: fresh }),
    ]);
    return { ok: r.ok, status: r.status, error: r.error, data: { slots: r.data, periods: p.ok ? p.data : [] } };
  }, session || '');

  const week = useMemo(() => (activeChild && slots.data ? timetableForChild(slots.data.slots as any[], activeChild, session) : null), [slots.data, activeChild?.id, session]);
  const daySlots = (week?.days.find((d) => d.day === day)?.slots || []) as TimetableSlot[];
  const periods = slots.data && slots.data.periods.length > 0 ? slots.data.periods : periodsFromSlots(slots.data?.slots || []);
  const rows = buildDaySchedule(periods, daySlots);

  return (
    <Screen header={<ParentHeader title="Timetable" onBack={onBack} child={activeChild} onPressChild={onOpenChildren} />} refreshing={slots.refreshing} onRefresh={slots.refresh}>
      {!activeChild ? (
        <NoActiveChild />
      ) : slots.state === 'error' && !slots.data ? (
        <StateBlock kind="error" title="Timetable could not be loaded" message={slots.error} onRetry={slots.reload} />
      ) : slots.state === 'loading' && !slots.data ? (
        <SkeletonList rows={5} height={56} />
      ) : !week || week.slotCount === 0 ? (
        <StateBlock kind="empty" icon="calendar" title="No timetable published yet" message={`The school has not published periods for ${classSectionLabel(activeChild.className, activeChild.section)}.`} />
      ) : (
        <>
          <ChoiceRow
            label="Day"
            options={WEEK_DAYS.map((d) => ({ value: d, label: d === today ? `${d.slice(0, 3)} · Today` : d.slice(0, 3) }))}
            value={day}
            onChange={(v) => setDay(v as WeekDay)}
          />
          {daySlots.length === 0 ? (
            <Card gap={0}>
              <CardMessage text={`No periods on ${day}.`} />
            </Card>
          ) : (
            <DayScheduleRows rows={rows} showFree />
          )}
        </>
      )}
    </Screen>
  );
};
