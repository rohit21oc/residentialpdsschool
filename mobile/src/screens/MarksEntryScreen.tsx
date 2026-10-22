import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { User, Student, ClassItem, Exam, SubjectItem } from '../types';
import { TeacherAuthorizedAssignments } from '../types/teacher';
import { SchoolHeader } from '../components/SchoolHeader';
import { BRAND_COLORS, SCHOOL_INFO } from '../utils/branding';
import { apiService } from '../services/apiService';
import { loadScopedPickers } from '../utils/teacherScope';
import {
  scopeSubjectsForClassAndSection,
  isTeacherAuthorizedForSubject,
} from '../utils/teacherScopeRules';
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

const DEFAULT_SESSIONS = ['2026-2027', '2025-2026', '2024-2025'];

export const MarksEntryScreen: React.FC<MarksEntryScreenProps> = ({
  user,
  onBack,
  onOpenMenu,
  onOpenProfile,
}) => {
  // 1. Academic Session Flow
  const [sessions, setSessions] = useState<string[]>(DEFAULT_SESSIONS);
  const [selectedSession, setSelectedSession] = useState<string>('2026-2027');

  // 2. Examination Flow
  const [allExams, setAllExams] = useState<Exam[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');

  // 3. Class & Section Flow
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSection, setSelectedSection] = useState<string>('A');

  // 4. Subject Flow
  const [allSubjects, setAllSubjects] = useState<SubjectItem[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [assignments, setAssignments] = useState<TeacherAuthorizedAssignments | null>(null);

  // 5. Roster & Marks Data
  const [maxMarks, setMaxMarks] = useState<number>(100);
  const [studentMarks, setStudentMarks] = useState<StudentMarkInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitGuard = useRef(createSubmitGuard()).current;
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Initialize: load verified school settings for session, exams, and teacher scoped pickers
  useEffect(() => {
    let isMounted = true;

    const initData = async () => {
      setLoading(true);
      setFeedback(null);

      try {
        const [settingsRes, examsRes, pickers] = await Promise.all([
          apiService.getSchoolSettings(),
          apiService.getExams(),
          loadScopedPickers(user, true),
        ]);

        if (!isMounted) return;

        // Resolve current academic session from verified settings
        let currentSession = '2026-2027';
        if (settingsRes.ok && settingsRes.data) {
          const s = settingsRes.data.currentAcademicSession || settingsRes.data.academicSession;
          if (s) {
            currentSession = s;
            setSelectedSession(s);
            if (!DEFAULT_SESSIONS.includes(s)) {
              setSessions([s, ...DEFAULT_SESSIONS.filter((ds) => ds !== s)]);
            }
          }
        }

        // Store exams
        if (examsRes.ok && Array.isArray(examsRes.data)) {
          setAllExams(examsRes.data);
          const matching = examsRes.data.filter(
            (e) => !e.academicSession || e.academicSession === currentSession
          );
          if (matching.length > 0) {
            setSelectedExamId(matching[0].id);
            if (matching[0].maxMarks && matching[0].maxMarks > 0) {
              setMaxMarks(matching[0].maxMarks);
            }
          }
        }

        // Fail-closed verification for classes and subjects
        if (!pickers.ok) {
          setFeedback({
            type: 'error',
            message: pickers.error || 'Could not verify your assigned classes. Please try again.',
          });
          setClasses([]);
          setAllSubjects([]);
          setAssignments(null);
          setLoading(false);
          return;
        }

        setAssignments(pickers.assignments || null);
        const rawSubs = pickers.allSubjects || pickers.subjects || [];
        setAllSubjects(rawSubs);

        if (pickers.classes.length > 0) {
          setClasses(pickers.classes);
          const firstCls = pickers.classes[0];
          const initialClassId = firstCls.id || firstCls.name;
          setSelectedClassId(initialClassId);

          const rawSecs = Array.isArray(firstCls.sections) ? firstCls.sections : ['A'];
          const firstSec = typeof rawSecs[0] === 'string' ? rawSecs[0] : (rawSecs[0] as any)?.name || 'A';
          setSelectedSection(firstSec);

          // Scope subjects for this initial class & section
          if (pickers.assignments) {
            const scopedSubs = scopeSubjectsForClassAndSection(
              rawSubs,
              pickers.assignments,
              initialClassId,
              firstSec
            );
            if (scopedSubs.length > 0) {
              setSelectedSubjectId(scopedSubs[0].id || scopedSubs[0].name);
            } else {
              setSelectedSubjectId('');
            }
          } else if (rawSubs.length > 0) {
            setSelectedSubjectId(rawSubs[0].id || rawSubs[0].name);
          }
        } else {
          setClasses([]);
          setSelectedClassId('');
          setSelectedSubjectId('');
        }
      } catch (err) {
        if (isMounted) {
          setFeedback({ type: 'error', message: 'Failed to initialize marks entry module.' });
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    initData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Filter examinations strictly by the selected academic session
  const filteredExams = useMemo(() => {
    return allExams.filter(
      (e) => !e.academicSession || e.academicSession === selectedSession
    );
  }, [allExams, selectedSession]);

  // Available sections for currently selected class
  const availableSections = useMemo(() => {
    const cls = classes.find((c) => c.id === selectedClassId || c.name === selectedClassId);
    if (!cls || !cls.sections || cls.sections.length === 0) return ['A'];
    return cls.sections.map((s) => (typeof s === 'string' ? s : (s as any).name || 'A'));
  }, [classes, selectedClassId]);

  // Available subjects for the currently selected class and section
  const availableSubjects = useMemo(() => {
    if (!assignments) {
      return allSubjects;
    }
    return scopeSubjectsForClassAndSection(
      allSubjects,
      assignments,
      selectedClassId,
      selectedSection
    );
  }, [allSubjects, assignments, selectedClassId, selectedSection]);

  // When examination changes, load its configured maxMarks
  useEffect(() => {
    const exam = allExams.find((e) => e.id === selectedExamId);
    if (exam && exam.maxMarks && exam.maxMarks > 0) {
      setMaxMarks(exam.maxMarks);
    }
  }, [selectedExamId, allExams]);

  // Handle Academic Session Change: reload session exams and reset downstream selections
  const handleSessionChange = (newSession: string) => {
    if (newSession === selectedSession) return;
    setSelectedSession(newSession);
    setStudentMarks([]); // Clear stale marks

    const matching = allExams.filter(
      (e) => !e.academicSession || e.academicSession === newSession
    );
    if (matching.length > 0) {
      setSelectedExamId(matching[0].id);
      if (matching[0].maxMarks) setMaxMarks(matching[0].maxMarks);
    } else {
      setSelectedExamId('');
    }
  };

  // Handle Exam Change: clear stale roster data
  const handleExamChange = (newExamId: string) => {
    if (newExamId === selectedExamId) return;
    setSelectedExamId(newExamId);
    setStudentMarks([]);
  };

  // Handle Class Change: filter sections and subjects, clear stale marks
  const handleClassChange = (newClassId: string) => {
    if (newClassId === selectedClassId) return;
    setSelectedClassId(newClassId);
    setStudentMarks([]);

    const cls = classes.find((c) => c.id === newClassId || c.name === newClassId);
    const secs = cls?.sections && cls.sections.length > 0
      ? cls.sections.map((s) => (typeof s === 'string' ? s : (s as any).name || 'A'))
      : ['A'];
    const initialSec = secs[0];
    setSelectedSection(initialSec);

    if (assignments) {
      const scopedSubs = scopeSubjectsForClassAndSection(
        allSubjects,
        assignments,
        newClassId,
        initialSec
      );
      setSelectedSubjectId(scopedSubs.length > 0 ? (scopedSubs[0].id || scopedSubs[0].name) : '');
    }
  };

  // Handle Section Change: re-filter subjects, clear stale marks
  const handleSectionChange = (newSection: string) => {
    if (newSection === selectedSection) return;
    setSelectedSection(newSection);
    setStudentMarks([]);

    if (assignments) {
      const scopedSubs = scopeSubjectsForClassAndSection(
        allSubjects,
        assignments,
        selectedClassId,
        newSection
      );
      if (!scopedSubs.some((s) => s.id === selectedSubjectId || s.name === selectedSubjectId)) {
        setSelectedSubjectId(scopedSubs.length > 0 ? (scopedSubs[0].id || scopedSubs[0].name) : '');
      }
    }
  };

  // Handle Subject Change: validate eligibility and clear stale marks
  const handleSubjectChange = (newSubjectId: string) => {
    if (newSubjectId === selectedSubjectId) return;

    if (assignments && !isTeacherAuthorizedForSubject(assignments, selectedClassId, selectedSection, newSubjectId)) {
      Alert.alert(
        'Unauthorized Subject',
        'You are not authorized to enter marks for this subject in the selected class and section.'
      );
      return;
    }

    setSelectedSubjectId(newSubjectId);
    setStudentMarks([]);
  };

  // Load Students & Existing Marks for the active selection
  const loadRosterAndMarks = async () => {
    if (!selectedClassId || !selectedExamId || !selectedSubjectId) {
      setStudentMarks([]);
      return;
    }

    setLoading(true);
    setFeedback(null);

    try {
      // 1. Fetch students enrolled in this class/section
      const studentsRes = await apiService.getStudents(100);
      let enrolled: Student[] = [];
      if (studentsRes.ok && studentsRes.data) {
        enrolled = studentsRes.data.filter((s) => {
          const matchClass = s.classId === selectedClassId || s.className === selectedClassId;
          const matchSec = !selectedSection || (s.section || 'A').toUpperCase() === selectedSection.toUpperCase();
          return matchClass && matchSec;
        });

        if (enrolled.length === 0) {
          enrolled = studentsRes.data.filter(
            (s) => s.classId === selectedClassId || s.className === selectedClassId
          );
        }
      }

      // 2. Fetch existing saved marks from server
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
          if (m.maxMarks && m.maxMarks > 0) {
            setMaxMarks(m.maxMarks);
          }
        });
      }

      // 3. Assemble clean input roster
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
  }, [selectedClassId, selectedSection, selectedExamId, selectedSubjectId, selectedSession]);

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
    return 'E/F';
  };

  const handleSave = async (status: 'DRAFT' | 'SUBMITTED') => {
    if (!submitGuard.tryEnter()) return;

    // Check teacher authorization before saving
    if (assignments && !isTeacherAuthorizedForSubject(assignments, selectedClassId, selectedSection, selectedSubjectId)) {
      submitGuard.leave();
      Alert.alert(
        'Unauthorized Subject',
        'You are not authorized to save marks for this subject.'
      );
      return;
    }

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
        academicSession: selectedSession,
        submissionStatus: status,
      });

      if (!res.ok || !res.success) {
        setFeedback({
          type: 'error',
          message: res.error || 'Failed to save marks. Please check your network and permissions.',
        });
      } else {
        setFeedback({
          type: 'success',
          message: `Marks ${status === 'DRAFT' ? 'saved as draft' : 'submitted successfully'} for ${res.count || payloadMarks.length} students.`,
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Network error saving examination marks.' });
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
        subtitle={`Session ${selectedSession} • ${filteredExams.find((e) => e.id === selectedExamId)?.name || 'Select Exam'}`}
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
        {/* Selector Flow Card: Session → Examination → Class → Section → Subject */}
        <View style={styles.filterCard}>
          {/* 1. Academic Session Selector */}
          <Text style={styles.filterTitle}>1. ACADEMIC SESSION</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
            {sessions.map((sess) => {
              const isSelected = selectedSession === sess;
              return (
                <TouchableOpacity
                  key={sess}
                  style={[styles.pill, isSelected && styles.pillActive]}
                  onPress={() => handleSessionChange(sess)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                    {sess}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* 2. Examination Selector */}
          <Text style={styles.filterTitle}>2. EXAMINATION ({selectedSession})</Text>
          {filteredExams.length === 0 ? (
            <Text style={styles.emptyPickerNotice}>
              No examinations found for academic session {selectedSession}.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
              {filteredExams.map((exam) => {
                const isSelected = selectedExamId === exam.id;
                return (
                  <TouchableOpacity
                    key={exam.id}
                    style={[styles.pill, isSelected && styles.pillActive]}
                    onPress={() => handleExamChange(exam.id)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                      {exam.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}

          {/* 3. Class & Section Selectors */}
          <Text style={styles.filterTitle}>3. CLASS & SECTION</Text>
          {classes.length === 0 ? (
            <Text style={styles.emptyPickerNotice}>
              No authorized classes assigned to your profile.
            </Text>
          ) : (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
                {classes.map((cls) => {
                  const isSelected = selectedClassId === cls.id || selectedClassId === cls.name;
                  return (
                    <TouchableOpacity
                      key={cls.id}
                      style={[styles.pill, isSelected && styles.pillActive]}
                      onPress={() => handleClassChange(cls.id || cls.name)}
                      activeOpacity={0.7}
                    >
                      <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                        {cls.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <View style={styles.dropdownRow}>
                <View style={styles.dropdownCol}>
                  <Text style={styles.subLabel}>SECTION</Text>
                  <View style={styles.secRow}>
                    {availableSections.map((sec) => (
                      <TouchableOpacity
                        key={sec}
                        style={[styles.secBtn, selectedSection === sec && styles.secBtnActive]}
                        onPress={() => handleSectionChange(sec)}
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
            </>
          )}

          {/* 4. Subject Selector */}
          <Text style={styles.filterTitle}>4. SUBJECT (AUTHORIZED ONLY)</Text>
          {availableSubjects.length === 0 ? (
            <Text style={styles.emptyPickerNotice}>
              No authorized subjects for class {classes.find((c) => c.id === selectedClassId)?.name || selectedClassId} section {selectedSection}.
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pillsRow}>
              {availableSubjects.map((sub) => {
                const isSelected = selectedSubjectId === sub.id || selectedSubjectId === sub.name;
                return (
                  <TouchableOpacity
                    key={sub.id}
                    style={[styles.pill, isSelected && styles.pillActive]}
                    onPress={() => handleSubjectChange(sub.id || sub.name)}
                    activeOpacity={0.7}
                  >
                    <Text style={[styles.pillText, isSelected && styles.pillTextActive]}>
                      {sub.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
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
            <Text style={styles.loadingText}>Loading marks roster...</Text>
          </View>
        )}

        {/* Student Marks List */}
        {!loading && (
          <View style={styles.marksList}>
            <View style={styles.marksHeaderRow}>
              <Text style={styles.marksHeaderTitle}>Students ({studentMarks.length})</Text>
              <Text style={styles.marksHeaderSub}>Marks / Grade</Text>
            </View>

            {studentMarks.length === 0 ? (
              <View style={styles.emptyRosterBox}>
                <Text style={styles.emptyRosterText}>
                  No enrolled students found for the selected examination, class and section.
                </Text>
              </View>
            ) : (
              studentMarks.map((s, idx) => {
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
                        placeholderTextColor="#94A3B8"
                        keyboardType="numeric"
                        maxLength={5}
                        editable={!s.isAbsent && !saving}
                      />

                      <View style={[styles.gradePill, s.isAbsent && styles.gradePillAbsent]}>
                        <Text style={[styles.gradePillText, s.isAbsent && styles.gradePillTextAbsent]}>
                          {grade}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {/* Sticky Bottom Action Buttons */}
      <View style={styles.bottomBar}>
        <TouchableOpacity
          style={[styles.actionBtn, styles.draftBtn, (saving || studentMarks.length === 0) && styles.btnDisabled]}
          onPress={() => handleSave('DRAFT')}
          disabled={saving || studentMarks.length === 0}
          activeOpacity={0.8}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#0F172A" />
          ) : (
            <Text style={styles.draftBtnText}>Save Draft</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionBtn, styles.submitBtn, (saving || studentMarks.length === 0) && styles.btnDisabled]}
          onPress={() => handleSave('SUBMITTED')}
          disabled={saving || studentMarks.length === 0}
          activeOpacity={0.8}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.submitBtnText}>Submit Marks</Text>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    paddingBottom: 90,
  },
  filterCard: {
    backgroundColor: '#FFFFFF',
    margin: 16,
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  filterTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 12,
  },
  emptyPickerNotice: {
    fontSize: 12,
    color: '#94A3B8',
    fontStyle: 'italic',
    paddingVertical: 6,
  },
  pillsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  pillActive: {
    backgroundColor: BRAND_COLORS.primaryBright,
    borderColor: BRAND_COLORS.primaryBright,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  pillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  dropdownRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
  },
  dropdownCol: {
    flex: 1,
  },
  subLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  secRow: {
    flexDirection: 'row',
    gap: 6,
  },
  secBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  secBtnActive: {
    backgroundColor: BRAND_COLORS.primaryBright,
    borderColor: BRAND_COLORS.primaryBright,
  },
  secBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  secBtnTextActive: {
    color: '#FFFFFF',
  },
  maxMarksBox: {
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
  },
  maxMarksText: {
    fontSize: 12,
    fontWeight: '700',
    color: BRAND_COLORS.primaryBright,
  },
  feedbackBox: {
    marginHorizontal: 16,
    marginBottom: 12,
    padding: 12,
    borderRadius: 10,
  },
  feedbackSuccess: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
  },
  feedbackError: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
  },
  feedbackSuccessText: {
    color: '#166534',
  },
  feedbackErrorText: {
    color: '#991B1B',
  },
  centerBox: {
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: '#64748B',
  },
  marksList: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
  marksHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  marksHeaderTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1E293B',
  },
  marksHeaderSub: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  emptyRosterBox: {
    padding: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  emptyRosterText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  markCard: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  studentMetaCol: {
    flex: 1,
    marginRight: 10,
  },
  studentName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  studentSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 2,
  },
  inputCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  absentToggle: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  absentToggleActive: {
    backgroundColor: '#EF4444',
    borderColor: '#DC2626',
  },
  absentToggleText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
  },
  absentToggleTextActive: {
    color: '#FFFFFF',
  },
  marksInput: {
    width: 58,
    height: 38,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
  },
  marksInputDisabled: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    color: '#94A3B8',
  },
  gradePill: {
    width: 36,
    height: 30,
    borderRadius: 6,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  gradePillAbsent: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
  },
  gradePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: BRAND_COLORS.primaryBright,
  },
  gradePillTextAbsent: {
    color: '#EF4444',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 12,
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 8,
  },
  actionBtn: {
    flex: 1,
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  draftBtn: {
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  draftBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  submitBtn: {
    backgroundColor: BRAND_COLORS.primaryBright,
  },
  submitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  btnDisabled: {
    opacity: 0.4,
  },
});
