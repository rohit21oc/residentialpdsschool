import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';
import { Student, TeacherStaff } from '../types';

export async function exportIdCardToPdf(
  elementIdOrStudent: string | any,
  fileNameOrSettings: string | any = 'StudentIDCard.pdf'
): Promise<boolean> {
  try {
    let targetId: string = typeof elementIdOrStudent === 'string' ? elementIdOrStudent : '';
    let fileName = typeof fileNameOrSettings === 'string' ? fileNameOrSettings : 'StudentIDCard.pdf';

    if (typeof elementIdOrStudent === 'object' && elementIdOrStudent !== null) {
      const st = elementIdOrStudent;
      const adm = st.admissionNumber || st.id || 'ADM';
      const cleanName = (st.name || 'Student').replace(/\s+/g, '_');
      fileName = `StudentID_${adm}_${cleanName}.pdf`;
      targetId = `card-${st.id}-front` || `card-${st.id}` || 'parent-child-id-card-preview';
    }

    let element = targetId ? document.getElementById(targetId) : null;
    if (!element) {
      element =
        document.getElementById('parent-child-id-card-preview') ||
        document.getElementById('printable-id-card-view') ||
        document.querySelector('[id$="-front"]') as HTMLElement ||
        document.querySelector('[id*="id-card"]') as HTMLElement;
    }

    if (!element) {
      console.error(`ID Card element not found for PDF export`);
      return false;
    }

    // Capture with crisp HD resolution without choking main browser thread
    const canvas = await html2canvas(element, {
      scale: 2,
      useCORS: true,
      allowTaint: true,
      backgroundColor: null,
      logging: false,
      imageTimeout: 3000,
      onclone: (clonedDoc) => {
        const zoomWrapper = clonedDoc.getElementById('printable-card-zoom-wrapper');
        if (zoomWrapper) {
          zoomWrapper.style.transform = 'none';
        }
        const clonedElement = targetId
          ? clonedDoc.getElementById(targetId)
          : element.id
          ? clonedDoc.getElementById(element.id)
          : null;
        if (clonedElement) {
          clonedElement.style.backgroundColor = 'transparent';
          clonedElement.style.border = 'none';
          clonedElement.style.boxShadow = 'none';
          clonedElement.style.padding = '0px';
          clonedElement.style.margin = '0px';
          clonedElement.style.width = 'max-content';
          clonedElement.style.maxWidth = 'none';
          clonedElement.style.overflow = 'visible';
          clonedElement.style.transform = 'none';
        }
      },
    });

    const imgData = canvas.toDataURL('image/png', 1.0);

    // Standard CR80 card or A4/Letter proportion
    // If element contains both cards side by side:
    const imgWidth = canvas.width;
    const imgHeight = canvas.height;

    // Create PDF matching aspect ratio
    const pdf = new jsPDF({
      orientation: imgWidth > imgHeight ? 'landscape' : 'portrait',
      unit: 'mm',
      format: [imgWidth * 0.264583 / 3, imgHeight * 0.264583 / 3],
      compress: true,
    });

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();

    // 'FAST' = lossless deflate of the image; without it jsPDF embeds raw pixels (tens of MB per card).
    pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight, undefined, 'FAST');
    pdf.save(fileName);
    return true;
  } catch (error) {
    console.error('Error generating ID card PDF:', error);
    return false;
  }
}

export async function exportMultipleCardsToPdf(
  cardContainerIds: string[],
  fileName: string = 'All_Student_ID_Cards.pdf',
  onProgress?: (current: number, total: number) => void
): Promise<boolean> {
  try {
    if (cardContainerIds.length === 0) return false;

    let pdf: jsPDF | null = null;

    for (let i = 0; i < cardContainerIds.length; i++) {
      const id = cardContainerIds[i];
      const element = document.getElementById(id);
      if (!element) continue;

      if (onProgress) {
        onProgress(i + 1, cardContainerIds.length);
      }

      const canvas = await html2canvas(element, {
        scale: 2.5,
        useCORS: true,
        allowTaint: true,
        // White, not transparent: the pages are stored as JPEG (a lossless PNG page is ~7 MB per card).
        backgroundColor: '#ffffff',
        logging: false,
        imageTimeout: 5000,
        onclone: (clonedDoc) => {
          const clonedElement = clonedDoc.getElementById(id);
          if (clonedElement) {
            clonedElement.style.backgroundColor = 'transparent';
            clonedElement.style.border = 'none';
            clonedElement.style.boxShadow = 'none';
            clonedElement.style.padding = '0px';
            clonedElement.style.margin = '0px';
            clonedElement.style.transform = 'none';
          }
        },
      });

      const imgData = canvas.toDataURL('image/jpeg', 0.92);
      const imgWidth = canvas.width;
      const imgHeight = canvas.height;
      const mmWidth = (imgWidth * 0.264583) / 2.5;
      const mmHeight = (imgHeight * 0.264583) / 2.5;

      if (!pdf) {
        pdf = new jsPDF({
          orientation: imgWidth > imgHeight ? 'landscape' : 'portrait',
          unit: 'mm',
          format: [mmWidth, mmHeight],
          compress: true,
        });
        pdf.addImage(imgData, 'JPEG', 0, 0, mmWidth, mmHeight);
      } else {
        pdf.addPage([mmWidth, mmHeight], imgWidth > imgHeight ? 'landscape' : 'portrait');
        pdf.addImage(imgData, 'JPEG', 0, 0, mmWidth, mmHeight);
      }
    }

    if (pdf) {
      pdf.save(fileName);
      return true;
    }
    return false;
  } catch (err) {
    console.error('Failed to export multiple cards PDF', err);
    return false;
  }
}
