import assert from 'node:assert/strict';
import { createStudentAdmissionFormPdf, createStaffOnboardingFormPdf } from '../src/utils/blankFormsPdf';

const settings: any = {
  schoolName: 'Test School', schoolAddress: 'Addr', contactNumber: '1', email: 'a@b.c',
  affiliatedBoard: 'CBSE', affiliationNumber: '1', schoolCode: '1', currentAcademicSession: '2026-2027',
};
let n = 0;
const t = (name: string, fn: () => void) => { fn(); n++; console.log('PASS', name); };

for (const [label, make] of [['student admission', createStudentAdmissionFormPdf], ['staff onboarding', createStaffOnboardingFormPdf]] as const) {
  t(`${label} form is A4 and at most 2 pages`, () => {
    const d = make({ settings });
    assert.ok(d.getNumberOfPages() <= 2, `pages=${d.getNumberOfPages()}`);
    assert.equal(Math.round(d.internal.pageSize.getWidth()), 210);
    assert.equal(Math.round(d.internal.pageSize.getHeight()), 297);
  });
  t(`${label} form builds without a logo and produces a real PDF`, () => {
    const bytes = Buffer.from(make({ settings, logoBase64: null }).output('arraybuffer'));
    assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
    assert.ok(bytes.length > 5000);
  });
}
console.log(`\n${n} passed`);
