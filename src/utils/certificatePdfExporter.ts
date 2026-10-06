import { jsPDF } from 'jspdf';
import { CertificateType, SchoolSettings, Student } from '../types';
import { getDocumentImageBase64Async, resolveStudentPhotoBase64 } from './documentImageHelper';

export interface CertificatePdfOptions {
  student: Student;
  certType: CertificateType;
  settings: SchoolSettings;
  issueDate?: string;
  photoBase64?: string | null;
  logoBase64?: string | null;
  sigBase64?: string | null;
}

/**
 * Generates and downloads a high-resolution vector PDF for institutional certificates
 * (Bonafide, Character, and Transfer Certificate).
 * Strictly guarantees exactly 1 A4 portrait page.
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
    const margin = 10;

    // Resolve images
    const [logoBase64, photoBase64, sigBase64] = await Promise.all([
      options.logoBase64
        ? options.logoBase64
        : getDocumentImageBase64Async(settings.schoolLogo, true),
      options.photoBase64
        ? options.photoBase64
        : resolveStudentPhotoBase64(student),
      options.sigBase64
        ? options.sigBase64
        : getDocumentImageBase64Async(settings.principalSignature),
    ]);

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

    let currentY = margin + 5;

    // School Logo
    if (logoBase64) {
      try {
        const logoSize = 15;
        const logoX = (pageWidth - logoSize) / 2;
        const format = logoBase64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        doc.addImage(logoBase64, format, logoX, currentY, logoSize, logoSize);
        currentY += logoSize + 2;
      } catch {
        currentY += 2;
      }
    } else {
      currentY += 2;
    }

    // School Name
    doc.setFont('times', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(11, 31, 75);
    const schoolName = (settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR').toUpperCase();
    doc.text(schoolName, pageWidth / 2, currentY, { align: 'center' });
    currentY += 4.5;

    // School Address
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);
    doc.text(settings.schoolAddress || 'Sheohar, Bihar - 843329', pageWidth / 2, currentY, { align: 'center' });
    currentY += 3.5;

    // Affiliation Line
    const affCode = settings.affiliationCode || settings.affiliationNumber || '10030206405';
    const schCode = settings.schoolCode || 'PDS-7821';
    const board = settings.affiliatedBoard || 'CBSE, New Delhi';
    doc.setFontSize(7.5);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Affiliated to ${board} • Affiliation No: ${affCode} • School Code: ${schCode}`,
      pageWidth / 2,
      currentY,
      { align: 'center' }
    );
    currentY += 4;

    // Divider Line
    doc.setDrawColor(51, 65, 85);
    doc.setLineWidth(0.5);
    doc.line(margin + 8, currentY, pageWidth - margin - 8, currentY);
    currentY += 3.5;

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
    const badgeWidth = 135;
    const badgeHeight = 6.5;
    const badgeX = (pageWidth - badgeWidth) / 2;
    doc.rect(badgeX, currentY, badgeWidth, badgeHeight, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(badgeTitle, pageWidth / 2, currentY + 4.5, { align: 'center' });
    currentY += badgeHeight + 3.5;

    // Certificate Meta Row (Ref No, Date, Student Photo)
    const refNo = `${certType}/2026/${student.admissionNumber}`;
    const photoW = 18;
    const photoH = 22.5; // Strictly proportional passport ratio (3.5 : 4.5)
    const photoX = pageWidth - margin - 30;
    const photoY = currentY - 1;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(71, 85, 105);

    doc.text('Certificate Ref No: ', margin + 12, currentY + 4);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(refNo, margin + 42, currentY + 4);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Date of Issue: ', margin + 12, currentY + 9);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(issueDate, margin + 42, currentY + 9);

    // Embed student photo if available
    let photoRendered = false;
    if (photoBase64) {
      try {
        const photoFormat = photoBase64.includes('png') ? 'PNG' : 'JPEG';
        doc.addImage(photoBase64, photoFormat, photoX, photoY, photoW, photoH);
        photoRendered = true;
      } catch {}
    }
    if (!photoRendered) {
      doc.setFillColor(241, 245, 249);
      doc.rect(photoX, photoY, photoW, photoH, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(100, 116, 139);
      doc.text(student.name.charAt(0).toUpperCase(), photoX + photoW / 2, photoY + photoH / 2 + 1.5, { align: 'center' });
      doc.setFontSize(5.5);
      doc.setFont('helvetica', 'normal');
      doc.text('PHOTO', photoX + photoW / 2, photoY + photoH / 2 + 6.5, { align: 'center' });
    }
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.3);
    doc.rect(photoX, photoY, photoW, photoH);

    currentY = Math.max(currentY + 14, photoY + photoH + 2.5);

    // Body Content by Certificate Type
    const studentFather = student.fatherName || student.parentName || 'Father';
    const studentMother = student.motherName || 'Verified Mother';
    const session = student.academicSession || settings.currentAcademicSession || '2026-2027';
    const regNo = student.registrationNumber || `PDS${student.admissionNumber}`;
    const studentAddress = `${student.address || ''}, ${student.city || ''}, ${student.state || 'Bihar'} - ${student.pincode || '843329'}`.trim();

    if (certType === 'TC') {
      // Transfer Certificate itemized list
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
      const sigTargetY = pageHeight - margin - 22;
      const availableSpace = sigTargetY - currentY - 14;
      const itemSpacing = Math.min(8.0, Math.max(6.6, availableSpace / tcItems.length));

      for (const [label, val] of tcItems) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        doc.setTextColor(51, 65, 85);
        doc.text(label + ':', itemStartX, currentY);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        doc.setTextColor(15, 23, 42);
        const splitVal = doc.splitTextToSize(val, 95);
        doc.text(splitVal, valStartX, currentY);

        currentY += Math.max(splitVal.length * 3.8, itemSpacing);
      }

      // Verification note smoothly bridging between item 16 and signatures
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.2);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'Certified that the above institutional information is verified against the school register.',
        pageWidth / 2,
        Math.min(currentY + 3, sigTargetY - 7),
        { align: 'center' }
      );
    } else if (certType === 'CHARACTER') {
      // Character Certificate Narrative
      doc.setFont('times', 'normal');
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);

      const p1 = `This is to certify that Master / Kumari ${student.name.toUpperCase()}, Son / Daughter of Shri ${studentFather.toUpperCase()} and Smt. ${studentMother.toUpperCase()}, bearing Admission Number ${student.admissionNumber} and Registration Number ${regNo}, has been a bonafide student of ${settings.schoolName}.`;
      const splitP1 = doc.splitTextToSize(p1, pageWidth - margin * 2 - 24);
      doc.text(splitP1, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP1.length * 5.5 + 4;

      const p2 = `He / She was enrolled and studied in ${student.className}, Section ${student.section} during the Academic Session ${session}. According to the institutional admission records, his / her official date of birth is ${student.dob || '—'}.`;
      const splitP2 = doc.splitTextToSize(p2, pageWidth - margin * 2 - 24);
      doc.text(splitP2, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP2.length * 5.5 + 4;

      const p3 = `During his / her tenure at this institution, his / her moral character and personal conduct have been found to be EXEMPLARY, DISCIPLINED, AND COMMENDABLE. He / She actively participated in curricular and co-curricular programs with enthusiasm and courtesy.`;
      const splitP3 = doc.splitTextToSize(p3, pageWidth - margin * 2 - 24);
      doc.text(splitP3, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP3.length * 5.5 + 4;

      const p4 = `We wish him / her utmost success, good health, and bright prospects in all future academic pursuits.`;
      const splitP4 = doc.splitTextToSize(p4, pageWidth - margin * 2 - 24);
      doc.text(splitP4, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP4.length * 5.5 + 6;
    } else {
      // Bonafide Certificate Narrative
      doc.setFont('times', 'normal');
      doc.setFontSize(11);
      doc.setTextColor(15, 23, 42);

      const p1 = `This is to certify that Master / Kumari ${student.name.toUpperCase()}, Son / Daughter of Shri ${studentFather.toUpperCase()} and Smt. ${studentMother.toUpperCase()}, bearing Admission Number ${student.admissionNumber} and Registration Number ${regNo}, is a bonafide student of ${settings.schoolName}.`;
      const splitP1 = doc.splitTextToSize(p1, pageWidth - margin * 2 - 24);
      doc.text(splitP1, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP1.length * 5.8 + 4;

      const p2 = `He / She is currently enrolled and studying in ${student.className}, Section ${student.section} during the Academic Session ${session}.`;
      const splitP2 = doc.splitTextToSize(p2, pageWidth - margin * 2 - 24);
      doc.text(splitP2, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP2.length * 5.8 + 4;

      const p3 = `According to the school admission register, his / her official date of birth is ${student.dob || '—'}. His / her permanent residential address on institutional record is ${studentAddress}.`;
      const splitP3 = doc.splitTextToSize(p3, pageWidth - margin * 2 - 24);
      doc.text(splitP3, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP3.length * 5.8 + 4;

      const p4 = `To the best of our institutional knowledge, he / she bears a good moral character. This certificate is issued on the request of the parent / guardian for official documentation and educational verification purposes.`;
      const splitP4 = doc.splitTextToSize(p4, pageWidth - margin * 2 - 24);
      doc.text(splitP4, margin + 12, currentY, { align: 'justify', maxWidth: pageWidth - margin * 2 - 24 });
      currentY += splitP4.length * 5.8 + 6;
    }

    // Institutional Signatures at Bottom
    const sigY = pageHeight - margin - 22;
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.4);

    // Prepared By
    doc.line(margin + 12, sigY, margin + 52, sigY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Prepared By (Admin)', margin + 32, sigY + 4, { align: 'center' });

    // Checked By
    doc.line(pageWidth / 2 - 20, sigY, pageWidth / 2 + 20, sigY);
    doc.text('Checked by Registrar', pageWidth / 2, sigY + 4, { align: 'center' });

    // Principal Signature
    const prinX = pageWidth - margin - 52;
    doc.line(prinX, sigY, pageWidth - margin - 12, sigY);

    if (sigBase64) {
      try {
        const sigFormat = sigBase64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        doc.addImage(sigBase64, sigFormat, prinX + 4, sigY - 12, 32, 10);
      } catch {}
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(settings.principalName || 'Principal', pageWidth - margin - 32, sigY + 4, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('Principal / Head of Institution', pageWidth - margin - 32, sigY + 7.5, { align: 'center' });

    // Strictly enforce exactly 1 A4 page
    while (doc.getNumberOfPages() > 1) {
      doc.deletePage(doc.getNumberOfPages());
    }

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

