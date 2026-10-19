import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { User, Student, ClassItem, Exam, SubjectItem } from '../types';
import { SchoolHeader } from '../components/SchoolHeader';
import { BRAND_COLORS } from '../utils/branding';
import { apiService } from '../services/apiService';
import { loadScopedPickers } from '../utils/teacherScope';
import { sanitizeMarksInput, validateMarksForSave, toggleAbsentRow } from '../utils/marksRules';
import { createSubmitGuard } from '../utils/submitGuard';

interface MarksEntryScreenProps {
  user: User;
  onBack: () => void;
  onOpenMenu?: () => void;
  onOpenProfile?: () => void;
}

interface StudentMarkInput {
  studentId: string;
  name: string;
  rollNumber?: string;
  admissionNumber?: string;
  marksObtained: string;
  isAbsent: boolean;
}

export const MarksEntryScreen: React.FC<MarksEntryScreenProps> = ({
  user,
  onBack,
  onOpenMenu,
  onOpenProfile,
}) => {
  // Selectors
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSection, setSelectedSection] = useState<string>('A');

  const [subjects, setSubjects] = useState<SubjectItem[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');

  // State
  const [maxMarks, setMaxMarks] = useState<number>(100);
  const [studentMarks, setStudentMarks] = useState<StudentMarkInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitGuard = useRef(createSubmitGuard()).current;
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // 1. Initial Load: Exams, Classes, Subjects
  useEffect(() => {
    const initData = async () => {
      try {
        const [examsRes, pickers] = await Promise.all([
          apiService.getExams(),
          loadScopedPickers(user, true),
        ]);

        if (examsRes.ok && examsRes.data.length > 0) {
          setExams(examsRes.data);
          setSelectedExamId(examsRes.data[0].id);
        }

        if (!pickers.ok) {
          setFeedback({ type: 'error', message: pickers.error || 'Could not load your classes and subjects.' });
        }

        if (pickers.ok && pickers.classes.length > 0) {
          setClasses(pickers.classes);
          const firstCls = pickers.classes[0];
          setSelectedClassId(firstCls.id || firstCls.name);
          const secs = Array.isArray(firstCls.sections) ? firstCls.sections : ['A'];
          setSelectedSection(typeof secs[0] === 'string' ? secs[0] : (secs[0] as any)?.name || 'A');
        }

        if (pickers.subjects.length > 0) {
          setSubjects(pickers.subjects);
          setSelectedSubjectId(pickers.subjects[0].id || pickers.subjects[0].name);
        }
      } catch (err) {
        console.warn('[MarksEntry] Init error:', err);
      }
    };

    initData();
  }, []);

  // 2. Load Students & Existing Marks
  const loadRosterAndMarks = async () => {
    if (!selectedClassId || !selectedExamId || !selectedSubjectId) return;

    setLoading(true);
    setFeedback(null);

    try {
      // Fetch students for class
      const studentsRes = await apiService.getStudents(100);
      let enrolled: Student[] = [];
      if (studentsRes.ok && studentsRes.data) {
        enrolled = studentsRes.data.filter((s) => {
          const matchClass = s.classId === selectedClassId || s.className === selectedClassId;
          const matchSec = !selectedSection || (s.section || 'A').toUpperCase() === selectedSection.toUpperCase();
          return matchClass && matchSec;
        });

        if (enrolled.length === 0) {
          enrolled = studentsRes.data.filter((s) => s.classId === selectedClassId || s.className === selectedClassId);
        }
      }

      // Fetch existing saved marks
      const marksRes = await apiService.getMarks({
        examId: selectedExamId,
        classId: selectedClassId,
        section: selectedSection,
        subjectId: selectedSubjectId,
      });

      const marksMap: Record<string, { marksObtained: number; isAbsent?: boolean; maxMarks?: number }> = {};
      if (marksRes.ok && marksRes.data) {
        marksRes.data.forEach((m) => {
          marksMap[m.studentId] = {
            marksObtained: m.marksObtained,
            isAbsent: m.isAbsent,
            maxMarks: m.maxMarks,
          };
          if (m.maxMarks) setMaxMarks(m.maxMarks);
        });
      }

      // Build roster
      const inputs: StudentMarkInput[] = enrolled.map((s) => {
        const existing = marksMap[s.id];
        return {
          studentId: s.id,
          name: s.name,
          rollNumber: s.rollNumber,
          admissionNumber: s.admissionNumber,
          marksObtained: existing?.marksObtained !== undefined ? String(existing.marksObtained) : '',
          isAbsent: !!existing?.isAbsent,
        };
      });

      setStudentMarks(inputs);
    } catch {
      setFeedback({ type: 'error', message: 'Failed to load examination marks roster.' });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (selectedClassId && selectedExamId && selectedSubjectId) {
      loadRosterAndMarks();
    }
  }, [selectedClassId, selectedSection, selectedExamId, selectedSubjectId]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadRosterAndMarks();
  };

  const handleMarkChange = (studentId: string, value: string) => {
    const current = studentMarks.find((s) => s.studentId === studentId)?.marksObtained ?? '';
    const result = sanitizeMarksInput(value, maxMarks, current);
    if (result.exceeded) {
      Alert.alert('Invalid Marks', `Marks cannot exceed Maximum Marks (${maxMarks}).`);
      return;
    }
    setStudentMarks((prev) =>
      prev.map((s) => (s.studentId === studentId ? { ...s, marksObtained: result.value, isAbsent: false } : s))
    );
  };

  const handleToggleAbsent = (studentId: string) => {
    setStudentMarks((prev) => prev.map((s) => (s.studentId === studentId ? toggleAbsentRow(s) : s)));
  };

  const calculateGrade = (obtainedStr: string, isAbsent: boolean): string => {
    if (isAbsent) return 'AB';
    const num = parseFloat(obtainedStr);
    if (isNaN(num)) return '-';
    const pct = (num / maxMarks) * 100;
    if (pct >= 91) return 'A1';
    if (pct >= 81) return 'A2';
    if (pct >= 71) return 'B1';
    if (pct >= 61) return 'B2';
    if (pct >= 51) return 'C1';
    if (pct >= 41) return 'C2';
    if (pct >= 33) return 'D';
    return 'E';
  };

  const handleSave = async (status: 'DRAFT' | 'SUBMITTED') => {
    // Synchronous guard: `saving` state alone lets two fast taps both through.
    if (!submitGuard.tryEnter()) return;

    const checked = validateMarksForSave(
      studentMarks.map((s) => ({
        studentId: s.studentId,
        studentName: s.name,
        marksObtained: s.marksObtained,
        isAbsent: s.isAbsent,
      })),
      maxMarks
    );

    if (checked.errors.length > 0) {
      submitGuard.leave();
      Alert.alert('Check the marks', checked.errors.slice(0, 5).join('\n'));
      return;
    }

    const payloadMarks = checked.valid.map((m) => ({ ...m, maxMarks, remarks: '' }));

    if (payloadMarks.length === 0) {
      submitGuard.leave();
      Alert.alert('No Marks Entered', 'Please enter marks for at least one student before saving.');
      return;
    }

    setSaving(true);
    setFeedback(null);

    try {
      const res = await apiService.saveMarks({
        marksList: payloadMarks,
        examId: selectedExamId,
        classId: selectedClassId,
        section: selectedSection,
        subjectId: selectedSubjectId,
        submissionStatus: status,
      });

      if (!res.ok || !res.success) {
        setFeedback({
          type: 'error',
          message: res.error || 'Failed to save marks. Please check your assigned class permissions.',
        });
      } else {
        setFeedback({
          type: 'success',
          message: `Successfully saved marks for ${payloadMarks.length} students (${status === 'SUBMITTED' ? 'Official Submission' : 'Draft'}).`,
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Could not connect to examination server.' });
    } finally {
      submitGuard.leave();
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <SchoolHeader
        user={user}
        showBack
        onBack={onBack}
        onOpenMenu={onOpenMenu}
        onOpenProfile={onOpenProfile}
        title="Marks Entry"
        subtitle="CBSE Scholastic Evaluation"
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
        {/* Exam & Class Filter Bar */}
        <View style={styles.filterCard}>
          {/* Exam Selector */}
          <Text style={styles.filterTitle}>SELECT EXAMINATION</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
            {exams.map((exam) => {
              const isSelected = selectedExamId === exam.id;
              return (
                <TouchableOpacity
                  key={exam.id}
                  style={[styles.pill, isSelected && styles.pillActive]}
                  onPress={() => setSelectedExamId(exam.id)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                    {exam.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Class Selector */}
          <Text style={styles.filterTitle}>CLASS & SECTION</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
            {classes.map((cls) => {
              const isSelected = selectedClassId === cls.id || selectedClassId === cls.name;
              return (
                <TouchableOpacity
                  key={cls.id}
                  style={[styles.pill, isSelected && styles.pillActive]}
                  onPress={() => setSelectedClassId(cls.id || cls.name)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                    {cls.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Section & Subject Row */}
          <View style={styles.dropdownRow}>
            <View style={styles.dropdownCol}>
              <Text style={styles.subLabel}>SECTION</Text>
              <View style={styles.secRow}>
                {['A', 'B', 'C'].map((sec) => (
                  <TouchableOpacity
                    key={sec}
                    style={[styles.secBtn, selectedSection === sec && styles.secBtnActive]}
                    onPress={() => setSelectedSection(sec)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.secBtnText, selectedSection === sec && styles.secBtnTextActive]}>
                      {sec}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            <View style={[styles.dropdownCol, { flex: 1.5 }]}>
              <Text style={styles.subLabel}>MAX MARKS</Text>
              <View style={styles.maxMarksBox}>
                <Text style={styles.maxMarksText}>{maxMarks} Marks</Text>
              </View>
            </View>
          </View>

          {/* Subject Selector */}
          <Text style={styles.filterTitle}>SUBJECT</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
            {subjects.map((sub) => {
              const isSelected = selectedSubjectId === sub.id || selectedSubjectId === sub.name;
              return (
                <TouchableOpacity
                  key={sub.id}
                  style={[styles.pill, isSelected && styles.pillActive]}
                  onPress={() => setSelectedSubjectId(sub.id || sub.name)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                    {sub.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* Feedback Banner */}
        {feedback && (
          <View
            style={[
              styles.feedbackBox,
              feedback.type === 'success' ? styles.feedbackSuccess : styles.feedbackError,
            ]}
          >
            <Text
              style={[
                styles.feedbackText,
                feedback.type === 'success' ? styles.feedbackSuccessText : styles.feedbackErrorText,
              ]}
            >
              {feedback.type === 'success' ? '✓ ' : '⚠ '}
              {feedback.message}
            </Text>
          </View>
        )}

        {/* Loading Spinner */}
        {loading && (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={BRAND_COLORS.primaryRoyal} />
            <Text style={styles.loadingText}>Fetching examination roster...</Text>
          </View>
        )}

        {/* Student Marks List */}
        {!loading && (
          <View style={styles.marksList}>
            <View style={styles.marksHeaderRow}>
              <Text style={styles.marksHeaderTitle}>Students ({studentMarks.length})</Text>
              <Text style={styles.marksHeaderSub}>Marks / Grade</Text>
            </View>

            {studentMarks.map((s, idx) => {
              const grade = calculateGrade(s.marksObtained, s.isAbsent);

              return (
                <View key={s.studentId || idx} style={styles.markCard}>
                  {/* Left: Student Meta */}
                  <View style={styles.studentMetaCol}>
                    <Text style={styles.studentName} numberOfLines={1}>
                      {s.name}
                    </Text>
                    <Text style={styles.studentSub}>
                      Roll: {s.rollNumber || String(idx + 1).padStart(2, '0')} • Adm: {s.admissionNumber}
                    </Text>
                  </View>

                  {/* Right: Input & Grade */}
                  <View style={styles.inputCol}>
                    <TouchableOpacity
                      style={[styles.absentToggle, s.isAbsent && styles.absentToggleActive]}
                      onPress={() => handleToggleAbsent(s.studentId)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.absentToggleText, s.isAbsent && styles.absentToggleTextActive]}>
                        ABS
                      </Text>
                    </TouchableOpacity>

                    <TextInput
                      style={[styles.marksInput, s.isAbsent && styles.marksInputDisabled]}
                      value={s.isAbsent ? 'AB' : s.marksObtained}
                      onChangeText={(val) => handleMarkChange(s.studentId, val)}
                      placeholder="0"
                      keyboardType="numeric"
                      editable={!s.isAbsent}
                      maxLength={4}
                    />

                    <View style={styles.gradeBox}>
                      <Text style={styles.gradeText}>{grade}</Text>
                    </View>
                  </View>
                </View>
              );
            })}

            {studentMarks.length === 0 && (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>📝</Text>
                <Text style={styles.emptyTitle}>No Students Found</Text>
                <Text style={styles.emptySubtitle}>
                  Please choose a valid class, section, and examination.
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Action Buttons */}
        {studentMarks.length > 0 && !loading && (
          <View style={styles.actionButtonsRow}>
            <TouchableOpacity
              style={[styles.saveBtn, styles.draftBtn]}
              onPress={() => handleSave('DRAFT')}
              disabled={saving}
              activeOpacity={0.8}
            >
              <Text style={styles.draftBtnText}>Save Draft</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.saveBtn, styles.submitBtn]}
              onPress={() => handleSave('SUBMITTED')}
              disabled={saving}
              activeOpacity={0.8}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.submitBtnText}>✓ Submit Marks</Text>
              )}
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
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
  filterCard: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  filterTitle: {
    fontSize: 9,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 6,
    paddingHorizontal: 14,
  },
  pillsRow: {
    paddingHorizontal: 12,
    gap: 6,
    marginBottom: 10,
  },
  pill: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pillActive: {
    backgroundColor: BRAND_COLORS.primary,
    borderColor: BRAND_COLORS.primary,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  dropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 12,
    marginBottom: 10,
  },
  dropdownCol: {
    flex: 1,
  },
  subLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    marginBottom: 4,
  },
  secRow: {
    flexDirection: 'row',
    gap: 6,
  },
  secBtn: {
    width: 32,
    height: 30,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  secBtnActive: {
    backgroundColor: BRAND_COLORS.primaryRoyal,
    borderColor: BRAND_COLORS.primaryRoyal,
  },
  secBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  secBtnTextActive: {
    color: '#FFFFFF',
  },
  maxMarksBox: {
    height: 30,
    backgroundColor: '#F8FAFC',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  maxMarksText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  feedbackBox: {
    marginHorizontal: 14,
    marginVertical: 8,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  feedbackSuccess: {
    backgroundColor: '#ECFDF3',
    borderColor: '#A6F4C5',
  },
  feedbackError: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECDD3',
  },
  feedbackText: {
    fontSize: 11,
    fontWeight: '600',
  },
  feedbackSuccessText: {
    color: '#16803C',
  },
  feedbackErrorText: {
    color: '#D92D20',
  },
  centerBox: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    marginTop: 10,
    fontSize: 12,
    color: '#64748B',
  },
  marksList: {
    paddingHorizontal: 14,
    marginTop: 10,
  },
  marksHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  marksHeaderTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  marksHeaderSub: {
    fontSize: 11,
    fontWeight: '600',
    color: '#94A3B8',
  },
  markCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  studentMetaCol: {
    flex: 1,
    marginRight: 8,
  },
  studentName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  studentSub: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 2,
  },
  inputCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  absentToggle: {
    paddingVertical: 5,
    paddingHorizontal: 7,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  absentToggleActive: {
    backgroundColor: '#FEE2E2',
    borderColor: '#FECDD3',
  },
  absentToggleText: {
    fontSize: 9,
    fontWeight: '700',
    color: '#64748B',
  },
  absentToggleTextActive: {
    color: '#991B1B',
  },
  marksInput: {
    width: 48,
    height: 34,
    backgroundColor: '#F8FAFC',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    padding: 0,
  },
  marksInputDisabled: {
    backgroundColor: '#F1F5F9',
    color: '#991B1B',
  },
  gradeBox: {
    width: 32,
    height: 34,
    backgroundColor: '#EFF6FF',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradeText: {
    fontSize: 11,
    fontWeight: '800',
    color: BRAND_COLORS.primaryRoyal,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    gap: 10,
    marginTop: 14,
  },
  saveBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  draftBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: BRAND_COLORS.primaryRoyal,
  },
  draftBtnText: {
    color: BRAND_COLORS.primaryRoyal,
    fontSize: 13,
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: BRAND_COLORS.primary,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 12,
  },
  emptyIcon: {
    fontSize: 32,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  emptySubtitle: {
    fontSize: 11,
    color: '#64748B',
    textAlign: 'center',
    marginTop: 4,
  },
});
