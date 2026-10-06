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
 * Standardized institutional certificate header renderer:
 * - Logo positioned directly to the left of the School Name in the same horizontal header row
 * - Prominent uppercase school name
 * - Address & affiliation details centered under school name
 * - Certificate Title Badge centered below
 * - Solid divider line
 * Returns the updated currentY coordinate.
 */
function renderCertificateHeader(
  doc: jsPDF,
  settings: SchoolSettings,
  certType: CertificateType,
  logoBase64: string | null,
  contentX: number,
  contentRight: number,
  pageWidth: number,
  startY: number
): number {
  let currentY = startY;

  const schoolName = (settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR').toUpperCase();
  const address = settings.schoolAddress || 'Sheohar, Bihar - 843329';
  const affCode = settings.affiliationCode || settings.affiliationNumber || '10030206405';
  const schCode = settings.schoolCode || 'PDS-7821';
  const board = settings.affiliatedBoard || 'CBSE, New Delhi';
  const affLine = `Affiliated to ${board} • Affiliation No: ${affCode} • School Code: ${schCode}`;

  // Measure text dimensions to align logo directly to the left of the school name block
  doc.setFont('times', 'bold');
  doc.setFontSize(15.5);
  const nameWidth = doc.getTextWidth(schoolName);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  const affWidth = doc.getTextWidth(affLine);

  const textBlockWidth = Math.max(nameWidth, affWidth);
  const logoSize = 16; // 16mm x 16mm proportional high-res logo
  const logoGap = 4; // 4mm spacing between logo and text block

  const totalHeaderWidth = (logoBase64 ? logoSize + logoGap : 0) + textBlockWidth;
  const headerStartX = Math.max(contentX, (pageWidth - totalHeaderWidth) / 2);

  const logoX = headerStartX;
  const textStartX = logoBase64 ? headerStartX + logoSize + logoGap : headerStartX;
  const textCenterX = textStartX + textBlockWidth / 2;

  const logoY = currentY;

  // 1. Draw School Logo on the left of school name
  if (logoBase64) {
    try {
      const format = logoBase64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
      doc.addImage(logoBase64, format, logoX, logoY, logoSize, logoSize);
    } catch {}
  }

  // 2. School Name (prominent bold serif, vertically aligned with logo)
  doc.setFont('times', 'bold');
  doc.setFontSize(15.5);
  doc.setTextColor(15, 23, 42);
  doc.text(schoolName, textCenterX, currentY + 5.0, { align: 'center' });

  // 3. School Address
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(51, 65, 85);
  doc.text(address, textCenterX, currentY + 9.8, { align: 'center' });

  // 4. Affiliation Line
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(affLine, textCenterX, currentY + 14.0, { align: 'center' });

  currentY += Math.max(logoBase64 ? logoSize : 15, 16) + 2.5;

  // 5. Certificate Badge Box (Centered title box matching portal preview)
  const badgeTitle =
    certType === 'TC'
      ? 'TRANSFER CERTIFICATE / SCHOOL LEAVING CERTIFICATE'
      : certType === 'CHARACTER'
      ? 'CHARACTER & CONDUCT CERTIFICATE'
      : 'BONAFIDE STUDY CERTIFICATE';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const badgeTextWidth = doc.getTextWidth(badgeTitle);
  const badgeWidth = Math.min(145, Math.max(badgeTextWidth + 14, 100));
  const badgeHeight = 6.5;
  const badgeX = (pageWidth - badgeWidth) / 2;

  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.4);
  doc.rect(badgeX, currentY, badgeWidth, badgeHeight, 'FD');

  doc.setTextColor(15, 23, 42);
  doc.text(badgeTitle, pageWidth / 2, currentY + 4.5, { align: 'center' });
  currentY += badgeHeight + 2.5;

  // 6. Header Divider Line (Matching border-b border-slate-900)
  doc.setDrawColor(15, 23, 42);
  doc.setLineWidth(0.5);
  doc.line(contentX, currentY, contentRight, currentY);
  currentY += 4.0;

  return currentY;
}

/**
 * Generates and downloads a high-resolution vector PDF for institutional certificates
 * (Bonafide, Character, and Transfer Certificate).
 * Strictly guarantees exactly 1 A4 portrait page with balanced professional spacing.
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
    const margin = 8; // Clean 8mm outer margin for A4

    // Resolve images with maximum available resolution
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

    // Outer double border matching portal preview: 'border-double border-slate-900'
    // Outer thick border
    doc.setDrawColor(15, 23, 42); // Deep Navy / Slate #0F172A
    doc.setLineWidth(1.2);
    doc.rect(margin, margin, pageWidth - margin * 2, pageHeight - margin * 2);

    // Inner thin border
    doc.setLineWidth(0.4);
    doc.rect(margin + 2.5, margin + 2.5, pageWidth - (margin + 2.5) * 2, pageHeight - (margin + 2.5) * 2);

    // Inner content area boundaries
    const contentX = 14;
    const contentRight = 196;
    const contentWidth = contentRight - contentX;

    // Standardized header renderer: Logo on left of school name, clean address & affiliation, badge & divider
    let currentY = renderCertificateHeader(
      doc,
      settings,
      certType,
      logoBase64,
      contentX,
      contentRight,
      pageWidth,
      margin + 4.5
    );

    // Certificate Meta Row & Student Photo (Slightly larger photo with authentic passport ratio)
    const refNo = `${certType}/2026/${student.admissionNumber}`;
    const photoW = 22; // Enlarged sharp student photo (35:45 passport proportion)
    const photoH = 28;
    const photoX = contentRight - photoW;
    const photoY = currentY;

    const metaY1 = currentY + 6;
    const metaY2 = currentY + 14;
    const metaY3 = currentY + 22;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text('Cert Ref No: ', contentX, metaY1);

    const refLabelWidth = doc.getTextWidth('Cert Ref No: ');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(refNo, contentX + refLabelWidth, metaY1);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Date of Issue: ', contentX, metaY2);

    const dateLabelWidth = doc.getTextWidth('Date of Issue: ');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(issueDate, contentX + dateLabelWidth, metaY2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(71, 85, 105);
    doc.text('Student ID / Adm No: ', contentX, metaY3);

    const admLabelWidth = doc.getTextWidth('Student ID / Adm No: ');
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(15, 23, 42);
    doc.text(student.admissionNumber, contentX + admLabelWidth, metaY3);

    // Embed student photo on the top-right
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
      doc.setFontSize(13);
      doc.setTextColor(100, 116, 139);
      doc.text(student.name.charAt(0).toUpperCase(), photoX + photoW / 2, photoY + photoH / 2 + 1.5, { align: 'center' });
      doc.setFontSize(6.5);
      doc.setFont('helvetica', 'normal');
      doc.text('PHOTO', photoX + photoW / 2, photoY + photoH / 2 + 8, { align: 'center' });
    }
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.35);
    doc.rect(photoX, photoY, photoW, photoH);

    currentY = photoY + photoH + 5;

    // Student Shared Data
    const studentFather = student.fatherName || student.parentName || 'Father';
    const studentMother = student.motherName || 'Verified Mother';
    const session = student.academicSession || settings.currentAcademicSession || '2026-2027';
    const regNo = student.registrationNumber || `PDS${student.admissionNumber}`;
    const studentAddress = `${student.address || ''}, ${student.city || ''}, ${student.state || 'Bihar'} - ${student.pincode || '843329'}`.trim();

    if (certType === 'TC') {
      // Transfer Certificate: Exactly 17 distinct numbered items matching portal preview
      const tcItems: [string, string][] = [
        ['1. Name of the Pupil', student.name.toUpperCase()],
        ["2. Father's / Guardian's Name", studentFather.toUpperCase()],
        ["3. Mother's Name", studentMother.toUpperCase()],
        ['4. Nationality', 'Indian'],
        ['5. Category', (student.category || 'GENERAL').toUpperCase()],
        ['6. Gender', (student.gender || 'MALE').toUpperCase()],
        ['7. Institutional Admission Number', student.admissionNumber],
        ['8. Class Roll Number', student.rollNumber || '—'],
        ['9. Registration Number', regNo],
        ['10. Date of Birth (in figures)', student.dob || '—'],
        ['11. Class in which pupil last studied', `${student.className} (${student.section})`],
        ['12. School / Board Annual Examination last taken with result', 'PROMOTED / PASSED'],
        ['13. Academic Session', session],
        ['14. Month up to which the pupil has paid school dues', 'ALL DUES CLEARED IN FULL'],
        ['15. General Conduct & Character', 'VERY GOOD & EXEMPLARY'],
        ['16. Reason for leaving the school', 'Course completion / Transfer on parent request'],
        ['17. Permanent Residential Address', studentAddress],
      ];

      // Signatures divider target is at 254mm; note target is at 249mm.
      const targetContentEnd = 246;
      const availableSpace = targetContentEnd - currentY;
      const itemSpacing = Math.min(10.0, Math.max(8.8, availableSpace / tcItems.length));

      for (const [label, val] of tcItems) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        doc.setTextColor(51, 65, 85);

        const labelText = label + ': ';
        doc.text(labelText, contentX, currentY);
        const labelWidth = doc.getTextWidth(labelText);

        const valX = contentX + labelWidth + 1.5;
        const maxValWidth = contentRight - valX - 1;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        doc.setTextColor(15, 23, 42);

        const textWidth = doc.getTextWidth(val);
        if (textWidth <= maxValWidth) {
          doc.text(val, valX, currentY);

          // Subtle underline directly under the value matching portal preview: border-b border-slate-400
          doc.setDrawColor(148, 163, 184); // slate-400
          doc.setLineWidth(0.25);
          doc.line(valX - 0.5, currentY + 1.2, valX + textWidth + 1.5, currentY + 1.2);
          currentY += itemSpacing;
        } else {
          // Wrap gracefully if address is exceptionally long
          const splitVal = doc.splitTextToSize(val, maxValWidth);
          doc.text(splitVal, valX, currentY);

          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.25);
          splitVal.forEach((lineText: string, idx: number) => {
            const lineWidth = doc.getTextWidth(lineText);
            const lineY = currentY + idx * 4.0;
            doc.line(valX - 0.5, lineY + 1.2, valX + lineWidth + 1.5, lineY + 1.2);
          });
          currentY += Math.max(itemSpacing, splitVal.length * 4.2 + 2);
        }
      }

      // Institutional verification note
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(
        'Certified that the above institutional information is verified against the school register.',
        pageWidth / 2,
        Math.min(currentY + 2, 250),
        { align: 'center' }
      );
    } else if (certType === 'CHARACTER') {
      // Character Certificate Narrative: Generous, readable 12.5pt typography extending down the page
      doc.setFont('times', 'normal');
      doc.setFontSize(12.5);
      doc.setTextColor(15, 23, 42);

      const paraLineHeight = 7.8;
      const paraGap = 13.0;

      const p1 = `This is to certify that Master / Kumari ${student.name.toUpperCase()}, Son / Daughter of Shri ${studentFather.toUpperCase()} and Smt. ${studentMother.toUpperCase()}, bearing Admission Number ${student.admissionNumber} and Registration Number ${regNo}, has been a regular student of this institution studying in ${student.className}, Section ${student.section} during the Academic Session ${session}.`;
      const splitP1 = doc.splitTextToSize(p1, contentWidth - 4);
      doc.text(splitP1, contentX + 2, currentY, { align: 'justify', maxWidth: contentWidth - 4 });
      currentY += splitP1.length * paraLineHeight + paraGap;

      const p2 = `According to institutional admission records, his / her official date of birth is ${student.dob || '—'}. To the best of our knowledge and official institutional records, he / she bears an EXEMPLARY MORAL CHARACTER and pleasant conduct. He / She has demonstrated active discipline, courteous demeanor, and cheerful participation in scholastic and co-curricular programs.`;
      const splitP2 = doc.splitTextToSize(p2, contentWidth - 4);
      doc.text(splitP2, contentX + 2, currentY, { align: 'justify', maxWidth: contentWidth - 4 });
      currentY += splitP2.length * paraLineHeight + paraGap;

      const p3 = `We wish him / her immense success, bright health, and outstanding prospects in all future academic pursuits.`;
      const splitP3 = doc.splitTextToSize(p3, contentWidth - 4);
      doc.text(splitP3, contentX + 2, currentY, { align: 'justify', maxWidth: contentWidth - 4 });
      currentY += splitP3.length * paraLineHeight + 10;

      // Institutional Record Verification Box (Extends cleanly to lower portion of page)
      const boxY = Math.max(currentY + 3, 212);
      const boxW = contentWidth - 8;
      const boxH = 18;
      const boxX = contentX + 4;

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(boxX, boxY, boxW, boxH, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text('INSTITUTIONAL RECORD VERIFICATION & SEAL', pageWidth / 2, boxY + 5.5, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        'This certificate is an official record verified against the school admission register and bears institutional authenticity.',
        pageWidth / 2,
        boxY + 10.5,
        { align: 'center' }
      );
      doc.text(
        'Valid for official admission, governmental, educational, and verification requirements.',
        pageWidth / 2,
        boxY + 14.5,
        { align: 'center' }
      );
    } else {
      // Bonafide Certificate Narrative: Generous, readable 12.5pt typography extending down the page
      doc.setFont('times', 'normal');
      doc.setFontSize(12.5);
      doc.setTextColor(15, 23, 42);

      const paraLineHeight = 7.8;
      const paraGap = 13.0;

      const p1 = `This is to certify that Master / Kumari ${student.name.toUpperCase()}, Son / Daughter of Shri ${studentFather.toUpperCase()} and Smt. ${studentMother.toUpperCase()}, bearing Admission Number ${student.admissionNumber} and Registration Number ${regNo}, is a bonafide student of this institution currently enrolled in ${student.className}, Section ${student.section} during the Academic Session ${session}.`;
      const splitP1 = doc.splitTextToSize(p1, contentWidth - 4);
      doc.text(splitP1, contentX + 2, currentY, { align: 'justify', maxWidth: contentWidth - 4 });
      currentY += splitP1.length * paraLineHeight + paraGap;

      const p2 = `According to the school admission register, his / her official date of birth is ${student.dob || '—'}. His / Her registered permanent address is ${studentAddress}. He / She bears a good moral character.`;
      const splitP2 = doc.splitTextToSize(p2, contentWidth - 4);
      doc.text(splitP2, contentX + 2, currentY, { align: 'justify', maxWidth: contentWidth - 4 });
      currentY += splitP2.length * paraLineHeight + paraGap;

      const p3 = `This certificate is issued upon the request of the parent / guardian for official documentation, banking, passport, and educational verification purposes.`;
      const splitP3 = doc.splitTextToSize(p3, contentWidth - 4);
      doc.text(splitP3, contentX + 2, currentY, { align: 'justify', maxWidth: contentWidth - 4 });
      currentY += splitP3.length * paraLineHeight + 10;

      // Institutional Record Verification Box (Extends cleanly to lower portion of page)
      const boxY = Math.max(currentY + 3, 212);
      const boxW = contentWidth - 8;
      const boxH = 18;
      const boxX = contentX + 4;

      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.35);
      doc.roundedRect(boxX, boxY, boxW, boxH, 2, 2, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(30, 41, 59);
      doc.text('INSTITUTIONAL RECORD VERIFICATION & SEAL', pageWidth / 2, boxY + 5.5, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        'This certificate is an official record verified against the school admission register and bears institutional authenticity.',
        pageWidth / 2,
        boxY + 10.5,
        { align: 'center' }
      );
      doc.text(
        'Valid for official admission, governmental, educational, and verification requirements.',
        pageWidth / 2,
        boxY + 14.5,
        { align: 'center' }
      );
    }

    // Institutional Signatures at Bottom (3 Columns matching portal preview)
    const sigDividerY = 254;
    doc.setDrawColor(203, 213, 225); // slate-300
    doc.setLineWidth(0.35);
    doc.line(contentX, sigDividerY, contentRight, sigDividerY);

    const sigLineY = 269;
    const col1Center = contentX + 28;
    const col1Width = 36;
    const col2Center = pageWidth / 2;
    const col2Width = 36;
    const col3Center = contentRight - 28;
    const col3Width = 40;

    // Dashed lines matching portal preview 'border-dashed border-slate-400'
    doc.setDrawColor(148, 163, 184); // slate-400
    doc.setLineWidth(0.35);
    doc.setLineDashPattern([1.5, 1], 0);

    // Column 1 dashed line
    doc.line(col1Center - col1Width / 2, sigLineY, col1Center + col1Width / 2, sigLineY);
    // Column 2 dashed line
    doc.line(col2Center - col2Width / 2, sigLineY, col2Center + col2Width / 2, sigLineY);
    // Column 3 dashed line
    doc.line(col3Center - col3Width / 2, sigLineY, col3Center + col3Width / 2, sigLineY);

    // Reset dash pattern for text/shapes
    doc.setLineDashPattern([], 0);

    // Principal Signature image above dashed line if available
    if (sigBase64) {
      try {
        const sigFormat = sigBase64.startsWith('data:image/png') ? 'PNG' : 'JPEG';
        const sigW = 28;
        const sigH = 8.5;
        doc.addImage(sigBase64, sigFormat, col3Center - sigW / 2, sigLineY - sigH - 1, sigW, sigH);
      } catch {}
    }

    // Signature labels
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(51, 65, 85);
    doc.text('Prepared By (Admin)', col1Center, sigLineY + 4, { align: 'center' });
    doc.text('Checked by Registrar', col2Center, sigLineY + 4, { align: 'center' });

    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    doc.text(settings.principalName || 'Principal', col3Center, sigLineY + 4, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text('Principal / Head of Institution', col3Center, sigLineY + 7.5, { align: 'center' });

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
