/**
 * The parent portal password is the student's date of birth as DD-MM-YYYY (what the sign-in screen asks for).
 * Pure code, shared by the admission screens and the server (server/services/parentCredentials.ts).
 */

/** "2015-04-20" / "2015/4/20" / "20-04-2015" / "20/4/2015" → "20-04-2015"; null when it is not a real date. */
export function dobPassword(dob: unknown): string | null {
  const raw = String(dob ?? '').trim().substring(0, 10);
  let y: number, m: number, d: number;
  const iso = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (iso) { y = +iso[1]; m = +iso[2]; d = +iso[3]; }
  else if (dmy) { d = +dmy[1]; m = +dmy[2]; y = +dmy[3]; }
  else return null;
  const real = new Date(Date.UTC(y, m - 1, d));
  if (real.getUTCFullYear() !== y || real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return null;
  return `${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}-${y}`;
}
