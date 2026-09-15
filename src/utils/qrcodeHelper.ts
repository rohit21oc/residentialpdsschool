import QRCode from 'qrcode';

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

    return await QRCode.toDataURL(payload, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 256,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    });
  } catch (err) {
    console.error('Failed to generate QR code', err);
    return '';
  }
}
