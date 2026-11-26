/**
 * Parent portal sign-in at admission: the login ID is the parent's mobile number and the password is the
 * student's date of birth as DD-MM-YYYY (the format the sign-in screen asks for). Nothing else is ever saved as
 * a parent's starting password: no shared default and no fixed word. Only the bcrypt HASH of the date is stored.
 * Checked by scripts/verify-parent-credentials.ts.
 */
import bcrypt from 'bcryptjs';
import { dobPassword } from '../../src/utils/dobPassword.ts';

export { dobPassword };

/** Hash of the student's DOB (DD-MM-YYYY) to store as the parent's password; null when the DOB is not a valid date. */
export function dobPasswordHash(dob: unknown): string | null {
  const plain = dobPassword(dob);
  return plain ? bcrypt.hashSync(plain, 10) : null;
}

/**
 * Starting password hash of a NEW parent account: the first linked student's DOB. Without a usable DOB the account
 * gets a random hash nobody knows (it needs a reset), never a shared default.
 */
export function newParentPasswordHash(firstStudentDob: unknown, unusableHash: () => string): string {
  return dobPasswordHash(firstStudentDob) || unusableHash();
}
