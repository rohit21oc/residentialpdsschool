import React, { useState, useEffect, useRef } from 'react';
import { View, Text, ScrollView, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Animated, Easing } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SchoolLogo } from '../components/SchoolLogo';
import { LoginTabSelector } from '../components/LoginTabSelector';
import { StaffLoginForm } from '../components/StaffLoginForm';
import { StudentLoginForm } from '../components/StudentLoginForm';
import { ParentLoginForm } from '../components/ParentLoginForm';
import { LoginTabType, User } from '../types';
import { BRAND_COLORS, SCHOOL_INFO } from '../utils/branding';
import { apiService } from '../services/apiService';
import { SystemBars } from '../components/SystemBars';
import { ForgotPasswordModal } from '../components/auth/ForgotPasswordModal';
import { NOT_CONFIGURED, affiliationLine, useSchoolIdentity } from '../services/schoolIdentity';

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const sid = useSchoolIdentity();
  const [activeTab, setActiveTab] = useState<LoginTabType>('staff');
  const [isWakingUp, setIsWakingUp] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);

  // Entrance: crest scales in, name fades up, then the form card rises.
  const logoIn = useRef(new Animated.Value(0)).current;
  const nameIn = useRef(new Animated.Value(0)).current;
  const cardIn = useRef(new Animated.Value(0)).current;
  // Form swap: fade/slide each time the tab changes.
  const formIn = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const ease = Easing.out(Easing.cubic);
    Animated.parallel([
      Animated.timing(logoIn, { toValue: 1, duration: 450, useNativeDriver: true, easing: ease }),
      Animated.timing(nameIn, { toValue: 1, duration: 450, delay: 150, useNativeDriver: true, easing: ease }),
      Animated.timing(cardIn, { toValue: 1, duration: 500, delay: 250, useNativeDriver: true, easing: ease }),
    ]).start();
  }, [logoIn, nameIn, cardIn]);

  useEffect(() => {
    const unsubscribe = apiService.subscribeColdStart((waking) => setIsWakingUp(waking));
    // Wake the free-tier server early so sign-in is quicker; the result is not shown.
    apiService.request('/api/health', 'GET', undefined, { timeoutMs: 8000, retries: 0 }).catch(() => undefined);
    return () => unsubscribe();
  }, []);

  const selectTab = (tab: LoginTabType) => {
    if (tab === activeTab) return;
    formIn.setValue(0);
    setActiveTab(tab);
    Animated.timing(formIn, { toValue: 1, duration: 220, useNativeDriver: true, easing: Easing.out(Easing.cubic) }).start();
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <SystemBars bottomColor={BRAND_COLORS.primary} />
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <Animated.View style={{ opacity: logoIn, transform: [{ scale: logoIn.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }}>
              <View style={styles.logoRing}>
                <SchoolLogo size={84} framed={false} />
              </View>
            </Animated.View>
            <Animated.View style={{ opacity: nameIn, transform: [{ translateY: nameIn.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
              <Text style={styles.schoolName}>{sid.name}</Text>
            </Animated.View>
          </View>

          <Animated.View style={[styles.card, { opacity: cardIn, transform: [{ translateY: cardIn.interpolate({ inputRange: [0, 1], outputRange: [40, 0] }) }] }]}>
            <LoginTabSelector activeTab={activeTab} onSelectTab={selectTab} />
            <Animated.View style={{ opacity: formIn, transform: [{ translateY: formIn.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }}>
              {activeTab === 'staff' && <StaffLoginForm onLoginSuccess={onLoginSuccess} isWakingUp={isWakingUp} />}
              {activeTab === 'student' && <StudentLoginForm onLoginSuccess={onLoginSuccess} isWakingUp={isWakingUp} />}
              {activeTab === 'parent' && <ParentLoginForm onLoginSuccess={onLoginSuccess} isWakingUp={isWakingUp} />}
            </Animated.View>
            {activeTab !== 'student' && (
              <Pressable onPress={() => setForgotOpen(true)} style={styles.forgot} accessibilityRole="button">
                <Text style={styles.forgotText}>Forgot password?</Text>
              </Pressable>
            )}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
      <ForgotPasswordModal
        visible={forgotOpen}
        onClose={() => setForgotOpen(false)}
        hint={activeTab === 'parent' ? 'Enter the email saved on your parent account. We will email you a link to set a new password.' : 'Enter your registered email or login ID. We will email you a link to set a new password.'}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: BRAND_COLORS.primary },
  flex: { flex: 1 },
  scroll: { flexGrow: 1 },
  hero: { alignItems: 'center', paddingTop: 36, paddingBottom: 32, paddingHorizontal: 24 },
  logoRing: { width: 108, height: 108, borderRadius: 54, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: BRAND_COLORS.accentGold },
  schoolName: { marginTop: 16, color: '#FFFFFF', fontSize: 17, fontWeight: '800', textAlign: 'center', lineHeight: 23 },
  forgot: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  forgotText: { color: BRAND_COLORS.primaryRoyal, fontSize: 14, fontWeight: '700' },
  card: { flex: 1, backgroundColor: '#FFFFFF', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 24, paddingBottom: 32, minHeight: 380 },
});
