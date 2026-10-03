import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { TeacherStaff, TimetableSlot } from '../types';

export interface GeneratePDFParams {
  schoolName: string;
  academicSession: string;
  className: string;
  section: string;
  workingDays: string[];
  periods: {
    periodNumber: number;
    name: string;
    startTime: string;
    endTime: string;
    isBreak?: boolean;
    breakType?: string;
  }[];
  slots: TimetableSlot[];
  staffList: TeacherStaff[];
}

/**
 * Generates an ultra-sharp, vector-based, print-ready A4 landscape PDF for the Weekly Timetable.
 * Uses native text and path vectors (not screenshots/canvases), guaranteeing crisp text at 200%-400% zoom.
 */
export const downloadTimetablePDF = ({
  schoolName,
  academicSession,
  className,
  section,
  workingDays,
  periods,
  slots,
  staffList,
}: GeneratePDFParams) => {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  // Header Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42); // slate-900
  doc.text(schoolName.toUpperCase(), 148.5, 14, { align: 'center' });

  // Subtitle
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(29, 78, 216); // blue-700
  doc.text('WEEKLY ACADEMIC MASTER TIMETABLE', 148.5, 20, { align: 'center' });

  // Metadata ribbon
  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(71, 85, 105); // slate-600
  const dateStr = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
  const metaLine = `Academic Session: ${academicSession}   •   Class: ${className}   •   Section: ${section}   •   Status: Published Master Schedule   •   Date: ${dateStr}`;
  doc.text(metaLine, 148.5, 26, { align: 'center' });

  // Columns: Day + all periods
  const headRow = [
    'Day / Period',
    ...periods.map((p) => `${p.name}\n${p.startTime} - ${p.endTime}`),
  ];

  // Rows: One per working day
  const bodyRows = workingDays.map((day) => {
    const row: string[] = [day];
    periods.forEach((p) => {
      if (p.isBreak) {
        row.push(p.breakType || 'RECESS / BREAK');
        return;
      }
      const slot = slots.find(
        (s) =>
          s.dayOfWeek.toLowerCase() === day.toLowerCase() &&
          Number(s.periodNumber) === Number(p.periodNumber)
      );
      if (slot) {
        const teacher =
          slot.teacherName ||
          staffList.find((st) => st.id === slot.teacherId)?.name ||
          'Faculty';
        row.push(`${slot.subjectName}\nTeacher: ${teacher}\n${slot.roomNumber || 'Room 204'}`);
      } else {
        row.push('— Free Period —');
      }
    });
    return row;
  });

  autoTable(doc, {
    startY: 30,
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    headStyles: {
      fillColor: [15, 23, 42], // slate-900
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 8,
      halign: 'center',
      valign: 'middle',
      cellPadding: 2,
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.5,
      halign: 'center',
      valign: 'middle',
      lineColor: [203, 213, 225], // slate-300
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    columnStyles: {
      0: {
        fontStyle: 'bold',
        fillColor: [248, 250, 252], // slate-50
        textColor: [15, 23, 42],
        halign: 'left',
        cellWidth: 26,
      },
    },
    didParseCell: (data) => {
      if (data.section === 'body') {
        const text = data.cell.text.join(' ');
        if (text.includes('RECESS') || text.includes('BREAK')) {
          data.cell.styles.fillColor = [254, 243, 199]; // amber-100
          data.cell.styles.textColor = [146, 64, 14]; // amber-800
          data.cell.styles.fontStyle = 'bold';
        } else if (text.includes('— Free Period —')) {
          data.cell.styles.textColor = [148, 163, 184]; // slate-400
          data.cell.styles.fontStyle = 'italic';
        } else if (data.column.index > 0) {
          data.cell.styles.fillColor = [239, 246, 255]; // blue-50
          data.cell.styles.textColor = [30, 58, 138]; // blue-900
          data.cell.styles.fontStyle = 'bold';
        }
      }
    },
  });

  // Footer on all pages
  const pageCount = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(148, 163, 184);
    doc.text(
      `RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR • Official Master Academic Timetable • Page ${i} of ${pageCount}`,
      148.5,
      202,
      { align: 'center' }
    );
  }

  const safeClassName = (className || 'Class').replace(/\s+/g, '_');
  doc.save(`Timetable_${safeClassName}_Sec${section}_${academicSession}.pdf`);
};
