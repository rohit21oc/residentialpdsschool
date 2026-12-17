/**
 * Hindi (Devanagari) text for jsPDF.
 *
 * jsPDF's built-in fonts have no Devanagari glyphs, and even an embedded TTF is drawn one code point at a time
 * with no shaping, which breaks matras (ि), conjuncts (क्ष, त्र, ज्ञ) and reph. The browser's text engine shapes
 * Devanagari correctly, so text that contains Devanagari is drawn on a canvas with Noto Sans Devanagari (embedded in
 * the app, no network needed) and placed into the PDF as a sharp, high-resolution image. Text without Devanagari
 * stays normal vector text, so English-only documents are unchanged.
 */

export const hasDevanagari = (s: unknown): boolean => /[\u0900-\u097F\uA8E0-\uA8FF\u1CD0-\u1CFF]/.test(String(s ?? ''));

export interface TextCanvas {
  width: number;
  height: number;
  getContext(type: '2d'): any;
  toDataURL(type?: string): string;
}

export interface DevanagariProvider {
  createCanvas(width: number, height: number): TextCanvas;
  /** Makes sure Noto Sans Devanagari is available to the canvas (browser: loads the bundled font files). */
  ensureFonts(): Promise<void>;
}

let provider: DevanagariProvider | null = null;
export const setDevanagariProvider = (p: DevanagariProvider | null) => { provider = p; };
export const hasDevanagariProvider = () => provider !== null;

/** Family names the provider registers: Devanagari glyphs, then Latin (letters, digits, punctuation). */
export const PDF_FONT_STACK = "'PdsNotoDevanagari', 'PdsNotoLatin', 'Noto Sans Devanagari', Arial, sans-serif";

/** Rendering sharpness: pixels per millimetre of PDF page (12 ≈ 305 dpi). */
const PX_PER_MM = 12;
const PT_TO_MM = 25.4 / 72;
/** jsPDF-autotable line pitch is font size × this factor. */
export const LINE_HEIGHT_FACTOR = 1.15;

export async function prepareDevanagari(texts: Iterable<unknown>): Promise<void> {
  for (const t of texts) {
    if (hasDevanagari(t)) {
      if (provider) await provider.ensureFonts();
      return;
    }
  }
}

const fontCss = (fontPt: number, bold: boolean) => `${bold ? 700 : 400} ${(fontPt * PT_TO_MM * PX_PER_MM).toFixed(2)}px ${PDF_FONT_STACK}`;

let measureCtx: any = null;
const measurer = () => {
  if (!measureCtx) measureCtx = provider?.createCanvas(8, 8).getContext('2d');
  return measureCtx;
};

/** Grapheme clusters, so a matra or conjunct is never separated from its consonant when a long word must break. */
function clusters(word: string): string[] {
  const Seg = (Intl as any).Segmenter;
  if (Seg) return Array.from(new Seg('hi', { granularity: 'grapheme' }).segment(word), (s: any) => s.segment as string);
  const out: string[] = [];
  for (const ch of Array.from(word)) {
    if (out.length && /[\p{M}\u200c\u200d]/u.test(ch)) out[out.length - 1] += ch;
    else if (out.length && /\u094d$/.test(out[out.length - 1])) out[out.length - 1] += ch; // after a virama
    else out.push(ch);
  }
  return out;
}

/** Word-wraps one paragraph to `maxPx`, never splitting a cluster. */
export function wrapParagraph(measure: (s: string) => number, text: string, maxPx: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  const push = () => { if (line) lines.push(line); line = ''; };
  for (const w of words) {
    const tryLine = line ? `${line} ${w}` : w;
    if (measure(tryLine) <= maxPx) { line = tryLine; continue; }
    push();
    if (measure(w) <= maxPx) { line = w; continue; }
    // One word wider than the cell: break between clusters.
    let piece = '';
    for (const c of clusters(w)) {
      if (piece && measure(piece + c) > maxPx) { lines.push(piece); piece = c; } else piece += c;
    }
    line = piece;
  }
  push();
  return lines.length ? lines : [''];
}

export interface TextStyle {
  fontPt: number;
  bold?: boolean;
  color?: [number, number, number];
  align?: 'left' | 'center' | 'right';
}

/** The lines `text` wraps to inside `widthMm`, using exactly the font that is drawn. Honours explicit "\n". */
export function wrapForWidth(text: string, widthMm: number, style: TextStyle): string[] {
  const ctx = measurer();
  if (!ctx) return String(text).split('\n');
  ctx.font = fontCss(style.fontPt, !!style.bold);
  const maxPx = widthMm * PX_PER_MM;
  return String(text).split('\n').flatMap((p) => wrapParagraph((s) => ctx.measureText(s).width, p, maxPx));
}

export interface TextImage {
  dataUrl: string;
  widthMm: number;
  heightMm: number;
}

/**
 * Draws already-wrapped lines into a transparent PNG, `widthMm` wide, one line per `fontPt × 1.15` row. Returns null
 * when no canvas provider is installed (the caller then falls back to plain jsPDF text).
 */
export function renderLinesImage(lines: string[], widthMm: number, style: TextStyle): TextImage | null {
  if (!provider || !lines.length) return null;
  const fontMm = style.fontPt * PT_TO_MM;
  const pitchMm = fontMm * LINE_HEIGHT_FACTOR;
  const w = Math.max(1, Math.ceil(widthMm * PX_PER_MM));
  const h = Math.max(1, Math.ceil(lines.length * pitchMm * PX_PER_MM));
  const canvas = provider.createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  const [r, g, b] = style.color || [0, 0, 0];
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.font = fontCss(style.fontPt, !!style.bold);
  ctx.textBaseline = 'alphabetic';
  const align = style.align || 'center';
  ctx.textAlign = align;
  const x = align === 'center' ? w / 2 : align === 'right' ? w : 0;
  lines.forEach((line, i) => {
    // Baseline sits a little below the middle of the line's row so tall Devanagari ascenders and the
    // descenders of ु ृ ् and conjuncts both fit inside the row.
    const baseline = (i * pitchMm + pitchMm * 0.5 + fontMm * 0.3) * PX_PER_MM;
    ctx.fillText(line, x, baseline);
  });
  return { dataUrl: canvas.toDataURL('image/png'), widthMm: w / PX_PER_MM, heightMm: h / PX_PER_MM };
}
