import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Image, TouchableOpacity, Animated, Dimensions, StyleSheet } from 'react-native';
import { T } from './teacher-home/T';
import { FONT } from '../theme/teacherHome';
import { QrCodeView } from './QrCodeView';
import { resolveFileUrl, SCHOOL_INFO } from '../utils/branding';
import { StaffIdCardModel, STAFF_CARD_TERMS, NOT_RECORDED } from '../utils/idCardModel';

/**
 * Staff ID card laid out like the website card (340 x 540 design), front and back,
 * with a tap-to-flip. Everything scales from the 340px design width.
 */
const C = {
  card: '#071626',
  cardEdge: '#1b334d',
  header: '#061423',
  amber: '#F59E0B',
  amber400: '#FBBF24',
  amber300: '#FCD34D',
  slate300: '#CBD5E1',
  slate400: '#94A3B8',
  slate500: '#64748B',
  slate800: '#1E293B',
  panel: '#F8FAFC',
  panelLine: '#E2E8F0',
  red: '#C8102E',
  emerald: '#047857',
  ink: '#091b2c',
};
const DESIGN_W = 340;
const DESIGN_H = 540;

interface Props {
  model: StaffIdCardModel;
  side: 'front' | 'back';
  onToggle: () => void;
}

export const StaffIdCard: React.FC<Props> = ({ model, side, onToggle }) => {
  const winW = Dimensions.get('window').width;
  const cardW = Math.min(Math.max(winW - 32, 280), 380);
  const k = cardW / DESIGN_W;
  const cardH = Math.round(DESIGN_H * k);

  const flipped = side === 'back';
  const [photoFailed, setPhotoFailed] = useState(false);
  const [sigFailed, setSigFailed] = useState(false);
  const progress = useRef(new Animated.Value(side === 'back' ? 1 : 0)).current;

  useEffect(() => {
    Animated.timing(progress, { toValue: side === 'back' ? 1 : 0, duration: 450, useNativeDriver: true }).start();
  }, [side, progress]);

  const { st, n: sc } = useMemo(() => makeStyles(k), [k]);

  const frontFace = {
    opacity: progress.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] }),
    transform: [{ perspective: 1200 }, { rotateY: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] }) }],
  };
  const backFace = {
    opacity: progress.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [0, 0, 1, 1] }),
    transform: [{ perspective: 1200 }, { rotateY: progress.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] }) }],
  };

  const logoUri = resolveFileUrl(model.logoKey || SCHOOL_INFO.canonicalLogoKey);
  const photoUri = model.photoKey ? resolveFileUrl(model.photoKey) : null;
  const sigUri = model.signatureKey ? resolveFileUrl(model.signatureKey) : null;

  const Signature = ({ maxH, width }: { maxH: number; width: number }) =>
    sigUri && !sigFailed ? (
      <Image
        source={{ uri: sigUri }}
        style={{ height: maxH, width }}
        resizeMode="contain"
        onError={() => setSigFailed(true)}
        accessibilityLabel="Principal signature"
      />
    ) : model.principalName ? (
      <T style={st.sigText}>{model.principalName}</T>
    ) : null;

  return (
    <TouchableOpacity
      activeOpacity={0.95}
      onPress={onToggle}
      accessibilityRole="button"
      accessibilityLabel={flipped ? 'Staff ID card back. Tap to show the front' : 'Staff ID card front. Tap to show the back'}
      style={{ width: cardW, height: cardH, alignSelf: 'center' }}
    >
      {/* FRONT */}
      <Animated.View style={[st.face, { width: cardW, height: cardH }, frontFace]}>
        <View style={st.header}>
          <View style={st.headerRow}>
            <Image source={{ uri: logoUri }} style={st.logo} resizeMode="contain" accessibilityLabel="School logo" />
            <View style={st.headerText}>
              <T style={st.schoolName} numberOfLines={2}>{model.schoolName}</T>
              <T style={st.affiliation}>CBSE AFFILIATION CODE: {model.affiliationCode}</T>
              <T style={st.address} numberOfLines={1}>{model.schoolAddress}</T>
            </View>
          </View>
          <View style={st.ribbon}>
            <T style={st.ribbonText}>FACULTY / STAFF IDENTITY CARD</T>
          </View>
        </View>

        <View style={st.frontBody}>
          <View style={st.photoWrap}>
            <View style={st.photoRing}>
              <View style={st.photoInner}>
                {photoUri && !photoFailed ? (
                  <Image
                    source={{ uri: photoUri }}
                    style={st.photoImg}
                    resizeMode="cover"
                    onError={() => setPhotoFailed(true)}
                    accessibilityLabel={`Photo of ${model.name}`}
                  />
                ) : (
                  <View style={st.photoFallback}>
                    <T style={st.photoInitial}>{model.initial}</T>
                    <T style={st.photoFallbackLabel}>STAFF</T>
                  </View>
                )}
              </View>
            </View>
            {!!model.bloodGroup && (
              <View style={st.bloodBadge}>
                <View style={st.drop} />
                <T style={st.bloodText}>{model.bloodGroup}</T>
              </View>
            )}
          </View>

          <View style={st.nameBlock}>
            <T style={st.name} numberOfLines={1}>{model.name}</T>
            <View style={st.desigChip}>
              <T style={st.desigText} numberOfLines={1}>{model.designation}</T>
            </View>
          </View>

          <View style={st.infoPanel}>
            <View style={[st.infoRow, st.infoRowLine]}>
              <T style={st.infoLabel}>STAFF ID:</T>
              <View style={st.idPill}>
                <T style={st.idPillText}>{model.employeeId}</T>
              </View>
            </View>
            <View style={[st.infoRow, st.infoRowLine]}>
              <T style={st.infoLabel}>QUALIFICATION:</T>
              <T style={st.infoValue} numberOfLines={1}>{model.qualification}</T>
            </View>
            <View style={[st.infoRow, st.infoRowLine]}>
              <T style={st.infoLabel}>DEPT / SUBJECT:</T>
              <T style={st.infoValue} numberOfLines={1}>{model.deptSubject}</T>
            </View>
            <View style={st.infoRow}>
              <T style={st.infoLabel}>JOINING DATE:</T>
              <T style={st.infoValueLight}>{model.joiningDate}</T>
            </View>
          </View>
        </View>

        <View style={st.frontFooter}>
          <View>
            <T style={st.validLabel}>CARD VALID TILL</T>
            <T style={st.validValue}>{model.validTill}</T>
          </View>
          <View style={st.sigBlock}>
            <View style={st.sigLine}>
              <Signature maxH={sc(24)} width={sc(105)} />
            </View>
            <T style={st.sigCaption}>PRINCIPAL / AUTH. SIGNATORY</T>
          </View>
        </View>
        <View style={st.stripe} />
      </Animated.View>

      {/* BACK */}
      <Animated.View style={[st.face, { width: cardW, height: cardH }, backFace]}>
        <View style={st.backHeader}>
          <View style={st.headerRow}>
            <Image source={{ uri: logoUri }} style={st.logoSmall} resizeMode="contain" accessibilityLabel="School logo" />
            <T style={st.backSchool} numberOfLines={1}>{model.schoolName}</T>
          </View>
          <T style={st.backSub}>STAFF DIRECTIVES & VERIFICATION</T>
        </View>

        <View style={st.backBody}>
          <View style={st.qrBox}>
            <View style={st.qrFrame}>
              <QrCodeView value={model.qrPayload} size={sc(72)} dark={C.ink} />
            </View>
            <View style={st.qrText}>
              <T style={st.verified}>✔ OFFICIAL VERIFIED STAFF</T>
              <T style={st.qrName} numberOfLines={1}>{model.name}</T>
              <T style={st.qrMeta} numberOfLines={1}>{model.employeeId} · {model.designation}</T>
              <T style={st.qrHint}>Scan with camera to verify institutional credentials. Contains no sensitive private tokens.</T>
            </View>
          </View>

          <View style={st.termsBox}>
            <T style={st.termsTitle}>TERMS & CONDITIONS:</T>
            {STAFF_CARD_TERMS.map((t, i) => (
              <View key={i} style={st.termRow}>
                <T style={st.termNum}>{i + 1}.</T>
                <T style={st.termText}>{t}</T>
              </View>
            ))}
          </View>

          <View style={st.validationBox}>
            <View style={{ flex: 1 }}>
              <T style={st.valLabel}>OFFICIAL VALIDATION</T>
              <T style={st.valName} numberOfLines={2}>{model.principalName || 'Principal / Head of School'}</T>
            </View>
            <View style={st.valSig}>
              <View style={st.valSigLine}>
                <Signature maxH={sc(28)} width={sc(120)} />
              </View>
              <T style={st.valSigCaption}>PRINCIPAL / AUTHORIZED SIGNATORY</T>
            </View>
          </View>

          <View style={st.contactBox}>
            <View style={st.contactRow}>
              <T style={st.contactLabel}>Staff Contact:</T>
              <T style={st.contactMono}>{model.contactPhone}</T>
            </View>
            <View style={[st.contactRow, st.contactRowLine]}>
              <T style={st.contactLabel}>Address:</T>
              <T style={st.contactAddr} numberOfLines={1}>{model.address}</T>
            </View>
          </View>
        </View>

        <View style={st.backFooter}>
          <T style={st.campus}>CAMPUS: {model.schoolAddress}</T>
          <T style={st.footerLine}>
            Ph: {model.footerPhone} • Email: {model.footerEmail}
            {model.footerWeb ? ` • Web: ${model.footerWeb}` : ''}
          </T>
        </View>
        <View style={st.stripe} />
      </Animated.View>
    </TouchableOpacity>
  );
};

function makeStyles(k: number) {
  const n = (v: number) => Math.round(v * k * 100) / 100;
  const f = (v: number) => Math.max(7, Math.round(v * k * 10) / 10);
  const s: any = StyleSheet.create({
    face: {
      position: 'absolute',
      top: 0,
      left: 0,
      backgroundColor: C.card,
      borderRadius: n(16),
      borderWidth: 1,
      borderColor: C.cardEdge,
      overflow: 'hidden',
      justifyContent: 'space-between',
      backfaceVisibility: 'hidden',
    },
    // ---- front
    header: {
      paddingTop: n(12), paddingHorizontal: n(12), paddingBottom: n(6),
      backgroundColor: C.header, borderBottomWidth: 1, borderBottomColor: 'rgba(245,158,11,0.3)',
    },
    headerRow: { flexDirection: 'row', alignItems: 'center', gap: n(8), justifyContent: 'center' },
    logo: { width: n(40), height: n(40), borderRadius: n(20), borderWidth: 2, borderColor: C.amber400, backgroundColor: '#FFFFFF', padding: n(2) },
    headerText: { flex: 1 },
    schoolName: { fontFamily: FONT.bold, fontSize: f(12), color: '#FFFFFF', textTransform: 'uppercase', lineHeight: f(14) },
    affiliation: { fontFamily: FONT.bold, fontSize: f(7.5), color: C.amber400, letterSpacing: 0.6, marginTop: n(2) },
    address: { fontFamily: FONT.regular, fontSize: f(7), color: C.slate300, marginTop: n(2) },
    ribbon: { marginTop: n(5), paddingVertical: n(3), paddingHorizontal: n(12), borderRadius: 999, backgroundColor: C.amber, alignItems: 'center' },
    ribbonText: { fontFamily: FONT.bold, fontSize: f(8.5), color: C.ink, letterSpacing: 1.2 },
    frontBody: { flex: 1, paddingHorizontal: n(14), paddingVertical: n(8), alignItems: 'center', justifyContent: 'space-between' },
    photoWrap: { marginTop: n(4) },
    photoRing: { width: n(114), height: n(130), borderRadius: n(12), padding: n(2.5), backgroundColor: C.amber400 },
    photoInner: { flex: 1, borderRadius: n(9), overflow: 'hidden', backgroundColor: '#0d2238', alignItems: 'center', justifyContent: 'center' },
    photoImg: { width: '100%', height: '100%' },
    photoFallback: { flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center', backgroundColor: '#0f2d4d' },
    photoInitial: { fontFamily: FONT.bold, fontSize: f(30), color: C.amber300 },
    photoFallbackLabel: { fontFamily: FONT.bold, fontSize: f(7.5), color: C.slate300, letterSpacing: 1.2, marginTop: n(2) },
    bloodBadge: {
      position: 'absolute', bottom: -n(8), right: -n(10), flexDirection: 'row', alignItems: 'center', gap: n(4),
      backgroundColor: C.red, paddingHorizontal: n(10), paddingVertical: n(3), borderRadius: 999, borderWidth: 2, borderColor: '#FFFFFF',
    },
    drop: { width: n(8), height: n(8), backgroundColor: '#FFFFFF', borderRadius: n(4), borderTopLeftRadius: 0, transform: [{ rotate: '-45deg' }] },
    bloodText: { fontFamily: FONT.bold, fontSize: f(10), color: '#FFFFFF' },
    nameBlock: { alignItems: 'center', width: '100%', marginTop: n(6) },
    name: { fontFamily: FONT.bold, fontSize: f(14.5), color: '#FFFFFF', textTransform: 'uppercase', letterSpacing: 0.4 },
    desigChip: {
      marginTop: n(3), paddingHorizontal: n(10), paddingVertical: n(3), borderRadius: n(6),
      backgroundColor: '#0e2742', borderWidth: 1, borderColor: 'rgba(245,158,11,0.4)',
    },
    desigText: { fontFamily: FONT.bold, fontSize: f(9.5), color: C.amber300, textTransform: 'uppercase', letterSpacing: 0.6 },
    infoPanel: {
      width: '100%', backgroundColor: C.panel, borderRadius: n(12), padding: n(10), marginTop: n(6),
      borderWidth: 1, borderColor: C.panelLine, borderLeftWidth: n(4), borderLeftColor: C.amber,
    },
    infoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: n(2.5) },
    infoRowLine: { borderBottomWidth: 1, borderBottomColor: C.panelLine, paddingBottom: n(5), marginBottom: n(3) },
    infoLabel: { fontFamily: FONT.bold, fontSize: f(9), color: C.slate500 },
    infoValue: { fontFamily: FONT.bold, fontSize: f(9), color: C.slate800, textAlign: 'right', flex: 1, marginLeft: n(8) },
    infoValueLight: { fontFamily: FONT.semibold, fontSize: f(9), color: C.slate800 },
    idPill: { backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: C.amber300, borderRadius: n(4), paddingHorizontal: n(8), paddingVertical: n(2) },
    idPillText: { fontFamily: 'monospace', fontWeight: '700', fontSize: f(10), color: '#451a03' },
    frontFooter: {
      flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between',
      paddingHorizontal: n(14), paddingVertical: n(6), backgroundColor: 'rgba(5,17,28,0.95)',
      borderTopWidth: 1, borderTopColor: 'rgba(245,158,11,0.4)',
    },
    validLabel: { fontFamily: FONT.semibold, fontSize: f(7), color: C.slate400, letterSpacing: 0.8 },
    validValue: { fontFamily: FONT.bold, fontSize: f(8.5), color: C.amber300, letterSpacing: 0.4 },
    sigBlock: { alignItems: 'center' },
    sigLine: { width: n(112), minHeight: n(24), borderBottomWidth: 1, borderBottomColor: 'rgba(251,191,36,0.6)', alignItems: 'center', justifyContent: 'center', marginBottom: n(2) },
    sigText: { fontFamily: 'serif', fontStyle: 'italic', fontWeight: '700', fontSize: f(10), color: C.amber300 },
    sigCaption: { fontFamily: FONT.bold, fontSize: f(7), color: C.slate300 },
    stripe: { height: n(6), width: '100%', backgroundColor: C.amber400 },
    // ---- back
    backHeader: {
      paddingTop: n(12), paddingHorizontal: n(14), paddingBottom: n(8), alignItems: 'center',
      backgroundColor: C.header, borderBottomWidth: 1, borderBottomColor: 'rgba(245,158,11,0.3)',
    },
    logoSmall: { width: n(24), height: n(24), borderRadius: n(12), borderWidth: 1, borderColor: C.amber400, backgroundColor: '#FFFFFF', padding: n(1) },
    backSchool: { fontFamily: FONT.bold, fontSize: f(11), color: '#FFFFFF', textTransform: 'uppercase', flexShrink: 1 },
    backSub: { fontFamily: FONT.bold, fontSize: f(7.5), color: C.amber400, letterSpacing: 1.2, marginTop: n(4) },
    backBody: { flex: 1, paddingHorizontal: n(14), paddingVertical: n(10), justifyContent: 'space-between' },
    qrBox: {
      flexDirection: 'row', alignItems: 'center', gap: n(12), backgroundColor: C.panel, borderRadius: n(12),
      padding: n(10), borderWidth: 2, borderColor: 'rgba(251,191,36,0.8)',
    },
    qrFrame: { padding: n(4), backgroundColor: '#FFFFFF', borderRadius: n(8), borderWidth: 1, borderColor: C.slate300 },
    qrText: { flex: 1 },
    verified: { fontFamily: FONT.bold, fontSize: f(8.5), color: C.emerald, letterSpacing: 0.3 },
    qrName: { fontFamily: FONT.bold, fontSize: f(10), color: C.card, textTransform: 'uppercase', marginTop: n(2) },
    qrMeta: { fontFamily: FONT.semibold, fontSize: f(8.5), color: '#475569' },
    qrHint: { fontFamily: FONT.regular, fontSize: f(7), color: C.slate500, marginTop: n(4) },
    termsBox: { backgroundColor: '#0b2238', borderRadius: n(12), borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)', padding: n(10) },
    termsTitle: { fontFamily: FONT.bold, fontSize: f(8.5), color: C.amber400, letterSpacing: 0.6, marginBottom: n(4) },
    termRow: { flexDirection: 'row', marginBottom: n(3) },
    termNum: { fontFamily: FONT.medium, fontSize: f(9), color: '#E2E8F0', width: n(14) },
    termText: { fontFamily: FONT.medium, fontSize: f(9), color: '#E2E8F0', flex: 1, lineHeight: f(12.5) },
    validationBox: {
      flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: 'rgba(6,20,35,0.9)',
      borderRadius: n(12), padding: n(10), borderWidth: 1, borderColor: 'rgba(245,158,11,0.3)',
    },
    valLabel: { fontFamily: FONT.bold, fontSize: f(7.5), color: C.slate400, letterSpacing: 0.6 },
    valName: { fontFamily: FONT.semibold, fontSize: f(8.5), color: '#E2E8F0', marginTop: n(2) },
    valSig: { alignItems: 'center' },
    valSigLine: { minWidth: n(110), height: n(32), borderBottomWidth: 1, borderBottomColor: 'rgba(251,191,36,0.8)', alignItems: 'center', justifyContent: 'center' },
    valSigCaption: { fontFamily: FONT.bold, fontSize: f(7), color: C.amber400, marginTop: n(2) },
    contactBox: { backgroundColor: C.panel, borderRadius: n(12), padding: n(8), borderWidth: 1, borderColor: C.panelLine },
    contactRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    contactRowLine: { borderTopWidth: 1, borderTopColor: C.panelLine, marginTop: n(3), paddingTop: n(3) },
    contactLabel: { fontFamily: FONT.bold, fontSize: f(8), color: '#475569' },
    contactMono: { fontFamily: 'monospace', fontWeight: '700', fontSize: f(8), color: '#0F172A' },
    contactAddr: { fontFamily: FONT.medium, fontSize: f(7.5), color: C.slate800, textAlign: 'right', flex: 1, marginLeft: n(8) },
    backFooter: {
      paddingHorizontal: n(12), paddingVertical: n(6), alignItems: 'center', backgroundColor: '#05111c',
      borderTopWidth: 1, borderTopColor: 'rgba(245,158,11,0.3)',
    },
    campus: { fontFamily: FONT.bold, fontSize: f(7), color: C.amber300, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 0.3 },
    footerLine: { fontFamily: FONT.regular, fontSize: f(7), color: C.slate300, textAlign: 'center', marginTop: n(2) },
  });
  return { st: s, n };
}

export { NOT_RECORDED };
