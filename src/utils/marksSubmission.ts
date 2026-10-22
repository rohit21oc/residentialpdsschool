import type { ExamMark, Student } from '../types';

/**
 * Marks to send when saving one exam + subject for the students shown on screen.
 * The exam-wide mark list also holds other classes and older duplicate rows; sending those fails the
 * server's checks ("Unknown class", "appears more than once"), so only the shown students are sent,
 * one row each (the latest wins), tagged with the student's own class and section.
 */
export function marksForSubmission(
  allMarks: ExamMark[],
  students: Student[],
  examId: string,
  subjectId: string
): ExamMark[] {
  const byId = new Map<string, Student>(students.map((st) => [st.id, st] as [string, Student]));
  const latest = new Map<string, ExamMark>();
  for (const m of allMarks) {
    if (m.examId !== examId || m.subjectId !== subjectId) continue;
    if (!byId.has(m.studentId)) continue;
    latest.set(m.studentId, m);
  }
  return Array.from(latest.values()).map((m) => {
    const st = byId.get(m.studentId)!;
    return { ...m, classId: st.classId, section: st.section };
  });
}
