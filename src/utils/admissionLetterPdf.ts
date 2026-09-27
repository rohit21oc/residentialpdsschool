import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { Student, SchoolSettings, StudentFeeProfileData } from '../types';
import { getSchoolLogoSrc } from '../constants/schoolLogo';
import { fileUploadService } from '../services/fileUploadService';

export interface AdmissionLetterPdfParams {
  student: Student;
  settings: SchoolSettings;
  feeProfile: StudentFeeProfileData;
  upiQrCodeDataUrl?: string;
}

/**
 * Converts an image URL into a base64 Data URL using a temporary canvas.
 * Preserves high resolution and returns null if the image fails to load.
 */
async function loadImageAsDataUrl(src: string): Promise<string | null> {
  if (!src) return null;
  if (src.startsWith('data:image/')) return src;
  try {
    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'Anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth || img.width;
          canvas.height = img.naturalHeight || img.height;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0);
            resolve(canvas.toDataURL('image/png', 1.0));
          } else {
            resolve(null);
          }
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => resolve(null);
      img.src = src;
    });
  } catch {
    return null;
  }
}

/**
 * Generates an ultra-sharp, vector-based A4 portrait Admission Letter PDF.
 * Uses native vector text, lines, boxes, and tables (not screenshot/canvas).
 * Guarantees crisp text at 200%-400% zoom with full data across multiple pages.
 */
export async function downloadAdmissionLetterPdf({
  student,
  settings,
  feeProfile,
  upiQrCodeDataUrl,
}: AdmissionLetterPdfParams): Promise<boolean> {
  try {
    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
    });

    const pageWidth = 210;
    const pageHeight = 297;
    const marginX = 14;
    const contentWidth = pageWidth - marginX * 2; // 182mm

    // Pre-load image assets in parallel
    const logoUrl = getSchoolLogoSrc(settings.schoolLogo);
    const photoUrl = student.photo || student.photoFileKey
      ? fileUploadService.getFileUrl(student.photo || student.photoFileKey)
      : null;
    const sigUrl = settings.principalSignature
      ? getSchoolLogoSrc(settings.principalSignature)
      : null;

    const [logoBase64, photoBase64, sigBase64] = await Promise.all([
      logoUrl ? loadImageAsDataUrl(logoUrl) : Promise.resolve(null),
      photoUrl ? loadImageAsDataUrl(photoUrl) : Promise.resolve(null),
      sigUrl ? loadImageAsDataUrl(sigUrl) : Promise.resolve(null),
    ]);

    const payment = settings.paymentOptions || {
      accountHolderName: 'RESIDENTIAL PDS PUBLIC SCHOOL',
      bankName: 'State Bank of India (SBI)',
      accountNumber: '38947291054',
      ifsc: 'SBIN0002124',
      branch: 'Sheohar Main Branch, Collectorate Road, Sheohar',
      upiId: 'residentialpdspublicschool@sbi',
      instructions: 'Please mention Student Admission Number in narration.',
    };

    const schoolName = settings.schoolName || 'RESIDENTIAL PDS PUBLIC SCHOOL';
    const affiliation = `Affiliated to ${settings.affiliatedBoard || 'BSEB'} (CBSE Pattern of Education) • Affiliation Code: ${
      settings.affiliationCode || settings.affiliationNumber || '10030206405'
    } • School Code: ${settings.schoolCode || 'PDS-SHR-6405'}`;
    const address = settings.schoolAddress || 'BRC Near Shahpur Road, Sheohar, Bihar - 843329';
    const contacts = `Phone: ${
      (settings.headerContacts && settings.headerContacts.join(', ')) ||
      settings.contactNumber ||
      '9507595491, 8271676713'
    } • Email: ${settings.email || 'residentialpdspublicschool@gmail.com'}`;

    // Helper: Draw Master School Header on Page 1
    const drawSchoolHeader = (yStart: number) => {
      // School Emblem on left
      const logoSize = 20;
      if (logoBase64) {
        try {
          doc.addImage(logoBase64, 'PNG', marginX, yStart, logoSize, logoSize);
        } catch {
          // fallback placeholder
          doc.setFillColor(15, 23, 42);
          doc.roundedRect(marginX, yStart, logoSize, logoSize, 2, 2, 'F');
        }
      } else {
        doc.setFillColor(15, 23, 42);
        doc.roundedRect(marginX, yStart, logoSize, logoSize, 2, 2, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(255, 255, 255);
        doc.text('PDS', marginX + logoSize / 2, yStart + 12, { align: 'center' });
      }

      // School info text
      const textCenterX = marginX + logoSize + (contentWidth - logoSize) / 2;
      doc.setFont('times', 'bold');
      doc.setFontSize(15);
      doc.setTextColor(15, 23, 42); // slate-900
      doc.text(schoolName.toUpperCase(), textCenterX, yStart + 5.5, { align: 'center' });

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(51, 65, 85); // slate-700
      doc.text(affiliation, textCenterX, yStart + 10.5, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(71, 85, 105);
      doc.text(address, textCenterX, yStart + 14.5, { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.5);
      doc.setTextColor(100, 116, 139);
      doc.text(contacts, textCenterX, yStart + 18.5, { align: 'center' });

      // Double divider line
      const lineY = yStart + 22.5;
      doc.setDrawColor(15, 23, 42);
      doc.setLineWidth(0.6);
      doc.line(marginX, lineY, marginX + contentWidth, lineY);
      doc.setLineWidth(0.2);
      doc.line(marginX, lineY + 1, marginX + contentWidth, lineY + 1);

      return lineY + 4;
    };

    // Helper: Draw Continuation Header on Page 2+
    const drawContinuationHeader = (pageNumber: number) => {
      doc.setFillColor(248, 250, 252);
      doc.rect(marginX, 8, contentWidth, 12, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.rect(marginX, 8, contentWidth, 12, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(15, 23, 42);
      doc.text(`${schoolName} • OFFICIAL ADMISSION DOSSIER (Contd.)`, marginX + 3, 14);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Student: ${student.name} (${student.admissionNumber}) • Class ${student.className}-${student.section}`,
        marginX + contentWidth - 3,
        14,
        { align: 'right' }
      );

      return 24;
    };

    // Draw Master Header
    let currentY = drawSchoolHeader(10);

    // Title Badge
    doc.setFillColor(15, 23, 42);
    doc.roundedRect(marginX, currentY, contentWidth, 9, 1.5, 1.5, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(251, 191, 36); // amber-400
    doc.text('OFFICIAL ADMISSION CONFIRMATION LETTER & FEE DOSSIER', pageWidth / 2, currentY + 5.5, {
      align: 'center',
    });

    currentY += 12;

    // Sub-bar Metadata
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    const issueDate = student.admissionDate || new Date().toLocaleDateString('en-GB');
    doc.text(`Ref No: PDS/ADM/${student.admissionNumber}`, marginX, currentY);
    doc.text(`Academic Session: ${student.academicSession}`, pageWidth / 2, currentY, { align: 'center' });
    doc.text(`Date of Issue: ${issueDate}`, marginX + contentWidth, currentY, { align: 'right' });

    currentY += 4;

    // Formal Salutation & Intro
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`To, Parent / Guardian of ${student.name},`, marginX, currentY);
    currentY += 3.5;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    const guardianAddress = `${student.address || ''}, ${student.city || ''}, ${student.state || ''} - ${student.pincode || ''}`.replace(/^[\s,]+|[\s,]+$/g, '');
    if (guardianAddress) {
      doc.text(guardianAddress, marginX, currentY);
      currentY += 3.5;
    }

    const introText = `We take immense pleasure in confirming the official admission of your ward, ${student.name.toUpperCase()}, into ${student.className} (Section ${student.section}) for Academic Session ${student.academicSession}. Permanent institutional admission credentials have been assigned. Verified particulars and applicable fee schedules are detailed below.`;
    const introLines = doc.splitTextToSize(introText, contentWidth);
    doc.text(introLines, marginX, currentY);
    currentY += introLines.length * 3.2 + 2;

    // ==========================================
    // SECTION A: Candidate Enrolment Particulars
    // ==========================================
    const hasPhoto = Boolean(photoBase64);
    const tableWidth = hasPhoto ? contentWidth - 28 : contentWidth; // leave room for candidate photo

    autoTable(doc, {
      startY: currentY,
      margin: { left: marginX, right: marginX },
      tableWidth: tableWidth,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7,
        cellPadding: 1.5,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      head: [
        [
          {
            content: 'SECTION A: CANDIDATE ENROLMENT PARTICULARS',
            colSpan: 4,
            styles: {
              fillColor: [15, 23, 42],
              textColor: [255, 255, 255],
              fontStyle: 'bold',
              fontSize: 7.5,
            },
          },
        ],
      ],
      body: [
        [
          { content: 'Official Admission No.', styles: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 32 } },
          { content: String(student.admissionNumber), styles: { fontStyle: 'bold', textColor: [30, 64, 175], cellWidth: hasPhoto ? 44 : 59 } },
          { content: 'Registration Code', styles: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 32 } },
          { content: String(student.registrationNumber || 'N/A'), styles: { cellWidth: hasPhoto ? 46 : 59 } },
        ],
        [
          { content: 'Candidate Full Name', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: student.name.toUpperCase(), styles: { fontStyle: 'bold' } },
          { content: 'Class & Section', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: `${student.className} — Sec ${student.section} (Roll: ${student.rollNumber || 'N/A'})`, styles: { fontStyle: 'bold' } },
        ],
        [
          { content: 'Date of Birth & Gender', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: `${student.dob} • ${student.gender}` },
          { content: 'Social Category & Blood', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: `${student.category || 'GENERAL'} • ${student.bloodGroup || 'O+'}` },
        ],
        [
          { content: 'Father / Guardian', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: `${student.fatherName || student.parentName || 'N/A'} (${student.fatherOccupation || 'Guardian'})` },
          { content: "Mother's Name", styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: `${student.motherName || 'N/A'} (${student.motherOccupation || 'Homemaker'})` },
        ],
        [
          { content: 'Registered Mobile', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: String(student.parentPhone || student.fatherMobile || student.mobile || 'N/A'), styles: { fontStyle: 'bold' } },
          { content: 'Date of Admission', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: String(student.admissionDate || 'N/A') },
        ],
        [
          { content: 'Transport & Hostel', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          {
            content: `${student.transportRequired ? `Bus: Route ${student.transportRouteId || 'N/A'} (${student.transportStopName || 'Assigned'})` : 'Day Scholar (No Bus)'} • ${student.hostelRequired ? `Hostel: ${student.hostelName || 'Campus'} (Rm ${student.hostelRoomId || 'N/A'}, Bed ${student.hostelBedNumber || 'N/A'})` : 'Resides at Home'}`,
            colSpan: 3,
          },
        ],
      ],
    });

    const finalYSectionA = (doc as any).lastAutoTable.finalY;

    // Draw Candidate Photo Box on right side if photo exists
    if (hasPhoto && photoBase64) {
      const photoX = marginX + contentWidth - 25;
      const photoY = currentY;
      const photoWidth = 25;
      const photoHeight = finalYSectionA - currentY;

      doc.setFillColor(248, 250, 252);
      doc.rect(photoX, photoY, photoWidth, photoHeight, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(photoX, photoY, photoWidth, photoHeight, 'S');

      try {
        const imgH = photoHeight - 6;
        const imgW = Math.min(photoWidth - 3, imgH * 0.8);
        const imgX = photoX + (photoWidth - imgW) / 2;
        doc.addImage(photoBase64, 'JPEG', imgX, photoY + 1.5, imgW, imgH);
      } catch {
        // Ignore image draw failure
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(100, 116, 139);
      doc.text('CANDIDATE PHOTO', photoX + photoWidth / 2, photoY + photoHeight - 1.5, { align: 'center' });
    }

    currentY = finalYSectionA + 4;

    // ==========================================
    // SECTION B: Applicable Fee Structure & Schedule
    // ==========================================
    const activeHeads = feeProfile.feeHeads.filter((h) => h.selected);
    const oneTimeHeads = activeHeads.filter((h) => h.category === 'ONE_TIME' || (h.frequency as string) === 'One Time');
    const monthlyHeads = activeHeads.filter((h) => h.category === 'MONTHLY' || (h.frequency as string) === 'Monthly' || h.category === 'FACILITY');
    const yearlyHeads = activeHeads.filter((h) => !oneTimeHeads.includes(h) && !monthlyHeads.includes(h));

    const feeTableBody: any[] = [];
    let sNo = 1;

    if (oneTimeHeads.length > 0) {
      feeTableBody.push([
        {
          content: '1. ONE-TIME ONBOARDING & ADMISSION CHARGES (Payable at Admission)',
          colSpan: 5,
          styles: { fontStyle: 'bold', fillColor: [239, 246, 255], textColor: [30, 58, 138] },
        },
      ]);
      oneTimeHeads.forEach((h) => {
        feeTableBody.push([
          { content: String(sNo++), styles: { halign: 'center' } },
          { content: h.head, styles: { fontStyle: 'bold' } },
          { content: h.category },
          { content: h.frequency },
          { content: `₹${Number(h.amount).toLocaleString('en-IN')}`, styles: { halign: 'right', fontStyle: 'bold' } },
        ]);
      });
    }

    if (monthlyHeads.length > 0) {
      feeTableBody.push([
        {
          content: '2. MONTHLY RECURRING TUITION & FACILITY CHARGES (Payable by 10th Monthly)',
          colSpan: 5,
          styles: { fontStyle: 'bold', fillColor: [236, 253, 245], textColor: [6, 95, 70] },
        },
      ]);
      monthlyHeads.forEach((h) => {
        feeTableBody.push([
          { content: String(sNo++), styles: { halign: 'center' } },
          { content: h.head, styles: { fontStyle: 'bold' } },
          { content: h.category },
          { content: h.frequency },
          { content: `₹${Number(h.amount).toLocaleString('en-IN')}`, styles: { halign: 'right', fontStyle: 'bold' } },
        ]);
      });
    }

    if (yearlyHeads.length > 0) {
      feeTableBody.push([
        {
          content: '3. ANNUAL / EXAMINATION & ASSESSMENT CHARGES (Periodic Dues)',
          colSpan: 5,
          styles: { fontStyle: 'bold', fillColor: [250, 245, 255], textColor: [107, 33, 168] },
        },
      ]);
      yearlyHeads.forEach((h) => {
        feeTableBody.push([
          { content: String(sNo++), styles: { halign: 'center' } },
          { content: h.head, styles: { fontStyle: 'bold' } },
          { content: h.category },
          { content: h.frequency },
          { content: `₹${Number(h.amount).toLocaleString('en-IN')}`, styles: { halign: 'right', fontStyle: 'bold' } },
        ]);
      });
    }

    autoTable(doc, {
      startY: currentY,
      margin: { left: marginX, right: marginX },
      tableWidth: contentWidth,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7,
        cellPadding: 1.5,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      head: [
        [
          {
            content: `SECTION B: APPLICABLE FEE BLUEPRINT & SCHEDULE (${student.academicSession})`,
            colSpan: 5,
            styles: {
              fillColor: [15, 23, 42],
              textColor: [255, 255, 255],
              fontStyle: 'bold',
              fontSize: 7.5,
            },
          },
        ],
        [
          { content: 'S.No.', styles: { halign: 'center', fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 14 } },
          { content: 'Fee Head / Particulars', styles: { fillColor: [241, 245, 249], fontStyle: 'bold' } },
          { content: 'Category', styles: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 30 } },
          { content: 'Billing Schedule', styles: { fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 30 } },
          { content: 'Amount (₹)', styles: { halign: 'right', fillColor: [241, 245, 249], fontStyle: 'bold', cellWidth: 32 } },
        ],
      ],
      body: feeTableBody,
      foot: [
        [
          { content: 'ONE-TIME ADMISSION DUES PAYABLE AT ADMISSION:', colSpan: 4, styles: { halign: 'right', fontStyle: 'bold' } },
          { content: `₹${feeProfile.totalOneTimeFee.toLocaleString('en-IN')}`, styles: { halign: 'right', fontStyle: 'bold', textColor: [30, 64, 175] } },
        ],
        [
          { content: 'REGULAR MONTHLY PAYABLE AMOUNT:', colSpan: 4, styles: { halign: 'right', fontStyle: 'bold', fillColor: [236, 253, 245] } },
          { content: `₹${feeProfile.monthlyPayableAmount.toLocaleString('en-IN')} / mo`, styles: { halign: 'right', fontStyle: 'bold', textColor: [6, 95, 70], fillColor: [236, 253, 245] } },
        ],
        [
          { content: 'TOTAL APPLICABLE ANNUAL COMMITMENT:', colSpan: 4, styles: { halign: 'right', fontStyle: 'bold', fillColor: [241, 245, 249] } },
          { content: `₹${feeProfile.totalApplicableFee.toLocaleString('en-IN')}`, styles: { halign: 'right', fontStyle: 'bold', textColor: [15, 23, 42], fillColor: [241, 245, 249] } },
        ],
      ],
    });

    currentY = (doc as any).lastAutoTable.finalY + 4;

    // Check if remaining sections need a clean new page
    // We need at least 70mm for Bank/UPI, Portal credentials, and Signatures
    if (currentY > 215) {
      doc.addPage();
      currentY = drawContinuationHeader(2);
    }

    // ==========================================
    // SECTION C: Official Fee Payment Coordinates
    // ==========================================
    const hasUpiQr = Boolean(upiQrCodeDataUrl);
    const bankBoxWidth = hasUpiQr ? contentWidth - 42 : contentWidth;

    // Bank Details Table
    autoTable(doc, {
      startY: currentY,
      margin: { left: marginX, right: marginX },
      tableWidth: bankBoxWidth,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7,
        cellPadding: 1.5,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      head: [
        [
          {
            content: 'SECTION C: INSTITUTIONAL BANK REMITTANCE COORDINATES',
            colSpan: 2,
            styles: {
              fillColor: [15, 23, 42],
              textColor: [255, 255, 255],
              fontStyle: 'bold',
              fontSize: 7.5,
            },
          },
        ],
      ],
      body: [
        [
          { content: 'Account Holder Name', styles: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 38 } },
          { content: payment.accountHolderName.toUpperCase(), styles: { fontStyle: 'bold' } },
        ],
        [
          { content: 'Bank Name & Branch', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: `${payment.bankName} (${payment.branch || 'Main Branch'})` },
        ],
        [
          { content: 'Account Number', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: payment.accountNumber, styles: { fontStyle: 'bold', textColor: [30, 64, 175], fontSize: 8 } },
        ],
        [
          { content: 'IFSC Code', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: payment.ifsc, styles: { fontStyle: 'bold', fontSize: 8 } },
        ],
        [
          { content: 'Payment Instructions', styles: { fontStyle: 'bold', fillColor: [248, 250, 252] } },
          { content: payment.instructions || 'Please mention Student Admission Number in transaction narration.' },
        ],
      ],
    });

    const finalYBank = (doc as any).lastAutoTable.finalY;

    // Draw UPI Box on right side
    if (hasUpiQr && upiQrCodeDataUrl) {
      const upiX = marginX + contentWidth - 38;
      const upiY = currentY;
      const upiWidth = 38;
      const upiHeight = finalYBank - currentY;

      doc.setFillColor(248, 250, 252);
      doc.rect(upiX, upiY, upiWidth, upiHeight, 'F');
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.2);
      doc.rect(upiX, upiY, upiWidth, upiHeight, 'S');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.5);
      doc.setTextColor(15, 23, 42);
      doc.text('INSTANT UPI SCAN & PAY', upiX + upiWidth / 2, upiY + 3.5, { align: 'center' });

      try {
        const qrSize = Math.min(22, upiHeight - 11);
        const qrX = upiX + (upiWidth - qrSize) / 2;
        doc.addImage(upiQrCodeDataUrl, 'PNG', qrX, upiY + 4.5, qrSize, qrSize);
      } catch {
        // Ignore QR draw error
      }

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(6, 95, 70);
      doc.text(payment.upiId, upiX + upiWidth / 2, upiY + upiHeight - 3, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(5);
      doc.setTextColor(100, 116, 139);
      doc.text('GPay • PhonePe • Paytm • BHIM', upiX + upiWidth / 2, upiY + upiHeight - 1, { align: 'center' });
    }

    currentY = finalYBank + 3;

    // ==========================================
    // SECTION D: Student & Parent Portal Credentials
    // ==========================================
    autoTable(doc, {
      startY: currentY,
      margin: { left: marginX, right: marginX },
      tableWidth: contentWidth,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 7,
        cellPadding: 1.5,
        textColor: [15, 23, 42],
        lineColor: [203, 213, 225],
        lineWidth: 0.2,
      },
      head: [
        [
          {
            content: 'SECTION D: INSTITUTIONAL ERP PORTAL ACCESS & DIRECTIVES',
            colSpan: 4,
            styles: {
              fillColor: [15, 23, 42],
              textColor: [255, 255, 255],
              fontStyle: 'bold',
              fontSize: 7.5,
            },
          },
        ],
      ],
      body: [
        [
          { content: 'Student Portal User ID:', styles: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 38 } },
          { content: `${student.admissionNumber} (Password: ${student.dob})`, styles: { fontStyle: 'bold' } },
          { content: 'Parent Portal User ID:', styles: { fontStyle: 'bold', fillColor: [248, 250, 252], cellWidth: 38 } },
          { content: `${student.parentPhone || student.fatherMobile || 'Registered Mobile'} (Password: PDS123)`, styles: { fontStyle: 'bold' } },
        ],
        [
          {
            content: 'Mandatory Institutional Directives & Terms:\n1. Regular monthly dues must be cleared by the 10th of every month. A late fee is applicable post the due date.\n2. Admission is provisional subject to physical verification of original Transfer Certificate (TC) and Birth Certificate.\n3. Minimum 75% biometric/digital attendance is mandatory as per institutional and board compliance.\n4. Opting out of transport or hostel facility requires a written notice 30 days in advance.',
            colSpan: 4,
            styles: { fontSize: 6.5, textColor: [71, 85, 105], cellPadding: 2 },
          },
        ],
      ],
    });

    currentY = (doc as any).lastAutoTable.finalY + 4;

    // Check if signatures have enough room (need ~26mm)
    if (currentY > 260) {
      doc.addPage();
      currentY = drawContinuationHeader((doc as any).getNumberOfPages());
    }

    // ==========================================
    // SECTION E: Signatures & Institutional Endorsement
    // ==========================================
    const sigColWidth = contentWidth / 3;
    const sigBoxY = currentY + 12;

    // Parent Signature
    doc.setDrawColor(100, 116, 139);
    doc.setLineWidth(0.3);
    doc.line(marginX + 6, sigBoxY, marginX + sigColWidth - 6, sigBoxY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('Parent / Guardian Signature', marginX + sigColWidth / 2, sigBoxY + 3.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text('I accept institutional rules & fee structure', marginX + sigColWidth / 2, sigBoxY + 6.5, { align: 'center' });

    // Accounts Signature
    const col2X = marginX + sigColWidth;
    doc.line(col2X + 6, sigBoxY, col2X + sigColWidth - 6, sigBoxY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text('Accounts & Admission Incharge', col2X + sigColWidth / 2, sigBoxY + 3.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Fees & Dossier Verification', col2X + sigColWidth / 2, sigBoxY + 6.5, { align: 'center' });

    // Principal Signature
    const col3X = marginX + sigColWidth * 2;
    if (sigBase64) {
      try {
        doc.addImage(sigBase64, 'PNG', col3X + sigColWidth / 2 - 12, sigBoxY - 9, 24, 8);
      } catch {
        // Ignore signature image draw failure
      }
    }
    doc.line(col3X + 6, sigBoxY, col3X + sigColWidth - 6, sigBoxY);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(15, 23, 42);
    doc.text(settings.principalName || 'Principal / Head of Institution', col3X + sigColWidth / 2, sigBoxY + 3.5, { align: 'center' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(100, 116, 139);
    doc.text(schoolName, col3X + sigColWidth / 2, sigBoxY + 6.5, { align: 'center' });

    // Add page numbers and document verification footer to ALL pages
    const totalPages = (doc as any).getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      doc.setPage(p);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.2);
      doc.line(marginX, pageHeight - 10, marginX + contentWidth, pageHeight - 10);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6);
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Official Institutional Admission Document • Generated on ${new Date().toLocaleString('en-IN')} • Residential PDS Public School`,
        marginX,
        pageHeight - 6.5
      );
      doc.text(`Page ${p} of ${totalPages}`, marginX + contentWidth, pageHeight - 6.5, { align: 'right' });
    }

    const safeFileName = `Admission_Letter_${student.admissionNumber}_${student.name.replace(/[^a-zA-Z0-9]/g, '_')}.pdf`;
    doc.save(safeFileName);
    return true;
  } catch (error) {
    console.error('Error generating vector admission letter PDF:', error);
    return false;
  }
}
