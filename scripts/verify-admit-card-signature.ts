/**
 * Admit Card signature block: designation, which signature is used, and where it sits.
 * Records are built in memory; no data/ folder or database is touched.
 *
 *   npm run verify:admit-card-signature
 */
import { createCanvas } from '@napi-rs/canvas';
import { jsPDF } from 'jspdf';
import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createAdmitCardPdf, exportBulkAdmitCardsToPdf } from '../src/utils/admitCardPdfExporter.ts';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  ok ? passed++ : failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `\n      ${detail}`}`);
};

const picture = (w: number, h: number) => {
  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#123';
  ctx.fillRect(0, 0, w, h);
  return canvas.toDataURL('image/png');
};
// The widths tell the two signatures apart inside the PDF.
const CONTROLLER = 300, PRINCIPAL = 310;
const controllerSig = picture(CONTROLLER, 90);
const principalSig = picture(PRINCIPAL, 90);
const base: any = { schoolName: 'Test School', schoolAddress: 'Test Town', principalName: 'Head Person' };
const student: any = { id: 'st-1', name: 'Test Student', classId: 'c5', className: 'Class 5', section: 'A', admissionNumber: 'ADM-1' };
const paper = (i: number) => ({ id: `p${i}`, classId: 'c5', subjectName: `Subject-${i}`, date: '2027-03-01', startTime: '09:00 AM', endTime: '12:00 PM', maxMarks: 100 });
const exam = (n = 1): any => ({ id: 'ex', name: 'Annual Examination', classIds: ['c5'], schedule: Array.from({ length: n }, (_, i) => paper(i + 1)) });

async function read(doc: jsPDF) {
  const pdf = await getDocument({ data: new Uint8Array(doc.output('arraybuffer')), verbosity: 0 }).promise;
  const pages: { items: any[]; text: string; widths: number[]; width: number }[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const items = (await page.getTextContent()).items as any[];
    const ops = await page.getOperatorList();
    pages.push({
      items,
      text: items.map((i) => i.str).join(' '),
      widths: ops.fnArray.flatMap((f: number, i: number) => (f === OPS.paintImageXObject ? [ops.argsArray[i][1]] : [])),
      width: page.view[2],
    });
  }
  return pages;
}
const card = async (extra: Record<string, unknown>, papers = 1) =>
  read(await createAdmitCardPdf({ student, exam: exam(papers), settings: { ...base, ...extra } }));
const mm = (pt: number) => (pt * 25.4) / 72;
const count = (text: string, part: string) => text.split(part).length - 1;

const [both] = await card({ examControllerSignature: controllerSig, principalSignature: principalSig });
check('prints Controller of Examinations once', count(both.text, 'Controller of Examinations') === 1, both.text);
check('Principal name is not on the card', !both.text.includes('Head Person'));
check("uses the Controller's signature", both.widths.includes(CONTROLLER) && !both.widths.includes(PRINCIPAL), both.widths.join());

const item = both.items.find((i) => i.str === 'Controller of Examinations');
const centre = mm(item.transform[4] + item.width / 2);
check('designation is at the bottom of the page', mm(item.transform[5]) < 25);
check('designation is centred in the right-hand column', Math.abs(centre - (210 - 14 - 182 / 6)) < 1, `${centre}`);

const [fallback] = await card({ principalSignature: principalSig });
check("falls back to the authorized signature when the Controller's is not uploaded", fallback.widths.includes(PRINCIPAL));
const [keyOnly] = await card({ examControllerSignatureFileKey: controllerSig });
check('reads a signature saved only as a file key', keyOnly.widths.includes(CONTROLLER));
const [none] = await card({});
check('no signature configured: designation still printed, no image', none.text.includes('Controller of Examinations') && !none.widths.includes(CONTROLLER) && !none.widths.includes(PRINCIPAL));

const [named] = await card({ examControllerName: 'Exam Person' });
check('configured Controller name is printed above the designation', named.text.includes('Exam Person') && count(named.text, 'Controller of Examinations') === 1, named.text);

const long = await card({ examControllerSignature: controllerSig }, 45);
const last = long[long.length - 1];
check('long timetable: signature section is on the final page', long.length > 1 && last.text.includes('Controller of Examinations') && last.widths.includes(CONTROLLER), `pages=${long.length}`);

// Bulk export: capture the document it would download.
let bulk: jsPDF | null = null;
(jsPDF.API as any).save = function (this: jsPDF) { bulk = this; };
(globalThis as any).window = {};
const ok = await exportBulkAdmitCardsToPdf({
  students: [student, { ...student, id: 'st-2', admissionNumber: 'ADM-2' }],
  exam: exam(), settings: { ...base, examControllerSignature: controllerSig, principalSignature: principalSig },
});
delete (globalThis as any).window;
const pages = bulk ? await read(bulk) : [];
check('every card in a bulk PDF is signed by the Controller', ok && pages.length === 2 &&
  pages.every((p) => p.text.includes('Controller of Examinations') && p.widths.includes(CONTROLLER) && !p.widths.includes(PRINCIPAL)), `${ok} ${pages.length}`);

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
