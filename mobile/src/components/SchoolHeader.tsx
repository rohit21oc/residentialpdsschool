import React from 'react';
import { View, Text, StyleSheet, Image, TouchableOpacity } from 'react-native';
import { BRAND_COLORS, SCHOOL_INFO, resolveFileUrl } from '../utils/branding';
import { User } from '../types';

interface SchoolHeaderProps {
  user?: User;
  onOpenMenu?: () => void;
  onOpenProfile?: () => void;
  showBack?: boolean;
  onBack?: () => void;
  title?: string;
  subtitle?: string;
}

export const SchoolHeader: React.FC<SchoolHeaderProps> = ({
  user,
  onOpenMenu,
  onOpenProfile,
  showBack = false,
  onBack,
  title,
  subtitle,
}) => {
  const logoUri = resolveFileUrl(SCHOOL_INFO.canonicalLogoKey);
  const avatarUri = user?.avatar ? resolveFileUrl(user.avatar) : null;
  const initials = (user?.name || 'User')
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <View style={styles.header}>
      {/* Left: Back button or Drawer Hamburger Menu */}
      <View style={styles.leftAction}>
        {showBack ? (
          <TouchableOpacity
            style={styles.actionButton}
            onPress={onBack}
            activeOpacity={0.7}
            accessibilityLabel="Go back"
          >
            <Text style={styles.backArrow}>‹</Text>
          </TouchableOpacity>
        ) : onOpenMenu ? (
          <TouchableOpacity
            style={styles.actionButton}
            onPress={onOpenMenu}
            activeOpacity={0.7}
            accessibilityLabel="Open navigation menu"
          >
            <Text style={styles.menuIcon}>☰</Text>
          </TouchableOpacity>
        ) : (
          <View style={styles.logoBadge}>
            <Image source={{ uri: logoUri }} style={styles.logoImage} resizeMode="contain" />
          </View>
        )}
      </View>

      {/* Center: School Branding or Screen Title */}
      <View style={styles.centerCol}>
        {title ? (
          <>
            <Text style={styles.screenTitle} numberOfLines={1}>
              {title}
            </Text>
            {subtitle ? (
              <Text style={styles.screenSubtitle} numberOfLines={1}>
                {subtitle}
              </Text>
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.brandTitleRow}>
              <View style={styles.logoTiny}>
                <Image source={{ uri: logoUri }} style={styles.logoImage} resizeMode="contain" />
              </View>
              <Text style={styles.brandTitle} numberOfLines={1}>
                {SCHOOL_INFO.shortName}
              </Text>
            </View>
            <Text style={styles.brandSubtitle}>
              CBSE Affiliation: {SCHOOL_INFO.affiliationNumber} • Sheohar
            </Text>
          </>
        )}
      </View>

      {/* Right: User Avatar / Profile Icon */}
      <View style={styles.rightAction}>
        {onOpenProfile && (
          <TouchableOpacity
            style={styles.avatarButton}
            onPress={onOpenProfile}
            activeOpacity={0.8}
            accessibilityLabel="Open user profile"
          >
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} resizeMode="cover" />
            ) : (
              <View style={styles.avatarFallback}>
                <Text style={styles.avatarInitials}>{initials}</Text>
              </View>
            )}
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: BRAND_COLORS.primary,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  leftAction: {
    width: 40,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  actionButton: {
    width: 38,
    height: 38,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuIcon: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  backArrow: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '300',
    lineHeight: 28,
  },
  logoBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    padding: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  logoTiny: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    padding: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  brandSubtitle: {
    color: BRAND_COLORS.accentGoldLight,
    fontSize: 10,
    fontWeight: '600',
    marginTop: 1,
  },
  screenTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  screenSubtitle: {
    color: BRAND_COLORS.accentGoldLight,
    fontSize: 10,
    marginTop: 1,
  },
  rightAction: {
    width: 40,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  avatarButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.accentGold,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: BRAND_COLORS.primaryRoyal,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  logoImage: {
    width: '100%',
    height: '100%',
  },
});
