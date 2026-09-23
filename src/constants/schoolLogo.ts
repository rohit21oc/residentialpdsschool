import React from 'react';
import { fileUploadService } from '../services/fileUploadService';

/**
 * Dynamically resolves the school logo URL from Cloudflare R2 / Server storage.
 * Strictly avoids any static fallback SVG.
 */
export function getSchoolLogoSrc(schoolLogo?: any): string {
  if (!schoolLogo) {
    return '';
  }

  let logoString = '';
  if (typeof schoolLogo === 'string') {
    logoString = schoolLogo.trim();
  } else if (typeof schoolLogo === 'object' && schoolLogo !== null) {
    logoString = (schoolLogo.schoolLogo || schoolLogo.logoFileKey || '').toString().trim();
  }

  if (!logoString) {
    return '';
  }

  // If already a full URL or blob
  if (
    logoString.startsWith('http://') ||
    logoString.startsWith('https://') ||
    logoString.startsWith('data:') ||
    logoString.startsWith('blob:')
  ) {
    return logoString;
  }

  // Dynamic resolution via fileUploadService -> Cloudflare R2 / backend gateway
  return fileUploadService.getFileUrl(logoString) || '';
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
