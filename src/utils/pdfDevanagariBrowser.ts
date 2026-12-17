/**
 * Browser side of pdfDevanagari.ts: loads Noto Sans Devanagari (SIL Open Font License) from files bundled with the
 * app, so Hindi prints the same on every computer, online or offline. Imported only when a document really contains
 * Devanagari (see ensureBrowserDevanagari), so other pages never download the fonts.
 */
import devaRegular from '@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-400-normal.woff2?url';
import devaBold from '@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-devanagari-700-normal.woff2?url';
import latinRegular from '@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-latin-400-normal.woff2?url';
import latinBold from '@fontsource/noto-sans-devanagari/files/noto-sans-devanagari-latin-700-normal.woff2?url';
import { setDevanagariProvider } from './pdfDevanagari';

let loading: Promise<void> | null = null;

function loadFonts(): Promise<void> {
  if (!loading) {
    const faces: Array<[string, string, string]> = [
      ['PdsNotoDevanagari', devaRegular, '400'],
      ['PdsNotoDevanagari', devaBold, '700'],
      ['PdsNotoLatin', latinRegular, '400'],
      ['PdsNotoLatin', latinBold, '700'],
    ];
    loading = Promise.all(
      faces.map(async ([family, url, weight]) => {
        const face = new FontFace(family, `url(${url}) format('woff2')`, { weight });
        await face.load();
        document.fonts.add(face);
      })
    ).then(() => undefined);
    // A failed load must not be remembered, so the next export can try again.
    loading.catch(() => { loading = null; });
  }
  return loading;
}

setDevanagariProvider({
  createCanvas(width, height) {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    return c;
  },
  ensureFonts: loadFonts,
});
