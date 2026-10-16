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

interface StudentLoginFormProps {
  onLoginSuccess: (user: User) => void;
  isWakingUp?: boolean;
}

export const StudentLoginForm: React.FC<StudentLoginFormProps> = ({
  onLoginSuccess,
  isWakingUp = false,
}) => {
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [dob, setDob] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    setErrorMessage(null);
    const cleanAdmission = admissionNumber.trim();
    const cleanDob = dob.trim();

    if (!cleanAdmission) {
      setErrorMessage('Please enter your Admission Number (e.g. PDS2026NUR01 or 64010001).');
      return;
    }
    if (!cleanDob) {
      setErrorMessage('Please enter your Date of Birth in DD-MM-YYYY format (e.g. 10-04-2022).');
      return;
    }

    setLoading(true);
    try {
      const result = await apiService.loginStudent(cleanAdmission, cleanDob, rememberMe);
      if (result.success && result.user) {
        onLoginSuccess(result.user);
      } else {
        setErrorMessage(result.error || 'Student authentication failed. Please verify your Admission Number and DOB.');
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
        <Text style={styles.badgeText}>Student Portal: Access Attendance, Results & ID Card</Text>
      </View>

      <Text style={styles.label}>Admission Number / Student ID</Text>
      <TextInput
        style={styles.input}
        placeholder="e.g. PDS2026NUR01"
        placeholderTextColor="#94A3B8"
        value={admissionNumber}
        onChangeText={(text) => {
          setAdmissionNumber(text);
          if (errorMessage) setErrorMessage(null);
        }}
        autoCapitalize="characters"
        autoCorrect={false}
        editable={!loading}
      />

      <Text style={styles.label}>Date of Birth (or Password)</Text>
      <TextInput
        style={styles.input}
        placeholder="DD-MM-YYYY (e.g. 10-04-2022)"
        placeholderTextColor="#94A3B8"
        value={dob}
        onChangeText={(text) => {
          setDob(text);
          if (errorMessage) setErrorMessage(null);
        }}
        autoCapitalize="none"
        autoCorrect={false}
        editable={!loading}
      />
      <Text style={styles.fieldHint}>
        Format: DD-MM-YYYY as registered in your official school admission record.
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
        <Text style={styles.rememberText}>Remember my login details</Text>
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
            <Text style={styles.submitButtonText}>Verifying Student...</Text>
          </View>
        ) : (
          <Text style={styles.submitButtonText}>Sign In to Student Portal</Text>
        )}
      </TouchableOpacity>

      <Text style={styles.helpText}>
        For admission number queries, consult your student ID card or contact the school office.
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
    backgroundColor: '#F0FDF4',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignSelf: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#DCFCE7',
  },
  badgeText: {
    fontSize: 11,
    color: BRAND_COLORS.success,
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
    backgroundColor: BRAND_COLORS.primaryRoyal,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: BRAND_COLORS.primaryRoyal,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    elevation: 4,
  },
  submitButtonDisabled: {
    opacity: 0.65,
  },
  submitButtonText: {
    color: '#FFFFFF',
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
