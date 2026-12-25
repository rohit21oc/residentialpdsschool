/** Who signs an admit card, taken from the existing School Settings. No browser / React imports. */
import type { SchoolSettings } from '../types';

export const ADMIT_CARD_DESIGNATION = 'Controller of Examinations';

/**
 * The Controller of Examinations signature; the school's authorized signature when the Controller's
 * has not been uploaded. Empty when neither is configured.
 */
export function admitCardSignatureSource(settings: SchoolSettings): string {
  return (
    settings.examControllerSignature ||
    settings.examControllerSignatureFileKey ||
    settings.principalSignature ||
    settings.principalSignatureFileKey ||
    ''
  );
}

export const admitCardSignatoryName = (settings: SchoolSettings): string => String(settings.examControllerName || '').trim();
