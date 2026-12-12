import { zipSync, strToU8 } from 'fflate';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import type { ReportTable } from './paymentsDashboard.ts';

export type ExportFormat = 'csv' | 'xlsx' | 'pdf';
export const EXPORT_FORMATS: ExportFormat[] = ['csv', 'xlsx', 'pdf'];

/** Cells starting with = + - @ would run as formulas in Excel; text is prefixed so it stays text. */
const safeText = (v: string | number): string => {
  const s = String(v ?? '');
  return typeof v === 'string' && /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
};

export function toCsv(t: ReportTable): Buffer {
  const cell = (v: string | number) => {
    const s = safeText(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [t.columns, ...t.rows, ...(t.totals ? [t.totals] : [])].map((r) => r.map(cell).join(','));
  return Buffer.from('\uFEFF' + lines.join('\r\n') + '\r\n', 'utf8'); // BOM: Excel opens ₹ and Hindi names correctly
}

const xmlEsc = (s: string) => s.replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]!)).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const colName = (i: number) => String.fromCharCode(65 + i); // reports have at most 10 columns

/** A minimal but valid .xlsx (one sheet, bold header, numbers stay numbers). */
export function toXlsx(t: ReportTable): Buffer {
  const all = [t.columns, ...t.rows, ...(t.totals ? [t.totals] : [])];
  const rowsXml = all.map((row, r) => {
    const bold = r === 0 || (t.totals && r === all.length - 1);
    const cells = row.map((v, c) => {
      const ref = `${colName(c)}${r + 1}`, s = bold ? ' s="1"' : '';
      return typeof v === 'number' && Number.isFinite(v)
        ? `<c r="${ref}"${s}><v>${v}</v></c>`
        : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${xmlEsc(safeText(v))}</t></is></c>`;
    });
    return `<row r="${r + 1}">${cells.join('')}</row>`;
  });
  const widths = t.columns.map((c, i) => Math.min(40, Math.max(c.length, ...t.rows.slice(0, 200).map((r) => String(r[i] ?? '').length)) + 2));
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${rowsXml.join('')}</sheetData></worksheet>`;
  const files = {
    '[Content_Types].xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Payments" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': sheet,
  };
  const zipped = zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
  return Buffer.from(zipped);
}

export function toPdf(t: ReportTable, school: { name?: string; address?: string }, generatedBy: string): Buffer {
  const doc = new jsPDF({ orientation: t.columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const w = doc.internal.pageSize.getWidth();
  doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(11, 42, 91).text(school.name || 'School', 36, 38);
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(60).text(t.title, 36, 56);
  const stamp = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });
  doc.setFontSize(8).setTextColor(110).text(`Generated ${stamp} IST by ${generatedBy}`, w - 36, 56, { align: 'right' });
  // jsPDF's built-in fonts have no ₹ glyph: show "Rs." in the PDF only.
  const rs = (s: string) => s.replace(/₹/g, 'Rs.');
  autoTable(doc, {
    startY: 70,
    head: [t.columns.map(rs)],
    body: t.rows.map((r) => r.map((v) => (typeof v === 'number' ? v.toLocaleString('en-IN') : rs(String(v))))),
    foot: t.totals ? [t.totals.map((v) => (typeof v === 'number' ? v.toLocaleString('en-IN') : rs(String(v))))] : undefined,
    styles: { fontSize: 7.5, cellPadding: 3 },
    headStyles: { fillColor: [11, 42, 91], textColor: 255 },
    footStyles: { fillColor: [238, 242, 250], textColor: [11, 42, 91], fontStyle: 'bold' },
    columnStyles: Object.fromEntries(t.align.map((a, i) => [i, { halign: a === 'r' ? 'right' : 'left' }])),
    margin: { left: 36, right: 36 },
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(8).setTextColor(130).text(`Page ${n}`, w - 36, doc.internal.pageSize.getHeight() - 20, { align: 'right' });
    },
  });
  return Buffer.from(doc.output('arraybuffer'));
}

export const CONTENT_TYPES: Record<ExportFormat, string> = {
  csv: 'text/csv; charset=utf-8',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pdf: 'application/pdf',
};
