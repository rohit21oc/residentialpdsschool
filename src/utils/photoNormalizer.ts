/**
 * Turns whatever the office picks as a student / staff photo into a small JPEG the server always accepts.
 *
 * Accepted: JPG, JPEG, PNG, WEBP, GIF, BMP, JFIF, AVIF (and HEIC where the browser can open it, e.g. Safari),
 * and PDF (the first page becomes the photo, for photos that were scanned to PDF).
 *
 * Why: phone photos are often large, some files come with an empty or unusual type (image/jpg, image/heic,
 * .jfif), and the server only stores JPEG/PNG/WEBP photos up to 5 MB. Before, such files were refused or
 * saved as something the browser could not show, so the photo "did not come". Converting every photo to
 * a resized JPEG in the browser avoids all of that.
 */

/** For <input type="file" accept=...> on photo pickers. */
export const PHOTO_ACCEPT =
  'image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.jfif,.avif,.heic,.heif,.pdf,application/pdf';

/** Shown under photo pickers. */
export const PHOTO_FORMATS_LABEL = 'JPG, JPEG, PNG, WEBP or PDF';

const MAX_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_SIDE = 1200;
const JPEG_QUALITY = 0.88;

export function isPdfFile(file: File): boolean {
  return file.type.toLowerCase() === 'application/pdf' || /\.pdf$/i.test(file.name);
}

function baseName(name: string): string {
  return (name || 'photo').replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '-').slice(0, 60) || 'photo';
}

function canvasToJpeg(canvas: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('The photo could not be prepared. Please try a JPG or PNG file.'));
          return;
        }
        resolve(new File([blob], `${baseName(name)}.jpg`, { type: 'image/jpeg', lastModified: Date.now() }));
      },
      'image/jpeg',
      JPEG_QUALITY
    );
  });
}

/** Draws a decoded image onto a white canvas no larger than MAX_SIDE on its longest side. */
function drawScaled(source: CanvasImageSource, width: number, height: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The photo could not be prepared on this device.');
  ctx.fillStyle = '#ffffff'; // transparent PNG backgrounds become white, not black
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('unreadable'));
    };
    img.src = url;
  });
}

async function imageToJpeg(file: File): Promise<File> {
  // createImageBitmap also honours the photo's EXIF rotation in current browsers
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' } as any);
      const canvas = drawScaled(bitmap, bitmap.width, bitmap.height);
      bitmap.close?.();
      return canvasToJpeg(canvas, file.name);
    } catch {
      // fall back to <img> below
    }
  }
  try {
    const img = await loadImage(file);
    return canvasToJpeg(drawScaled(img, img.naturalWidth, img.naturalHeight), file.name);
  } catch {
    const isHeic = /\.(heic|heif)$/i.test(file.name) || /heic|heif/i.test(file.type);
    throw new Error(
      isHeic
        ? 'This browser cannot open HEIC (iPhone) photos. Please choose a JPG or PNG, or set the iPhone camera to "Most Compatible".'
        : 'This file could not be opened as a photo. Please choose a JPG, JPEG, PNG, WEBP or PDF file.'
    );
  }
}

async function pdfFirstPageToJpeg(file: File): Promise<File> {
  try {
    const pdfjs = await import('pdfjs-dist');
    if (!pdfjs.GlobalWorkerOptions.workerPort) {
      // Vite bundles the pdf.js worker as its own module worker
      const PdfWorker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?worker')).default;
      pdfjs.GlobalWorkerOptions.workerPort = new PdfWorker();
    }
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const page = await doc.getPage(1);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(3, MAX_SIDE / Math.max(base.width, base.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    await doc.destroy();
    return canvasToJpeg(canvas, file.name);
  } catch (err: any) {
    console.warn('[photoNormalizer] PDF could not be rendered:', err);
    if (/password/i.test(String(err?.message || err?.name || ''))) {
      throw new Error('This PDF is password protected. Please choose a photo or an unlocked PDF.');
    }
    throw new Error('This PDF could not be opened. Please choose a JPG or PNG photo.');
  }
}

/**
 * Returns a resized JPEG (max 1200 px) for any supported photo or PDF.
 * Throws an Error with a message that can be shown to the user.
 */
export async function normalizePhotoFile(file: File): Promise<File> {
  if (!file || file.size === 0) throw new Error('The selected file is empty. Please choose another photo.');
  if (file.size > MAX_INPUT_BYTES) throw new Error('The file is larger than 25 MB. Please choose a smaller photo.');
  return isPdfFile(file) ? pdfFirstPageToJpeg(file) : imageToJpeg(file);
}
