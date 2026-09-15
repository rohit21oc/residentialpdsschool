import React from 'react';
import { fileUploadService } from '../services/fileUploadService';

export const DEFAULT_LOGO_SVG_STRING = `<svg width="400" height="400" viewBox="44 18 312 364" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="shieldGrad" x1="50" y1="20" x2="350" y2="380" gradientUnits="userSpaceOnUse">
      <stop stop-color="#0f172a"/>
      <stop offset="0.5" stop-color="#1e3a8a"/>
      <stop offset="1" stop-color="#172554"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#fef08a"/>
      <stop offset="0.5" stop-color="#f59e0b"/>
      <stop offset="1" stop-color="#b45309"/>
    </linearGradient>
  </defs>
  <path d="M200 24C280 24 350 48 350 110C350 260 200 376 200 376C200 376 50 260 50 110C50 48 120 24 200 24Z" fill="url(#shieldGrad)" stroke="url(#goldGrad)" stroke-width="8" stroke-linejoin="round"/>
  <path d="M200 44C268 44 330 65 330 118C330 245 200 350 200 350C200 350 70 245 70 118C70 65 132 44 200 44Z" stroke="url(#goldGrad)" stroke-width="2" stroke-dasharray="6 4"/>
  <path d="M140 230C165 215 190 220 200 225C210 220 235 215 260 230V150C235 135 210 140 200 145C190 140 165 135 140 150V230Z" fill="white" opacity="0.95"/>
  <path d="M200 145V225" stroke="#1e3a8a" stroke-width="3"/>
  <line x1="152" y1="168" x2="188" y2="162" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="152" y1="184" x2="188" y2="178" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="152" y1="200" x2="188" y2="194" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="212" y1="162" x2="248" y2="168" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="212" y1="178" x2="248" y2="184" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="212" y1="194" x2="248" y2="200" stroke="#1e3a8a" stroke-width="2"/>
  <path d="M200 85C208 98 214 108 210 120C206 128 200 134 200 134C200 134 194 128 190 120C186 108 192 98 200 85Z" fill="url(#goldGrad)"/>
  <circle cx="110" cy="180" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="100" cy="210" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="106" cy="240" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="125" cy="270" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="150" cy="295" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="290" cy="180" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="300" cy="210" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="294" cy="240" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="275" cy="270" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="250" cy="295" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <path d="M100 320L200 305L300 320L285 345L200 332L115 345L100 320Z" fill="url(#goldGrad)"/>
  <text x="200" y="328" text-anchor="middle" font-family="sans-serif" font-size="11.5" font-weight="900" fill="#0f172a" letter-spacing="2">SHEOHAR • ESTD 2012</text>
  <text x="200" y="72" text-anchor="middle" font-family="sans-serif" font-size="12.5" font-weight="800" fill="url(#goldGrad)" letter-spacing="2">RESIDENTIAL PDS PUBLIC SCHOOL</text>
</svg>`;

export const DEFAULT_SCHOOL_LOGO_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(DEFAULT_LOGO_SVG_STRING)}`;

/**
 * Returns a guaranteed valid, non-empty URL or Data URI for the school logo.
 */
export function getSchoolLogoSrc(schoolLogo?: string): string {
  if (!schoolLogo) {
    return DEFAULT_SCHOOL_LOGO_DATA_URI;
  }
  // If set to an invalid student photo or temporary broken reference
  if (
    schoolLogo.includes('students/photos') ||
    schoolLogo.includes('a0d4ed57') ||
    schoolLogo.includes('fake-jpeg')
  ) {
    return fileUploadService.getFileUrl('school/school-logo/6d803721-266e-4895-907b-562d8586e5fd.png') || DEFAULT_SCHOOL_LOGO_DATA_URI;
  }
  const url = fileUploadService.getFileUrl(schoolLogo);
  return url || DEFAULT_SCHOOL_LOGO_DATA_URI;
}

/**
 * Image error handler that immediately fallbacks to the high-resolution vector emblem data URI
 */
export function handleLogoError(e: React.SyntheticEvent<HTMLImageElement>): void {
  const target = e.currentTarget;
  if (target.src !== DEFAULT_SCHOOL_LOGO_DATA_URI) {
    target.src = DEFAULT_SCHOOL_LOGO_DATA_URI;
  }
}
