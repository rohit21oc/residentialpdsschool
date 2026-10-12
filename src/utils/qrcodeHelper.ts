import QRCode from 'qrcode';

// High-speed in-memory caches for generated QR Code Data URLs to prevent redundant main-thread canvas rasterization
const MAX_CACHE_ENTRIES = 200;
const studentQrCache = new Map<string, string>();
const staffQrCache = new Map<string, string>();

function setBoundedCache(map: Map<string, string>, key: string, value: string) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    if (oldestKey) map.delete(oldestKey);
  }
  map.set(key, value);
}

export async function generateStudentQRCode(data: {
  id: string;
  admissionNumber: string;
  name: string;
  className: string;
  section: string;
  rollNumber: string;
  dob: string;
  bloodGroup: string;
  emergencyContact: string;
  schoolName: string;
}): Promise<string> {
  const cacheKey = `${data.id || data.admissionNumber}_${data.className}_${data.section}_${data.rollNumber}`;
  if (studentQrCache.has(cacheKey)) {
    return studentQrCache.get(cacheKey)!;
  }

  try {
    const payload = JSON.stringify({
      type: 'VERIFIED_STUDENT_ID',
      school: data.schoolName,
      admNo: data.admissionNumber,
      name: data.name,
      class: `${data.className}-${data.section}`,
      roll: data.rollNumber,
      dob: data.dob,
      blood: data.bloodGroup,
      contact: data.emergencyContact,
      verified: true,
    });

    const qrDataUrl = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 256,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });

    setBoundedCache(studentQrCache, cacheKey, qrDataUrl);
    return qrDataUrl;
  } catch (err) {
    console.error('Failed to generate QR code', err);
    return '';
  }
}

export async function generateStaffQRCode(data: {
  id: string;
  employeeId?: string;
  name?: string;
  designation?: string;
  department?: string;
  joiningDate?: string;
  emergencyContact?: string;
  schoolName?: string;
  affiliationCode?: string;
}): Promise<string> {
  const staffEmpId = data.employeeId || data.id || 'STAFF';
  const cacheKey = `${data.id || staffEmpId}_${data.affiliationCode || '10030206405'}`;
  if (staffQrCache.has(cacheKey)) {
    return staffQrCache.get(cacheKey)!;
  }

  try {
    // Only non-sensitive public institutional verification metadata
    const payload = JSON.stringify({
      type: 'OFFICIAL_STAFF_ID',
      school: data.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
      affiliationCode: data.affiliationCode || '10030206405',
      empId: staffEmpId,
      name: data.name || 'Staff Member',
      designation: data.designation || 'Faculty',
      department: data.department || 'ACADEMICS',
      joiningDate: data.joiningDate || '',
      verified: true,
    });

    const qrDataUrl = await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 256,
      color: {
        dark: '#091b2c',
        light: '#ffffff',
      },
    });

    setBoundedCache(staffQrCache, cacheKey, qrDataUrl);
    return qrDataUrl;
  } catch (err) {
    console.error('Failed to generate Staff QR code', err);
    return '';
  }
}

