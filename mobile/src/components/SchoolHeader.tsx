import React from 'react';
import { View, Text, StyleSheet, Image } from 'react-native';
import { BRAND_COLORS, SCHOOL_INFO, resolveFileUrl } from '../utils/branding';

interface SchoolHeaderProps {
  compact?: boolean;
  subtitle?: string;
}

export const SchoolHeader: React.FC<SchoolHeaderProps> = ({
  compact = false,
  subtitle,
}) => {
  const logoUri = resolveFileUrl(SCHOOL_INFO.canonicalLogoKey);

  return (
    <View style={[styles.container, compact && styles.containerCompact]}>
      {/* School Badge / Logo */}
      <View style={[styles.logoWrapper, compact && styles.logoWrapperCompact]}>
        <Image
          source={{ uri: logoUri }}
          style={[styles.logoImage, compact && styles.logoImageCompact]}
          resizeMode="contain"
        />
      </View>

      {/* School Identity */}
      <View style={styles.textWrapper}>
        <Text style={[styles.schoolName, compact && styles.schoolNameCompact]}>
          {SCHOOL_INFO.name}
        </Text>
        <Text style={styles.cbseTag}>
          Affiliated to {SCHOOL_INFO.board} (Affiliation No. {SCHOOL_INFO.affiliationNumber})
        </Text>
        {subtitle ? (
          <Text style={styles.subtitle}>{subtitle}</Text>
        ) : (
          <Text style={styles.campusLocation}>Sheohar, Bihar - 843329</Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingVertical: 18,
    paddingHorizontal: 16,
    backgroundColor: BRAND_COLORS.primary,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
  containerCompact: {
    paddingVertical: 12,
    borderBottomLeftRadius: 16,
    borderBottomRightRadius: 16,
  },
  logoWrapper: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    padding: 6,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: BRAND_COLORS.accentGold,
    marginBottom: 10,
  },
  logoWrapperCompact: {
    width: 48,
    height: 48,
    borderRadius: 24,
    padding: 4,
    marginBottom: 6,
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
  logoImageCompact: {
    width: '100%',
    height: '100%',
  },
  textWrapper: {
    alignItems: 'center',
  },
  schoolName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 0.4,
  },
  schoolNameCompact: {
    fontSize: 14,
  },
  cbseTag: {
    color: BRAND_COLORS.accentGoldLight,
    fontSize: 11,
    fontWeight: '600',
    marginTop: 3,
    textAlign: 'center',
  },
  campusLocation: {
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 2,
  },
  subtitle: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '500',
    marginTop: 4,
  },
});
