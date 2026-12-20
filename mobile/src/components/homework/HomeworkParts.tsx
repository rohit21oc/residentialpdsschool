import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Modal, Linking, Alert } from 'react-native';
import { BRAND_COLORS, resolveFileUrl } from '../../utils/branding';
import { Icon, IconName } from '../teacher-home/Icon';
import {
  CardStatus,
  HomeworkItem,
  HomeworkTab,
  formatDisplayDate,
  formatFileSize,
  subjectIconName,
} from '../../utils/homeworkRules';

/**
 * Presentation pieces shared by the Teacher, Student and Parent homework screens, so the three designs look the
 * same (navy #0B1F4B / royal blue #123B8C / gold #D9A441) and the status words never drift apart.
 * Nothing here submits, uploads or lists submissions: homework is view-only for students and parents.
 */

export const NAVY = BRAND_COLORS.primary;
export const ROYAL = BRAND_COLORS.primaryRoyal;
export const GOLD = BRAND_COLORS.accentGold;

export const STATUS_UI: Record<CardStatus, { label: string; bg: string; fg: string; edge: string; dot: string }> = {
  ACTIVE: { label: 'Active', bg: BRAND_COLORS.successLight, fg: BRAND_COLORS.success, edge: '#12B76A', dot: '#12B76A' },
  DUE_TODAY: { label: 'Due Today', bg: '#FFF1D6', fg: '#9A5B00', edge: GOLD, dot: '#F79009' },
  COMPLETED: { label: 'Completed', bg: BRAND_COLORS.successLight, fg: BRAND_COLORS.success, edge: BRAND_COLORS.success, dot: BRAND_COLORS.success },
  ARCHIVED: { label: 'Archived', bg: '#F2F4F7', fg: '#475467', edge: '#98A2B3', dot: '#98A2B3' },
};

export const StatusPill: React.FC<{ status: CardStatus }> = ({ status }) => {
  const ui = STATUS_UI[status];
  return (
    <View style={[s.pill, { backgroundColor: ui.bg }]} accessible accessibilityLabel={`Status ${ui.label}`}>
      {status === 'COMPLETED' ? <Icon name="circle-check" size={12} color={ui.fg} /> : <View style={[s.dot, { backgroundColor: ui.dot }]} />}
      <Text style={[s.pillText, { color: ui.fg }]} numberOfLines={1}>{ui.label}</Text>
    </View>
  );
};

export const SubjectTile: React.FC<{ name?: string; solid?: boolean }> = ({ name, solid }) => (
  <View style={[s.subjectTile, solid && { backgroundColor: ROYAL }]} accessible={false} importantForAccessibility="no">
    <Icon name={subjectIconName(name)} size={24} color={solid ? '#FFFFFF' : ROYAL} />
  </View>
);

export const StatTile: React.FC<{
  label: string;
  value: number | string;
  accent: string;
  bg: string;
  icon: IconName;
  onPress?: () => void;
  active?: boolean;
}> = ({ label, value, accent, bg, icon, onPress, active }) => (
  <TouchableOpacity
    activeOpacity={onPress ? 0.8 : 1}
    onPress={onPress}
    disabled={!onPress}
    accessibilityRole={onPress ? 'button' : undefined}
    accessibilityLabel={`${label}: ${value}`}
    accessibilityState={onPress ? { selected: !!active } : undefined}
    style={[s.stat, { backgroundColor: bg, borderBottomColor: accent }, active && { borderColor: ROYAL, borderWidth: 1.5, borderBottomWidth: 4 }]}
  >
    <View style={s.statTop}>
      <View style={[s.statIcon, { backgroundColor: accent }]}>
        <Icon name={icon} size={16} color="#FFFFFF" />
      </View>
      <Text style={[s.statValue, { color: NAVY }]}>{value}</Text>
    </View>
    <Text style={s.statLabel} numberOfLines={1}>{label}</Text>
  </TouchableOpacity>
);

export const TabChips: React.FC<{
  tabs: { id: HomeworkTab; label: string }[];
  value: HomeworkTab;
  onChange: (t: HomeworkTab) => void;
}> = ({ tabs, value, onChange }) => (
  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabRow} style={{ flexGrow: 0 }} keyboardShouldPersistTaps="handled">
    {tabs.map((t) => {
      const on = t.id === value;
      return (
        <TouchableOpacity
          key={t.id}
          onPress={() => onChange(t.id)}
          activeOpacity={0.75}
          accessibilityRole="tab"
          accessibilityLabel={t.label}
          accessibilityState={{ selected: on }}
          style={[s.tab, on && s.tabOn]}
        >
          <Text style={[s.tabText, on && s.tabTextOn]}>{t.label}</Text>
        </TouchableOpacity>
      );
    })}
  </ScrollView>
);

/** `stacked` (parent / student screens): the due date goes on its own line below the assigned date. */
export const DateRow: React.FC<{ h: Pick<HomeworkItem, 'assignedDate' | 'dueDate'>; stacked?: boolean }> = ({ h, stacked }) => (
  <View style={stacked ? s.dateColumn : s.dateRow}>
    <View style={s.dateItem}>
      <Icon name="calendar" size={13} color="#667085" />
      <Text style={s.dateText}>Assigned: {formatDisplayDate(h.assignedDate)}</Text>
    </View>
    {!stacked && <Text style={s.dateSep}>|</Text>}
    <View style={s.dateItem}>
      <Icon name="calendar" size={13} color="#C01B1B" />
      <Text style={[s.dateText, { color: '#C01B1B', fontWeight: '700' }]}>Due: {formatDisplayDate(h.dueDate)}</Text>
    </View>
  </View>
);

export const openAttachment = (key?: string) => {
  if (!key) return;
  Linking.openURL(resolveFileUrl(key)).catch(() => Alert.alert('Attachment', 'Could not open the attachment.'));
};

export const AttachmentRow: React.FC<{ h: Pick<HomeworkItem, 'attachmentName' | 'attachmentFileKey' | 'attachmentSize'> }> = ({ h }) => {
  if (!h.attachmentName) return null;
  const size = formatFileSize(h.attachmentSize);
  return (
    <TouchableOpacity
      onPress={() => openAttachment(h.attachmentFileKey)}
      disabled={!h.attachmentFileKey}
      accessibilityRole="button"
      accessibilityLabel={`Open attachment ${h.attachmentName}`}
      style={s.attach}
    >
      <Icon name="paperclip" size={13} color={h.attachmentFileKey ? BRAND_COLORS.primaryBright : BRAND_COLORS.textMuted} />
      <Text style={[s.attachText, !h.attachmentFileKey && { color: BRAND_COLORS.textMuted }]} numberOfLines={1}>
        {h.attachmentName}{size ? ` (${size})` : ''}
      </Text>
    </TouchableOpacity>
  );
};

/** Read-only details sheet used by all three roles. */
export const HomeworkDetailsModal: React.FC<{ h: HomeworkItem | null; status?: CardStatus; showClass?: boolean; onClose: () => void }> = ({ h, status, showClass, onClose }) => (
  <Modal visible={!!h} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
    <View style={s.backdrop}>
      <TouchableOpacity style={{ flex: 1 }} activeOpacity={1} onPress={onClose} accessibilityLabel="Close details" />
      {h && (
        <View style={s.sheet}>
          <View style={s.sheetHead}>
            <View style={{ flex: 1 }}>
              <Text style={s.sheetSubject} numberOfLines={1}>
                {h.subjectName}{showClass ? ` · ${h.className} ${h.section}` : ''}
              </Text>
              <Text style={s.sheetTitle}>{h.title}</Text>
            </View>
            {status && <StatusPill status={status} />}
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 14 }}>
            <View>
              <Text style={s.sheetLabel}>Instructions</Text>
              <Text style={s.sheetBody}>{h.instructions || 'No instructions were added.'}</Text>
            </View>
            <View style={s.grid}>
              <View style={s.gridCell}><Text style={s.sheetLabel}>Assigned</Text><Text style={s.gridValue}>{formatDisplayDate(h.assignedDate)}</Text></View>
              <View style={s.gridCell}><Text style={s.sheetLabel}>Due</Text><Text style={s.gridValue}>{formatDisplayDate(h.dueDate)}</Text></View>
              <View style={s.gridCell}><Text style={s.sheetLabel}>Teacher</Text><Text style={s.gridValue}>{h.teacherName || '—'}</Text></View>
              <View style={s.gridCell}><Text style={s.sheetLabel}>Class</Text><Text style={s.gridValue}>{h.className} {h.section}</Text></View>
            </View>
            {!!h.attachmentName && (
              <View>
                <Text style={s.sheetLabel}>Attachment</Text>
                <AttachmentRow h={h} />
              </View>
            )}
            {h.state === 'ARCHIVED' && !!h.autoDeleteOn && (
              <Text style={s.note}>Kept in the archive until {formatDisplayDate(h.autoDeleteOn)}, then removed.</Text>
            )}
          </ScrollView>
          <TouchableOpacity style={s.closeBtn} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
            <Text style={s.closeBtnText}>Close</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  </Modal>
);

const s = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  pillText: { fontSize: 11, fontWeight: '800' },
  subjectTile: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#EAF0FC', alignItems: 'center', justifyContent: 'center' },
  stat: { flex: 1, borderRadius: 14, borderWidth: 1, borderColor: 'transparent', borderBottomWidth: 4, paddingVertical: 10, paddingHorizontal: 8, gap: 6 },
  statTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  statIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  statValue: { fontSize: 24, fontWeight: '800' },
  statLabel: { fontSize: 12, fontWeight: '700', color: '#142440', textAlign: 'center' },
  tabRow: { gap: 8, paddingRight: 8, paddingVertical: 2 },
  tab: { minHeight: 42, paddingHorizontal: 18, borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: BRAND_COLORS.borderColor, alignItems: 'center', justifyContent: 'center' },
  tabOn: { backgroundColor: ROYAL, borderColor: ROYAL },
  tabText: { fontSize: 14, fontWeight: '700', color: '#142440' },
  tabTextOn: { color: '#FFFFFF' },
  dateRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  dateColumn: { flexDirection: 'column', alignItems: 'flex-start', gap: 4 },
  dateItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dateText: { fontSize: 12, color: '#344054' },
  dateSep: { color: '#D0D5DD', fontSize: 12 },
  attach: { minHeight: 32, flexDirection: 'row', alignItems: 'center', gap: 5 },
  attachText: { flexShrink: 1, fontSize: 12, fontWeight: '600', color: BRAND_COLORS.primaryBright },
  backdrop: { flex: 1, backgroundColor: 'rgba(11,31,75,0.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '88%', overflow: 'hidden' },
  sheetHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, padding: 16, backgroundColor: NAVY },
  sheetSubject: { fontSize: 11, fontWeight: '800', color: GOLD, textTransform: 'uppercase', letterSpacing: 0.4 },
  sheetTitle: { fontSize: 16, fontWeight: '800', color: '#FFFFFF', marginTop: 2 },
  sheetLabel: { fontSize: 11, fontWeight: '800', color: BRAND_COLORS.textMuted, textTransform: 'uppercase', marginBottom: 3 },
  sheetBody: { fontSize: 14, color: BRAND_COLORS.textPrimary, lineHeight: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 12 },
  gridCell: { width: '50%' },
  gridValue: { fontSize: 13, fontWeight: '700', color: BRAND_COLORS.textPrimary },
  note: { fontSize: 12, color: BRAND_COLORS.textMuted },
  closeBtn: { margin: 16, minHeight: 48, borderRadius: 12, backgroundColor: ROYAL, alignItems: 'center', justifyContent: 'center' },
  closeBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
});
