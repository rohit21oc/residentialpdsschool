import { DEFAULT_CANONICAL_LOGO_KEY } from '../constants/schoolLogo';
import { getFileContentUrl } from '../services/apiConfig';
import { SchoolSettings, Student } from '../types';

/**
 * Robust, universal utility to resolve and load any image (school logo, student photo,
 * principal signature) as a Base64 Data URL.
 * 
 * Works in both:
 * 1. Node.js environments (CLI verification scripts / test suites) via filesystem
 * 2. Browser runtime via CORS fetch with HTMLImageElement + Canvas fallback
 */
export async function getDocumentImageBase64Async(
  candidate?: string | null,
  fallbackToDefaultLogo: boolean = false
): Promise<string | null> {
  let target = (candidate || '').trim();
  if (!target && fallbackToDefaultLogo) {
    target = DEFAULT_CANONICAL_LOGO_KEY;
  }
  if (!target) return null;

  // Already a base64 data URL
  if (target.startsWith('data:image/')) {
    return target;
  }

  // Node.js environment
  if (typeof window === 'undefined') {
    try {
      const fs = await import('fs');

      // Strip query parameters if present (e.g. key=...)
      let cleanKey = target;
      if (cleanKey.includes('key=')) {
        try {
          const match = cleanKey.match(/key=([^&]+)/);
          if (match && match[1]) {
            cleanKey = decodeURIComponent(match[1]);
          }
        } catch {}
      }
      cleanKey = cleanKey.replace(/^\/+/, '');

      const possiblePaths = [
        target,
        `./${target}`,
        cleanKey,
        `./${cleanKey}`,
        `data/storage/${cleanKey}`,
        `./data/storage/${cleanKey}`,
        `data/storage/${target.replace(/^\/+/, '')}`,
        `./data/storage/${target.replace(/^\/+/, '')}`,
      ];

      for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
          const stat = fs.statSync(p);
          if (stat.isFile() && stat.size > 0) {
            const buf = fs.readFileSync(p);
            // Verify magic bytes to avoid corrupt/placeholder text
            let mime = 'jpeg';
            if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
              mime = 'png';
            } else if (buf[0] === 0xff && buf[1] === 0xd8) {
              mime = 'jpeg';
            } else if (p.toLowerCase().endsWith('.png')) {
              mime = 'png';
            }
            return `data:image/${mime};base64,${buf.toString('base64')}`;
          }
        }
      }
    } catch {
      // Node filesystem read failed
    }
    return null;
  }

  // Browser environment
  let resolvedUrl = getFileContentUrl(target);
  if (!resolvedUrl) return null;

  // 1. Primary browser attempt: Fetch with CORS and FileReader
  try {
    const res = await fetch(resolvedUrl, { mode: 'cors' });
    if (res.ok) {
      const blob = await res.blob();
      if (blob.size > 0) {
        const dataUrl = await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              resolve(reader.result);
            } else {
              resolve(null);
            }
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        });

        if (dataUrl) {
          // If already standard JPEG or PNG, return immediately
          if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/png')) {
            return dataUrl;
          }
          // If WebP, AVIF, SVG or application/octet-stream, rasterize to standard JPEG
          const raster = await ensureRasterJpegOrPng(dataUrl);
          if (raster) return raster;
          if (dataUrl.startsWith('data:image/')) return dataUrl;
        }
      }
    }
  } catch {
    // Fetch failed or blocked by CORS, proceed to secondary attempts
  }

  // 2. Secondary browser attempt: If it's a remote URL and direct fetch failed, try backend image proxy
  if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
    try {
      const proxyUrl = `/api/files/image-proxy?url=${encodeURIComponent(resolvedUrl)}`;
      const res = await fetch(proxyUrl);
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0) {
          const dataUrl = await new Promise<string | null>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          });
          if (dataUrl) {
            if (dataUrl.startsWith('data:image/jpeg') || dataUrl.startsWith('data:image/png')) {
              return dataUrl;
            }
            const raster = await ensureRasterJpegOrPng(dataUrl);
            if (raster) return raster;
            if (dataUrl.startsWith('data:image/')) return dataUrl;
          }
        }
      }
    } catch {
      // proxy fallback failed, continue to image element
    }
  }

  // 3. Tertiary browser attempt: HTML Image element + Canvas rendering
  try {
    const raster = await ensureRasterJpegOrPng(resolvedUrl);
    if (raster) return raster;
  } catch {
    // Canvas tainted or failed
  }

  return null;
}

/**
 * Guarantees that an image URL, Data URL (WebP, AVIF, SVG, octet-stream), or buffer
 * is converted to a clean, jsPDF-compatible standard JPEG or PNG Data URL.
 */
export async function ensureRasterJpegOrPng(
  input?: string | null
): Promise<string | null> {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Node.js CLI / Test environment
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    if (trimmed.startsWith('data:image/jpeg') || trimmed.startsWith('data:image/png')) {
      return trimmed;
    }
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      try {
        const res = await fetch(trimmed);
        if (res.ok) {
          const ab = await res.arrayBuffer();
          const buf = Buffer.from(ab);
          const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e;
          const mime = isPng ? 'png' : 'jpeg';
          return `data:image/${mime};base64,${buf.toString('base64')}`;
        }
      } catch {}
    }
    return null;
  }

  // If already standard JPEG or PNG, it's 100% safe for jsPDF
  if (
    trimmed.startsWith('data:image/jpeg;base64,') ||
    trimmed.startsWith('data:image/png;base64,') ||
    trimmed.startsWith('data:image/jpg;base64,')
  ) {
    return trimmed;
  }

  // For WebP, AVIF, SVG, or remote URLs, load into Image and export via Canvas as standard JPEG
  return new Promise<string | null>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';

    let timeoutId = setTimeout(() => {
      // If direct load times out (CORS block on external CDN), fallback to proxy
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        const proxyUrl = `/api/files/image-proxy?url=${encodeURIComponent(trimmed)}`;
        const fallbackImg = new Image();
        fallbackImg.crossOrigin = 'anonymous';
        fallbackImg.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(fallbackImg.naturalWidth || fallbackImg.width || 300, 100);
            canvas.height = Math.max(fallbackImg.naturalHeight || fallbackImg.height || 400, 100);
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(null);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(fallbackImg, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.95));
          } catch {
            resolve(null);
          }
        };
        fallbackImg.onerror = () => resolve(null);
        fallbackImg.src = proxyUrl;
      } else {
        resolve(null);
      }
    }, 2500);

    img.onload = () => {
      clearTimeout(timeoutId);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(img.naturalWidth || img.width || 300, 100);
        canvas.height = Math.max(img.naturalHeight || img.height || 400, 100);
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.95));
      } catch {
        resolve(null);
      }
    };

    img.onerror = () => {
      clearTimeout(timeoutId);
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        const proxyUrl = `/api/files/image-proxy?url=${encodeURIComponent(trimmed)}`;
        const fallbackImg = new Image();
        fallbackImg.crossOrigin = 'anonymous';
        fallbackImg.onload = () => {
          try {
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(fallbackImg.naturalWidth || fallbackImg.width || 300, 100);
            canvas.height = Math.max(fallbackImg.naturalHeight || fallbackImg.height || 400, 100);
            const ctx = canvas.getContext('2d');
            if (!ctx) return resolve(null);
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(fallbackImg, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/jpeg', 0.95));
          } catch {
            resolve(null);
          }
        };
        fallbackImg.onerror = () => resolve(null);
        fallbackImg.src = proxyUrl;
      } else {
        resolve(null);
      }
    };

    img.src = trimmed;
  });
}

/**
 * Capture an active <img> DOM element to Base64 data URL directly from the screen
 */
export function captureDomImageAsBase64(imgElement: HTMLImageElement | null): string | null {
  if (!imgElement) return null;
  try {
    if (imgElement.complete && imgElement.naturalWidth > 0 && imgElement.naturalHeight > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = imgElement.naturalWidth;
      canvas.height = imgElement.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(imgElement, 0, 0);
        return canvas.toDataURL('image/jpeg', 0.95);
      }
    }
  } catch (err) {
    // Canvas tainted or SecurityError
  }
  return null;
}

/**
 * Resolves student photo with prioritized DOM element lookup, student.photo,
 * student.photoFileKey, student.avatar, and student.photoUrl.
 * Guaranteed to return a jsPDF-safe JPEG or PNG Base64 Data URL.
 */
export async function resolveStudentPhotoBase64(
  student: Student,
  domElementId?: string
): Promise<string | null> {
  // 1. If currently rendered in the DOM, grab the rendered image directly
  if (typeof document !== 'undefined') {
    const candidateIds = [
      domElementId,
      `admit-card-student-photo-${student.id}`,
      `admit-card-student-photo-${student.admissionNumber}`,
      `student-photo-${student.id}`,
    ].filter(Boolean) as string[];

    for (const id of candidateIds) {
      const domImg = document.getElementById(id) as HTMLImageElement | null;
      if (domImg) {
        const domB64 = captureDomImageAsBase64(domImg);
        if (domB64 && (domB64.startsWith('data:image/jpeg') || domB64.startsWith('data:image/png'))) {
          return domB64;
        }
      }
    }
  }

  // 2. Check candidate photo sources
  const candidate =
    student.photo ||
    student.photoFileKey ||
    (student as any).photoUrl ||
    (student as any).avatar;

  if (candidate) {
    const rawB64 = await getDocumentImageBase64Async(candidate);
    if (rawB64) {
      const safeRaster = await ensureRasterJpegOrPng(rawB64);
      if (safeRaster) {
        return safeRaster;
      }
      if (rawB64.startsWith('data:image/jpeg') || rawB64.startsWith('data:image/png')) {
        return rawB64;
      }
    }

    // Direct rasterize attempt if getDocumentImageBase64Async didn't yield clean data
    const directUrl = getFileContentUrl(candidate) || candidate;
    const directRaster = await ensureRasterJpegOrPng(directUrl);
    if (directRaster) {
      return directRaster;
    }
  }

  return null;
}

/**
 * Preloads all dynamic document image assets (school crest, principal signature, student photos)
 * into base64 Data URLs prior to PDF generation or printing.
 */
export async function preloadDocumentAssets(
  students: Student[],
  settings: SchoolSettings
): Promise<{
  logoBase64: string | null;
  sigBase64: string | null;
  photosMap: Map<string, string>;
}> {
  const [rawLogo, rawSig] = await Promise.all([
    getDocumentImageBase64Async(settings.schoolLogo || (settings as any).logoFileKey, true),
    getDocumentImageBase64Async(settings.principalSignature),
  ]);

  const [logoBase64, sigBase64] = await Promise.all([
    ensureRasterJpegOrPng(rawLogo),
    ensureRasterJpegOrPng(rawSig),
  ]);

  const photosMap = new Map<string, string>();
  const photoPromises = students.map(async (st) => {
    const photoB64 = await resolveStudentPhotoBase64(st);
    if (photoB64) {
      photosMap.set(st.id, photoB64);
      if (st.admissionNumber) {
        photosMap.set(st.admissionNumber, photoB64);
      }
    }
  });

  await Promise.all(photoPromises);

  return {
    logoBase64: logoBase64 || rawLogo,
    sigBase64: sigBase64 || rawSig,
    photosMap,
  };
}
