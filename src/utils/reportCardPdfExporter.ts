import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Exam, ExamMark, SchoolSettings, Student, Subject } from '../types';
import { buildMarksheet } from './marksheetModel';
import { printPdfBlob } from './attendanceRegisterPdf';
import {
  getDocumentImageBase64Async,
  preloadDocumentAssets,
  resolveStudentPhotoBase64,
} from './documentImageHelper';

export interface ReportCardPdfOptions {
  student: Student;
  exam: Exam;
  settings: SchoolSettings;
  subjects: Subject[];
  marksList: ExamMark[];
  attendancePercentage?: number;
  photoBase64?: string | null;
  logoBase64?: string | null;
  sigBase64?: string | null;
}

export interface BulkReportCardPdfOptions {
  students: Student[];
  exam: Exam;
  settings: SchoolSettings;
  marksList: ExamMark[];
  getStudentSubjects: (student: Student) => Subject[];
  getStudentAttendance?: (studentId: string) => { percentage: number };
  photosMap?: Map<string, string>;
  logoBase64?: string | null;
  sigBase64?: string | null;
}

/**
 * Builds a single student report card page onto the jsPDF document.
 */
async function buildSingleReportCardPage(
  doc: jsPDF,
  options: ReportCardPdfOptions,
  isFirstPage: boolean
): Promise<void> {
  const { student, exam, settings, subjects, marksList, attendancePercentage } = options;

  if (!isFirstPage) {
    doc.addPage('a4', 'portrait');
  }

  const pageWidth = 210;
  const pageHeight = 297;
  const margin = 10;

  // Resolve assets if not provided
  const logoBase64 =
    options.logoBase64
      ? options.logoBase64
      : await getDocumentImageBase64Async(settings.schoolLogo, true);

  const photoBase64 =
    options.photoBase64
      ? options.photoBase64
      : await resolveStudentPhotoBase64(student);

  const sigBase64 =
    options.sigBase64
      ? options.sigBase64
      : await getDocumentImageBase64Async(settings.principalSignature);

  // Outer border
  doc.setDrawColor(15, 23, 42); // slate-900
  doc.setLineWidth(1.0);
  doc.rect(margin, margin, pageWidth - margin * 2, pageHeight - margin * 2);

  // Inner subtle border
  doc.setDrawColor(203, 213, 225); // slate-300
  doc.setLineWidth(0.3);
  doc.rect(margin + 1.8, margin + 1.8, pageWidth - (margin + 1.8) * 2, pageHeight - (margin + 1.8) * 2);

  let currentY = margin + 6;

  // School Header
  if (logoBase64) {
    try {
      const logoSize = 17;
      const logoX = margin + 8;
      const format = logoBase64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(logoBase64, format, logoX, currentY, logoSize, logoSize);
    } catch {}
  }

  // School Name
  doc.setFont('times', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(11, 31, 75);
  const schoolName = (settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR').toUpperCase();
  doc.text(schoolName, pageWidth / 2 + 5, currentY + 4, { align: 'center' });

  // School Address
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(settings.schoolAddress || '', pageWidth / 2 + 5, currentY + 8.5, { align: 'center' });

  // Affiliation Line (only what the school has actually configured)
  const affCode = settings.affiliationCode || settings.affiliationNumber || '';
  const affLine = [
    settings.affiliatedBoard ? `Affiliated to ${settings.affiliatedBoard}` : '',
    affCode ? `Affiliation No: ${affCode}` : '',
    settings.schoolCode ? `School Code: ${settings.schoolCode}` : '',
  ].filter(Boolean).join(' • ');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  if (affLine) doc.text(affLine, pageWidth / 2 + 5, currentY + 12.5, { align: 'center' });

  currentY += 18;

  // Badge Ribbon
  const examTitle = exam?.name || exam?.title || 'Academic Assessment';
  const session = exam?.academicSession || settings.currentAcademicSession || '2026-2027';
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  const badgeWidth = 150;
  const badgeHeight = 6.5;
  doc.rect((pageWidth - badgeWidth) / 2, currentY, badgeWidth, badgeHeight, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(
    `OFFICIAL EXAMINATION MARKSHEET • ACADEMIC SESSION ${session}`,
    pageWidth / 2,
    currentY + 4.5,
    { align: 'center' }
  );

  currentY += badgeHeight + 4;

  // Student Particulars Box
  const particularsBoxY = currentY;
  const particularsBoxHeight = 33;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.rect(margin + 4, particularsBoxY, pageWidth - (margin + 4) * 2, particularsBoxHeight, 'FD');

  // Photo
  const photoSizeW = 20;
  const photoSizeH = 25;
  const photoX = margin + 7;
  const photoY = particularsBoxY + 4;

  let photoAdded = false;
  if (photoBase64) {
    try {
      const format = photoBase64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(photoBase64, format, photoX, photoY, photoSizeW, photoSizeH);
      photoAdded = true;
    } catch {}
  }
  if (!photoAdded) {
    doc.setFillColor(226, 232, 240);
    doc.rect(photoX, photoY, photoSizeW, photoSizeH, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(71, 85, 105);
    doc.text(student.name.charAt(0).toUpperCase(), photoX + photoSizeW / 2, photoY + photoSizeH / 2 + 3, {
      align: 'center',
    });
    doc.setFontSize(6);
    doc.setFont('helvetica', 'normal');
    doc.text('PHOTO', photoX + photoSizeW / 2, photoY + photoSizeH / 2 + 8, { align: 'center' });
  }
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.rect(photoX, photoY, photoSizeW, photoSizeH);

  // Demographic Matrix (Two columns)
  const col1X = photoX + photoSizeW + 6;
  const col2X = col1X + 75;
  let textY = particularsBoxY + 6;
  const lineSpacing = 4.8;

  const father = student.fatherName || student.parentName || '';
  const mother = student.motherName || '';
  const regNo = student.registrationNumber || `PDS${student.admissionNumber}`;

  const particularsLeft: [string, string][] = [
    ['Student Name', student.name.toUpperCase()],
    ['Class & Section', `${student.className || 'Class'} - ${student.section || 'A'}`],
    ['Admission No', student.admissionNumber],
    ['Roll No', student.rollNumber || '—'],
    ['Registration No', regNo],
  ];

  const particularsRight: [string, string][] = [
    ['Date of Birth', student.dob || '—'],
    ['Gender', student.gender || '—'],
    ["Father's Name", father || '—'],
    ["Mother's Name", mother || '—'],
    ['Attendance', typeof attendancePercentage === 'number' ? `${attendancePercentage}%` : 'Not recorded'],
  ];

  for (let i = 0; i < particularsLeft.length; i++) {
    // Left column
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(particularsLeft[i][0] + ':', col1X, textY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(particularsLeft[i][1], col1X + 26, textY);

    // Right column
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(100, 116, 139);
    doc.text(particularsRight[i][0] + ':', col2X, textY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(particularsRight[i][1], col2X + 24, textY);

    textY += lineSpacing;
  }

  currentY = particularsBoxY + particularsBoxHeight + 4;

  // Title for marks
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(`SCHOLASTIC PERFORMANCE (${examTitle.toUpperCase()})`, margin + 4, currentY);
  currentY += 2;

  // Marks, totals and result come from the same model as the on-screen marksheet
  const sheet = buildMarksheet(subjects, marksList.filter((m) => m.examId === exam.id && m.studentId === student.id));
  const RESULT_LABEL: Record<string, string> = { PASS: 'Pass', FAIL: 'Fail', ABSENT: 'Absent', PENDING: 'Pending' };

  const tableBody = sheet.rows.map((r) => [
    r.subjectName,
    String(r.maxMarks),
    r.result === 'PENDING' ? '—' : r.isAbsent ? 'AB' : String(r.obtained),
    r.grade,
    RESULT_LABEL[r.result],
  ]);
  tableBody.push([
    'TOTAL',
    String(sheet.totalMax),
    String(sheet.totalObtained),
    sheet.grade,
    sheet.totalMax > 0 ? `${sheet.percentage.toFixed(1)}%` : '—',
  ]);

  // Render Table with autoTable
  autoTable(doc, {
    startY: currentY,
    margin: { left: margin + 4, right: margin + 4, top: 0, bottom: 0 },
    head: [['Subject', 'Max Marks', 'Marks Obtained', 'Grade', 'Result']],
    body: tableBody,
    theme: 'grid',
    pageBreak: 'avoid',
    rowPageBreak: 'avoid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.8,
      font: 'helvetica',
      textColor: [15, 23, 42],
      lineColor: [15, 23, 42],
      lineWidth: 0.2,
      minCellHeight: 5,
    },
    headStyles: {
      fillColor: [226, 232, 240],
      textColor: [15, 23, 42],
      fontStyle: 'bold',
      halign: 'center',
    },
    columnStyles: {
      0: { cellWidth: 70, halign: 'left', fontStyle: 'bold' },
      1: { cellWidth: 26, halign: 'center' },
      2: { cellWidth: 28, halign: 'center', fontStyle: 'bold' },
      3: { cellWidth: 24, halign: 'center', fontStyle: 'bold' },
      4: { halign: 'center' },
    },
    didParseCell: (data) => {
      if (data.row.index === tableBody.length - 1) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.fontStyle = 'bold';
      } else if (data.section === 'body' && data.column.index === 4) {
        const v = String(data.cell.raw);
        data.cell.styles.textColor = v === 'Pass' ? [22, 101, 52] : v === 'Pending' ? [100, 116, 139] : [185, 28, 28];
      }
    },
  });

  const finalTableY = (doc as any).lastAutoTable?.finalY || currentY + 50;
  currentY = finalTableY + 4;

  // Result strip
  const resultText =
    sheet.result === 'INCOMPLETE'
      ? `Incomplete - marks pending for ${sheet.pendingCount} subject${sheet.pendingCount === 1 ? '' : 's'}`
      : sheet.result === 'NO MARKS'
      ? 'Marks not yet published'
      : sheet.result;
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.3);
  doc.rect(margin + 4, currentY, pageWidth - (margin + 4) * 2, 8, 'S');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);
  doc.text('RESULT', margin + 7, currentY + 5.2);
  doc.setTextColor(...(sheet.result === 'PASS' ? ([22, 101, 52] as [number, number, number]) : sheet.result === 'FAIL' ? ([185, 28, 28] as [number, number, number]) : ([180, 83, 9] as [number, number, number])));
  doc.text(resultText.toUpperCase(), pageWidth - margin - 7, currentY + 5.2, { align: 'right' });

  // Signatures at bottom
  const sigY = pageHeight - margin - 18;
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.4);

  // Class Teacher
  doc.line(margin + 8, sigY, margin + 48, sigY);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);
  doc.text('Class Teacher', margin + 28, sigY + 4, { align: 'center' });

  // Parent / Guardian
  doc.line(pageWidth / 2 - 20, sigY, pageWidth / 2 + 20, sigY);
  doc.text('Parent / Guardian', pageWidth / 2, sigY + 4, { align: 'center' });

  // Principal
  const prinX = pageWidth - margin - 48;
  doc.line(prinX, sigY, pageWidth - margin - 8, sigY);

  if (sigBase64) {
    try {
      const sigFormat = sigBase64.includes('png') ? 'PNG' : 'JPEG';
      doc.addImage(sigBase64, sigFormat, prinX + 4, sigY - 11, 32, 9);
    } catch {}
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text(settings.principalName || 'Principal', pageWidth - margin - 28, sigY + 4, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.5);
  doc.setTextColor(100, 116, 139);
  doc.text('Principal / Head of School', pageWidth - margin - 28, sigY + 7.5, { align: 'center' });
}

/**
 * Generates and downloads a single student high-resolution Report Card PDF.
 * Strictly enforced to fit on exactly 1 A4 page.
 */
export async function exportReportCardToPdf(options: ReportCardPdfOptions, action: 'download' | 'print' = 'download'): Promise<boolean> {
  try {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const [logoBase64, photoBase64, sigBase64] = await Promise.all([
      options.logoBase64
        ? options.logoBase64
        : getDocumentImageBase64Async(options.settings.schoolLogo, true),
      options.photoBase64
        ? options.photoBase64
        : resolveStudentPhotoBase64(options.student),
      options.sigBase64
        ? options.sigBase64
        : getDocumentImageBase64Async(options.settings.principalSignature),
    ]);

    await buildSingleReportCardPage(
      doc,
      {
        ...options,
        logoBase64,
        photoBase64,
        sigBase64,
      },
      true
    );

    // Strict single page enforcement: Delete any extra page
    while (doc.getNumberOfPages() > 1) {
      doc.deletePage(doc.getNumberOfPages());
    }

    const cleanStudentName = options.student.name.replace(/[^a-zA-Z0-9]/g, '_');
    const examClean = (options.exam?.name || options.exam?.title || 'Exam').replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `ReportCard_${options.student.admissionNumber}_${cleanStudentName}_${examClean}.pdf`;

    if (typeof window !== 'undefined') {
      if (action === 'print') await printPdfBlob(doc.output('blob'));
      else doc.save(filename);
    } else {
      doc.output('arraybuffer');
    }
    return true;
  } catch (err) {
    console.error('[ReportCardPdfExporter] Single export error:', err);
    return false;
  }
}

/**
 * Generates and downloads a bulk PDF containing 1 page per student for all selected students.
 */
export async function exportBulkReportCardsToPdf(options: BulkReportCardPdfOptions, action: 'download' | 'print' = 'download'): Promise<boolean> {
  try {
    const { students, exam, settings, marksList, getStudentSubjects, getStudentAttendance } = options;

    if (!students || students.length === 0) return false;

    // Deduplicate students
    const seen = new Set<string>();
    const uniqueStudents: Student[] = [];
    for (const s of students) {
      const key = s.id || s.admissionNumber;
      if (!seen.has(key)) {
        seen.add(key);
        uniqueStudents.push(s);
      }
    }

    const { logoBase64, sigBase64, photosMap } = await preloadDocumentAssets(uniqueStudents, settings);

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    for (let i = 0; i < uniqueStudents.length; i++) {
      const st = uniqueStudents[i];
      const subs = getStudentSubjects(st);
      const attSummary = getStudentAttendance ? getStudentAttendance(st.id) : undefined;
      // No records means "not recorded", not 100%.
      const att = attSummary && (attSummary as any).total !== 0 && typeof attSummary.percentage === 'number' ? attSummary.percentage : undefined;
      const studentPhoto = photosMap.get(st.id) || photosMap.get(st.admissionNumber) || null;

      await buildSingleReportCardPage(
        doc,
        {
          student: st,
          exam,
          settings,
          subjects: subs,
          marksList,
          attendancePercentage: att,
          photoBase64: studentPhoto,
          logoBase64,
          sigBase64,
        },
        i === 0
      );
    }

    // Ensure total pages strictly equals unique students count
    while (doc.getNumberOfPages() > uniqueStudents.length) {
      doc.deletePage(doc.getNumberOfPages());
    }

    const schoolClean = (settings.schoolName || 'PDS_School').replace(/[^a-zA-Z0-9]/g, '_');
    const examClean = (exam?.name || exam?.title || 'Exam').replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `${schoolClean}_Class_ReportCards_${examClean}_${uniqueStudents.length}Students.pdf`;

    if (typeof window !== 'undefined') {
      if (action === 'print') await printPdfBlob(doc.output('blob'));
      else doc.save(filename);
    } else {
      doc.output('arraybuffer');
    }
    return true;
  } catch (err) {
    console.error('[ReportCardPdfExporter] Bulk export error:', err);
    return false;
  }
}

