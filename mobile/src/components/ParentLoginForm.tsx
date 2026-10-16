import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import { BRAND_COLORS } from '../utils/branding';
import { apiService } from '../services/apiService';
import { User } from '../types';

interface ParentLoginFormProps {
  onLoginSuccess: (user: User) => void;
  isWakingUp?: boolean;
}

export const ParentLoginForm: React.FC<ParentLoginFormProps> = ({
  onLoginSuccess,
  isWakingUp = false,
}) => {
  const [mobileNumber, setMobileNumber] = useState('');
  const [childDob, setChildDob] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMessage(null);
    const cleanMobile = mobileNumber.replace(/\D/g, '').slice(-10);
    const cleanDob = childDob.trim();

    if (cleanMobile.length < 10) {
      setErrorMessage('Please enter your 10-digit registered mobile number.');
      return;
    }
    if (!cleanDob) {
      setErrorMessage("Please enter your child's Date of Birth (DD-MM-YYYY) or your portal password.");
      return;
    }

    setLoading(true);
    try {
      const result = await apiService.loginParent(cleanMobile, cleanDob, rememberMe);
      if (result.success && result.user) {
        onLoginSuccess(result.user);
      } else {
        setErrorMessage(
          result.error ||
          'Parent authentication failed. Please verify your mobile number and child Date of Birth.'
        );
      }
    } catch {
      setErrorMessage('Unable to connect to school server. Please verify your internet connection.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.badgeBanner}>
        <Text style={styles.badgeText}>Parent Portal: Fees, Attendance, Results & Sibling Switcher</Text>
      </View>

      <Text style={styles.label}>Registered Mobile Number</Text>
      <TextInput
        style={styles.input}
        placeholder="10-digit mobile number (e.g. 9876543210)"
        placeholderTextColor="#94A3B8"
        value={mobileNumber}
        onChangeText={(text) => {
          setMobileNumber(text);
          if (errorMessage) setErrorMessage(null);
        }}
        keyboardType="phone-pad"
        maxLength={10}
        editable={!loading}
      />

      <Text style={styles.label}>Child's Date of Birth (or Password)</Text>
      <TextInput
        style={styles.input}
        placeholder="DD-MM-YYYY (e.g. 10-04-2022) or Password"
        placeholderTextColor="#94A3B8"
        value={childDob}
        onChangeText={(text) => {
          setChildDob(text);
          if (errorMessage) setErrorMessage(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!loading}
      />
      <Text style={styles.fieldHint}>
        Enter child's Date of Birth as DD-MM-YYYY or your registered account password.
      </Text>

      {/* Remember Me */}
      <TouchableOpacity
        style={styles.rememberRow}
        onPress={() => setRememberMe(!rememberMe)}
        activeOpacity={0.8}
      >
        <View style={[styles.checkbox, rememberMe && styles.checkboxActive]}>
          {rememberMe && <Text style={styles.checkmark}>✓</Text>}
        </View>
        <Text style={styles.rememberText}>Keep my parent account signed in</Text>
      </TouchableOpacity>

      {isWakingUp && (
        <View style={styles.coldStartNotice}>
          <ActivityIndicator size="small" color={BRAND_COLORS.warning} />
          <Text style={styles.coldStartText}>
            Connecting to cloud server...
          </Text>
        </View>
      )}

      {errorMessage && (
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>{errorMessage}</Text>
        </View>
      )}

      <TouchableOpacity
        style={[styles.submitButton, loading && styles.submitButtonDisabled]}
        onPress={handleSubmit}
        disabled={loading}
        activeOpacity={0.8}
      >
        {loading ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator size="small" color="#FFFFFF" />
            <Text style={styles.submitButtonText}>Verifying Parent...</Text>
          </View>
        ) : (
          <Text style={styles.submitButtonText}>Sign In to Parent Portal</Text>
        )}
      </TouchableOpacity>

      <Text style={styles.helpText}>
        Parents with multiple enrolled children will have all siblings linked automatically.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  badgeBanner: {
    backgroundColor: '#EFF8FF',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignSelf: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  badgeText: {
    fontSize: 11,
    color: BRAND_COLORS.primaryBright,
    fontWeight: '600',
    textAlign: 'center',
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
    marginBottom: 6,
    marginTop: 4,
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 8,
  },
  fieldHint: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 14,
  },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: '#94A3B8',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
    backgroundColor: '#FFFFFF',
  },
  checkboxActive: {
    backgroundColor: BRAND_COLORS.primaryBright,
    borderColor: BRAND_COLORS.primaryBright,
  },
  checkmark: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  rememberText: {
    fontSize: 12,
    color: '#475569',
  },
  coldStartNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: BRAND_COLORS.warningLight,
    padding: 10,
    borderRadius: 8,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  coldStartText: {
    fontSize: 11,
    color: BRAND_COLORS.warning,
    marginLeft: 8,
    flex: 1,
  },
  errorContainer: {
    backgroundColor: BRAND_COLORS.errorLight,
    padding: 12,
    borderRadius: 10,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  errorText: {
    color: BRAND_COLORS.error,
    fontSize: 12,
    lineHeight: 17,
  },
  submitButton: {
    backgroundColor: BRAND_COLORS.accentGold,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: BRAND_COLORS.accentGold,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 4,
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  submitButtonText: {
    color: '#0F172A',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  helpText: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 14,
    lineHeight: 16,
  },
});
