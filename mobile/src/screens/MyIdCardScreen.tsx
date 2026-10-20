import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  RefreshControl,
  Dimensions,
} from 'react-native';
import { User, Staff } from '../types';
import { SchoolHeader } from '../components/SchoolHeader';
import { BRAND_COLORS } from '../utils/branding';
import { StaffIdCard } from '../components/StaffIdCard';
import { buildStaffIdCardModel } from '../utils/idCardModel';
import { apiService } from '../services/apiService';
import { StateView } from '../components/ui/StateView';
import { buildIdCardView, ownStaffIdentifier } from '../utils/teacherProfileRules';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const CARD_WIDTH = Math.min(340, SCREEN_WIDTH - 32);

interface MyIdCardScreenProps {
  user: User;
  onBack: () => void;
  onOpenMenu?: () => void;
  onOpenProfile?: () => void;
}

export const MyIdCardScreen: React.FC<MyIdCardScreenProps> = ({
  user,
  onBack,
  onOpenMenu,
  onOpenProfile,
}) => {
  const [activeSide, setActiveSide] = useState<'front' | 'back'>('front');
  const [staffRecord, setStaffRecord] = useState<Staff | null>(null);
  const [schoolSettings, setSchoolSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [side, setSide] = useState<'front' | 'back'>('front');

  const [photoError, setPhotoError] = useState(false);
  const [sigError, setSigError] = useState(false);


  const staffIdentifier = ownStaffIdentifier(user);

  const loadIdCard = async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      if (!staffIdentifier) {
        setStaffRecord(null);
        setErrorMessage('Your staff profile identity is not linked to this account.');
      } else {
        const res = await apiService.getStaffIdCard(staffIdentifier);
        if (res.ok && res.staff) {
          setStaffRecord(res.staff);
          setSchoolSettings(res.settings);
        } else {
          setStaffRecord(null);
          setErrorMessage(res.error || 'Your verified ID card could not be loaded.');
        }
      }
    } catch {
      setStaffRecord(null);
      setErrorMessage('Could not connect to the school server. Please verify your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadIdCard();
  }, [user.id]);

  const handleRefresh = () => {
    setRefreshing(true);
    setPhotoError(false);
    setSigError(false);
    loadIdCard();
  };

  const idView = buildIdCardView(staffRecord, user);


  // Resolve assets matching the web component
  const logoUri = resolveFileUrl(
    schoolSettings?.schoolLogo || SCHOOL_INFO.canonicalLogoKey
  );

  const photoUri = staffRecord?.photo
    ? resolveFileUrl(staffRecord.photo)
    : idView.photoKey
    ? resolveFileUrl(idView.photoKey)
    : user.avatar
    ? resolveFileUrl(user.avatar)
    : null;

  const principalSignatureUri = schoolSettings?.principalSignature
    ? resolveFileUrl(schoolSettings.principalSignature)
    : null;

  const initials = (user.name || 'Staff')
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const NOT_RECORDED = 'Not recorded';

  const employeeId = idView.employeeId || NOT_RECORDED;
  const designation = idView.designation || NOT_RECORDED;
  const department = idView.department || NOT_RECORDED;
  const phone = idView.phone || NOT_RECORDED;
  // Only values that exist on the saved record / school settings are shown.
  const bloodGroup = String((staffRecord as any)?.bloodGroup || '').trim();
  const principalName = String(schoolSettings?.principalName || '').trim();
  const campusAddress = String(schoolSettings?.schoolAddress || '').trim() || SCHOOL_INFO.address;

  const schoolName = schoolSettings?.schoolName || SCHOOL_INFO.name;
  const schoolAddress = schoolSettings?.schoolAddress || 'BRC Near Shahpur Road, Sheohar, Bihar - 843329';
  const affiliationCode = schoolSettings?.affiliationCode || schoolSettings?.affiliationNumber || SCHOOL_INFO.affiliationNumber;
  const principalName = schoolSettings?.principalName || 'R. Sharma';

  const employeeId = idView.employeeId || staffRecord?.employeeId || NOT_RECORDED;
  const designation = idView.designation || staffRecord?.designation || 'FACULTY';
  const department = idView.department || staffRecord?.department || 'ACADEMICS';
  const qualification = staffRecord?.qualification || 'Graduate';
  const joiningDate = staffRecord?.joiningDate || 'Permanent';
  const bloodGroup = staffRecord?.bloodGroup; // Only show if genuinely present
  const emergencyPhone = staffRecord?.emergencyContact || staffRecord?.phone || idView.phone || NOT_RECORDED;

  // Department & subjects display matching website
  const subjectsDisplay = staffRecord?.subjectExpertise && staffRecord.subjectExpertise.length > 0
    ? staffRecord.subjectExpertise.slice(0, 2).join(', ')
    : staffRecord?.assignedSubjects && staffRecord.assignedSubjects.length > 0
    ? staffRecord.assignedSubjects.slice(0, 2).join(', ')
    : null;



  if (loading && !staffRecord) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <SchoolHeader
          user={user}
          showBack
          onBack={onBack}
          onOpenMenu={onOpenMenu}
          onOpenProfile={onOpenProfile}
          title="My ID Card"
          subtitle="Official Institutional Credential"
        />
        <StateView variant="loading" title="Verifying identity card" />
      </SafeAreaView>
    );
  }

  if (!idView.available && !staffRecord) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <SchoolHeader
          user={user}
          showBack
          onBack={onBack}
          onOpenMenu={onOpenMenu}
          onOpenProfile={onOpenProfile}
          title="My ID Card"
          subtitle="Official Institutional Credential"
        />
        <StateView
          variant="error"
          title="ID card unavailable"
          message={errorMessage || 'Your verified staff ID card could not be loaded.'}
          onRetry={loadIdCard}
        />
      </SafeAreaView>
    );
  }

  const model = buildStaffIdCardModel(staffRecord, schoolSettings, user);
  const toggleSide = () => setSide((prev) => (prev === 'front' ? 'back' : 'front'));

  return (
    <SafeAreaView style={styles.safeArea}>
      <SchoolHeader
        user={user}
        showBack
        onBack={onBack}
        onOpenMenu={onOpenMenu}
        onOpenProfile={onOpenProfile}
        title="My ID Card"
        subtitle="Official Faculty Identity"
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[BRAND_COLORS.primaryBright]}
          />
        }
      >

        {loading && (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={BRAND_COLORS.primaryRoyal} />
            <Text style={styles.loadingText}>Refreshing…</Text>
          </View>
        )}

        <StaffIdCard model={model} side={side} onToggle={toggleSide} />

        <View style={styles.sideSwitch}>
          {(['front', 'back'] as const).map((s) => (
            <TouchableOpacity
              key={s}
              style={[styles.sideBtn, side === s && styles.sideBtnActive]}
              onPress={() => setSide(s)}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={s === 'front' ? 'Show card front' : 'Show card back'}
            >
              <Text style={[styles.sideBtnText, side === s && styles.sideBtnTextActive]}>
                {s === 'front' ? 'Front' : 'Back'}
              </Text>
            </TouchableOpacity>
          ))}

        {/* Verification Status Pill */}
        <View style={styles.statusRow}>
          <View style={styles.verifiedPill}>
            <Text style={styles.verifiedDot}>●</Text>
            <Text style={styles.verifiedText}>Verified Institutional Identity Card</Text>
          </View>
        </View>

        {/* Side Selector Tabs (Front / Back) */}
        <View style={styles.tabContainer}>
          <TouchableOpacity
            style={[styles.tabBtn, activeSide === 'front' && styles.tabBtnActive]}
            onPress={() => setActiveSide('front')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeSide === 'front' && styles.tabTextActive]}>
              Front Side
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, activeSide === 'back' && styles.tabBtnActive]}
            onPress={() => setActiveSide('back')}
            activeOpacity={0.7}
          >
            <Text style={[styles.tabText, activeSide === 'back' && styles.tabTextActive]}>
              Back Side
            </Text>
          </TouchableOpacity>
        </View>

        {/* =========================================================================
            FRONT SIDE OF STAFF ID CARD (100% VISUAL MATCH TO WEBSITE TeacherIdCard)
            ========================================================================= */}
        {activeSide === 'front' ? (
          <View style={[styles.cardContainer, { width: CARD_WIDTH }]}>
            {/* Header: Deep Navy with Logo & School Name */}
            <View style={styles.cardHeader}>
              <View style={styles.headerRow}>
                <View style={styles.logoRing}>
                  <Image source={{ uri: logoUri }} style={styles.logoImage} resizeMode="contain" />
                </View>
                <View style={styles.headerInfo}>
                  <Text style={styles.schoolName} numberOfLines={2}>
                    {schoolName}
                  </Text>
                  <Text style={styles.affiliationText}>
                    CBSE Affiliation Code: {affiliationCode}
                  </Text>
                  <Text style={styles.addressText} numberOfLines={1}>
                    {schoolAddress}
                  </Text>
                </View>
              </View>

              {/* Golden Wave Badge Ribbon */}
              <View style={styles.goldRibbon}>
                <Text style={styles.goldRibbonText}>FACULTY / STAFF IDENTITY CARD</Text>
              </View>
            </View>

            {/* Front Body */}
            <View style={styles.cardBody}>
              {/* Portrait Area with Dual Gold/Navy Border */}
              <View style={styles.portraitWrapper}>
                <View style={styles.portraitGoldFrame}>
                  <View style={styles.portraitInner}>
                    {photoUri && !photoError ? (
                      <Image
                        source={{ uri: photoUri }}
                        style={styles.portraitImg}
                        resizeMode="cover"
                        onError={() => setPhotoError(true)}
                      />
                    ) : (
                      <View style={styles.portraitPlaceholder}>
                        <Text style={styles.portraitInitials}>{initials}</Text>
                        <Text style={styles.portraitStaffLabel}>STAFF</Text>
                      </View>
                    )}
                  </View>

                )}
              </View>

              <Text style={styles.staffName}>{idView.name || user.name}</Text>

                </View>

                {/* Blood Group Badge (Only if verified and recorded) */}
                {bloodGroup && (
                  <View style={styles.bloodGroupBadge}>
                    <Text style={styles.bloodDropIcon}>🩸</Text>
                    <Text style={styles.bloodGroupText}>{bloodGroup}</Text>
                  </View>
                )}
              </View>


              {/* Staff Name & Designation */}
              <Text style={styles.staffName} numberOfLines={1}>
                {user.name}
              </Text>
              <View style={styles.designationBadge}>
                <Text style={styles.briefcaseIcon}>💼</Text>
                <Text style={styles.designationText}>{designation}</Text>
              </View>

              {/* Off-White Information Panel with Golden Left Accent */}
              <View style={styles.infoPanel}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Staff ID:</Text>
                  <View style={styles.empIdBadge}>
                    <Text style={styles.empIdText}>{employeeId}</Text>
                  </View>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Qualification:</Text>
                  <Text style={styles.infoValue} numberOfLines={1}>
                    {qualification}
                  </Text>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Dept / Subject:</Text>
                  <Text style={styles.infoValue} numberOfLines={1}>
                    {department}{subjectsDisplay ? ` · ${subjectsDisplay}` : ''}
                  </Text>
                </View>


                {!!bloodGroup && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailLabel}>Blood Group:</Text>
                    <Text style={styles.detailValue}>{bloodGroup}</Text>
                  </View>
                )}

                <View style={[styles.infoRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                  <Text style={styles.infoLabel}>Joining Date:</Text>
                  <Text style={styles.infoValue}>{joiningDate}</Text>
                </View>
              </View>
            </View>

            {/* Front Footer: Validity & Principal Signature */}
            <View style={styles.cardFooter}>
              <View style={styles.validityCol}>
                <Text style={styles.validityLabel}>Card Valid Till</Text>
                <Text style={styles.validityValue}>31 MARCH 2027</Text>
              </View>

              <View style={styles.signatureCol}>
                <View style={styles.signatureArea}>
                  {principalSignatureUri && !sigError ? (
                    <Image
                      source={{ uri: principalSignatureUri }}
                      style={styles.signatureImg}
                      resizeMode="contain"
                      onError={() => setSigError(true)}
                    />
                  ) : (
                    <Text style={styles.signatureHandwritten}>{principalName}</Text>
                  )}
                </View>
                <Text style={styles.signatureTitle}>Principal / Auth. Signatory</Text>
              </View>
            </View>

            {/* Bottom Golden Curved Stripe */}
            <View style={styles.bottomGoldStripe} />
          </View>
        ) : (
          /* =========================================================================
             BACK SIDE OF STAFF ID CARD (MATCHING WEBSITE TeacherIdCard BACK)
             ========================================================================= */
          <View style={[styles.cardContainer, { width: CARD_WIDTH }]}>
            {/* Back Header */}
            <View style={styles.cardHeader}>
              <View style={styles.headerRow}>
                <View style={[styles.logoRing, { width: 32, height: 32 }]}>
                  <Image source={{ uri: logoUri }} style={styles.logoImage} resizeMode="contain" />
                </View>
                <View style={styles.headerInfo}>
                  <Text style={[styles.schoolName, { fontSize: 11 }]}>{schoolName}</Text>
                  <Text style={styles.affiliationText}>CAMPUS CREDENTIAL CARD</Text>
                </View>

              </View>
            </View>


              {/* Authorized Principal Signature */}
              <View style={styles.signatureRow}>
                <View style={styles.signatureCol}>
                  <View style={styles.signatureLine} />
                  {!!principalName && <Text style={styles.signatureName}>{principalName}</Text>}
                  <Text style={styles.signatureTitle}>Principal / Issuing Authority</Text>

            {/* Back Body */}
            <View style={[styles.cardBody, { paddingVertical: 14 }]}>
              {/* QR Code Container */}
              <View style={styles.qrContainer}>
                <View style={styles.qrBox}>
                  <Text style={styles.qrIcon}>▦</Text>

                </View>
                <Text style={styles.qrEmpCode}>{employeeId}</Text>
                <Text style={styles.qrSubText}>Scan for Staff Verification</Text>
              </View>

              {/* Emergency Contact & Campus Help */}
              <View style={[styles.infoPanel, { marginTop: 12 }]}>
                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Emergency Contact:</Text>
                  <Text style={[styles.infoValue, { fontWeight: '700' }]}>{emergencyPhone}</Text>
                </View>

                <View style={styles.infoRow}>
                  <Text style={styles.infoLabel}>Helpline:</Text>
                  <Text style={styles.infoValue}>{SCHOOL_INFO.phone}</Text>
                </View>

                <View style={[styles.infoRow, { borderBottomWidth: 0, paddingBottom: 0 }]}>
                  <Text style={styles.infoLabel}>Campus Email:</Text>
                  <Text style={styles.infoValue}>{SCHOOL_INFO.email}</Text>
                </View>
              </View>

              {/* Terms & Conditions Notice */}
              <View style={styles.termsBox}>
                <Text style={styles.termsTitle}>TERMS OF ISSUE & PROPERTY</Text>
                <Text style={styles.termsText}>
                  1. This card is non-transferable and remains the official property of Residential PDS Public School Sheohar.{'\n'}
                  2. Must be visibly displayed at all times within school campus premises.{'\n'}
                  3. If lost or damaged, report immediately to the Administrative Office.
                </Text>
              </View>
            </View>

            {/* Card Footer Stripe */}
            <View style={styles.cardFooter}>
              <Text style={styles.footerText}>
                Campus: {campusAddress}

            {/* Back Footer */}
            <View style={[styles.cardFooter, { justifyContent: 'center' }]}>
              <Text style={styles.returnNotice}>
                If found, please return to: {schoolAddress}

              </Text>
            </View>

            <View style={styles.bottomGoldStripe} />
          </View>
        )}


        {/* Institutional Web Note */}
        <View style={styles.noteBox}>
          <Text style={styles.noteTitle}>Official Digital ID Card</Text>
          <Text style={styles.noteText}>
            This digital ID card is active for the academic session 2026-2027. Physical PVC cards and RFID smart badges can be collected from the school administrative office.
          </Text>

        </View>
        <Text style={styles.flipHint}>Tap the card to flip it</Text>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({

  safeArea: { flex: 1, backgroundColor: '#F7F9FC' },
  scrollContent: { flexGrow: 1, paddingTop: 16, paddingBottom: 24 },
  loadingBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingBottom: 10 },
  loadingText: { fontSize: 12, color: '#64748B', fontWeight: '600' },
  sideSwitch: {
    flexDirection: 'row', alignSelf: 'center', marginTop: 16, backgroundColor: '#E2E8F0', borderRadius: 999, padding: 3,
  },
  sideBtn: { minHeight: 44, minWidth: 96, alignItems: 'center', justifyContent: 'center', borderRadius: 999, paddingHorizontal: 16 },
  sideBtnActive: { backgroundColor: '#0B2545' },
  sideBtnText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  sideBtnTextActive: { color: '#FFFFFF' },
  flipHint: { textAlign: 'center', fontSize: 11, color: '#64748B', marginTop: 8 },
  webOnlyNote: { textAlign: 'center', fontSize: 11, color: '#64748B', paddingHorizontal: 16, paddingVertical: 8 },

  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    alignItems: 'center',
    paddingBottom: 32,
  },
  statusRow: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  verifiedDot: {
    color: '#059669',
    fontSize: 9,
  },
  verifiedText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
  },
  tabContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
    backgroundColor: '#E2E8F0',
    padding: 3,
    borderRadius: 10,
  },
  tabBtn: {
    paddingHorizontal: 20,
    paddingVertical: 7,
    borderRadius: 8,
  },
  tabBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#0F172A',
  },
  cardContainer: {
    backgroundColor: '#071626',
    borderRadius: 20,
    borderWidth: 1.5,
    borderColor: '#1B334D',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 10,
  },
  cardHeader: {
    backgroundColor: '#061423',
    paddingTop: 14,
    paddingHorizontal: 14,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 158, 11, 0.3)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoRing: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 2,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  headerInfo: {
    flex: 1,
  },
  schoolName: {
    fontSize: 12,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.2,
    lineHeight: 15,
  },
  affiliationText: {
    fontSize: 8,
    fontWeight: '700',
    color: '#F59E0B',
    marginTop: 2,
    letterSpacing: 0.4,
  },
  addressText: {
    fontSize: 7.5,
    color: '#CBD5E1',
    marginTop: 1,
  },
  goldRibbon: {
    marginTop: 8,
    backgroundColor: '#F59E0B',
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 20,
    alignItems: 'center',
  },
  goldRibbonText: {
    fontSize: 8.5,
    fontWeight: '900',
    color: '#091B2C',
    letterSpacing: 1,
  },
  cardBody: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    alignItems: 'center',
  },
  portraitWrapper: {
    position: 'relative',
    marginBottom: 8,
  },
  portraitGoldFrame: {
    width: 110,
    height: 126,
    borderRadius: 14,
    padding: 2.5,
    backgroundColor: '#F59E0B',
  },
  portraitInner: {
    width: '100%',
    height: '100%',
    borderRadius: 11,
    backgroundColor: '#0D2238',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  portraitImg: {
    width: '100%',
    height: '100%',
  },
  portraitPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  portraitInitials: {
    fontSize: 32,
    fontWeight: '900',
    color: '#FDE68A',
  },
  portraitStaffLabel: {
    fontSize: 8,
    fontWeight: '700',
    color: '#CBD5E1',
    marginTop: 2,
    letterSpacing: 1,
  },
  bloodGroupBadge: {
    position: 'absolute',
    bottom: -6,
    right: -6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#C8102E',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  bloodDropIcon: {
    fontSize: 9,
  },
  bloodGroupText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  staffName: {
    fontSize: 15,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  designationBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 2.5,
    borderRadius: 6,
    backgroundColor: '#0E2742',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
  },
  briefcaseIcon: {
    fontSize: 10,
  },
  designationText: {
    fontSize: 9.5,
    fontWeight: '800',
    color: '#FDE68A',
    letterSpacing: 0.5,
  },
  infoPanel: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#F59E0B',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 10,
    gap: 6,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 5,
  },
  infoLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748B',
  },
  infoValue: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#1E293B',
    maxWidth: '65%',
    textAlign: 'right',
  },
  empIdBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#FCD34D',
  },
  empIdText: {
    fontSize: 9.5,
    fontWeight: '900',
    color: '#78350F',
    fontFamily: 'monospace',
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    backgroundColor: '#05111C',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(245, 158, 11, 0.4)',
  },
  validityCol: {
    justifyContent: 'center',
  },
  validityLabel: {
    fontSize: 7,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
  },
  validityValue: {
    fontSize: 8.5,
    fontWeight: '900',
    color: '#FDE68A',
    marginTop: 1,
  },
  signatureCol: {
    alignItems: 'center',
  },
  signatureArea: {
    width: 100,
    height: 22,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(245, 158, 11, 0.6)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  signatureImg: {
    width: '100%',
    height: '100%',
  },
  signatureHandwritten: {
    fontSize: 11,
    fontWeight: '700',
    fontStyle: 'italic',
    color: '#FDE68A',
  },
  signatureTitle: {
    fontSize: 7,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  bottomGoldStripe: {
    height: 4,
    backgroundColor: '#F59E0B',
  },
  qrContainer: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  qrBox: {
    width: 90,
    height: 90,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#F59E0B',
  },
  qrIcon: {
    fontSize: 48,
    color: '#071626',
  },
  qrEmpCode: {
    fontSize: 10,
    fontWeight: '800',
    color: '#FDE68A',
    marginTop: 6,
    fontFamily: 'monospace',
  },
  qrSubText: {
    fontSize: 8,
    color: '#94A3B8',
    marginTop: 2,
  },
  termsBox: {
    width: '100%',
    backgroundColor: '#0E2742',
    borderRadius: 8,
    padding: 8,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#1E3A5F',
  },
  termsTitle: {
    fontSize: 7.5,
    fontWeight: '800',
    color: '#F59E0B',
    marginBottom: 4,
    letterSpacing: 0.5,
  },
  termsText: {
    fontSize: 7.5,
    color: '#CBD5E1',
    lineHeight: 11,
  },
  returnNotice: {
    fontSize: 7.5,
    color: '#94A3B8',
    textAlign: 'center',
  },
  noteBox: {
    width: CARD_WIDTH,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  noteTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 4,
  },
  noteText: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },

});
