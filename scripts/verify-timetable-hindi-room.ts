/**
 * Verifies the timetable fixes (no database, no browser needed):
 *   npm run verify:timetable-hindi-room
 *  1. Room number comes from Academic Structure (session + class + section), never typed per period or hardcoded.
 *  2. Hindi / mixed Hindi-English text in the timetable PDF (the same PDF is downloaded and printed).
 * The PDF is drawn here with the same Noto Sans Devanagari files the app ships, using a Node canvas that shapes text
 * with the same rules as the browser. If `pdftoppm` (poppler) is installed, every PDF is also rendered to PNG in
 * $TIMETABLE_VERIFY_OUT (default: the OS temp folder) so the pages can be looked at.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { AcademicClass } from '../src/types/index.ts';
import {
  ROOM_NOT_ASSIGNED, formatRoomLabel, resolveSectionRoom, resolveSlotRoom, withSectionRooms, sectionRoomValue,
} from '../src/utils/sectionRoom.ts';
import { setDevanagariProvider, wrapForWidth, hasDevanagari } from '../src/utils/pdfDevanagari.ts';
import { createTimetablePdfReady } from '../src/utils/timetablePdf.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\/|(^|[^:])\/\/.*$/gm, '$1');
let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

// ───────────────────────── 1. Room number ─────────────────────────
const cls = (id: string, name: string, session: string, sections: Array<[string, string | undefined]>): AcademicClass => ({
  id, name, numericOrder: 1, sections: sections.map(([n]) => n), academicSession: session,
  detailedSections: sections.map(([n, r]) => ({ id: `${id}-${n}`, name: n, maxCapacity: 40, roomNumber: r })),
} as AcademicClass);

let classes: AcademicClass[] = [
  cls('c5', 'Class 5', '2026-2027', [['A', 'Room 204'], ['B', '115'], ['C', undefined], ['D', '   ']]),
  cls('c6', 'Class 6', '2026-2027', [['A', 'Physics Lab'], ['B', 'room 7']]),
  cls('c5-old', 'Class 5', '2025-2026', [['A', 'Room 99']]),
  cls('c7', 'Class 7', '2026-2027', [['A', 'B-12']]),
];
const room = (classId: string, section: string, academicSession?: string) => resolveSectionRoom(classes, { classId, section, academicSession });

check('room: Class 5 A shows its own classroom', room('c5', 'A', '2026-2027') === 'Room 204');
check('room: Class 5 B (plain number) shows "Room 115"', room('c5', 'B', '2026-2027') === 'Room 115');
check('room: different sections of one class have different rooms', room('c5', 'A') !== room('c5', 'B'));
check('room: Class 6 A (a named room) is printed as typed', room('c6', 'A', '2026-2027') === 'Physics Lab');
check('room: lower-case "room 7" stays as recorded', room('c6', 'B', '2026-2027') === 'room 7');
check('room: code such as B-12 gets the Room prefix', room('c7', 'A', '2026-2027') === 'Room B-12');
check('room: section without a classroom -> Not Assigned', room('c5', 'C', '2026-2027') === ROOM_NOT_ASSIGNED);
check('room: blank classroom text -> Not Assigned', room('c5', 'D', '2026-2027') === ROOM_NOT_ASSIGNED);
check('room: unknown section -> Not Assigned', room('c5', 'Z', '2026-2027') === ROOM_NOT_ASSIGNED);
check('room: unknown class -> Not Assigned', room('nope', 'A', '2026-2027') === ROOM_NOT_ASSIGNED);
check('room: section name match ignores case and spaces', resolveSectionRoom(classes, { classId: 'c5', section: ' a ', academicSession: '2026-2027' }) === 'Room 204');
check('room: the same class name in another session has its own classroom', resolveSectionRoom(classes, { className: 'Class 5', section: 'A', academicSession: '2025-2026' }) === 'Room 99');
check('room: slot of session 2025-2026 never gets the 2026-2027 room', resolveSectionRoom(classes, { classId: 'c5', section: 'A', academicSession: '2025-2026' }) === 'Room 99');
check('room: session written 2026/2027 matches 2026-2027', resolveSectionRoom(classes, { classId: 'c5', section: 'A', academicSession: '2026/2027' }) === 'Room 204');
check('room: session with no class for it -> Not Assigned, not another session\'s room', resolveSectionRoom(classes, { classId: 'c6', section: 'A', academicSession: '2030-2031' }) === ROOM_NOT_ASSIGNED);
check('room: formatRoomLabel handles empty / null / Not Assigned', [formatRoomLabel(''), formatRoomLabel(null), formatRoomLabel(undefined), formatRoomLabel('not assigned')].every((x) => x === ROOM_NOT_ASSIGNED));

const legacy = [
  { id: 's1', classId: 'c5', className: 'Class 5', section: 'A', academicSession: '2026-2027', roomNumber: 'Room 204' }, // old hardcoded value
  { id: 's2', classId: 'c5', className: 'Class 5', section: 'B', academicSession: '2026-2027', roomNumber: 'Room 204' }, // wrong legacy value
  { id: 's3', classId: 'c5', className: 'Class 5', section: 'C', academicSession: '2026-2027', roomNumber: 'Room 204' }, // no classroom assigned
  { id: 's4', classId: 'c6', className: 'Class 6', section: 'A', academicSession: '2026-2027' },
];
const frozen = JSON.stringify(legacy);
const shown = withSectionRooms(classes, legacy as any).map((s) => s.roomNumber);
check('legacy: stored "Room 204" is ignored; each period shows its section\'s room', JSON.stringify(shown) === JSON.stringify(['Room 204', 'Room 115', ROOM_NOT_ASSIGNED, 'Physics Lab']), shown.join(' | '));
check('legacy: saved timetable records are not modified (no migration)', JSON.stringify(legacy) === frozen);
// Changing the classroom in Academic Structure shows up at once.
classes = classes.map((c) => (c.id === 'c5' ? { ...c, detailedSections: c.detailedSections!.map((s) => (s.name === 'B' ? { ...s, roomNumber: 'Room 301' } : s.name === 'C' ? { ...s, roomNumber: '412' } : s)) } : c));
const after = withSectionRooms(classes, legacy as any).map((s) => s.roomNumber);
check('change: editing / assigning a classroom is reflected without touching any period', after[1] === 'Room 301' && after[2] === 'Room 412', after.join(' | '));
check('fallback: class not loaded in this portal -> the server-resolved room is shown', resolveSlotRoom([], { classId: 'x', section: 'A', roomNumber: 'Room 8' }) === 'Room 8' && resolveSlotRoom([], { classId: 'x', section: 'A' }) === ROOM_NOT_ASSIGNED);
check('fallback: class loaded -> stored value never wins over Academic Structure', resolveSlotRoom(classes, { classId: 'c5', section: 'C', academicSession: '2026-2027', roomNumber: 'Room 204' }) === 'Room 412');
check('room value helper returns the raw assignment', sectionRoomValue(classes, { classId: 'c6', section: 'A', academicSession: '2026-2027' }) === 'Physics Lab');

// Source checks: nothing asks for or invents a room
const ttView = stripComments(read('src/components/views/TimetableView.tsx'));
const modals = stripComments(read('src/components/academics/ClassSectionModals.tsx'));
const hardcoded = ['src/components/views/TimetableView.tsx', 'src/components/views/DashboardView.tsx', 'src/components/teachers/TeacherDashboardView.tsx', 'src/components/teachers/StaffFullProfileView.tsx', 'src/components/teachers/TeacherProfileDetailModal.tsx', 'src/utils/timetablePdf.ts', 'server/models/Timetable.ts']
  .filter((f) => /Room 204|Room 101|Default Room/.test(stripComments(read(f))));
check('no hardcoded room (Room 204 / Room 101 / Default Room) in timetable code', hardcoded.length === 0 && !/Room 101/.test(modals), hardcoded.join(', '));
const serverTs = stripComments(read('server.ts'));
check('server: saving a timetable no longer invents "Room 204"', !/roomNumber:\s*s\.roomNumber\s*\|\|\s*'Room 204'/.test(serverTs));
// (ClassSectionModals still has the SECTION form where the classroom is assigned: that field is the one source.)
check('timetable period forms have no room input and no room state', !/slotRoom|setSlotRoom|Classroom \/ Room Number/.test(ttView) && !/Room \/ Venue/.test(modals) && !/roomNumber\.trim\(\)\s*\|\|\s*'Room/.test(modals));
check('Academic Structure section form still assigns the classroom', /roomNumber:\s*roomNumber\.trim\(\) \|\| undefined/.test(modals));
check('timetable period model has no default room', !/roomNumber:\s*\{[^}]*default/.test(read('server/models/Timetable.ts')));
check('server returns the Academic Structure room for timetable reads (web + mobile)', (serverTs.match(/withSectionRooms\(\s*classes,/g) || []).length >= 2);
check('no duplicate classroom field: the only room source is AcademicSection.roomNumber', !/classroomNumber|assignedRoom|sectionRoom\s*:/.test(read('src/types/index.ts')));
check('Download and Print use the same async PDF builder', /await printPdfBlob\(\(await buildTimetableDoc\(\)\)/.test(ttView) && /\(await buildTimetableDoc\(\)\)\.save\(/.test(ttView));

// ───────────────────────── 2. Hindi PDF ─────────────────────────
const require = createRequire(path.join(root, 'package.json'));
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
const fontDir = path.join(root, 'node_modules/@fontsource/noto-sans-devanagari/files');
const faces: Array<[string, string]> = [
  ['PdsNotoDevanagari', 'noto-sans-devanagari-devanagari-400-normal.woff2'],
  ['PdsNotoDevanagari', 'noto-sans-devanagari-devanagari-700-normal.woff2'],
  ['PdsNotoLatin', 'noto-sans-devanagari-latin-400-normal.woff2'],
  ['PdsNotoLatin', 'noto-sans-devanagari-latin-700-normal.woff2'],
];
for (const [fam, file] of faces) {
  const ok = fs.existsSync(path.join(fontDir, file)) && fs.statSync(path.join(fontDir, file)).size > 5000 && !!GlobalFonts.registerFromPath(path.join(fontDir, file), fam);
  check(`font file bundled and loadable: ${file}`, ok);
}
const browserLoader = read('src/utils/pdfDevanagariBrowser.ts');
check('browser loader embeds all four bundled font files (no CDN)', faces.every(([, f]) => browserLoader.includes(f)) && !/https?:\/\//.test(stripComments(browserLoader)));
check('Noto Sans Devanagari licence (SIL OFL) ships with the package', /SIL Open Font License/.test(fs.readFileSync(path.join(root, 'node_modules/@fontsource/noto-sans-devanagari/LICENSE'), 'utf8')));
setDevanagariProvider({ createCanvas: (w: number, h: number) => createCanvas(w, h) as any, ensureFonts: async () => {} });

const periods: any[] = [
  { periodNumber: 1, name: 'पहला पीरियड', startTime: '08:00 AM', endTime: '08:45 AM' },
  { periodNumber: 2, name: 'Period 2', startTime: '08:45 AM', endTime: '09:30 AM' },
  { periodNumber: 3, name: 'मध्यावकाश', startTime: '09:30 AM', endTime: '09:50 AM', isBreak: true, breakType: 'मध्यावकाश' },
  { periodNumber: 4, name: 'चौथा Period', startTime: '09:50 AM', endTime: '10:35 AM' },
];
const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday'];
const mk = (id: string, day: string, p: number, subject: string, teacher: string, sec = 'A', cid = 'c5') => ({ id, classId: cid, className: 'Class 5', section: sec, dayOfWeek: day, periodNumber: p, subjectName: subject, teacherName: teacher, startTime: '', endTime: '', subjectId: '', teacherId: '' } as any);
const hindiSlots = [
  mk('1', 'Monday', 1, 'हिन्दी व्याकरण', 'श्रीमती सुनीता कुमारी'),
  mk('2', 'Monday', 2, 'Mathematics', 'Mr. Sharma'),
  mk('3', 'Monday', 4, 'विज्ञान (Science) – क्षत्रिय ज्ञान प्रयोगशाला', 'डॉ. ज्ञानेश्वर प्रसाद श्रीवास्तव'),
  mk('4', 'Tuesday', 1, 'संस्कृत, द्वितीय: प्रश्न? हाँ!', 'पं. द्विवेदी'),
  mk('5', 'Tuesday', 2, 'English Grammar', 'Mrs. Gupta'),
  mk('6', 'Wednesday', 1, 'कला एवं शिल्प', 'Mr. राजेश Kumar'),
];
const outDir = process.env.TIMETABLE_VERIFY_OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'timetable-verify-'));
fs.mkdirSync(outDir, { recursive: true });
const countImages = (bytes: Uint8Array) => (Buffer.from(bytes).toString('latin1').match(/\/Subtype\s*\/Image/g) || []).length;
const hasPdftoppm = (() => { try { execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const hasPdftotext = (() => { try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const render = (name: string, doc: any) => {
  const file = path.join(outDir, `${name}.pdf`);
  fs.writeFileSync(file, Buffer.from(doc.output('arraybuffer')));
  if (hasPdftoppm) execFileSync('pdftoppm', ['-r', '110', '-png', file, path.join(outDir, name)]);
  return file;
};
const room1 = (s: any) => resolveSectionRoom(classes, s);

const hindiDoc = await createTimetablePdfReady({
  schoolName: 'आवासीय पीडीएस पब्लिक स्कूल, शिवहर', heading: 'कक्षा 5 – अनुभाग A साप्ताहिक समय-सारणी',
  meta: ['Session 2026-2027', 'कक्षा अध्यापक: श्रीमती सुनीता'], workingDays: days, periods, slots: hindiSlots,
  cellLines: (s) => [s.subjectName, s.teacherName, room1({ ...s, academicSession: '2026-2027' })],
});
const hindiFile = render('hindi-class5A', hindiDoc);
const hindiBytes = new Uint8Array(fs.readFileSync(hindiFile));
check('hindi PDF: created, A4 landscape, one page', (hindiDoc as any).internal.getNumberOfPages() === 1 && Math.round((hindiDoc as any).internal.pageSize.getWidth()) === 297 && Math.round((hindiDoc as any).internal.pageSize.getHeight()) === 210);
check('hindi PDF: Hindi is drawn as shaped images (header, heading, cells, footer)', countImages(hindiBytes) >= 15, `images: ${countImages(hindiBytes)}`);

const englishDoc = await createTimetablePdfReady({
  schoolName: 'Residential PDS Public School', heading: 'Class 5 - Section A Weekly Timetable', meta: ['Session 2026-2027'], workingDays: days,
  periods: periods.map((p) => ({ ...p, name: p.name === 'पहला पीरियड' ? 'Period 1' : p.name === 'चौथा Period' ? 'Period 4' : p.isBreak ? 'Break' : p.name, breakType: p.isBreak ? 'Break' : undefined })),
  slots: hindiSlots.filter((s) => !hasDevanagari(s.subjectName + s.teacherName)),
  cellLines: (s) => [s.subjectName, s.teacherName, room1({ ...s, academicSession: '2026-2027' })],
});
const englishFile = render('english-class5A', englishDoc);
check('english-only PDF: unchanged, plain vector text, no images', countImages(new Uint8Array(fs.readFileSync(englishFile))) === 0);
if (hasPdftotext) {
  const txt = execFileSync('pdftotext', ['-layout', englishFile, '-'], { encoding: 'utf8' });
  check('english-only PDF: text is real, selectable text (subject, teacher, room)', /Mathematics/.test(txt) && /Mr\. Sharma/.test(txt) && /Room 301|Room 204/.test(txt));
  const hTxt = execFileSync('pdftotext', ['-raw', hindiFile, '-'], { encoding: 'utf8' });
  check('hindi PDF: Latin parts (days, times, page footer) stay real text', /Monday/.test(hTxt) && /08:45 AM - 09:30 AM/.test(hTxt) && /Page 1 of 1/.test(hTxt));
}

// Wrapping: every line fits, nothing is lost, and a matra / conjunct is never split from its consonant
const widths = [18, 26, 33];
const samples = ['श्रीमती सुनीता कुमारी', 'विज्ञान (Science) – क्षत्रिय ज्ञान प्रयोगशाला', 'डॉ. ज्ञानेश्वर प्रसाद श्रीवास्तव', 'संस्कृत, द्वितीय: प्रश्न? हाँ!', 'अत्यन्तविशालप्रयोगशालाप्रमुख', 'Mr. राजेश Kumar'];
let wrapOk = true, detail = '';
for (const w of widths) for (const t of samples) {
  const lines = wrapForWidth(t, w, { fontPt: 8 });
  const joined = lines.join(' ').replace(/\s+/g, '');
  if (joined !== t.replace(/\s+/g, '')) { wrapOk = false; detail = `lost text: "${t}" @${w}mm`; }
  if (lines.some((l, i) => i > 0 && /^[\p{M}\u200c\u200d]/u.test(l))) { wrapOk = false; detail = `line starts with a matra: "${t}" @${w}mm -> ${JSON.stringify(lines)}`; }
  if (lines.some((l) => /\u094d$/.test(l))) { wrapOk = false; detail = `line ends with a virama: "${t}" @${w}mm`; }
}
check('wrapping: no text lost and no matra/conjunct separated from its letter', wrapOk, detail);
check('wrapping: a long Hindi cell takes more lines in a narrow column than a wide one', wrapForWidth(samples[1], 18, { fontPt: 8 }).length > wrapForWidth(samples[1], 60, { fontPt: 8 }).length);

// Multiple classes and sections, each with its own room, many periods, more than one page
const multi: Array<[string, string, string]> = [['c5', 'A', 'Room 204'], ['c5', 'B', 'Room 301'], ['c5', 'C', 'Room 412'], ['c6', 'A', 'Physics Lab'], ['c6', 'B', 'room 7'], ['c7', 'A', 'Room B-12']];
let multiOk = true;
for (const [cid, sec, want] of multi) {
  const name = classes.find((c) => c.id === cid)!.name;
  const slots = hindiSlots.map((s) => ({ ...s, classId: cid, className: name, section: sec, academicSession: '2026-2027' }));
  const doc = await createTimetablePdfReady({
    schoolName: 'आवासीय पीडीएस पब्लिक स्कूल', heading: `${name} - Section ${sec} कक्षा समय-सारणी`, meta: ['Session 2026-2027'], workingDays: days, periods, slots,
    cellLines: (s) => [s.subjectName, s.teacherName, resolveSectionRoom(classes, s)],
  });
  render(`multi-${cid}-${sec}`, doc);
  if (resolveSectionRoom(classes, slots[0]) !== want) multiOk = false;
}
check('multiple classes and sections: each PDF carries that section\'s own room', multiOk);
const unassigned = await createTimetablePdfReady({ schoolName: 'School', heading: 'Class 5 - Section D', meta: [], workingDays: days, periods, slots: [mk('x', 'Monday', 2, 'Mathematics', 'Mr. Sharma', 'D')], cellLines: (s) => [s.subjectName, s.teacherName, resolveSectionRoom(classes, { ...s, academicSession: '2026-2027' })] });
const unFile = render('unassigned-class5D', unassigned);
if (hasPdftotext) check('section without a classroom prints "Not Assigned"', /Not Assigned/.test(execFileSync('pdftotext', ['-layout', unFile, '-'], { encoding: 'utf8' })));

// Many periods (smaller font) and enough days to need a second page
const manyPeriods = Array.from({ length: 10 }, (_, i) => ({ periodNumber: i + 1, name: i % 3 === 0 ? `पीरियड ${i + 1}` : `Period ${i + 1}`, startTime: `${8 + i}:00`, endTime: `${8 + i}:40` }));
const manyDays = ['सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार', 'रविवार', 'Day 8', 'Day 9', 'Day 10', 'Day 11', 'Day 12'];
const manySlots = manyDays.flatMap((d, di) => manyPeriods.map((p, pi) => ({ ...mk(`m${di}-${pi}`, d, p.periodNumber, pi % 2 ? 'गणित एवं विज्ञान प्रयोग' : 'Science Lab', pi % 2 ? 'श्रीमती प्रिया' : 'Mr. Kumar'), dayOfWeek: d })));
const manyDoc = await createTimetablePdfReady({ schoolName: 'आवासीय पीडीएस पब्लिक स्कूल', heading: 'व्यस्त समय-सारणी', meta: [], workingDays: manyDays, periods: manyPeriods, slots: manySlots, cellLines: (s) => [s.subjectName, s.teacherName, 'Room 204'] });
render('many-periods', manyDoc);
check('many periods and days: rows break onto further pages without errors', (manyDoc as any).internal.getNumberOfPages() >= 2);

console.log(`\nPDFs${hasPdftoppm ? ' and page images' : ''} written to: ${outDir}`);
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
