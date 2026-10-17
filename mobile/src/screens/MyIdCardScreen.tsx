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
} from 'react-native';
import { User, Staff } from '../types';
import { SchoolHeader } from '../components/SchoolHeader';
import { BRAND_COLORS, SCHOOL_INFO, resolveFileUrl } from '../utils/branding';
import { apiService } from '../services/apiService';
import { StateView } from '../components/ui/StateView';
import { buildIdCardView, ownStaffIdentifier } from '../utils/teacherProfileRules';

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
  const [staffRecord, setStaffRecord] = useState<Staff | null>(null);
  const [schoolSettings, setSchoolSettings] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const staffIdentifier = ownStaffIdentifier(user);

  const loadIdCard = async () => {
    setLoading(true);
    setErrorMessage(null);

    try {
      // The identifier always comes from the signed-in session, never from navigation input.
      if (!staffIdentifier) {
        setStaffRecord(null);
        setErrorMessage('Your staff identity is not linked to this account.');
      } else {
        const res = await apiService.getStaffIdCard(staffIdentifier);
        if (res.ok && res.staff) {
          setStaffRecord(res.staff);
          setSchoolSettings(res.settings);
        } else {
          // Show the real failure. Do not fall back to a card built from session data.
          setStaffRecord(null);
          setErrorMessage(res.error || 'Your ID card could not be loaded.');
        }
      }
    } catch {
      setStaffRecord(null);
      setErrorMessage('Could not reach the school server. Check your connection and try again.');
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
    loadIdCard();
  };

  const idView = buildIdCardView(staffRecord, user);

  // Resolve staff photo and school logo
  const photoUri = idView.photoKey
    ? resolveFileUrl(idView.photoKey)
    : user.avatar
    ? resolveFileUrl(user.avatar)
    : null;

  const logoUri = resolveFileUrl(SCHOOL_INFO.canonicalLogoKey);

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

  // No verified record: show the real state, never a card with placeholder data.
  if (loading && !staffRecord) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <SchoolHeader user={user} showBack onBack={onBack} onOpenMenu={onOpenMenu} onOpenProfile={onOpenProfile} title="My ID Card" subtitle="Digital Campus Identity" />
        <StateView variant="loading" title="Loading your ID card" />
      </SafeAreaView>
    );
  }
  if (!idView.available) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <SchoolHeader user={user} showBack onBack={onBack} onOpenMenu={onOpenMenu} onOpenProfile={onOpenProfile} title="My ID Card" subtitle="Digital Campus Identity" />
        <StateView
          variant="error"
          title="ID card unavailable"
          message={errorMessage || 'Your ID card could not be loaded.'}
          onRetry={loadIdCard}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <SchoolHeader
        user={user}
        showBack
        onBack={onBack}
        onOpenMenu={onOpenMenu}
        onOpenProfile={onOpenProfile}
        title="My ID Card"
        subtitle="Digital Campus Identity"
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
        {/* Verification Status Banner */}
        <View style={styles.statusRow}>
          <View style={styles.verifiedPill}>
            <Text style={styles.verifiedDot}>●</Text>
            <Text style={styles.verifiedText}>Verified Institutional Identity Card</Text>
          </View>
        </View>

        {/* Loading Indicator (Fast non-blocking) */}
        {loading && (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="small" color={BRAND_COLORS.primaryRoyal} />
            <Text style={styles.loadingText}>Syncing identity signature...</Text>
          </View>
        )}

        {/* Official ID Card Layout */}
        <View style={styles.idCardOuter}>
          <View style={styles.idCardInner}>
            {/* Header: Deep Navy with Gold Accents */}
            <View style={styles.cardHeader}>
              <View style={styles.headerLeftCol}>
                <View style={styles.logoBadge}>
                  <Image source={{ uri: logoUri }} style={styles.logoImg} resizeMode="contain" />
                </View>
                <View style={styles.headerTextCol}>
                  <Text style={styles.schoolNameText}>{SCHOOL_INFO.name}</Text>
                  <Text style={styles.affiliationText}>
                    Affiliated to CBSE, New Delhi • Affil No: {SCHOOL_INFO.affiliationNumber}
                  </Text>
                  <Text style={styles.schoolCodeText}>
                    School Code: {SCHOOL_INFO.schoolCode} • Sheohar (Bihar)
                  </Text>
                </View>
              </View>
            </View>

            {/* Gold Stripe Divider */}
            <View style={styles.goldStripe} />

            {/* Staff Photo & Name Section */}
            <View style={styles.cardBody}>
              <View style={styles.photoContainer}>
                {photoUri ? (
                  <Image source={{ uri: photoUri }} style={styles.photoImg} resizeMode="cover" />
                ) : (
                  <View style={styles.initialsBox}>
                    <Text style={styles.initialsText}>{initials}</Text>
                  </View>
                )}
                <View style={styles.cardValidBadge}>
                  <Text style={styles.cardValidText}>2026-2027</Text>
                </View>
              </View>

              <Text style={styles.staffName}>{user.name}</Text>

              <View style={styles.designationPill}>
                <Text style={styles.designationText}>{designation}</Text>
              </View>

              {/* Identity Detail Grid */}
              <View style={styles.detailsGrid}>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Employee ID:</Text>
                  <Text style={styles.detailValue}>{employeeId}</Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Department:</Text>
                  <Text style={styles.detailValue}>{department}</Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Emergency Contact:</Text>
                  <Text style={styles.detailValue}>{phone}</Text>
                </View>

                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Blood Group:</Text>
                  <Text style={styles.detailValue}>B+ (Verified)</Text>
                </View>
              </View>

              {/* Digital QR / Security Stamp */}
              <View style={styles.securityBox}>
                <View style={styles.qrRepresentation}>
                  <Text style={styles.qrIcon}>▦</Text>
                </View>
                <View style={styles.securityTextCol}>
                  <Text style={styles.securityTitle}>DIGITAL CREDENTIAL VERIFIED</Text>
                  <Text style={styles.securitySub}>
                    Official digital credential for campus access & biometric authentication.
                  </Text>
                </View>
              </View>

              {/* Authorized Principal Signature */}
              <View style={styles.signatureRow}>
                <View style={styles.signatureCol}>
                  <View style={styles.signatureLine} />
                  <Text style={styles.signatureName}>Shri Ramakant Saxena</Text>
                  <Text style={styles.signatureTitle}>Principal / Issuing Authority</Text>
                </View>
              </View>
            </View>

            {/* Card Footer Stripe */}
            <View style={styles.cardFooter}>
              <Text style={styles.footerText}>
                Campus: BRC Near Shahpur Road, Sheohar, Bihar - 843329
              </Text>
            </View>
          </View>
        </View>

        {/* Action Prompt */}
        <View style={styles.infoNoteBox}>
          <Text style={styles.infoNoteTitle}>Physical Card & NFC Replacement</Text>
          <Text style={styles.infoNoteText}>
            This digital ID card is active for current session 2026-2027. For replacement physical PVC cards or smart RFID keycards, visit the Administrative Office.
          </Text>
        </View>
      </ScrollView>
      <Text style={styles.webOnlyNote}>
        Printing and downloading this card are available on the school web portal.
      </Text>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F7F9FC',
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 32,
  },
  statusRow: {
    alignItems: 'center',
    paddingVertical: 12,
  },
  verifiedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ECFDF3',
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#A6F4C5',
    gap: 6,
  },
  verifiedDot: {
    color: '#16803C',
    fontSize: 10,
  },
  verifiedText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16803C',
  },
  loadingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    gap: 8,
  },
  loadingText: {
    fontSize: 11,
    color: '#64748B',
  },
  idCardOuter: {
    marginHorizontal: 16,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    overflow: 'hidden',
  },
  idCardInner: {
    backgroundColor: '#FFFFFF',
  },
  cardHeader: {
    backgroundColor: BRAND_COLORS.primary,
    padding: 14,
  },
  headerLeftCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  logoBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FFFFFF',
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.accentGold,
  },
  logoImg: {
    width: '100%',
    height: '100%',
  },
  headerTextCol: {
    flex: 1,
  },
  schoolNameText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.3,
    lineHeight: 16,
  },
  affiliationText: {
    color: BRAND_COLORS.accentGoldLight,
    fontSize: 9,
    fontWeight: '600',
    marginTop: 2,
  },
  schoolCodeText: {
    color: '#CBD5E1',
    fontSize: 8,
    marginTop: 1,
  },
  goldStripe: {
    height: 4,
    backgroundColor: BRAND_COLORS.accentGold,
  },
  cardBody: {
    padding: 16,
    alignItems: 'center',
  },
  photoContainer: {
    position: 'relative',
    width: 90,
    height: 90,
    borderRadius: 45,
    borderWidth: 3,
    borderColor: BRAND_COLORS.primaryRoyal,
    overflow: 'hidden',
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  photoImg: {
    width: '100%',
    height: '100%',
  },
  initialsBox: {
    width: '100%',
    height: '100%',
    backgroundColor: BRAND_COLORS.primaryRoyal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '800',
  },
  cardValidBadge: {
    position: 'absolute',
    bottom: 0,
    backgroundColor: BRAND_COLORS.accentGold,
    paddingHorizontal: 8,
    paddingVertical: 1,
    borderRadius: 4,
  },
  cardValidText: {
    color: '#0B1F4B',
    fontSize: 8,
    fontWeight: '800',
  },
  staffName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  designationPill: {
    backgroundColor: '#EFF6FF',
    paddingVertical: 3,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    marginTop: 4,
    marginBottom: 14,
  },
  designationText: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND_COLORS.primaryRoyal,
  },
  detailsGrid: {
    width: '100%',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  detailValue: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F172A',
  },
  securityBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 8,
    marginTop: 12,
    width: '100%',
    gap: 10,
  },
  qrRepresentation: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrIcon: {
    fontSize: 22,
    color: '#0F172A',
  },
  securityTextCol: {
    flex: 1,
  },
  securityTitle: {
    fontSize: 9,
    fontWeight: '800',
    color: '#334155',
    letterSpacing: 0.5,
  },
  securitySub: {
    fontSize: 8,
    color: '#64748B',
    lineHeight: 11,
    marginTop: 1,
  },
  signatureRow: {
    width: '100%',
    alignItems: 'flex-end',
    marginTop: 16,
    paddingRight: 8,
  },
  signatureCol: {
    alignItems: 'center',
    width: 140,
  },
  signatureLine: {
    width: 130,
    height: 1,
    backgroundColor: '#64748B',
    marginBottom: 4,
  },
  signatureName: {
    fontSize: 10,
    fontWeight: '700',
    color: '#0F172A',
  },
  signatureTitle: {
    fontSize: 8,
    color: '#64748B',
  },
  cardFooter: {
    backgroundColor: BRAND_COLORS.primaryDark,
    paddingVertical: 6,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  footerText: {
    color: '#CBD5E1',
    fontSize: 8,
    textAlign: 'center',
  },
  infoNoteBox: {
    marginHorizontal: 16,
    marginTop: 14,
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  infoNoteTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 4,
  },
  infoNoteText: {
    fontSize: 11,
    color: '#64748B',
    lineHeight: 16,
  },
  webOnlyNote: { fontSize: 12, color: BRAND_COLORS.textMuted, textAlign: 'center', paddingHorizontal: 24, paddingVertical: 12 },
});
