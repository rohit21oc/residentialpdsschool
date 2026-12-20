import React, { useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { TH, FONT } from '../../theme/teacherHome';
import { T } from '../../components/teacher-home/T';
import { Card, CardMessage } from '../../components/teacher-home/ListParts';
import { apiService } from '../../services/apiService';
import { useChildData, useParentChildren, NoActiveChild } from '../../parent/ParentChildContext';
import { ChoiceRow, ParentHeader, Screen, SkeletonList, SPACE, StateBlock } from '../../parent/ui';
import { classLabel, classSectionLabel, timetableForChild } from '../../utils/parentRules';
import { useWorkingDayTabs } from '../../hooks/useWorkingDayTabs';
import { DayScheduleRows } from '../../components/timetable/DayScheduleRows';
import { buildDaySchedule, periodsFromSlots } from '../../utils/timetableRules';
import type { TimetablePeriod, TimetableSlot } from '../../types';
import { useStudentPortal } from '../StudentContext';

const nowMinutesIst = () => {
  const p = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Kolkata' }).format(new Date());
  const [h, m] = p.split(':').map(Number);
  return (h % 24) * 60 + m;
};

export const MyTimetable: React.FC = () => {
  const { activeChild } = useParentChildren();
  const { schoolSession } = useStudentPortal();
  // Slots and the period list configured in the Web ERP travel together: names, order, breaks come from the ERP.
  const slots = useChildData<{ slots: TimetableSlot[]; periods: TimetablePeriod[] }>(async (c, { fresh }) => {
    const [r, p] = await Promise.all([
      apiService.getTimetables({ classId: c.classId, section: c.section, academicSession: schoolSession }),
      apiService.getTimetablePeriods({ skipCache: fresh }),
    ]);
    return { ok: r.ok, status: r.status, error: r.error, data: { slots: r.data, periods: p.ok ? p.data : [] } };
  }, schoolSession || '');

  const week = useMemo(() => (activeChild && slots.data ? timetableForChild(slots.data.slots as any[], activeChild, schoolSession) : null), [slots.data, activeChild?.id, schoolSession]);
  // Day tabs follow School Settings -> School Working Days; weekly offs get no tab.
  const slotDayNames = useMemo(() => (week?.days || []).filter((d) => d.slots.length > 0).map((d) => d.day as string), [week]);
  const { days: workingDays, day, setDay, today, reload: reloadWorkingDays } = useWorkingDayTabs(slotDayNames);
  const daySlots = (week?.days.find((d) => d.day === day)?.slots || []) as TimetableSlot[];
  const periods = slots.data && slots.data.periods.length > 0 ? slots.data.periods : periodsFromSlots(slots.data?.slots || []);
  const rows = buildDaySchedule(periods, daySlots);
  const nowMin = day === today ? nowMinutesIst() : null;

  return (
    <Screen header={<ParentHeader title="Class Timetable" />} refreshing={slots.refreshing} onRefresh={() => { void reloadWorkingDays(); slots.refresh(); }}>
      {!activeChild ? (
        <NoActiveChild />
      ) : (
        <>
          <View style={styles.info}>
            <View style={styles.infoBox}>
              <T style={styles.infoLabel}>Class</T>
              <T style={styles.infoValue} numberOfLines={1}>
                {classLabel(activeChild.className) || '—'}
              </T>
            </View>
            <View style={styles.infoBox}>
              <T style={styles.infoLabel}>Section</T>
              <T style={styles.infoValue}>{activeChild.section || '—'}</T>
            </View>
            <View style={styles.infoBox}>
              <T style={styles.infoLabel}>Session</T>
              <T style={styles.infoValue} numberOfLines={1}>
                {schoolSession || activeChild.academicSession || '—'}
              </T>
            </View>
          </View>

          {slots.state === 'error' && !slots.data ? (
            <StateBlock kind="error" title="Timetable could not be loaded" message={slots.error} onRetry={slots.reload} />
          ) : slots.state === 'loading' && !slots.data ? (
            <SkeletonList rows={5} height={56} />
          ) : !week || week.slotCount === 0 ? (
            <StateBlock kind="empty" icon="calendar" title="No timetable published yet" message={`The school has not published periods for ${classSectionLabel(activeChild.className, activeChild.section)}.`} />
          ) : (
            <>
              <ChoiceRow label="Day" options={workingDays.map((d) => ({ value: d, label: d === today ? `${d.slice(0, 3)} · Today` : d.slice(0, 3) }))} value={day} onChange={(v) => setDay(v)} />
              {daySlots.length === 0 ? (
                <Card gap={0}>
                  <CardMessage text={`No periods on ${day}.`} />
                </Card>
              ) : (
                <DayScheduleRows rows={rows} showFree nowMin={nowMin} />
              )}
            </>
          )}
        </>
      )}
    </Screen>
  );
};

const styles = StyleSheet.create({
  info: { flexDirection: 'row', gap: SPACE.sm },
  infoBox: { flex: 1, padding: SPACE.md, borderRadius: 14, backgroundColor: TH.surface, borderWidth: 1, borderColor: TH.border },
  infoLabel: { fontFamily: FONT.regular, fontSize: 11, color: TH.muted },
  infoValue: { fontFamily: FONT.semibold, fontSize: 15, color: TH.navy },
});
