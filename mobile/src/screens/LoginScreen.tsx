import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
} from 'react-native';
import { SchoolHeader } from '../components/SchoolHeader';
import { LoginTabSelector } from '../components/LoginTabSelector';
import { StaffLoginForm } from '../components/StaffLoginForm';
import { StudentLoginForm } from '../components/StudentLoginForm';
import { ParentLoginForm } from '../components/ParentLoginForm';
import { LoginTabType, User } from '../types';
import { BRAND_COLORS, SCHOOL_INFO } from '../utils/branding';
import { apiService } from '../services/apiService';

interface LoginScreenProps {
  onLoginSuccess: (user: User) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [activeTab, setActiveTab] = useState<LoginTabType>('staff');
  const [isWakingUp, setIsWakingUp] = useState(false);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);

  useEffect(() => {
    // Subscribe to cold start alerts
    const unsubscribe = apiService.subscribeColdStart((waking) => {
      setIsWakingUp(waking);
    });

    // Check server status in background
    apiService
      .request('/api/health', 'GET', undefined, { timeoutMs: 8000, retries: 0 })
      .then((res) => {
        setServerOnline(res.ok);
      })
      .catch(() => {
        setServerOnline(false);
      });

    return () => {
      unsubscribe();
    };
  }, []);

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Header with School Branding */}
          <SchoolHeader subtitle="Digital Campus Mobile App" />

          {/* Server Status Pill */}
          <View style={styles.statusRow}>
            <View
              style={[
                styles.serverStatusDot,
                serverOnline === true && styles.serverStatusOnline,
                serverOnline === false && styles.serverStatusOffline,
              ]}
            />
            <Text style={styles.serverStatusText}>
              {serverOnline === true
                ? 'Production Server Connected (Render)'
                : serverOnline === false
                ? 'Server asleep / checking connection...'
                : 'Connecting to Cloud Backend...'}
            </Text>
          </View>

          {/* Three dedicated login tabs */}
          <LoginTabSelector
            activeTab={activeTab}
            onSelectTab={(tab) => setActiveTab(tab)}
          />

          {/* Active Tab Form */}
          <View style={styles.formContainer}>
            {activeTab === 'staff' && (
              <StaffLoginForm
                onLoginSuccess={onLoginSuccess}
                isWakingUp={isWakingUp}
              />
            )}
            {activeTab === 'student' && (
              <StudentLoginForm
                onLoginSuccess={onLoginSuccess}
                isWakingUp={isWakingUp}
              />
            )}
            {activeTab === 'parent' && (
              <ParentLoginForm
                onLoginSuccess={onLoginSuccess}
                isWakingUp={isWakingUp}
              />
            )}
          </View>

          {/* Institutional Footer */}
          <View style={styles.footer}>
            <Text style={styles.footerSchool}>{SCHOOL_INFO.name}</Text>
            <Text style={styles.footerDetails}>
              {SCHOOL_INFO.address}
            </Text>
            <Text style={styles.footerContacts}>
              Helpline: {SCHOOL_INFO.phone} | {SCHOOL_INFO.email}
            </Text>
            <Text style={styles.footerCopyright}>
              Academic Session {SCHOOL_INFO.currentSession} • Mobile Portal v1.0
            </Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  keyboardView: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    paddingBottom: 24,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  serverStatusDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#94A3B8',
    marginRight: 6,
  },
  serverStatusOnline: {
    backgroundColor: '#10B981',
  },
  serverStatusOffline: {
    backgroundColor: '#F59E0B',
  },
  serverStatusText: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '500',
  },
  formContainer: {
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    overflow: 'hidden',
  },
  footer: {
    alignItems: 'center',
    marginTop: 24,
    paddingHorizontal: 20,
  },
  footerSchool: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
    textAlign: 'center',
  },
  footerDetails: {
    fontSize: 10,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 2,
  },
  footerContacts: {
    fontSize: 10,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 2,
  },
  footerCopyright: {
    fontSize: 9,
    color: '#94A3B8',
    marginTop: 6,
  },
});
