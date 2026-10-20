import React from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { TH, FONT } from '../../theme/teacherHome';
import { T } from '../../components/teacher-home/T';
import { Card, SectionHeading, InfoRow } from '../../components/teacher-home/ListParts';
import { QrCodeView } from '../../components/QrCodeView';
import { apiService } from '../../services/apiService';
import { resolveFileUrl, SCHOOL_INFO } from '../../utils/branding';
import { useChildData, useParentChildren, NoActiveChild } from '../ParentChildContext';
import { Avatar, ParentHeader, Screen, Skeleton, SPACE, StateBlock } from '../ui';
import { classSectionLabel, NOT_RECORDED, studentCardQrPayload } from '../../utils/parentRules';
import type { ParentRoute } from '../routes';

export const ParentDocumentsScreen: React.FC<{ onBack: () => void; onOpenChildren: () => void; onNavigate: (r: ParentRoute) => void }> = ({ onBack, onOpenChildren, onNavigate }) => {
  const { activeChild } = useParentChildren();

  const card = useChildData(async (c) => {
    const r = await apiService.getChildIdCard(c.id);
    return { ok: r.ok, status: r.status, error: r.error, data: { student: r.student || c, settings: r.settings || {} } };
  });

  const st: any = card.data?.student;
  const settings: any = card.data?.settings || {};
  const schoolName = settings.schoolName || SCHOOL_INFO.name;
  const logo = resolveFileUrl(settings.schoolLogo || settings.logoFileKey || SCHOOL_INFO.canonicalLogoKey);

  return (
    <Screen header={<ParentHeader title="Documents" onBack={onBack} child={activeChild} onPressChild={onOpenChildren} />} refreshing={card.refreshing} onRefresh={card.refresh}>
      {!activeChild ? (
        <NoActiveChild />
      ) : (
        <>
          <View style={{ gap: SPACE.sm }}>
            <SectionHeading title="Report card" />
            <Card>
              <InfoRow icon="graduation-cap" title="Exam results" subtitle="Subject-wise marks, grades and result for each published exam" onPress={() => onNavigate('results')} />
            </Card>
          </View>

          <View style={{ gap: SPACE.sm }}>
            <SectionHeading title="Student ID card" />
            {card.state === 'loading' && !card.data ? (
              <Skeleton height={420} radius={16} />
            ) : card.state === 'error' && !card.data ? (
              <StateBlock kind="error" title="ID card could not be loaded" message={card.error} onRetry={card.reload} />
            ) : st ? (
              <View style={styles.idCard} accessibilityLabel={`Student ID card of ${st.name}`}>
                <View style={styles.idHead}>
                  <Image source={{ uri: logo }} style={styles.logo} resizeMode="contain" accessible={false} />
                  <T style={styles.school} numberOfLines={2}>
                    {schoolName}
                  </T>
                </View>
                <View style={styles.ribbon}>
                  <T style={styles.ribbonText}>Student identity card</T>
                  {!!(st.academicSession || settings.currentAcademicSession) && <T style={styles.ribbonText}>{st.academicSession || settings.currentAcademicSession}</T>}
                </View>
                <View style={styles.idBody}>
                  <Avatar name={st.name} photoKey={st.photo || st.photoFileKey} size={96} />
                  <T style={styles.idName}>{st.name}</T>
                  <T style={styles.idClass}>{classSectionLabel(st.className, st.section)}</T>
                  <View style={styles.idRows}>
                    <IdRow label="Admission no." value={st.admissionNumber || NOT_RECORDED} />
                    <IdRow label="Roll no." value={st.rollNumber || NOT_RECORDED} />
                    <IdRow label="Father's name" value={st.fatherName || NOT_RECORDED} />
                    {!!st.bloodGroup && <IdRow label="Blood group" value={st.bloodGroup} />}
                  </View>
                  <View style={styles.qr}>
                    <QrCodeView value={studentCardQrPayload(st, schoolName)} size={120} />
                  </View>
                </View>
              </View>
            ) : null}
            <T style={styles.note}>Printable PDF copies of the ID card and report cards are available on the school website parent portal.</T>
          </View>
        </>
      )}
    </Screen>
  );
};

const IdRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.idRow}>
    <T style={styles.idLabel}>{label}</T>
    <T style={styles.idValue} numberOfLines={2}>
      {value}
    </T>
  </View>
);

const styles = StyleSheet.create({
  idCard: { borderRadius: 16, overflow: 'hidden', backgroundColor: TH.surface, borderWidth: 1, borderColor: TH.border },
  idHead: { flexDirection: 'row', alignItems: 'center', gap: SPACE.md, padding: SPACE.md, backgroundColor: TH.navy },
  logo: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF' },
  school: { flex: 1, fontFamily: FONT.bold, fontSize: 14, lineHeight: 18, color: '#FFFFFF' },
  ribbon: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: SPACE.md, paddingVertical: 6, backgroundColor: TH.gold },
  ribbonText: { fontFamily: FONT.semibold, fontSize: 12, color: TH.navy },
  idBody: { alignItems: 'center', gap: SPACE.sm, padding: SPACE.lg },
  idName: { fontFamily: FONT.heading, fontSize: 20, color: TH.navy, textAlign: 'center' },
  idClass: { fontFamily: FONT.medium, fontSize: 13, color: TH.muted },
  idRows: { alignSelf: 'stretch', gap: 6, marginTop: SPACE.sm, paddingTop: SPACE.md, borderTopWidth: 1, borderTopColor: TH.border },
  idRow: { flexDirection: 'row', justifyContent: 'space-between', gap: SPACE.md },
  idLabel: { fontFamily: FONT.regular, fontSize: 13, color: TH.muted },
  idValue: { flexShrink: 1, fontFamily: FONT.semibold, fontSize: 13, color: TH.ink, textAlign: 'right' },
  qr: { marginTop: SPACE.sm, padding: 6, borderRadius: 8, borderWidth: 1, borderColor: TH.border, backgroundColor: '#FFFFFF' },
  note: { fontFamily: FONT.regular, fontSize: 12, lineHeight: 17, color: TH.muted },
});
