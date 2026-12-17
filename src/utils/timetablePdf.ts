import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { TeacherStaff, TimetableSlot } from '../types';
import {
  hasDevanagari,
  hasDevanagariProvider,
  prepareDevanagari,
  renderLinesImage,
  wrapForWidth,
  LINE_HEIGHT_FACTOR,
  type TextStyle,
} from './pdfDevanagari';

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

export interface TimetablePdfParams {
  schoolName: string;
  /** Main line under the school name, e.g. "Class 5 – Section A Timetable" or "Timetable – Mr. Sharma". */
  heading: string;
  /** Small facts printed in one line under the heading (session, class, teacher, status …). */
  meta: string[];
  workingDays: string[];
  periods: GeneratePDFParams['periods'];
  slots: TimetableSlot[];
  /** Lines shown inside a filled cell; only real saved values, no placeholders. */
  cellLines: (slot: TimetableSlot) => string[];
}

const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN = 10;

const PT_TO_MM = 25.4 / 72;

/**
 * Writes one line of text. Plain text goes through jsPDF as before; text with Hindi is drawn as a shaped image
 * (see pdfDevanagari.ts) at the same position, size, colour and alignment, shrinking to fit like `maxWidth` does.
 */
function drawLine(
  doc: jsPDF,
  text: string,
  x: number,
  baselineY: number,
  opts: { align: 'left' | 'center' | 'right'; maxWidth: number; fontPt: number; bold: boolean; color: [number, number, number] }
) {
  if (!hasDevanagari(text) || !hasDevanagariProvider()) {
    doc.text(text, x, baselineY, { align: opts.align, maxWidth: opts.maxWidth });
    return;
  }
  // One line, shrunk if it would be wider than the space (the same effect as the old single-line fit).
  let fontPt = opts.fontPt;
  let lines = wrapForWidth(text, opts.maxWidth, { fontPt, bold: opts.bold });
  while (lines.length > 1 && fontPt > 5) {
    fontPt -= 0.5;
    lines = wrapForWidth(text, opts.maxWidth, { fontPt, bold: opts.bold });
  }
  const style: TextStyle = { fontPt, bold: opts.bold, color: opts.color, align: opts.align };
  const img = renderLinesImage(lines.slice(0, 1), opts.maxWidth, style);
  if (!img) return doc.text(text, x, baselineY, { align: opts.align, maxWidth: opts.maxWidth });
  const fontMm = fontPt * PT_TO_MM;
  const pitch = fontMm * LINE_HEIGHT_FACTOR;
  const left = opts.align === 'center' ? x - img.widthMm / 2 : opts.align === 'right' ? x - img.widthMm : x;
  // The image's baseline is 0.5 * pitch + 0.3 * fontMm below its top.
  doc.addImage(img.dataUrl, 'PNG', left, baselineY - (pitch * 0.5 + fontMm * 0.3), img.widthMm, img.heightMm, undefined, 'FAST');
}

/** Everything a timetable PDF will print, to decide whether the Hindi font is needed. */
function collectTexts(params: TimetablePdfParams): string[] {
  const { schoolName, heading, meta, workingDays, periods, slots, cellLines } = params;
  return [
    schoolName, heading, ...meta, ...workingDays,
    ...periods.flatMap((p) => [p.name, p.breakType || '']),
    ...slots.flatMap((s) => cellLines(s)),
  ];
}

/**
 * Same as createTimetablePdf, but first makes sure the Hindi font is loaded when the timetable contains Hindi.
 * Use this from the screens: Download and Print both call it, so they always match.
 */
export async function createTimetablePdfReady(params: TimetablePdfParams): Promise<jsPDF> {
  const texts = collectTexts(params);
  if (texts.some(hasDevanagari)) {
    if (!hasDevanagariProvider()) await import('./pdfDevanagariBrowser'); // browser only; installs the font loader
    await prepareDevanagari(texts);
  }
  return createTimetablePdf(params);
}

/**
 * Builds an A4 landscape timetable (days × periods). Used by both Download and Print so they always match.
 * Native vector text, rows never split across pages, header repeated and a footer with page numbers.
 */
export function createTimetablePdf(params: TimetablePdfParams): jsPDF {
  const { schoolName, heading, meta, workingDays, periods, slots, cellLines } = params;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const centre = PAGE_W / 2;
  const generated = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

  const fit = PAGE_W - MARGIN * 2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(15, 23, 42);
  drawLine(doc, schoolName.toUpperCase(), centre, 14, { align: 'center', maxWidth: fit, fontPt: 15, bold: true, color: [15, 23, 42] });
  doc.setFontSize(11);
  doc.setTextColor(29, 78, 216);
  drawLine(doc, heading, centre, 20.5, { align: 'center', maxWidth: fit, fontPt: 11, bold: true, color: [29, 78, 216] });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  drawLine(doc, meta.filter(Boolean).join('   |   '), centre, 26, { align: 'center', maxWidth: fit, fontPt: 8.5, bold: false, color: [71, 85, 105] });
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.line(MARGIN, 29, PAGE_W - MARGIN, 29);

  const count = Math.max(periods.length, 1);
  const firstCol = 24;
  const colWidth = (PAGE_W - MARGIN * 2 - firstCol) / count;
  const body = count > 9 ? 6.5 : count > 7 ? 7 : 8;

  const headRow = ['Day', ...periods.map((p) => `${p.name}\n${p.startTime} - ${p.endTime}`)];
  const bodyRows = workingDays.map((day) => {
    const row: string[] = [day];
    periods.forEach((p) => {
      if (p.isBreak) {
        row.push((p.breakType || 'Break').toUpperCase());
        return;
      }
      const slot = slots.find(
        (s) => String(s.dayOfWeek).toLowerCase() === day.toLowerCase() && Number(s.periodNumber) === Number(p.periodNumber)
      );
      row.push(slot ? cellLines(slot).filter(Boolean).join('\n') : '');
    });
    return row;
  });

  const columnStyles: Record<number, any> = { 0: { fontStyle: 'bold', fillColor: [248, 250, 252], textColor: [15, 23, 42], halign: 'left', cellWidth: firstCol } };
  periods.forEach((_, i) => { columnStyles[i + 1] = { cellWidth: colWidth }; });

  autoTable(doc, {
    startY: 32,
    margin: { left: MARGIN, right: MARGIN, top: 14, bottom: 14 },
    head: [headRow],
    body: bodyRows,
    theme: 'grid',
    rowPageBreak: 'avoid',
    tableWidth: PAGE_W - MARGIN * 2,
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: body, halign: 'center', valign: 'middle', cellPadding: 2 },
    styles: { fontSize: body, cellPadding: 2, halign: 'center', valign: 'middle', lineColor: [203, 213, 225], lineWidth: 0.2, overflow: 'linebreak', minCellHeight: 16 },
    columnStyles,
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index !== 0) {
        const period = periods[data.column.index - 1];
        if (period?.isBreak) {
          data.cell.styles.fillColor = [254, 243, 199];
          data.cell.styles.textColor = [146, 64, 14];
          data.cell.styles.fontStyle = 'bold';
        } else if (data.cell.text.join('').trim()) {
          data.cell.styles.fillColor = [239, 246, 255];
          data.cell.styles.textColor = [30, 58, 138];
        }
      }
      // Hindi cells: wrap with the real Hindi font and reserve exactly that many lines; the shaped text image is
      // placed over the cell in didDrawCell. Cells without Hindi are untouched.
      const raw = data.cell.text.join('\n');
      if (hasDevanagariProvider() && hasDevanagari(raw)) {
        const st = data.cell.styles as any;
        const pad = typeof st.cellPadding === 'number' ? st.cellPadding : 2;
        const widthMm = (data.column.index === 0 ? firstCol : colWidth) - pad * 2;
        const fontPt = Number(st.fontSize) || body;
        const lines = wrapForWidth(raw, widthMm, { fontPt, bold: st.fontStyle === 'bold' });
        (data.cell as any).__hindi = { lines, widthMm, pad, fontPt };
        data.cell.text = lines.map(() => ' ');
      }
    },
    didDrawCell: (data) => {
      const h = (data.cell as any).__hindi as { lines: string[]; widthMm: number; pad: number; fontPt: number } | undefined;
      if (!h) return;
      const st = data.cell.styles as any;
      const tc = Array.isArray(st.textColor) ? st.textColor : [15, 23, 42];
      const align = (st.halign as 'left' | 'center' | 'right') || 'center';
      const img = renderLinesImage(h.lines, h.widthMm, { fontPt: h.fontPt, bold: st.fontStyle === 'bold', color: [tc[0], tc[1], tc[2]], align });
      if (!img) return;
      const y = data.cell.y + (data.cell.height - img.heightMm) / 2; // valign: middle
      doc.addImage(img.dataUrl, 'PNG', data.cell.x + h.pad, y, img.widthMm, img.heightMm, undefined, 'FAST');
    },
  });

  const pages = (doc as any).internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(120, 130, 145);
    drawLine(doc, `${schoolName}  |  Generated ${generated}`, MARGIN, PAGE_H - 6, { align: 'left', maxWidth: PAGE_W - MARGIN * 2 - 40, fontPt: 7.5, bold: false, color: [120, 130, 145] });
    doc.text(`Page ${i} of ${pages}`, PAGE_W - MARGIN, PAGE_H - 6, { align: 'right' });
  }
  return doc;
}

/** Back-compatible class timetable download. */
export const downloadTimetablePDF = ({ schoolName, academicSession, className, section, workingDays, periods, slots, staffList }: GeneratePDFParams) => {
  const doc = createTimetablePdf({
    schoolName,
    heading: `${className} - Section ${section} Weekly Timetable`,
    meta: [`Session ${academicSession}`],
    workingDays,
    periods,
    slots,
    cellLines: (slot) => [
      slot.subjectName,
      slot.teacherName || staffList.find((st) => st.id === slot.teacherId)?.name || '',
      slot.roomNumber || '',
    ],
  });
  doc.save(`Timetable_${className.replace(/\s+/g, '_')}_Sec${section}_${academicSession}.pdf`);
};
