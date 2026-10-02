import { jsPDF } from 'jspdf';
import { CertificateType, SchoolSettings, Student } from '../types';
import { fileUploadService } from '../services/fileUploadService';
import { getLogoBase64Async } from './receiptPdfExporter';

export interface CertificatePdfOptions {
  student: Student;
  certType: CertificateType;
  settings: SchoolSettings;
  issueDate?: string;
}

/**
 * Generates and downloads a high-resolution vector PDF for institutional certificates
 * (Bonafide, Character, and Transfer Certificate).
 */
export async function exportCertificateToPdf(options: CertificatePdfOptions): Promise<boolean> {
  try {
    const { student, certType, settings, issueDate = new Date().toLocaleDateString('en-GB') } = options;

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageWidth = 210;
    const pageHeight = 297;
    const margin = 12;

    // Outer double border
    doc.setDrawColor(11, 31, 75); // Deep Navy #0B1F4B
    doc.setLineWidth(1.2);
    doc.rect(margin, margin, pageWidth - margin * 2, pageHeight - margin * 2);

    doc.setLineWidth(0.4);
    doc.rect(margin + 2.5, margin + 2.5, pageWidth - (margin + 2.5) * 2, pageHeight - (margin + 2.5) * 2);

    // Inner subtle gold border
    doc.setDrawColor(217, 164, 65); // Accent Gold #D9A441
    doc.setLineWidth(0.3);
    doc.rect(margin + 3.8, margin + 3.8, pageWidth - (margin + 3.8) * 2, pageHeight - (margin + 3.8) * 2);

    let currentY = margin + 12;

    // School Logo
    const logoBase64 = await getLogoBase64Async(settings);
    if (logoBase64) {
      try {
        const logoSize = 22;
        const logoX = (pageWidth - logoSize) / 2;
        const format = logoBase64.includes('image/jpeg') || logoBase64.includes('image/jpg') ? 'JPEG' : 'PNG';
        doc.addImage(logoBase64, format, logoX, currentY, logoSize, logoSize);
        currentY += logoSize + 4;
      } catch {
        currentY += 2;
      }
    } else {
      currentY += 4;
    }

    // School Name
    doc.setFont('times', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(11, 31, 75);
    const schoolName = (settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR').toUpperCase();
    doc.text(schoolName, pageWidth / 2, currentY, { align: 'center' });
    currentY += 6;

    // School Address
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(settings.schoolAddress || 'Sheohar, Bihar - 843329', pageWidth / 2, currentY, { align: 'center' });
    currentY += 4.5;

    // Affiliation Line
    const affCode = settings.affiliationCode || settings.affiliationNumber || '10030206405';
    const schCode = settings.schoolCode || 'PDS-7821';
    const board = settings.affiliatedBoard || 'CBSE, New Delhi';
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Affiliated to ${board} • Affiliation No: ${affCode} • School Code: ${schCode}`,
      pageWidth / 2,
      currentY,
      { align: 'center' }
    );
    currentY += 7;

    // Divider Line
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.6);
    doc.line(margin + 10, currentY, pageWidth - margin - 10, currentY);
    currentY += 7;

    // Certificate Badge Box
    const badgeTitle =
      certType === 'TC'
        ? 'TRANSFER CERTIFICATE / SCHOOL LEAVING CERTIFICATE'
        : certType === 'CHARACTER'
        ? 'CHARACTER & CONDUCT CERTIFICATE'
        : 'BONAFIDE STUDY CERTIFICATE';

    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(15, 23, 42);
    doc.setLineWidth(0.5);
    const badgeWidth = 140;
    const badgeHeight = 9;
    const badgeX = (pageWidth - badgeWidth) / 2;
    doc.rect(badgeX, currentY, badgeWidth, badgeHeight, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42);
    doc.text(badgeTitle, pageWidth / 2, currentY + 6, { align: 'center' });
    currentY += badgeHeight + 10;

    // Certificate Meta Row (Ref No, Date, Student Photo)
    const refNo = `${certType}/2026/${student.admissionNumber}`;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);

    doc.text('Certificate Ref No: ', margin + 12, currentY);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(refNo, margin + 42, currentY);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(51, 65, 85);
    doc.text('Date of Issue: ', margin + 12, currentY + 5.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(issueDate, margin + 42, currentY + 5.5);

    // If student has a photo, embed it on top right
    if (student.photo) {
      try {
        const photoUrl = fileUploadService.getFileUrl(student.photo);
        if (photoUrl && photoUrl.startsWith('data:image/')) {
          doc.addImage(photoUrl, 'JPEG', pageWidth - margin - 35, currentY - 5, 22, 28);
          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.3);
          doc.rect(pageWidth - margin - 35, currentY - 5, 22, 28);
        }
      } catch {}
    }

    currentY += 16;

    // Body Content by Certificate Type
    const studentFather = student.fatherName || student.parentName || 'Father';
    const studentMother = student.motherName || 'Verified Mother';
    const session = student.academicSession || settings.currentAcademicSession || '2026-2027';
    const regNo = student.registrationNumber || `PDS${student.admissionNumber}`;
    const studentAddress = `${student.address || ''}, ${student.city || ''}, ${student.state || 'Bihar'} - ${student.pincode || '843329'}`.trim();

    if (certType === 'TC') {
      // Transfer Certificate itemized list
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);

      const tcItems: [string, string][] = [
        ['1. Name of Pupil', student.name.toUpperCase()],
        ["2. Father's / Guardian's Name", studentFather.toUpperCase()],
        ["3. Mother's Name", studentMother.toUpperCase()],
        ['4. Nationality', 'INDIAN'],
        ['5. Category & Gender', `${student.category || 'GENERAL'}  |  ${student.gender || 'MALE'}`],
        ['6. Institutional Admission Number', student.admissionNumber],
        ['7. Class Roll Number', student.rollNumber || '—'],
        ['8. Registration Number', regNo],
        ['9. Date of Birth (in figures)', student.dob || '—'],
        ['10. Class in which student last studied', `${student.className} (${student.section})`],
        ['11. Academic Session', session],
        ['12. Annual Examination last taken with result', 'PROMOTED / PASSED'],
        ['13. Month up to which school dues paid', 'ALL DUES CLEARED IN FULL'],
        ['14. General Conduct & Moral Character', 'VERY GOOD & EXEMPLARY'],
        ['15. Reason for Leaving Institution', 'Course completion / Parent transfer request'],
        ['16. Permanent Residential Address', studentAddress],
      ];

      const itemStartX = margin + 12;
      const valStartX = margin + 85;

      for (const [label, val] of tcItems) {
        doc.setFont('helvetica', 'normal');
        doc.setTextColor(51, 65, 85);
        doc.text(label + ':', itemStartX, currentY);

        doc.setFont('helvetica', 'bold');
        doc.setTextColor(15, 23, 42);
        const splitVal = doc.splitTextToSize(val, 95);
        doc.text(splitVal, valStartX, currentY);

        currentY += Math.max(splitVal.length * 4.5, 6.2);
      }
    } else if (certType === 'CHARACTER') {
      // Character Certificate Narrative
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);

      const p1 = `This is to certify that Master / Kumari ${student.name.toUpperCase()}, Son / Daughter of Shri ${studentFather.toUpperCase()} and Smt. ${studentMother.toUpperCase()}, bearing Admission Number ${student.admissionNumber} and Registration Number ${regNo}, has been a bonafide student of ${settings.schoolName}.`;
      const splitP1 = doc.splitTextToSize(p1, pageWidth - margin * 2 - 24);
      doc.text(splitP1, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP1.length * 6 + 4;

      const p2 = `He / She was enrolled and studied in ${student.className}, Section ${student.section} during the Academic Session ${session}. According to the institutional admission records, his / her official date of birth is ${student.dob || '—'}.`;
      const splitP2 = doc.splitTextToSize(p2, pageWidth - margin * 2 - 24);
      doc.text(splitP2, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP2.length * 6 + 4;

      const p3 = `During his / her tenure at this institution, his / her moral character and personal conduct have been found to be EXEMPLARY, DISCIPLINED, AND COMMENDABLE. He / She actively participated in curricular and co-curricular programs with enthusiasm and courtesy.`;
      const splitP3 = doc.splitTextToSize(p3, pageWidth - margin * 2 - 24);
      doc.text(splitP3, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP3.length * 6 + 4;

      const p4 = `We wish him / her utmost success, good health, and bright prospects in all future academic pursuits.`;
      const splitP4 = doc.splitTextToSize(p4, pageWidth - margin * 2 - 24);
      doc.text(splitP4, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP4.length * 6 + 8;
    } else {
      // Bonafide Certificate Narrative
      doc.setFont('times', 'normal');
      doc.setFontSize(11.5);
      doc.setTextColor(15, 23, 42);

      const p1 = `This is to certify that Master / Kumari ${student.name.toUpperCase()}, Son / Daughter of Shri ${studentFather.toUpperCase()} and Smt. ${studentMother.toUpperCase()}, bearing Admission Number ${student.admissionNumber} and Registration Number ${regNo}, is a bonafide student of ${settings.schoolName}.`;
      const splitP1 = doc.splitTextToSize(p1, pageWidth - margin * 2 - 24);
      doc.text(splitP1, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP1.length * 6.5 + 5;

      const p2 = `He / She is currently enrolled and studying in ${student.className}, Section ${student.section} during the Academic Session ${session}.`;
      const splitP2 = doc.splitTextToSize(p2, pageWidth - margin * 2 - 24);
      doc.text(splitP2, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP2.length * 6.5 + 5;

      const p3 = `According to the school admission register, his / her official date of birth is ${student.dob || '—'}. His / her permanent residential address on institutional record is ${studentAddress}.`;
      const splitP3 = doc.splitTextToSize(p3, pageWidth - margin * 2 - 24);
      doc.text(splitP3, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP3.length * 6.5 + 5;

      const p4 = `To the best of our institutional knowledge, he / she bears a good moral character. This certificate is issued on the request of the parent / guardian for official documentation and educational verification purposes.`;
      const splitP4 = doc.splitTextToSize(p4, pageWidth - margin * 2 - 24);
      doc.text(splitP4, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP4.length * 6.5 + 8;
    }

    // Institutional Signatures at Bottom
    const sigY = pageHeight - margin - 25;
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.4);

    // Prepared By
    doc.line(margin + 12, sigY, margin + 52, sigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    doc.text('Prepared By (Admin)', margin + 32, sigY + 4, { align: 'center' });

    // Checked By
    doc.line(pageWidth / 2 - 20, sigY, pageWidth / 2 + 20, sigY);
    doc.text('Checked by Registrar', pageWidth / 2, sigY + 4, { align: 'center' });

    // Principal Signature
    const prinX = pageWidth - margin - 52;
    doc.line(prinX, sigY, pageWidth - margin - 12, sigY);

    if (settings.principalSignature) {
      try {
        const sigUrl = fileUploadService.getFileUrl(settings.principalSignature);
        if (sigUrl && sigUrl.startsWith('data:image/')) {
          doc.addImage(sigUrl, 'PNG', prinX + 5, sigY - 14, 30, 12);
        }
      } catch {}
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(15, 23, 42);
    doc.text(settings.principalName || 'Principal', pageWidth - margin - 32, sigY + 4, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Principal / Head of Institution', pageWidth - margin - 32, sigY + 7.5, { align: 'center' });

    // Save PDF
    const cleanStudentName = student.name.replace(/[^a-zA-Z0-9]/g, '_');
    const filename = `${certType}_Certificate_${student.admissionNumber}_${cleanStudentName}.pdf`;

    if (typeof window !== 'undefined') {
      doc.save(filename);
    } else {
      doc.output('arraybuffer');
    }
    return true;
  } catch (err) {
    console.error('[CertificatePdfExporter] Export error:', err);
    return false;
  }
}
