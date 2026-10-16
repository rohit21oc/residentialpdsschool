export const BRAND_COLORS = {
  primary: '#0B1F4B',          // Deep Institutional Navy
  primaryDark: '#051437',      // Midnight Navy
  primaryRoyal: '#123B8C',     // Royal Academic Blue
  primaryBright: '#1D5FD1',    // Vibrant Blue
  accentGold: '#D9A441',       // Heritage Gold
  accentGoldLight: '#F3D27A',  // Soft Gold Tint
  surface: '#FFFFFF',          // Pure White
  surfaceSoft: '#F7F9FC',      // Slate Tint Background
  surfaceCard: '#FFFFFF',
  textPrimary: '#101828',      // Slate 900
  textSecondary: '#344054',    // Slate 700
  textMuted: '#667085',        // Slate 500
  borderColor: '#E4E7EC',      // Slate 200
  borderDark: '#D0D5DD',
  success: '#16803C',          // Forest Emerald
  successLight: '#ECFDF3',
  warning: '#B54708',          // Amber
  warningLight: '#FFFAEB',
  error: '#D92D20',            // Crimson
  errorLight: '#FEF3F2',
  info: '#175CD3',
  infoLight: '#EFF8FF',
};

export const SCHOOL_INFO = {
  name: 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
  shortName: 'PDS PUBLIC SCHOOL',
  affiliationNumber: '10030206405',
  schoolCode: 'PDS-7821',
  board: 'CBSE, New Delhi',
  address: 'BRC Near Shahpur Road, Sheohar, Bihar - 843329',
  phone: '+91 9507595491',
  altPhone: '+91 8271676713',
  email: 'residentialpdspublicschool@gmail.com',
  currentSession: '2026-2027',
  canonicalLogoKey: 'school/school-logo/30a46bbd-e5b6-454b-9e47-cb3637a5f2ff.png',
};

/**
 * Resolves a cloud storage file key or URL to a full image URL
 */
export function resolveFileUrl(fileKeyOrUrl?: string, baseUrl = 'https://residentialpdsschool.onrender.com'): string {
  if (!fileKeyOrUrl) {
    return `${baseUrl}/api/files/content?key=${encodeURIComponent(SCHOOL_INFO.canonicalLogoKey)}`;
  }
  const clean = fileKeyOrUrl.trim();
  if (clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('data:')) {
    return clean;
  }
  if (clean.startsWith('/api/files/content')) {
    return `${baseUrl}${clean}`;
  }
  return `${baseUrl}/api/files/content?key=${encodeURIComponent(clean)}`;
}
