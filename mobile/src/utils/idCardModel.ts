/**
 * View model for the staff ID card. It mirrors the website card
 * (src/components/common/TeacherIdCard.tsx) but never invents a person's data:
 * where the website falls back to made-up values ("Graduate", "Permanent",
 * "ACADEMICS", the school phone as a staff phone, a default city), this shows
 * "Not recorded".
 */
import { SCHOOL_INFO } from './branding';

export const NOT_RECORDED = 'Not recorded';

/**
 * The website prints this fixed validity date on every staff card. It is copied here
 * so both cards read the same; it is a school-wide date, not a personal detail.
 */
export const STAFF_CARD_VALID_TILL = '31 MARCH 2027';

export const STAFF_CARD_TERMS = [
  'This card is institutional property and must be worn visibly at all times on school campus.',
  'Report loss of this card immediately to the School Administrative Office.',
  'Card is strictly non-transferable and must be surrendered upon separation from school.',
];

export interface StaffIdCardModel {
  schoolName: string;
  schoolAddress: string;
  affiliationCode: string;
  logoKey?: string;

  name: string;
  initial: string;
  designation: string;
  employeeId: string;
  qualification: string;
  deptSubject: string;
  joiningDate: string;
  bloodGroup?: string;
  photoKey?: string;
  validTill: string;

  principalName?: string;
  signatureKey?: string;

  qrPayload: string;
  contactPhone: string;
  address: string;

  footerPhone: string;
  footerEmail: string;
  footerWeb: string;
}

const clean = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');

export function buildStaffIdCardModel(
  staff: any,
  settings: any,
  user: { name?: string }
): StaffIdCardModel {
  const schoolName = clean(settings?.schoolName) || SCHOOL_INFO.name;
  const schoolAddress = clean(settings?.schoolAddress) || SCHOOL_INFO.address;
  const affiliationCode =
    clean(settings?.affiliationCode) || clean(settings?.affiliationNumber) || SCHOOL_INFO.affiliationNumber;

  const name = clean(staff?.name) || clean(user?.name);
  const employeeId = clean(staff?.employeeId);
  const designation = clean(staff?.designation);
  const department = clean(staff?.department);

  const subjectList: string[] = Array.isArray(staff?.subjectExpertise) && staff.subjectExpertise.length > 0
    ? staff.subjectExpertise
    : Array.isArray(staff?.assignedSubjects) ? staff.assignedSubjects : [];
  const subjects = subjectList.slice(0, 2).map(clean).filter(Boolean).join(', ');
  const deptSubject = [department, subjects].filter(Boolean).join(' · ') || NOT_RECORDED;

  const address = clean(staff?.address);
  const city = clean(staff?.city);

  // Same public, non-sensitive fields and key order the website encodes.
  const qrPayload = JSON.stringify({
    type: 'OFFICIAL_STAFF_ID',
    school: schoolName,
    affiliationCode,
    empId: employeeId,
    name,
    designation,
    department,
    joiningDate: clean(staff?.joiningDate),
    verified: true,
  });

  const website = clean(settings?.website);

  return {
    schoolName,
    schoolAddress,
    affiliationCode,
    logoKey: clean(settings?.schoolLogo) || undefined,

    name: name || NOT_RECORDED,
    initial: (name || 'S').charAt(0).toUpperCase(),
    designation: designation || NOT_RECORDED,
    employeeId: employeeId || NOT_RECORDED,
    qualification: clean(staff?.qualification) || NOT_RECORDED,
    deptSubject,
    joiningDate: clean(staff?.joiningDate) || NOT_RECORDED,
    bloodGroup: clean(staff?.bloodGroup) || undefined,
    photoKey: clean(staff?.photo) || clean(staff?.photoFileKey) || undefined,
    validTill: STAFF_CARD_VALID_TILL,

    principalName: clean(settings?.principalName) || undefined,
    signatureKey: clean(settings?.principalSignature) || undefined,

    qrPayload,
    contactPhone: clean(staff?.phone) || NOT_RECORDED,
    address: address ? (city ? `${address}, ${city}` : address) : NOT_RECORDED,

    footerPhone: clean(settings?.contactNumber) || SCHOOL_INFO.phone,
    footerEmail: clean(settings?.email) || SCHOOL_INFO.email,
    footerWeb: website ? website.replace(/^https?:\/\//, '') : '',
  };
}
