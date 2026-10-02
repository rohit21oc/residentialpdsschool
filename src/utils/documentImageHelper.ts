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
      if (blob.size > 0 && (blob.type.startsWith('image/') || blob.type === 'application/octet-stream')) {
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
        if (dataUrl && dataUrl.startsWith('data:image/')) {
          return dataUrl;
        }
      }
    }
  } catch {
    // Fetch failed or blocked by CORS, proceed to image fallback
  }

  // 2. Secondary browser attempt: If it's a remote URL and direct fetch failed, try backend image proxy
  if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://')) {
    try {
      const proxyUrl = `/api/files/image-proxy?url=${encodeURIComponent(resolvedUrl)}`;
      const res = await fetch(proxyUrl);
      if (res.ok) {
        const blob = await res.blob();
        if (blob.size > 0 && blob.type.startsWith('image/')) {
          const dataUrl = await new Promise<string | null>((resolve) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
          });
          if (dataUrl && dataUrl.startsWith('data:image/')) {
            return dataUrl;
          }
        }
      }
    } catch {
      // proxy fallback failed, continue to image element
    }
  }

  // 3. Tertiary browser attempt: HTML Image element + Canvas rendering
  try {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const loaded = await new Promise<boolean>((resolve) => {
      img.onload = () => resolve(true);
      img.onerror = () => resolve(false);
      img.src = resolvedUrl;
    });

    if (loaded && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        const format = resolvedUrl.toLowerCase().includes('.png') ? 'image/png' : 'image/jpeg';
        return canvas.toDataURL(format, 0.95);
      }
    }
  } catch {
    // Canvas tainted or failed
  }

  return null;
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
        ctx.drawImage(imgElement, 0, 0);
        const src = imgElement.currentSrc || imgElement.src || '';
        const format = src.toLowerCase().includes('.png') ? 'image/png' : 'image/jpeg';
        return canvas.toDataURL(format, 0.95);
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
 */
export async function resolveStudentPhotoBase64(
  student: Student,
  domElementId?: string
): Promise<string | null> {
  // 1. If currently rendered in the DOM, grab the rendered image directly
  if (typeof document !== 'undefined') {
    const elId = domElementId || `admit-card-student-photo-${student.id}`;
    const domImg = document.getElementById(elId) as HTMLImageElement | null;
    const domB64 = captureDomImageAsBase64(domImg);
    if (domB64 && domB64.startsWith('data:image/')) {
      return domB64;
    }
  }

  // 2. Check candidate photo sources
  const candidate =
    student.photo ||
    student.photoFileKey ||
    (student as any).photoUrl ||
    (student as any).avatar;

  if (candidate) {
    const b64 = await getDocumentImageBase64Async(candidate);
    if (b64 && b64.startsWith('data:image/')) {
      return b64;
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
  const [logoBase64, sigBase64] = await Promise.all([
    getDocumentImageBase64Async(settings.schoolLogo || (settings as any).logoFileKey, true),
    getDocumentImageBase64Async(settings.principalSignature),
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

  return { logoBase64, sigBase64, photosMap };
}
