import html2canvas from 'html2canvas-pro';
import { jsPDF } from 'jspdf';

/**
 * Exports the A4 Dual-Slip Fee Receipt to a high-resolution, sharp PDF.
 * Specifically scaled for A4 paper dimensions (210mm x 297mm).
 */
export async function exportReceiptToPdf(
  elementId: string,
  fileName: string = 'FeeReceipt.pdf'
): Promise<boolean> {
  try {
    const element = document.getElementById(elementId);
    if (!element) {
      console.error(`[ReceiptPdfExporter] Element with id "${elementId}" not found`);
      return false;
    }

    // Capture with high 3x pixel ratio for razor-sharp typography and borders
    const canvas = await html2canvas(element, {
      scale: 3,
      useCORS: true,
      allowTaint: true,
      backgroundColor: '#ffffff',
      logging: false,
      onclone: (clonedDoc) => {
        const clonedElement = clonedDoc.getElementById(elementId);
        if (clonedElement) {
          clonedElement.style.boxShadow = 'none';
          clonedElement.style.border = 'none';
          clonedElement.style.width = '794px'; // 210mm @ 96 DPI
          clonedElement.style.margin = '0 auto';
          clonedElement.style.background = '#ffffff';
        }
      },
    });

    const imgData = canvas.toDataURL('image/png', 1.0);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pdfPageWidth = 210;
    const pdfPageHeight = 297;
    const marginMm = 8;
    const contentWidthMm = pdfPageWidth - marginMm * 2;
    const contentHeightMm = (canvas.height * contentWidthMm) / canvas.width;

    // Draw sharp image on A4 page
    pdf.addImage(
      imgData,
      'PNG',
      marginMm,
      marginMm,
      contentWidthMm,
      Math.min(contentHeightMm, pdfPageHeight - marginMm * 2),
      undefined,
      'FAST'
    );

    const safeFileName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
    pdf.save(safeFileName);
    return true;
  } catch (error) {
    console.error('[ReceiptPdfExporter] Error generating Receipt PDF:', error);
    return false;
  }
}
