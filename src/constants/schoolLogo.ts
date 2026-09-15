import React from 'react';
import { fileUploadService } from '../services/fileUploadService';

/**
 * Dynamically resolves the school logo URL from Cloudflare R2 / Server storage.
 * Strictly avoids any static fallback SVG.
 */
export function getSchoolLogoSrc(schoolLogo?: string): string {
  if (!schoolLogo || typeof schoolLogo !== 'string' || schoolLogo.trim() === '') {
    return '';
  }

  const cleanLogo = schoolLogo.trim();

  // If already a full URL or blob
  if (
    cleanLogo.startsWith('http://') ||
    cleanLogo.startsWith('https://') ||
    cleanLogo.startsWith('data:') ||
    cleanLogo.startsWith('blob:')
  ) {
    return cleanLogo;
  }

  // Dynamic resolution via fileUploadService -> Cloudflare R2 / backend gateway
  return fileUploadService.getFileUrl(cleanLogo);
}

/**
 * Image error handler for dynamic logos.
 * Does NOT inject static SVGs. Hides the failed image and marks parent so clean fallback UI is shown.
 */
export function handleLogoError(e: React.SyntheticEvent<HTMLImageElement>): void {
  const target = e.currentTarget;
  target.style.display = 'none';
  if (target.parentElement) {
    target.parentElement.classList.add('logo-load-failed');
  }
}
