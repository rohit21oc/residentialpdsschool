import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import type { TimetableSlot } from '../../types';
import { BRAND_COLORS } from '../../utils/branding';
import { roomLabel } from '../../utils/parentRules';
import { minutesOfTime, ScheduleRow } from '../../utils/timetableRules';

interface Props {
  /** From buildDaySchedule(): every configured period of the day, in the ERP's order. */
  rows: ScheduleRow<TimetableSlot>[];
  /** Show "Class 2 (A)" on each period (lists that mix classes or sections). */
  showClass?: boolean;
  /** Show unassigned periods as "Free Period" (a single class timetable). */
  showFree?: boolean;
  /** Minutes since midnight now, to mark the running period. Omit when the day is not today. */
  nowMin?: number | null;
}

const timeText = (r: { startTime?: string; endTime?: string }) =>
  r.startTime && r.endTime ? `${r.startTime} - ${r.endTime}` : r.startTime || '';

const isLive = (r: ScheduleRow, nowMin?: number | null) => {
  if (nowMin == null) return false;
  const a = minutesOfTime(r.startTime);
  const b = minutesOfTime(r.endTime);
  return a !== null && b !== null && nowMin >= a && nowMin < b;
};

/**
 * One day of a timetable. Labels, order, timings and breaks come from the period list configured in the Web ERP
 * (Assembly, Period 1..N, Recess, Lunch ...); nothing here numbers the periods itself.
 */
export const DayScheduleRows: React.FC<Props> = ({ rows, showClass, showFree, nowMin }) => (
  <View style={styles.container}>
    {rows.map((row) => {
      if (row.kind === 'break') {
        return (
          <View key={row.key} style={styles.breakRow}>
            <Text style={styles.breakTitle} numberOfLines={1}>
              {[row.label, row.breakType && row.breakType.toLowerCase() !== row.label.toLowerCase() ? row.breakType : ''].filter(Boolean).join(' · ')}
            </Text>
            <Text style={styles.breakTime}>{timeText(row)}</Text>
          </View>
        );
      }
      if (row.kind === 'free') {
        if (!showFree) return null;
        return (
          <View key={row.key} style={styles.freeRow}>
            <Text style={styles.freeLabel} numberOfLines={1}>{row.label || timeText(row)}</Text>
            <Text style={styles.freeText}>Free Period</Text>
            {!!row.label && <Text style={styles.freeTime}>{timeText(row)}</Text>}
          </View>
        );
      }
      return row.slots.map((slot, i) => {
        const live = isLive(row, nowMin);
        return (
          <View key={`${row.key}-${slot.id || i}`} style={[styles.slotCard, live && styles.slotLive]}>
            <View style={styles.periodCol}>
              {!!row.label && <Text style={styles.periodName}>{row.label}</Text>}
              <Text style={[styles.periodTime, !row.label && styles.periodTimeOnly]}>{timeText(row)}</Text>
            </View>
            <View style={styles.detailsCol}>
              <View style={styles.subjectRow}>
                <Text style={styles.subjectName}>{slot.subjectName || 'Subject not set'}</Text>
                {!!slot.roomNumber && (
                  <View style={styles.roomBadge}>
                    <Text style={styles.roomText}>{roomLabel(slot.roomNumber)}</Text>
                  </View>
                )}
              </View>
              <View style={styles.infoMetaRow}>
                {showClass && (
                  <Text style={styles.infoMeta}>
                    {slot.className || slot.classId}
                    {slot.section ? ` (${slot.section})` : ''}
                  </Text>
                )}
                {!!slot.teacherName && <Text style={styles.infoTeacher}>{slot.teacherName}</Text>}
              </View>
              {live && <Text style={styles.liveTag}>Running now</Text>}
            </View>
          </View>
        );
      });
    })}
  </View>
);

const styles = StyleSheet.create({
  container: { gap: 10 },
  slotCard: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
  },
  slotLive: { borderColor: BRAND_COLORS.primaryRoyal, borderWidth: 2 },
  periodCol: {
    width: 92,
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 10,
    borderRightWidth: 1,
    borderRightColor: '#E2E8F0',
  },
  periodName: { fontSize: 13, fontWeight: '800', color: BRAND_COLORS.primaryRoyal, textAlign: 'center', marginBottom: 3 },
  periodTime: { fontSize: 9, fontWeight: '600', color: '#64748B', textAlign: 'center' },
  periodTimeOnly: { fontSize: 11, color: BRAND_COLORS.primaryRoyal, fontWeight: '800' },
  detailsCol: { flex: 1, padding: 12, justifyContent: 'center' },
  subjectRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  subjectName: { fontSize: 15, fontWeight: '700', color: '#0F172A', flex: 1 },
  roomBadge: { backgroundColor: '#F1F5F9', paddingVertical: 2, paddingHorizontal: 6, borderRadius: 4, marginLeft: 6 },
  roomText: { fontSize: 10, fontWeight: '600', color: '#475569' },
  infoMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 12 },
  infoMeta: { fontSize: 12, color: '#64748B', fontWeight: '500' },
  infoTeacher: { fontSize: 12, color: BRAND_COLORS.primaryRoyal, fontWeight: '600' },
  liveTag: { marginTop: 4, fontSize: 10, fontWeight: '800', color: BRAND_COLORS.primaryRoyal },
  breakRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFBEB',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#FDE68A',
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  breakTitle: { flex: 1, fontSize: 12, fontWeight: '800', color: '#92400E', textTransform: 'uppercase', letterSpacing: 0.5 },
  breakTime: { fontSize: 11, fontWeight: '600', color: '#B45309' },
  freeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#CBD5E1',
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  freeLabel: { width: 78, fontSize: 11, fontWeight: '700', color: '#94A3B8' },
  freeText: { flex: 1, fontSize: 12, color: '#94A3B8' },
  freeTime: { fontSize: 10, color: '#94A3B8' },
});
