import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  AppState,
} from 'react-native';
import { SafeAreaView } from '../components/ui/SafeArea';
import { User, Student, ClassItem, AttendanceRecord } from '../types';
import { SchoolHeader } from '../components/SchoolHeader';
import { BRAND_COLORS } from '../utils/branding';
import { apiService, AttendanceScanResult } from '../services/apiService';
import { ScanAttendanceModal } from '../components/ScanAttendanceModal';
import { loadScopedPickers } from '../utils/teacherScope';
import { classSectionNames } from '../utils/classSections';
import { createSubmitGuard } from '../utils/submitGuard';
import { rosterCache, pendingAttendance, attendanceUserKey, readCachedClasses, writeCachedClasses } from '../services/attendanceStore';
import { PendingSave, classifySaveResult, createRequestId, entryFromServer, mergeServerMarks } from '../utils/rosterCache';
import { istTime } from '../utils/attendanceCalendarModel';
import {
  AttendanceMap,
  AttendanceStatus,
  isAttendanceStatus as isValidStatus,
  buildInitialAttendance,
  buildAttendanceSubmission,
  countAttendance,
  rosterForClassSection,
} from '../utils/attendanceRules';

interface StudentAttendanceScreenProps {
  user: User;
  onBack: () => void;
  onOpenMenu?: () => void;
  onOpenProfile?: () => void;
}

const STATUS_BUTTONS: Array<{ status: AttendanceStatus; label: string; activeStyle: 'statusBtnPresentActive' | 'statusBtnAbsentActive' | 'statusBtnLateActive' | 'statusBtnLeaveActive' }> = [
  { status: 'PRESENT', label: 'P', activeStyle: 'statusBtnPresentActive' },
  { status: 'ABSENT', label: 'A', activeStyle: 'statusBtnAbsentActive' },
  { status: 'LATE', label: 'L', activeStyle: 'statusBtnLateActive' },
  { status: 'LEAVE', label: 'LV', activeStyle: 'statusBtnLeaveActive' },
];

interface StudentRowProps {
  student: Student;
  index: number;
  status: AttendanceStatus | undefined;
  isSaved: boolean;
  inTime: string | undefined;
  showSaveState: boolean;
  onChange: (studentId: string, status: AttendanceStatus) => void;
}

/**
 * One student of the register. Its props are plain values, so React.memo skips every row whose own mark did not
 * change: tapping P/A on one student redraws one row, not the whole class.
 */
const StudentRow = React.memo(function StudentRow({ student, index, status, isSaved, inTime, showSaveState, onChange }: StudentRowProps) {
  return (
    <View style={styles.studentCard}>
      <View style={styles.studentInfoCol}>
        <View style={styles.rollBadge}>
          <Text style={styles.rollText}>{student.rollNumber || String(index + 1).padStart(2, '0')}</Text>
        </View>
        <View style={styles.studentDetails}>
          <Text style={styles.studentName} numberOfLines={1}>
            {student.name}
          </Text>
          <Text style={styles.studentMeta}>
            Adm: {student.admissionNumber} • Roll: {student.rollNumber || 'N/A'}
          </Text>
          {showSaveState && (
            <Text style={{ fontSize: 11, fontWeight: '700', marginTop: 2, color: !status ? '#B54708' : '#64748B' }}>
              {!status ? 'Not marked' : isSaved ? `Saved${inTime && (status === 'PRESENT' || status === 'LATE') ? ` • In ${inTime}` : ''}` : 'Not saved yet'}
            </Text>
          )}
        </View>
      </View>
      <View style={styles.statusGroup}>
        {STATUS_BUTTONS.map((b) => (
          <TouchableOpacity
            key={b.status}
            style={[styles.statusBtn, status === b.status && (styles as any)[b.activeStyle]]}
            onPress={() => onChange(student.id, b.status)}
            activeOpacity={0.7}
          >
            <Text style={[styles.statusBtnText, status === b.status && styles.statusBtnTextActive]}>{b.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
});

export const StudentAttendanceScreen: React.FC<StudentAttendanceScreenProps> = ({
  user,
  onBack,
  onOpenMenu,
  onOpenProfile,
}) => {
  const isStudentOrParent = user.role === 'STUDENT' || user.role === 'PARENT';
  const isTeacher = user.role === 'TEACHER';

  // Date state (YYYY-MM-DD)
  const todayStr = new Date().toISOString().split('T')[0];
  const [selectedDate, setSelectedDate] = useState(todayStr);

  // Class & Section state
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [selectedSection, setSelectedSection] = useState<string>('A');

  // Students and attendance states
  const [students, setStudents] = useState<Student[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<AttendanceMap>({});
  const [scanOpen, setScanOpen] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  // When each Present / Late student was marked (scan or manual), from the saved records.
  const [inTimes, setInTimes] = useState<Record<string, string>>({});
  const timesFrom = (list: any[]) => {
    const m: Record<string, string> = {};
    for (const r of list || []) {
      if (r?.studentId && (r.status === 'PRESENT' || r.status === 'LATE')) {
        const t = r.checkInTime || istTime(r.markedAt);
        if (t) m[r.studentId] = t;
      }
    }
    return m;
  };
  const [savedLoadFailed, setSavedLoadFailed] = useState(false);
  // Marks saved on this phone because the internet was down; sent automatically later.
  const [pending, setPending] = useState<PendingSave | null>(null);
  const [offlineNote, setOfflineNote] = useState('');
  const userKey = attendanceUserKey(user);
  // Staff use the one-request roster; students / parents keep the existing own-record screens.
  const useRoster = !isStudentOrParent;
  const touched = useRef<Set<string>>(new Set());
  const classIdRef = useRef('');
  const attendanceMapRef = useRef<AttendanceMap>({});
  const flushing = useRef(false);
  const loadSeq = useRef(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const submitGuard = useRef(createSubmitGuard()).current;
  const [refreshing, setRefreshing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  attendanceMapRef.current = attendanceMap;
  useEffect(() => {
    classIdRef.current = selectedClassId;
  }, [selectedClassId]);

  // 1. Load active classes: the list saved on this phone opens at once, the server list refreshes it.
  useEffect(() => {
    let alive = true;
    const apply = (list: ClassItem[]) => {
      setClasses(list);
      const cur = classIdRef.current;
      if (cur && list.some((c) => c.id === cur || c.name === cur)) return;
      const first = list[0];
      classIdRef.current = first.id || first.name;
      setSelectedClassId(first.id || first.name);
      setSelectedSection(classSectionNames(first)[0] || 'A');
    };
    const fetchClasses = async () => {
      let hadSaved = false;
      if (useRoster) {
        const saved = await readCachedClasses(userKey);
        if (alive && saved && saved.length > 0) {
          hadSaved = true;
          apply(saved as ClassItem[]);
        }
      }
      try {
        const res = await loadScopedPickers(user, false, true);
        if (!alive) return;
        if (!res.ok) {
          if (hadSaved) setOfflineNote('No connection - showing the classes saved on this phone.');
          else setFeedback({ type: 'error', message: res.error || 'Could not load your classes. Please try again.' });
          return;
        }
        if (res.classes.length === 0 && user.role === 'TEACHER') {
          setClasses([]);
          if (useRoster) void writeCachedClasses(userKey, []);
          setFeedback({ type: 'error', message: 'You are not assigned as Class Incharge of any class, so attendance cannot be marked. Please contact the administrator.' });
          return;
        }
        if (res.classes.length > 0) {
          apply(res.classes);
          if (useRoster) void writeCachedClasses(userKey, res.classes);
        }
      } catch (err) {
        console.warn('[Attendance] Error fetching classes:', err);
      }
    };

    fetchClasses();
    return () => {
      alive = false;
    };
  }, []);

  // Sections of the chosen class, straight from Academics (no fixed A/B/C): all of them for the office, the
  // incharge sections for a teacher.
  const currentSections = useMemo(() => {
    const cls = classes.find((c) => c.id === selectedClassId || c.name === selectedClassId);
    const list = classSectionNames(cls);
    return list.length ? list : ['A'];
  }, [classes, selectedClassId]);
  useEffect(() => {
    if (!currentSections.includes(String(selectedSection).toUpperCase())) setSelectedSection(currentSections[0]);
  }, [currentSections, selectedSection]);

  // Overlay marks the teacher saved offline (not sent yet) on top of what the screen shows.
  const withPending = (map: AttendanceMap, waiting: PendingSave | null): AttendanceMap => {
    if (!waiting) return map;
    const out: AttendanceMap = { ...map };
    for (const r of waiting.records) if (isValidStatus(r.status)) out[r.studentId] = r.status as AttendanceStatus;
    return out;
  };

  // The previous way (all students + attendance, two requests). Still used for students / parents and when the
  // server is an older version without the roster endpoint.
  const loadLegacy = async (seq: number) => {
    const [studentsRes, attRes] = await Promise.all([
      apiService.getAllStudents({ classId: selectedClassId, status: 'ACTIVE' }),
      apiService.getAttendance({ classId: selectedClassId, section: selectedSection, date: selectedDate }),
    ]);
    if (seq !== loadSeq.current) return;
    if (!studentsRes.ok) {
      setStudents([]);
      setFeedback({ type: 'error', message: studentsRes.error || 'Could not load the class roster. Pull down to retry.' });
      return;
    }
    const enrolled: Student[] = rosterForClassSection(studentsRes.data, selectedClassId, selectedSection);
    setStudents(enrolled);
    if (!attRes.ok) {
      // Saved records unknown: block submit so they cannot be overwritten blindly.
      setSavedLoadFailed(true);
      setFeedback({ type: 'error', message: 'Could not load saved attendance for this date. Pull down to retry.' });
    } else {
      const seeded = buildInitialAttendance(enrolled, attRes.data || []);
      setAttendanceMap(seeded.map);
      setSavedIds(seeded.savedIds);
      setInTimes(timesFrom(attRes.data || []));
    }
  };

  // 2. Load students & existing attendance for the selected class, section & date.
  // Cache-first: the roster saved on this phone is on screen at once; one request then brings the server's
  // version (or just "unchanged"). Marks the teacher already touched are never overwritten by the refresh.
  const loadClassAttendance = async (opts: { fromRefresh?: boolean } = {}) => {
    if (!selectedClassId) return;
    // Ignore responses of older loads and never show the previous selection's marks.
    const seq = ++loadSeq.current;
    const classId = selectedClassId;
    const section = selectedSection;
    const date = selectedDate;
    setFeedback(null);
    setSavedLoadFailed(false);
    setOfflineNote('');
    touched.current = new Set();

    try {
      if (!useRoster) {
        setLoading(true);
        setAttendanceMap({});
        setSavedIds([]);
        await loadLegacy(seq);
        return;
      }

      const [cached, waiting] = await Promise.all([
        opts.fromRefresh ? Promise.resolve(null) : rosterCache.read(userKey, classId, section, date),
        pendingAttendance.get(userKey, classId, section, date),
      ]);
      if (seq !== loadSeq.current) return;
      setPending(waiting);
      if (cached) {
        const seeded = buildInitialAttendance(cached.students, cached.attendance as any);
        setStudents(cached.students as unknown as Student[]);
        setAttendanceMap(withPending(seeded.map, waiting));
        setSavedIds(seeded.savedIds);
        setInTimes(timesFrom(cached.attendance));
        setLoading(false);
      } else {
        setLoading(true);
        setStudents([]);
        setAttendanceMap(withPending({}, waiting));
        setSavedIds([]);
      }

      const res = await apiService.getAttendanceRoster({ classId, section, date, rev: cached?.rev || undefined });
      if (seq !== loadSeq.current) return;

      if (res.ok && res.unchanged) {
        void flushPending();
        return;
      }
      if (res.ok && res.data) {
        const d = res.data;
        const merged = mergeServerMarks(attendanceMapRef.current, d.attendance, d.students, touched.current);
        setStudents(d.students as unknown as Student[]);
        setAttendanceMap(withPending(merged.map as AttendanceMap, waiting));
        setSavedIds(merged.savedIds);
        setInTimes(timesFrom(d.attendance));
        void rosterCache.write(userKey, entryFromServer(d));
        void flushPending();
        return;
      }
      if (res.status === 404 || res.status === 405) {
        // Older server without the roster endpoint.
        await loadLegacy(seq);
        return;
      }
      if (res.status === 0 || res.status >= 500) {
        if (cached) setOfflineNote('No connection - showing the register saved on this phone.');
        else {
          setSavedLoadFailed(true);
          setFeedback({ type: 'error', message: res.error || 'Could not load the class roster. Pull down to retry.' });
        }
        return;
      }
      // Refused (for example no longer Class Incharge): never keep showing an old list.
      setStudents([]);
      setAttendanceMap({});
      setSavedIds([]);
      setFeedback({ type: 'error', message: res.error || 'Could not load the class roster.' });
    } catch {
      setFeedback({ type: 'error', message: 'Network error loading student attendance.' });
    } finally {
      if (seq === loadSeq.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  };

  useEffect(() => {
    if (selectedClassId) {
      loadClassAttendance();
    }
  }, [selectedClassId, selectedSection, selectedDate]);

  // Sends marks that were saved on the phone while the internet was down. Every attempt carries the same requestId,
  // so a resend can never save a class twice.
  const flushPending = useCallback(async () => {
    if (!useRoster || flushing.current) return;
    flushing.current = true;
    try {
      const list = await pendingAttendance.list(userKey);
      for (const p of list) {
        const res = await apiService.saveAttendance(
          { records: p.records, date: p.date, classId: p.classId, section: p.section, requestId: p.requestId },
          { quick: true }
        );
        const outcome = classifySaveResult(res);
        if (outcome === 'QUEUE') break; // still offline: keep it and try again later
        await pendingAttendance.remove(userKey, p);
        const isOpen = p.classId === classIdRef.current;
        if (outcome === 'SAVED') {
          void rosterCache.write(userKey, {
            classId: p.classId,
            section: p.section,
            date: p.date,
            rev: '',
            students: (await rosterCache.read(userKey, p.classId, p.section, p.date))?.students || [],
            attendance: (res.records || []).map((r: any) => ({ studentId: r.studentId, status: r.status, remarks: r.remarks, checkInTime: r.checkInTime, markedAt: r.markedAt })),
          });
          if (isOpen) {
            setPending(null);
            setSavedIds(p.records.map((r) => r.studentId));
            setInTimes(timesFrom(res.records || []));
            setFeedback({ type: 'success', message: `Attendance saved earlier without internet has now been sent (${p.records.length} students, ${p.date}).` });
          }
        } else {
          if (isOpen) setPending(null);
          setFeedback({ type: 'error', message: `Saved attendance for ${p.date} could not be sent: ${res.error || 'refused by the server'}. Please mark it again.` });
        }
      }
    } catch {
      /* try again on the next trigger */
    } finally {
      flushing.current = false;
    }
  }, [userKey, useRoster]);

  useEffect(() => {
    if (!useRoster) return;
    void flushPending();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void flushPending();
    });
    const timer = setInterval(() => void flushPending(), 30000);
    return () => {
      sub.remove();
      clearInterval(timer);
    };
  }, [flushPending, useRoster]);

  const handleRefresh = () => {
    setRefreshing(true);
    void flushPending();
    loadClassAttendance({ fromRefresh: true });
  };

  // Stable identity: the memoised rows are not redrawn because the screen redrew.
  const handleStatusChange = useCallback((studentId: string, status: AttendanceStatus) => {
    touched.current.add(studentId);
    setAttendanceMap((prev) => (prev[studentId] === status ? prev : { ...prev, [studentId]: status }));
  }, []);

  // A scan was saved on the server: show it in the open register, keeping other unsaved choices.
  const handleScanMarked = (r: AttendanceScanResult) => {
    const id = r.person?.id;
    if (!id || r.kind !== 'STUDENT' || r.date !== selectedDate || !students.some((s) => s.id === id)) return;
    setAttendanceMap((prev) => ({ ...prev, [id]: (r.markedStatus as any) || 'PRESENT' }));
  };

  const handleMarkAll = (status: 'PRESENT' | 'ABSENT') => {
    const updated: AttendanceMap = {};
    students.forEach((s) => {
      updated[s.id] = status;
      touched.current.add(s.id);
    });
    setAttendanceMap(updated);
  };

  const handleSaveAttendance = async () => {
    if (students.length === 0) {
      Alert.alert('No Students', 'No students enrolled in this class to record attendance for.');
      return;
    }
    if (savedLoadFailed) {
      setFeedback({ type: 'error', message: 'Saved attendance could not be loaded. Pull down to retry before saving.' });
      return;
    }
    const built = buildAttendanceSubmission<Student>(students, attendanceMap);
    if (!built.ok) {
      setFeedback({
        type: 'error',
        message: `${built.unmarkedCount} student${built.unmarkedCount === 1 ? ' is' : 's are'} not marked yet. Select Present or Absent for everyone.`,
      });
      return;
    }
    if (!submitGuard.tryEnter()) return;

    setSaving(true);
    setFeedback(null);

    const records = built.records.map(({ student: s, status }) => ({
      studentId: s.id,
      studentName: s.name,
      rollNumber: s.rollNumber,
      admissionNumber: s.admissionNumber,
      status,
      remarks: '',
    }));
    // One bulk request for the whole class. The requestId makes a resend (slow network, timeout) harmless.
    const requestId = createRequestId();

    try {
      const res = await apiService.saveAttendance(
        { records, date: selectedDate, classId: selectedClassId, section: selectedSection, requestId },
        { quick: useRoster }
      );
      const outcome = useRoster ? classifySaveResult(res) : res.ok && res.success ? 'SAVED' : 'REJECTED';

      if (outcome === 'SAVED') {
        setSavedIds(records.map((r) => r.studentId));
        setPending(null);
        touched.current = new Set();
        // The answer already carries every saved record with its time: no extra request.
        if (res.records) {
          setInTimes(timesFrom(res.records));
          if (useRoster) {
            void rosterCache.write(userKey, {
              classId: selectedClassId,
              section: selectedSection,
              date: selectedDate,
              rev: '',
              students: students.map((s) => ({ id: s.id, name: s.name, rollNumber: s.rollNumber, admissionNumber: s.admissionNumber })),
              attendance: res.records.map((r: any) => ({ studentId: r.studentId, status: r.status, remarks: r.remarks, checkInTime: r.checkInTime, markedAt: r.markedAt })),
            });
          }
        }
        setFeedback({
          type: 'success',
          message: `Attendance saved successfully for ${records.length} students on ${selectedDate}.`,
        });
      } else if (outcome === 'QUEUE') {
        // No answer from the server: keep the marks on the phone and send them when the internet is back.
        const waiting: PendingSave = {
          requestId,
          classId: selectedClassId,
          section: selectedSection,
          date: selectedDate,
          records: records.map((r) => ({ studentId: r.studentId, status: r.status, remarks: '' })),
          createdAt: Date.now(),
        };
        await pendingAttendance.put(userKey, waiting);
        setPending(waiting);
      } else {
        setFeedback({
          type: 'error',
          message: res.error || 'Failed to record attendance. Please check permissions.',
        });
      }
    } catch {
      setFeedback({ type: 'error', message: 'Could not submit attendance to server.' });
    } finally {
      submitGuard.leave();
      setSaving(false);
    }
  };

  // Metrics for current sheet
  const counts = useMemo(() => countAttendance(students, attendanceMap), [students, attendanceMap]);
  const presentCount = counts.present;
  const absentCount = counts.absent;
  const lateCount = counts.late;
  const leaveCount = counts.leave;
  const canSubmit = !saving && !savedLoadFailed && counts.unmarked === 0;
  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  return (
    <SafeAreaView style={styles.safeArea}>
      <SchoolHeader
        user={user}
        showBack
        onBack={onBack}
        onOpenMenu={onOpenMenu}
        onOpenProfile={onOpenProfile}
        title={isStudentOrParent ? 'Attendance Record' : 'Student Attendance'}
        subtitle={`Register for ${selectedDate}`}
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
        {/* Class & Date Controls */}
        <View style={styles.filterSection}>
          {/* Class Selector Bar */}
          <Text style={styles.filterLabel}>SELECT CLASS</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterPillsRow}>
            {classes.map((cls) => {
              const isSelected = selectedClassId === cls.id || selectedClassId === cls.name;
              return (
                <TouchableOpacity
                  key={cls.id}
                  style={[styles.filterPill, isSelected && styles.filterPillActive]}
                  onPress={() => setSelectedClassId(cls.id || cls.name)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.filterPillText, isSelected && styles.filterPillTextActive]}>
                    {cls.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Section & Date Row */}
          <View style={styles.metaControlRow}>
            <View style={styles.sectionSelector}>
              <Text style={styles.metaControlLabel}>SECTION</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sectionButtonsRow}>
                {currentSections.map((sec) => (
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
              </ScrollView>
            </View>

            <View style={styles.dateSelector}>
              <Text style={styles.metaControlLabel}>DATE</Text>
              <View style={styles.dateBadge}>
                <Text style={styles.dateBadgeText}>📅 {selectedDate}</Text>
              </View>
            </View>
          </View>
        </View>

        {!isStudentOrParent && (
          <>
            <TouchableOpacity style={styles.scanBtn} onPress={() => setScanOpen(true)} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Scan student ID card">
              <Text style={styles.scanBtnText}>Scan ID card</Text>
            </TouchableOpacity>
            <Text style={styles.scanHint}>Scanning marks today's attendance straight away. You can mark the rest below.</Text>
          </>
        )}

        {/* Attendance Summary Banner */}
        {!isStudentOrParent && students.length > 0 && (
          <Text style={{ paddingHorizontal: 16, paddingTop: 10, fontSize: 12, fontWeight: '700', color: counts.unmarked > 0 ? '#B54708' : '#16803C' }}>
            Marked {counts.marked} of {counts.total}
            {counts.unmarked > 0 ? ` • ${counts.unmarked} not marked` : ' • All students marked'}
          </Text>
        )}
        <View style={styles.metricsBar}>
          <View style={[styles.metricBox, { backgroundColor: '#ECFDF3' }]}>
            <Text style={[styles.metricNum, { color: '#16803C' }]}>{presentCount}</Text>
            <Text style={[styles.metricLbl, { color: '#16803C' }]}>Present</Text>
          </View>
          <View style={[styles.metricBox, { backgroundColor: '#FEF2F2' }]}>
            <Text style={[styles.metricNum, { color: '#D92D20' }]}>{absentCount}</Text>
            <Text style={[styles.metricLbl, { color: '#D92D20' }]}>Absent</Text>
          </View>
          <View style={[styles.metricBox, { backgroundColor: '#FFFAEB' }]}>
            <Text style={[styles.metricNum, { color: '#B54708' }]}>{lateCount}</Text>
            <Text style={[styles.metricLbl, { color: '#B54708' }]}>Late</Text>
          </View>
          <View style={[styles.metricBox, { backgroundColor: '#EFF6FF' }]}>
            <Text style={[styles.metricNum, { color: '#175CD3' }]}>{leaveCount}</Text>
            <Text style={[styles.metricLbl, { color: '#175CD3' }]}>Leave</Text>
          </View>
        </View>

        {/* Quick Batch Actions */}
        {!isStudentOrParent && (
          <View style={styles.batchActionsRow}>
            <TouchableOpacity
              style={styles.batchBtn}
              onPress={() => handleMarkAll('PRESENT')}
              activeOpacity={0.7}
            >
              <Text style={styles.batchBtnText}>✓ Mark All Present</Text>
            </TouchableOpacity>
          </View>
        )}

        {pending && (
          <View style={[styles.feedbackBox, { backgroundColor: '#FFFAEB', borderColor: '#FEDF89' }]}>
            <Text style={[styles.feedbackText, { color: '#B54708' }]}>
              ⏳ No internet: this attendance is saved on your phone and will be sent automatically when you are online. Do not mark it again.
            </Text>
          </View>
        )}
        {!!offlineNote && (
          <View style={[styles.feedbackBox, { backgroundColor: '#EFF6FF', borderColor: '#B2DDFF' }]}>
            <Text style={[styles.feedbackText, { color: '#175CD3' }]}>{offlineNote}</Text>
          </View>
        )}

        {/* Status Feedback Banner */}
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
            <Text style={styles.loadingText}>Loading enrolled class roster...</Text>
          </View>
        )}

        {/* Students Attendance List */}
        {!loading && (
          <View style={styles.listContainer}>
            <Text style={styles.listHeaderTitle}>
              Enrolled Students ({students.length})
            </Text>

            {students.map((student, idx) => (
              <StudentRow
                key={student.id || idx}
                student={student}
                index={idx}
                status={attendanceMap[student.id]}
                isSaved={savedSet.has(student.id)}
                inTime={inTimes[student.id]}
                showSaveState={!isStudentOrParent}
                onChange={handleStatusChange}
              />
            ))}

            {students.length === 0 && (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyIcon}>📋</Text>
                <Text style={styles.emptyTitle}>No Students Found</Text>
                <Text style={styles.emptySubtitle}>
                  No students are enrolled in Class {selectedClassId} (Sec {selectedSection}).
                </Text>
              </View>
            )}
          </View>
        )}

        {/* Submit Attendance Button */}
        {!isStudentOrParent && students.length > 0 && (
          <View style={styles.submitContainer}>
            <TouchableOpacity
              style={[styles.submitButton, !canSubmit && styles.submitButtonDisabled]}
              onPress={handleSaveAttendance}
              disabled={!canSubmit}
              activeOpacity={0.8}
            >
              {saving ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <Text style={styles.submitButtonText}>💾 Save & Sync Attendance</Text>
              )}
            </TouchableOpacity>
            {counts.unmarked > 0 && (
              <Text style={{ textAlign: 'center', marginTop: 8, fontSize: 12, color: '#B54708', fontWeight: '600' }}>
                Mark all {counts.total} students to save ({counts.unmarked} remaining).
              </Text>
            )}
          </View>
        )}
      </ScrollView>
      <ScanAttendanceModal visible={scanOpen} kind="STUDENT" onClose={() => setScanOpen(false)} onMarked={handleScanMarked} />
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
  scanBtn: {
    marginHorizontal: 16,
    marginTop: 12,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#B2CCFF',
    backgroundColor: '#EFF4FF',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  scanBtnText: { fontSize: 15, fontWeight: '700', color: '#123B8C' },
  scanHint: { marginHorizontal: 16, marginTop: 6, fontSize: 12, color: '#64748B' },
  filterSection: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  filterLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.8,
    marginBottom: 6,
    paddingHorizontal: 14,
  },
  filterPillsRow: {
    paddingHorizontal: 12,
    gap: 6,
    marginBottom: 10,
  },
  filterPill: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterPillActive: {
    backgroundColor: BRAND_COLORS.primary,
    borderColor: BRAND_COLORS.primary,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  metaControlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
  },
  metaControlLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
    marginBottom: 4,
  },
  sectionSelector: {
    flex: 1,
  },
  sectionButtonsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  secBtn: {
    minWidth: 32,
    paddingHorizontal: 8,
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
  dateSelector: {
    alignItems: 'flex-end',
  },
  dateBadge: {
    backgroundColor: '#F8FAFC',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dateBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1E293B',
  },
  metricsBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 8,
  },
  metricBox: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 6,
    borderRadius: 8,
  },
  metricNum: {
    fontSize: 15,
    fontWeight: '800',
  },
  metricLbl: {
    fontSize: 10,
    fontWeight: '700',
    marginTop: 1,
  },
  batchActionsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 8,
  },
  batchBtn: {
    flex: 1,
    paddingVertical: 7,
    backgroundColor: '#ECFDF3',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A6F4C5',
    alignItems: 'center',
  },
  batchBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#16803C',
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
  listContainer: {
    paddingHorizontal: 14,
    marginTop: 10,
  },
  listHeaderTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 8,
  },
  studentCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 1,
  },
  studentInfoCol: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 8,
  },
  rollBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 8,
  },
  rollText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  studentDetails: {
    flex: 1,
  },
  studentName: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  studentMeta: {
    fontSize: 10,
    color: '#64748B',
    marginTop: 1,
  },
  statusGroup: {
    flexDirection: 'row',
    gap: 4,
  },
  statusBtn: {
    width: 30,
    height: 30,
    borderRadius: 6,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  statusBtnPresentActive: {
    backgroundColor: '#16803C',
    borderColor: '#16803C',
  },
  statusBtnAbsentActive: {
    backgroundColor: '#D92D20',
    borderColor: '#D92D20',
  },
  statusBtnLateActive: {
    backgroundColor: '#B54708',
    borderColor: '#B54708',
  },
  statusBtnLeaveActive: {
    backgroundColor: '#2563EB',
    borderColor: '#2563EB',
  },
  statusBtnTextActive: {
    color: '#FFFFFF',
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
  submitContainer: {
    paddingHorizontal: 14,
    marginTop: 12,
  },
  submitButton: {
    backgroundColor: BRAND_COLORS.primary,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
});
