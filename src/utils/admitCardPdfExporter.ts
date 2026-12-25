import { printPdfBlob } from './attendanceRegisterPdf';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Exam, ExamScheduleItem, SchoolSettings, Student } from '../types';
import {
  ensureRasterJpegOrPng,
  getDocumentImageBase64Async,
  preloadDocumentAssets,
  resolveStudentPhotoBase64,
  shrinkImageForPdf,
} from './documentImageHelper';
import { ADMIT_CARD_DESIGNATION, admitCardSignatoryName, admitCardSignatureSource } from './admitCardSignature';
import { sortExamSchedule } from './examSchedule';
import { formatExamTiming } from './examShift';
import {
  hasDevanagari,
  hasDevanagariProvider,
  LINE_HEIGHT_FACTOR,
  prepareDevanagari,
  renderLinesImage,
  wrapForWidth,
} from './pdfDevanagari';

export interface AdmitCardPdfOptions {
  student: Student;
  exam: Exam;
  settings: SchoolSettings;
  schedule?: ExamScheduleItem[];
  photoBase64?: string | null;
  logoBase64?: string | null;
  sigBase64?: string | null;
}

export interface BulkAdmitCardPdfOptions {
  students: Student[];
  exam: Exam;
  settings: SchoolSettings;
  getStudentSchedule?: (student: Student) => ExamScheduleItem[];
  photosMap?: Map<string, string>;
  logoBase64?: string | null;
  sigBase64?: string | null;
}

/**
 * Filter schedule items applicable to this student's class and section.
 */
export function getApplicableSchedule(st: Student, exam: Exam): ExamScheduleItem[] {
  if (!exam.schedule || exam.schedule.length === 0) return [];
  return exam.schedule.filter((item) => {
    const matchClass =
      !item.classId ||
      item.classId === st.classId ||
      (st.className && item.className === st.className);
    const matchSection =
      !item.section ||
      item.section === 'ALL' ||
      !st.section ||
      item.section === st.section;
    return matchClass && matchSection;
  });
}

const PAGE_W = 210;
const PAGE_H = 297;
const BORDER = 10;
const LEFT = 14;
const WIDTH = PAGE_W - LEFT * 2;
const SIGN_LINE_Y = 275;
/** Instructions must end above the signature images. */
const BODY_BOTTOM = 260;
const PT_TO_MM = 25.4 / 72;

type Rgb = [number, number, number];
const INK: Rgb = [15, 23, 42];
const MUTED: Rgb = [100, 116, 139];
const NAVY: Rgb = [11, 31, 75];

interface TextOptions {
  size: number;
  bold?: boolean;
  color?: Rgb;
  align?: 'left' | 'center' | 'right';
  maxWidth: number;
  /** The font shrinks until the text wraps to this many lines. Nothing is ever cut off. */
  maxLines?: number;
}

function wrapText(doc: jsPDF, text: string, o: TextOptions): { lines: string[]; size: number; hindi: boolean } {
  const hindi = hasDevanagari(text) && hasDevanagariProvider();
  let size = o.size;
  const wrap = (): string[] => {
    if (hindi) return wrapForWidth(text, o.maxWidth, { fontPt: size, bold: o.bold });
    doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
    doc.setFontSize(size);
    return doc.splitTextToSize(text, o.maxWidth) as string[];
  };
  let lines = wrap();
  while (o.maxLines && lines.length > o.maxLines && size > 5.5) {
    size -= 0.5;
    lines = wrap();
  }
  return { lines, size, hindi };
}

/** Writes wrapped text with its first baseline at `y`; returns the height used in mm. */
function writeText(doc: jsPDF, text: string, x: number, y: number, o: TextOptions): number {
  const { lines, size, hindi } = wrapText(doc, String(text ?? ''), o);
  const align = o.align || 'left';
  const color = o.color || INK;
  const pitch = size * PT_TO_MM * LINE_HEIGHT_FACTOR;
  if (hindi) {
    const image = renderLinesImage(lines, o.maxWidth, { fontPt: size, bold: o.bold, color, align });
    if (image) {
      const left = align === 'center' ? x - image.widthMm / 2 : align === 'right' ? x - image.widthMm : x;
      const top = y - (pitch * 0.5 + size * PT_TO_MM * 0.3);
      doc.addImage(image.dataUrl, 'PNG', left, top, image.widthMm, image.heightMm, undefined, 'FAST');
      return lines.length * pitch;
    }
  }
  doc.setFont('helvetica', o.bold ? 'bold' : 'normal');
  doc.setFontSize(size);
  doc.setTextColor(...color);
  doc.text(lines, x, y, { align, lineHeightFactor: LINE_HEIGHT_FACTOR });
  return lines.length * pitch;
}

/** Where to draw an image so it fills the box without being stretched (the overflow is clipped). */
export function coverRect(imageW: number, imageH: number, x: number, y: number, boxW: number, boxH: number) {
  const scale = Math.max(boxW / imageW, boxH / imageH);
  const w = imageW * scale;
  const h = imageH * scale;
  // Portraits keep more of the top, so heads are not cut off.
  return { x: x - (w - boxW) / 2, y: y - (h - boxH) * 0.2, w, h };
}

const imageFormat = (dataUrl: string) => (dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG');

/** Whole image inside the box, proportions kept (logo and signature). */
function addContained(doc: jsPDF, dataUrl: string, x: number, y: number, boxW: number, boxH: number): void {
  try {
    const { width, height } = doc.getImageProperties(dataUrl);
    const scale = Math.min(boxW / width, boxH / height);
    const w = width * scale;
    const h = height * scale;
    doc.addImage(dataUrl, imageFormat(dataUrl), x + (boxW - w) / 2, y + (boxH - h) / 2, w, h);
  } catch {
    // An unreadable image is left out; the rest of the card still prints.
  }
}

function addPhoto(doc: jsPDF, dataUrl: string, x: number, y: number, boxW: number, boxH: number): boolean {
  let size: { width: number; height: number };
  try {
    size = doc.getImageProperties(dataUrl);
  } catch {
    return false;
  }
  const r = coverRect(size.width, size.height, x, y, boxW, boxH);
  doc.saveGraphicsState();
  try {
    doc.rect(x, y, boxW, boxH, null as unknown as string);
    doc.clip();
    doc.discardPath();
    doc.addImage(dataUrl, imageFormat(dataUrl), r.x, r.y, r.w, r.h);
    return true;
  } catch {
    return false;
  } finally {
    doc.restoreGraphicsState();
  }
}

function drawPageBorder(doc: jsPDF): void {
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(1.0);
  doc.rect(BORDER, BORDER, PAGE_W - BORDER * 2, PAGE_H - BORDER * 2);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(BORDER + 2, BORDER + 2, PAGE_W - (BORDER + 2) * 2, PAGE_H - (BORDER + 2) * 2);
}

/** Header, title and candidate card. Returns the y where the schedule section starts. */
function drawCardTop(doc: jsPDF, options: AdmitCardPdfOptions, logo: string | null, photo: string | null): number {
  const { student, exam, settings } = options;

  if (logo) addContained(doc, logo, LEFT + 2, 15, 20, 20);

  const nameWidth = WIDTH - 66;
  const centre = LEFT + 24 + nameWidth / 2;
  let y = 20;
  const schoolName = (settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR').toUpperCase();
  y += writeText(doc, schoolName, centre, y, { size: 15, bold: true, color: NAVY, align: 'center', maxWidth: nameWidth, maxLines: 1 });
  y += writeText(doc, settings.schoolAddress || 'Sheohar, Bihar - 843329', centre, y, {
    size: 8.5, color: [71, 85, 105], align: 'center', maxWidth: nameWidth,
  }) + 0.8;
  const affCode = settings.affiliationCode || settings.affiliationNumber || '';
  const board = settings.affiliatedBoard || '';
  const affLine = [
    board ? `Affiliated to ${board}` : '',
    affCode ? `Affiliation No: ${affCode}` : '',
    settings.schoolCode ? `School Code: ${settings.schoolCode}` : '',
  ].filter(Boolean).join('  |  ');
  if (affLine) y += writeText(doc, affLine, centre, y, { size: 7.5, bold: true, color: [51, 65, 85], align: 'center', maxWidth: nameWidth });

  const badgeX = PAGE_W - LEFT - 36;
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(217, 119, 6);
  doc.setLineWidth(0.3);
  doc.rect(badgeX, 16, 36, 7, 'FD');
  writeText(doc, 'OFFICIAL HALL TICKET', badgeX + 18, 20.7, { size: 7, bold: true, color: [146, 64, 14], align: 'center', maxWidth: 34 });
  writeText(doc, `Session ${exam.academicSession || settings.currentAcademicSession || ''}`, badgeX + 18, 27, {
    size: 7, color: MUTED, align: 'center', maxWidth: 36,
  });

  y = Math.max(y, 37);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.4);
  doc.line(LEFT, y, PAGE_W - LEFT, y);
  y += 3;

  const examName = (exam.name || exam.title || 'Examination').toUpperCase();
  const examType = (exam.examType ? exam.examType.replace('_', ' ') : 'ANNUAL').toUpperCase();
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(...INK);
  doc.rect(LEFT, y, WIDTH, 9, 'FD');
  writeText(doc, `ADMIT CARD: ${examName} (${examType})`, PAGE_W / 2, y + 5.9, {
    size: 10.5, bold: true, align: 'center', maxWidth: WIDTH - 6, maxLines: 1,
  });
  y += 13;

  const cardY = y;
  const cardH = 48;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(LEFT, cardY, WIDTH, cardH, 'FD');

  // Passport proportions (35 x 45).
  const photoW = 31;
  const photoH = 40;
  const photoX = LEFT + 3;
  const photoY = cardY + 2.5;
  const drawn = !!photo && photo.startsWith('data:image/') && addPhoto(doc, photo, photoX, photoY, photoW, photoH);
  if (!drawn) {
    doc.setFillColor(226, 232, 240);
    doc.rect(photoX, photoY, photoW, photoH, 'F');
    writeText(doc, student.name.charAt(0).toUpperCase(), photoX + photoW / 2, photoY + photoH / 2, {
      size: 18, bold: true, color: [71, 85, 105], align: 'center', maxWidth: photoW,
    });
    writeText(doc, 'PHOTO', photoX + photoW / 2, photoY + photoH / 2 + 7, { size: 7, color: [71, 85, 105], align: 'center', maxWidth: photoW });
  }
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.3);
  doc.rect(photoX, photoY, photoW, photoH);
  writeText(doc, `Roll No: ${student.rollNumber || '—'}`, photoX + photoW / 2, photoY + photoH + 3.8, {
    size: 8, bold: true, color: [51, 65, 85], align: 'center', maxWidth: photoW + 4, maxLines: 1,
  });

  const fields: [string, string][] = [
    ["Candidate's Full Name", student.name.toUpperCase()],
    ["Father's / Guardian's Name", student.fatherName || student.parentName || 'Guardian'],
    ['Class & Section', `${student.className || 'Class'} - Section ${student.section || 'A'}`],
    ['Date of Birth', student.dob || '—'],
    ['Admission / Scholar No', student.admissionNumber || '—'],
    ['Examination Venue', exam.roomVenue || 'Main Campus Examination Hall'],
    ['Registration Number', student.registrationNumber || student.admissionNumber || '—'],
    ['Admit Card Status', 'VERIFIED & ISSUED'],
  ];
  const colX = [photoX + photoW + 6, photoX + photoW + 6 + 74];
  const colW = [71, PAGE_W - LEFT - 3 - colX[1]];
  fields.forEach(([label, value], i) => {
    const col = i % 2;
    const rowY = cardY + 6 + Math.floor(i / 2) * 11;
    writeText(doc, label, colX[col], rowY, { size: 7.5, color: MUTED, maxWidth: colW[col] });
    writeText(doc, value, colX[col], rowY + 4.2, {
      size: 9.5, bold: true, color: label === 'Admit Card Status' ? [6, 95, 70] : INK, maxWidth: colW[col], maxLines: 2,
    });
  });

  return cardY + cardH + 6;
}

interface ScheduleTable {
  head: string[];
  body: any[][];
  widths: number[];
  padding: number;
}

/** `compact` puts date and timing on one line each, so long timetables still fit on the page. */
function scheduleTable(items: ExamScheduleItem[], exam: Exam, compact = false): ScheduleTable {
  // Exams saved without shifts keep a table with no Shift column.
  const showShift = items.some((item) => item.shift);
  const head = ['#', 'Date & Day', 'Subject Name', ...(showShift ? ['Shift'] : []), 'Timing', 'Max Marks', 'Room / Hall', 'Invigilator Sign'];
  const widths = showShift ? [8, 26, 43, 23, 28, 13, 22, 19] : [8, 28, 56, 30, 13, 26, 21];
  const body: any[][] = items.map((item, idx) => {
    const day = !Number.isNaN(Date.parse(`${item.date}T00:00:00Z`))
      ? new Date(`${item.date}T00:00:00Z`).toLocaleDateString('en-US', { weekday: compact ? 'short' : 'long', timeZone: 'UTC' })
      : '';
    return [
      String(idx + 1),
      [item.date || '—', day].filter(Boolean).join(compact ? ' ' : '\n'),
      item.subjectName || '—',
      ...(showShift ? [item.shift || '—'] : []),
      // Only the saved timing is printed.
      (compact ? formatExamTiming(item) : formatExamTiming(item).replace(' - ', ' -\n')) || '—',
      String(item.maxMarks ?? '—'),
      item.roomNumber || exam.roomVenue || '—',
      '',
    ];
  });
  if (!body.length) {
    body.push([{ content: 'No examination papers have been scheduled for this class yet.', colSpan: head.length }]);
  }
  return { head, body, widths, padding: compact ? 0.9 : 1.4 };
}

/** Draws the schedule; returns where it ended and how many pages it needed. */
function drawSchedule(doc: jsPDF, table: ScheduleTable, startY: number, fontSize: number, rowHeight: number) {
  const firstPage = doc.getNumberOfPages();
  const pad = table.padding;
  const columnStyles: Record<number, any> = {};
  table.widths.forEach((cellWidth, i) => {
    columnStyles[i] = { cellWidth, halign: table.head[i] === 'Subject Name' ? 'left' : 'center' };
    if (i === 0 || table.head[i] === 'Subject Name') columnStyles[i].fontStyle = 'bold';
  });
  autoTable(doc, {
    startY,
    margin: { left: LEFT, right: LEFT, top: 16, bottom: 18 },
    tableWidth: WIDTH,
    head: [table.head],
    body: table.body,
    theme: 'grid',
    rowPageBreak: 'avoid',
    styles: {
      font: 'helvetica', fontSize, cellPadding: pad, textColor: INK, lineColor: INK, lineWidth: 0.2,
      valign: 'middle', overflow: 'linebreak',
    },
    headStyles: { fillColor: [226, 232, 240], textColor: INK, fontStyle: 'bold', halign: 'center', valign: 'middle', minCellHeight: 10 },
    bodyStyles: { minCellHeight: rowHeight },
    columnStyles,
    // Hindi cells: wrap with the real Hindi font, then lay the shaped text over the cell.
    didParseCell: (data) => {
      const raw = data.cell.text.join('\n');
      if (!hasDevanagariProvider() || !hasDevanagari(raw)) return;
      const span = data.cell.colSpan || 1;
      const widthMm = table.widths.slice(data.column.index, data.column.index + span).reduce((a, b) => a + b, 0) - pad * 2;
      const lines = wrapForWidth(raw, widthMm, { fontPt: fontSize, bold: data.cell.styles.fontStyle === 'bold' });
      (data.cell as any).hindi = { lines, widthMm };
      data.cell.text = lines.map(() => ' ');
    },
    didDrawCell: (data) => {
      const hindi = (data.cell as any).hindi as { lines: string[]; widthMm: number } | undefined;
      if (!hindi) return;
      const image = renderLinesImage(hindi.lines, hindi.widthMm, {
        fontPt: fontSize, bold: data.cell.styles.fontStyle === 'bold', color: INK,
        align: data.cell.styles.halign as 'left' | 'center' | 'right',
      });
      if (!image) return;
      doc.addImage(image.dataUrl, 'PNG', data.cell.x + pad, data.cell.y + (data.cell.height - image.heightMm) / 2,
        image.widthMm, image.heightMm, undefined, 'FAST');
    },
  });
  const last = (doc as any).lastAutoTable;
  return {
    finalY: last.finalY as number,
    headHeight: last.head[0].height as number,
    pages: doc.getNumberOfPages() - firstPage + 1,
  };
}

function instructionRules(exam: Exam): string[] {
  const own = String(exam.instructions || 'Any candidate caught using unfair means will be disqualified immediately as per school examination bylaws.')
    .split(/\n+/).map((s) => s.trim()).filter(Boolean);
  return [
    'Candidates must occupy their allotted seats 15 minutes before the scheduled time. No entry permitted after commencement.',
    'Admit Card along with School ID Card must be produced on all examination days.',
    'Mobile phones, smartwatches, digital calculators, study notes, or any electronic devices are strictly prohibited.',
    'Use only blue or royal blue ballpoint pen for writing answers. Borrowing stationery during exam hours is strictly disallowed.',
    ...own,
  ].map((rule, i) => `${i + 1}. ${rule}`);
}

const RULES_TITLE = 'RULES & INSTRUCTIONS FOR CANDIDATES:';

function rulesHeight(doc: jsPDF, rules: string[], size: number): number {
  const pitch = size * PT_TO_MM * LINE_HEIGHT_FACTOR;
  return rules.reduce((h, rule) => h + wrapText(doc, rule, { size, maxWidth: WIDTH - 8 }).lines.length * pitch + 1, 11);
}

/** The instructions box fills everything from `top` to the signature area. */
function drawRulesBox(doc: jsPDF, rules: string[], top: number): void {
  const height = BODY_BOTTOM - top;
  let size = 10.5;
  while (size > 7 && rulesHeight(doc, rules, size) > height) size -= 0.5;
  const spare = Math.max(0, height - rulesHeight(doc, rules, size));
  const gap = 1 + Math.min(spare / rules.length, 7);

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(LEFT, top, WIDTH, height, 'FD');
  writeText(doc, RULES_TITLE, LEFT + 4, top + 6, { size: 9.5, bold: true, maxWidth: WIDTH - 8 });
  let y = top + 12;
  for (const rule of rules) {
    y += writeText(doc, rule, LEFT + 4, y, { size, color: [51, 65, 85], maxWidth: WIDTH - 8 }) + gap;
  }
}

/** Used only when a very long timetable or instruction text cannot share one page: nothing is dropped. */
function flowRules(doc: jsPDF, rules: string[], startY: number): void {
  let y = startY;
  const room = (needed: number) => {
    if (y + needed <= BODY_BOTTOM) return;
    doc.addPage('a4', 'portrait');
    drawPageBorder(doc);
    y = 20;
  };
  room(14);
  writeText(doc, RULES_TITLE, LEFT, y, { size: 9.5, bold: true, maxWidth: WIDTH });
  y += 6;
  const size = 9;
  const pitch = size * PT_TO_MM * LINE_HEIGHT_FACTOR;
  for (const rule of rules) {
    const { lines } = wrapText(doc, rule, { size, maxWidth: WIDTH });
    for (const line of lines) {
      room(pitch);
      y += writeText(doc, line, LEFT, y, { size, color: [51, 65, 85], maxWidth: WIDTH + 1 });
    }
    y += 1;
  }
}

function drawSignatures(doc: jsPDF, settings: SchoolSettings, signature: string | null): void {
  const centres = [LEFT + WIDTH / 6, PAGE_W / 2, PAGE_W - LEFT - WIDTH / 6];
  if (signature) addContained(doc, signature, centres[2] - 22, SIGN_LINE_Y - 13, 44, 12);
  doc.setDrawColor(100, 116, 139);
  doc.setLineWidth(0.4);
  centres.forEach((x) => doc.line(x - 24, SIGN_LINE_Y, x + 24, SIGN_LINE_Y));
  const label = (text: string, x: number, y: number, size = 8.5, color: Rgb = INK, bold = true) =>
    writeText(doc, text, x, y, { size, bold, color, align: 'center', maxWidth: WIDTH / 3 - 4, maxLines: 1 });
  label("Candidate's Signature", centres[0], SIGN_LINE_Y + 4.5);
  label("Class Teacher's Signature", centres[1], SIGN_LINE_Y + 4.5);
  const name = admitCardSignatoryName(settings);
  label(name || ADMIT_CARD_DESIGNATION, centres[2], SIGN_LINE_Y + 4.5);
  if (name) label(ADMIT_CARD_DESIGNATION, centres[2], SIGN_LINE_Y + 8, 7, MUTED, false);
}

/** The signature image for admit cards, sized for print; null when none is configured or readable. */
export async function loadAdmitCardSignature(settings: SchoolSettings): Promise<string | null> {
  const raw = await getDocumentImageBase64Async(admitCardSignatureSource(settings));
  return raw ? shrinkImageForPdf((await ensureRasterJpegOrPng(raw)) || raw, 480) : null;
}

/**
 * Adds one student's admit card (A4 portrait) to the document. It is one page; only a timetable or instruction
 * text too long for one page continues on the next.
 */
async function buildSingleAdmitCardPage(doc: jsPDF, options: AdmitCardPdfOptions, isFirstPage: boolean): Promise<void> {
  const { student, exam, settings } = options;

  const [logo, photo, signature] = await Promise.all(
    [
      options.logoBase64 || (await getDocumentImageBase64Async(settings.schoolLogo, true)),
      options.photoBase64 || (await resolveStudentPhotoBase64(student)),
      options.sigBase64 || (await loadAdmitCardSignature(settings)),
    ].map((image) => ensureRasterJpegOrPng(image))
  );

  const items = sortExamSchedule(options.schedule || getApplicableSchedule(student, exam));
  const rules = instructionRules(exam);

  const texts = [
    settings.schoolName, settings.schoolAddress, settings.affiliatedBoard, settings.examControllerName,
    student.name, student.fatherName, student.parentName, student.className,
    exam.name, exam.title, exam.examType, exam.roomVenue, ...rules,
    ...items.flatMap((i) => [i.subjectName, i.shift, i.roomNumber]),
  ];
  if (texts.some(hasDevanagari)) {
    // Browser only: installs the loader for the bundled Hindi font.
    if (!hasDevanagariProvider() && typeof document !== 'undefined') await import('./pdfDevanagariBrowser');
    await prepareDevanagari(texts);
  }

  if (!isFirstPage) doc.addPage('a4', 'portrait');
  drawPageBorder(doc);
  const sectionY = drawCardTop(doc, options, logo, photo);

  writeText(doc, 'EXAMINATION SCHEDULE & SEATING ALLOTMENT', LEFT, sectionY, { size: 9, bold: true, maxWidth: 100 });
  writeText(doc, '* Be seated 15 minutes before the paper starts', PAGE_W - LEFT, sectionY, {
    size: 7, color: MUTED, align: 'right', maxWidth: 80,
  });
  const tableY = sectionY + 2.5;

  const limitFor = (rulesSize: number) => BODY_BOTTOM - rulesHeight(doc, rules, rulesSize) - 5;
  const tableLimit = limitFor(8);
  // Try sizes on a scratch document: the roomiest that still leaves space for the instructions wins.
  const measure = (table: ScheduleTable, fontSize: number, rowHeight: number) =>
    drawSchedule(new jsPDF({ unit: 'mm', format: 'a4' }), table, tableY, fontSize, rowHeight);
  const fits = (m: { pages: number; finalY: number }, limit: number) => m.pages === 1 && m.finalY <= limit;
  const regular = scheduleTable(items, exam);
  const compact = scheduleTable(items, exam, true);
  const layout = [
    ...[9, 8.5, 8, 7.5].map((size) => ({ table: regular, size })),
    ...[8, 7.5, 7, 6.5].map((size) => ({ table: compact, size })),
  ].find(({ table, size }) => fits(measure(table, size, 0), tableLimit));

  if (layout) {
    const { table, size } = layout;
    const natural = measure(table, size, 0);
    // Keep the instructions comfortably readable when the table leaves room for that.
    const limit = natural.finalY <= limitFor(9.5) ? limitFor(9.5) : tableLimit;
    // Spread the rows over the space available, within a readable height.
    let rowHeight = Math.min(20, (limit - tableY - natural.headHeight) / table.body.length);
    while (rowHeight > 0 && !fits(measure(table, size, rowHeight), limit)) rowHeight -= 0.5;
    drawRulesBox(doc, rules, drawSchedule(doc, table, tableY, size, Math.max(0, rowHeight)).finalY + 5);
  } else {
    const startPage = doc.getNumberOfPages();
    const endY = drawSchedule(doc, compact, tableY, 7.5, 0).finalY + 7;
    for (let page = startPage + 1; page <= doc.getNumberOfPages(); page++) {
      doc.setPage(page);
      drawPageBorder(doc);
    }
    doc.setPage(doc.getNumberOfPages());
    flowRules(doc, rules, endY);
  }

  drawSignatures(doc, settings, signature);
}

/** Builds one student's admit card document without saving or printing it. */
export async function createAdmitCardPdf(options: AdmitCardPdfOptions): Promise<jsPDF> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true });
  await buildSingleAdmitCardPage(doc, options, true);
  return doc;
}

/**
 * Generates and downloads a single student high-resolution Admit Card PDF.
 * One A4 page with dynamic photo, logo and signatures.
 */
export async function exportAdmitCardToPdf(options: AdmitCardPdfOptions, action: 'download' | 'print' = 'download'): Promise<boolean> {
  try {
    const doc = await createAdmitCardPdf(options);

    const cleanStudentName = options.student.name.replace(/[^a-zA-Z0-9]/g, '_');
    const examClean = (options.exam?.name || options.exam?.title || 'Exam').replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `AdmitCard_${options.student.admissionNumber}_${cleanStudentName}_${examClean}.pdf`;

    if (typeof window !== 'undefined') {
      if (action === 'print') await printPdfBlob(doc.output('blob'));
      else doc.save(filename);
    } else {
      doc.output('arraybuffer');
    }
    return true;
  } catch (err) {
    console.error('[AdmitCardPdfExporter] Single export error:', err);
    return false;
  }
}

/**
 * Generates and downloads a bulk PDF; each student starts on a new A4 page.
 */
export async function exportBulkAdmitCardsToPdf(options: BulkAdmitCardPdfOptions, action: 'download' | 'print' = 'download'): Promise<boolean> {
  try {
    const { students, exam, settings, getStudentSchedule, photosMap: initialPhotosMap } = options;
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

    const { logoBase64: preLogo, photosMap: prePhotos } = await preloadDocumentAssets(uniqueStudents, settings);
    const logoBase64 = options.logoBase64 || preLogo;
    const sigBase64 = options.sigBase64 || (await loadAdmitCardSignature(settings));

    // Merge existing photosMap with newly preloaded photos
    const mergedPhotosMap = new Map<string, string>(initialPhotosMap || []);
    for (const [k, v] of prePhotos.entries()) {
      if (!mergedPhotosMap.has(k)) {
        mergedPhotosMap.set(k, v);
      }
    }

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    for (let i = 0; i < uniqueStudents.length; i++) {
      const st = uniqueStudents[i];
      const sched = getStudentSchedule ? getStudentSchedule(st) : getApplicableSchedule(st, exam);
      let studentPhoto = mergedPhotosMap.get(st.id) || mergedPhotosMap.get(st.admissionNumber) || null;

      if (!studentPhoto) {
        studentPhoto = await resolveStudentPhotoBase64(st, `admit-card-student-photo-${st.id}`);
        if (studentPhoto) {
          mergedPhotosMap.set(st.id, studentPhoto);
          if (st.admissionNumber) mergedPhotosMap.set(st.admissionNumber, studentPhoto);
        }
      }

      await buildSingleAdmitCardPage(
        doc,
        {
          student: st,
          exam,
          settings,
          schedule: sched,
          photoBase64: studentPhoto,
          logoBase64,
          sigBase64,
        },
        i === 0
      );
    }

    const schoolClean = (settings.schoolName || 'PDS_School').replace(/[^a-zA-Z0-9]/g, '_');
    const examClean = (exam?.name || exam?.title || 'Exam').replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `${schoolClean}_AdmitCards_${examClean}_${uniqueStudents.length}Students.pdf`;

    if (typeof window !== 'undefined') {
      if (action === 'print') await printPdfBlob(doc.output('blob'));
      else doc.save(filename);
    } else {
      doc.output('arraybuffer');
    }
    return true;
  } catch (err) {
    console.error('[AdmitCardPdfExporter] Bulk export error:', err);
    return false;
  }
}
