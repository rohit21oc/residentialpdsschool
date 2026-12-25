/**
 * Regression tests for examination shifts and the Admit Card PDF.
 * All records are built here in memory; the repository's data/ folder and any database are never touched.
 *
 *   npm run verify:exam-shift
 */
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { createRequire } from 'node:module';
import path from 'node:path';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { ExamModel } from '../server/models/Exam.ts';
import {
  coverRect, createAdmitCardPdf, exportAdmitCardToPdf, exportBulkAdmitCardsToPdf,
} from '../src/utils/admitCardPdfExporter.ts';
import { validateExamSchedule } from '../src/utils/examSchedule.ts';
import { assignShift, formatExamTiming, retimeShift, shiftsFromSchedule } from '../src/utils/examShift.ts';
import { setDevanagariProvider } from '../src/utils/pdfDevanagari.ts';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const fonts = path.join(path.dirname(createRequire(import.meta.url).resolve('@fontsource/noto-sans-devanagari/package.json')), 'files');
for (const weight of ['400', '700']) {
  GlobalFonts.registerFromPath(path.join(fonts, `noto-sans-devanagari-devanagari-${weight}-normal.woff2`), 'PdsNotoDevanagari');
  GlobalFonts.registerFromPath(path.join(fonts, `noto-sans-devanagari-latin-${weight}-normal.woff2`), 'PdsNotoLatin');
}
setDevanagariProvider({ createCanvas: (w, h) => createCanvas(w, h) as any, ensureFonts: async () => {} });

const picture = (w: number, h: number) => {
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#69a';
  ctx.fillRect(0, 0, w, h);
  return canvas.toDataURL('image/png');
};
const paper = (i: number, extra: Record<string, unknown> = {}): any => ({
  id: `p${i}`, classId: 'c5', className: 'Class 5', section: 'ALL', subjectId: `s${i}`, subjectName: `Subject-${i}`,
  date: `2027-03-${String(i).padStart(2, '0')}`, startTime: '09:15 AM', endTime: '11:45 AM', maxMarks: 100, passMarks: 33,
  roomNumber: 'R1', ...extra,
});
const exam = (schedule: any[], extra: Record<string, unknown> = {}): any => ({
  id: 'ex-test', name: 'Annual Examination', examType: 'ANNUAL', academicSession: '2026-2027', classIds: ['c5'], schedule, ...extra,
});
const student: any = { id: 'st-1', name: 'Test Student', fatherName: 'Test Father', classId: 'c5', className: 'Class 5', section: 'A', admissionNumber: 'ADM-1', rollNumber: '1' };
const settings: any = { schoolName: 'Test Public School', schoolAddress: 'Test Town', principalName: 'Test Principal' };
const assets = { logoBase64: picture(200, 200), photoBase64: picture(640, 360), sigBase64: picture(300, 90) };

async function read(doc: { output(type: 'arraybuffer'): ArrayBuffer }) {
  const pdf = await getDocument({ data: new Uint8Array(doc.output('arraybuffer')), verbosity: 0 }).promise;
  const pages: Array<{ text: string; items: any[]; images: number; width: number; height: number }> = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const items = (await page.getTextContent()).items as any[];
    const ops = await page.getOperatorList();
    const [, , width, height] = page.view;
    pages.push({
      items, width, height,
      text: items.map((i) => i.str).join(' ').replace(/\s+/g, ' '),
      images: ops.fnArray.filter((f: number) => f === OPS.paintImageXObject).length,
    });
  }
  return pages;
}
const card = async (schedule: any[], extra: Record<string, unknown> = {}, who = student) =>
  read(await createAdmitCardPdf({ student: who, exam: exam(schedule, extra), settings, ...assets }));
const yOf = (page: { items: any[] }, str: string) => page.items.find((i) => i.str.includes(str))?.transform[5] as number;
const mm = (points: number) => (points * 25.4) / 72;

// ── Shift rules ──
const shifts = [{ name: 'Morning', startTime: '09:00 AM', endTime: '12:00 PM' }, { name: 'Afternoon', startTime: '01:30 PM', endTime: '04:30 PM' }];
const assigned = assignShift(paper(1), 'Afternoon', shifts);
check('choosing a shift gives the paper that shift and timing', assigned.shift === 'Afternoon' && assigned.startTime === '01:30 PM' && assigned.endTime === '04:30 PM');
check('"No shift" keeps the timing', assignShift(assigned, '', shifts).shift === '' && assignShift(assigned, '', shifts).startTime === '01:30 PM');
const retimed = retimeShift([assigned, paper(2)], 'Afternoon', 'startTime', '02:00 PM');
check('retiming a shift changes only its papers', retimed[0].startTime === '02:00 PM' && retimed[1].startTime === '09:15 AM');
const restored = shiftsFromSchedule([assigned, paper(3, { shift: 'Evening Practical', startTime: '05:00 PM', endTime: '06:00 PM' })]);
check('custom shifts and timings come back from saved papers', restored.map((s) => s.name).join() === 'Morning,Afternoon,Evening Practical' && restored[2].startTime === '05:00 PM' && restored[1].endTime === '04:30 PM');
check('no timing is invented for an unused preset', restored[0].startTime === '' && restored[0].endTime === '');
check('missing times format as empty', formatExamTiming({}) === '');

// ── Compatibility and saving ──
const window = { startDate: '2027-03-01', endDate: '2027-03-31' };
check('a paper saved without a shift is still valid', validateExamSchedule([paper(1)], window).length === 0);
check('a shift paper with blank timing is rejected', validateExamSchedule([assignShift(paper(1), 'Morning', shiftsFromSchedule([]))], window).length === 1);
check('an over-long shift name is rejected', validateExamSchedule([paper(1, { shift: 'x'.repeat(41) })], window).length === 1);
const stored: any = new ExamModel(exam([assigned, paper(2)])).toObject();
check('the database schema keeps shift and timing', stored.schedule[0].shift === 'Afternoon' && stored.schedule[0].startTime === '01:30 PM');
check('the database schema adds no shift to older papers', !('shift' in stored.schedule[1]));

// ── Admit card PDF ──
const [page, ...more] = await card([assigned, paper(2, { shift: 'Morning', startTime: '08:05 AM', endTime: '10:35 AM' })]);
check('admit card is one A4 page', more.length === 0 && Math.round(mm(page.width)) === 210 && Math.round(mm(page.height)) === 297);
check('prints saved shift and timing', ['Shift', 'Afternoon', '01:30 PM', '04:30 PM', 'Morning', '08:05 AM', '10:35 AM'].every((t) => page.text.includes(t)), page.text);
check('signatures sit at the bottom of the page', mm(yOf(page, "Candidate's Signature")) < 25 && mm(yOf(page, "Class Teacher's Signature")) === mm(yOf(page, "Candidate's Signature")));
check('instructions start right after the schedule', mm(yOf(page, 'RULES & INSTRUCTIONS')) > 60);
check('all text is inside the page', page.items.every((i) => i.transform[4] >= 0 && i.transform[4] + i.width <= page.width + 1 && i.transform[5] >= 0 && i.transform[5] <= page.height));

const [legacy] = await card([paper(1)]);
check('older exam: saved timing, no Shift column', legacy.text.includes('09:15 AM') && !/\bShift\b/.test(legacy.text), legacy.text);
const [untimed] = await card([paper(1, { startTime: '', endTime: '' })]);
check('a missing timing is not replaced by a made-up one', !/\d{1,2}:\d{2}/.test(untimed.text), untimed.text);
const [empty] = await card([]);
check('no papers: says so, with no sample row', empty.text.includes('No examination papers') && !/\d{1,2}:\d{2}/.test(empty.text), empty.text);

const many = await card(Array.from({ length: 18 }, (_, i) => paper(i + 1, { shift: 'Morning' })));
check('18 papers fit on one page', many.length === 1 && many[0].text.includes('Subject-18'), `pages=${many.length}`);
const huge = await card(Array.from({ length: 31 }, (_, i) => paper(i + 1)).concat(Array.from({ length: 14 }, (_, i) => paper(i + 1, { subjectName: `Extra-${i + 1}` }))));
const hugeText = huge.map((p) => p.text).join(' ');
check('an oversized timetable continues instead of losing papers', huge.length === 2 && hugeText.includes('Subject-31') && hugeText.includes('Extra-14') && huge[1].text.includes("Candidate's Signature"), `pages=${huge.length}`);
const [longText] = await card([paper(1)], { instructions: `${'Bring your own geometry box and stationery. '.repeat(8)}FINAL-WORD` });
check('long instructions are wrapped, not cut', longText.text.includes('FINAL-WORD'));

const [english] = await card([paper(1)]);
const [hindi] = await card([paper(1, { subjectName: 'हिन्दी व्याकरण', shift: 'प्रातः पाली' })], {}, { ...student, name: 'आरव कुमार' });
check('Hindi is drawn as shaped text, not broken glyphs', hindi.images >= english.images + 3 && !/[À-ÿ]{3}/.test(hindi.text), `${english.images} → ${hindi.images}`);
check('English stays selectable beside Hindi', hindi.text.includes('Test Father'));

const box = coverRect(640, 360, 10, 10, 31, 40);
check('photo keeps its proportions and fills the frame', Math.abs(box.w / box.h - 640 / 360) < 1e-9 && box.x <= 10 && box.y <= 10 && box.x + box.w >= 41 - 1e-9 && box.y + box.h >= 50 - 1e-9);

check('single export succeeds', await exportAdmitCardToPdf({ student, exam: exam([assigned]), settings, ...assets }));
check('bulk export succeeds', await exportBulkAdmitCardsToPdf({ students: [student, { ...student, id: 'st-2', admissionNumber: 'ADM-2' }], exam: exam([assigned]), settings, logoBase64: assets.logoBase64, sigBase64: assets.sigBase64 }));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
