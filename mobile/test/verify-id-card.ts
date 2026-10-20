import QRCode from 'qrcode';
import { buildStaffIdCardModel, NOT_RECORDED, STAFF_CARD_TERMS } from '../src/utils/idCardModel';
import { buildQrMatrix } from '../src/utils/qrMatrix';

let passed = 0, failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  if (ok) { passed++; console.log(`  PASS: ${name}`); } else { failed++; console.log(`  FAIL: ${name} ${detail}`); }
};

const settings = {
  schoolName: 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
  schoolAddress: 'BRC Near Shahpur Road, Sheohar, Bihar - 843329',
  affiliationCode: '10030206405',
  contactNumber: '95075 95491',
  email: 'residentialpdspublicschool@gmail.com',
  website: 'https://residentialpdssheohar.edu.in',
  principalName: 'Nilam Devi',
  principalSignature: 'school/signature.png',
};
const rajeev = {
  name: 'Rajeev Kumar', employeeId: 'PDS0003', designation: 'TGT Science', department: 'Senior Wing',
  subjectExpertise: ['Social Science', 'Mathematics', 'Hindi'], qualification: 'BEd', joiningDate: '2019-06-01',
  bloodGroup: 'B+', phone: '9817520759', address: 'WARD NO 06, KANUANI KALYANPUR', city: 'SHEOHAR', photo: 'staff/rajeev.jpg',
  password: 'secret-hash', bankAccount: '123',
};

console.log('--- Card with a complete record (matches the website card) ---');
const m = buildStaffIdCardModel(rajeev, settings, { name: 'Rajeev Kumar' });
check('name, id, designation', m.name === 'Rajeev Kumar' && m.employeeId === 'PDS0003' && m.designation === 'TGT Science');
check('dept / subject joined like the website, max two subjects', m.deptSubject === 'Senior Wing · Social Science, Mathematics');
check('qualification and joining date', m.qualification === 'BEd' && m.joiningDate === '2019-06-01');
check('blood group shown when recorded', m.bloodGroup === 'B+');
check('principal name and signature come from school settings', m.principalName === 'Nilam Devi' && m.signatureKey === 'school/signature.png');
check('contact and address are the staff member\'s own', m.contactPhone === '9817520759' && m.address === 'WARD NO 06, KANUANI KALYANPUR, SHEOHAR');
check('footer web has no protocol', m.footerWeb === 'residentialpdssheohar.edu.in');
check('valid-till is the website date', m.validTill === '31 MARCH 2027');
check('three terms as on the website', STAFF_CARD_TERMS.length === 3);

console.log('--- Missing data is never invented ---');
const bare = buildStaffIdCardModel({ name: 'A Teacher', employeeId: 'PDS0009' }, {}, { name: 'A Teacher' });
check('qualification -> Not recorded (website says "Graduate")', bare.qualification === NOT_RECORDED);
check('joining date -> Not recorded (website says "Permanent")', bare.joiningDate === NOT_RECORDED);
check('dept/subject -> Not recorded (website says "ACADEMICS")', bare.deptSubject === NOT_RECORDED);
check('designation -> Not recorded', bare.designation === NOT_RECORDED);
check('staff contact is NOT replaced by the school phone', bare.contactPhone === NOT_RECORDED);
check('address is NOT given a default city', bare.address === NOT_RECORDED);
check('no blood group badge without a recorded value', bare.bloodGroup === undefined);
check('no principal name without settings', bare.principalName === undefined && bare.signatureKey === undefined);
check('no photo key without a photo', bare.photoKey === undefined);
check('school identity still falls back to the school constants', bare.schoolName.includes('PDS') && bare.affiliationCode === '10030206405');
const noCity = buildStaffIdCardModel({ ...rajeev, city: '' }, settings, { name: 'x' });
check('address without city is not padded', noCity.address === 'WARD NO 06, KANUANI KALYANPUR');

console.log('--- QR payload ---');
const payload = JSON.parse(m.qrPayload);
check('same keys and order as the website', Object.keys(payload).join() === 'type,school,affiliationCode,empId,name,designation,department,joiningDate,verified');
check('type, empId and verified flag', payload.type === 'OFFICIAL_STAFF_ID' && payload.empId === 'PDS0003' && payload.verified === true);
check('no secrets or financial data in the QR', !/secret|password|bank|123/i.test(m.qrPayload));
check('department is not invented in the QR', JSON.parse(bare.qrPayload).department === '');

console.log('--- QR matrix ---');
const mx = buildQrMatrix(m.qrPayload, 'M');
const ref = QRCode.create(m.qrPayload, { errorCorrectionLevel: 'M' });
const grid = Array.from({ length: mx.count }, () => Array(mx.count).fill(0));
for (const r of mx.runs) for (let c = r.start; c < r.start + r.len; c++) grid[r.row][c] = 1;
let same = true;
for (let r = 0; r < mx.count; r++) for (let c = 0; c < mx.count; c++) if (grid[r][c] !== (ref.modules.data[r * mx.count + c] ? 1 : 0)) same = false;
check('drawn runs reproduce the QR exactly', same);
check('finder pattern top-left, top-right, bottom-left', [[0, 0], [0, mx.count - 7], [mx.count - 7, 0]].every(([r0, c0]) =>
  grid[r0].slice(c0, c0 + 7).every((v) => v === 1) && grid[r0 + 6].slice(c0, c0 + 7).every((v) => v === 1)));
check('runs are merged (far fewer views than modules)', mx.runs.length < (mx.count * mx.count) / 2);

console.log(`\nID CARD: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
