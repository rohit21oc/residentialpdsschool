/**
 * Parent login: normalized phone lookup.
 *
 * A parent signs in with ONE 10-digit mobile number, but the student record may hold it in any of five fields
 * (parentPhone, fatherMobile, motherMobile, guardianMobile, mobile) and in any legacy format ("+91 98765 43210",
 * "098765-43210", ...). The old lookup tried every field twice in one `$or`: once exactly and once with a
 * suffix regex (`/9876543210$/`). A regex that is not anchored at the start cannot use an index, so every parent
 * sign-in read whole indexes (about 3 index keys per student, 5 times over) and got slower with every student ever admitted.
 *
 * The fix is a derived, indexed field on the student document:
 *
 *     parentLoginPhones: ["9876543210", "9123456780"]      (the 10-digit form of every phone on the record)
 *
 * A sign-in is then ONE equality lookup on one multikey index: `{ parentLoginPhones: "9876543210" }`.
 *
 * The field is derived data only. The five phone fields are never changed, the field is hidden from normal Mongoose
 * reads (`select: false`) so no API response changes, and the in-memory student list stays the final judge of
 * which children belong to a phone number (see the login handler in server.ts).
 *
 * SAFETY: nothing in this file drops, rebuilds or "syncs" an index. The only write is the additive backfill, which
 * sets this one field on documents that do not have it yet.
 */

export const PARENT_PHONE_FIELDS = ['parentPhone', 'fatherMobile', 'motherMobile', 'guardianMobile', 'mobile'] as const;
export const PARENT_LOGIN_PHONES_FIELD = 'parentLoginPhones';

/**
 * Same rule as `normalizePhone` in server.ts (which now calls this): keep the digits, and for a number with a
 * country code or trunk prefix keep the last 10.
 */
export function normalizeLoginPhone(p?: unknown): string {
  if (!p) return '';
  const digits = String(p).replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/** True when the value is something a parent can sign in with: exactly 10 digits after normalizing. */
export const isLoginPhone = (p: string): boolean => /^\d{10}$/.test(p);

/** The distinct, sign-in-able phone numbers of one student record (10 digits each, any stored format accepted). */
export function buildParentLoginPhones(student: Record<string, any> | null | undefined): string[] {
  const out = new Set<string>();
  if (!student) return [];
  for (const field of PARENT_PHONE_FIELDS) {
    const n = normalizeLoginPhone(student[field]);
    if (isLoginPhone(n)) out.add(n);
  }
  return [...out];
}

/** True when an update patch touches at least one phone field (so the derived field must be refreshed). */
export function touchesParentPhone(patch: Record<string, any> | null | undefined): boolean {
  if (!patch || typeof patch !== 'object') return false;
  return PARENT_PHONE_FIELDS.some((f) => Object.prototype.hasOwnProperty.call(patch, f));
}

/** `row` with the derived field filled in, for writes that carry the whole student record. */
export function withParentLoginPhones<T extends Record<string, any>>(row: T): T & { parentLoginPhones: string[] } {
  return { ...row, [PARENT_LOGIN_PHONES_FIELD]: buildParentLoginPhones(row) } as T & { parentLoginPhones: string[] };
}

/**
 * The same normalization as buildParentLoginPhones, as a MongoDB aggregation expression. Used by update pipelines,
 * so the field can be refreshed from whatever the phone fields hold right now, in one server-side step, without
 * reading the document first (partial updates, and the one-time backfill).
 */
function normalizedPhoneExpr(field: string) {
  const asText = {
    $switch: {
      branches: [
        { case: { $eq: [{ $type: `$${field}` }, 'string'] }, then: `$${field}` },
        { case: { $in: [{ $type: `$${field}` }, ['int', 'long', 'double', 'decimal']] }, then: { $toString: `$${field}` } },
      ],
      default: '',
    },
  };
  return {
    $let: {
      vars: {
        digits: {
          $reduce: {
            input: { $regexFindAll: { input: asText, regex: '[0-9]+' } },
            initialValue: '',
            in: { $concat: ['$$value', '$$this.match'] },
          },
        },
      },
      in: {
        $cond: [
          { $gt: [{ $strLenCP: '$$digits' }, 10] },
          { $substrCP: ['$$digits', { $subtract: [{ $strLenCP: '$$digits' }, 10] }, 10] },
          '$$digits',
        ],
      },
    },
  };
}

/** Update pipeline that recomputes the derived field from the phone fields as stored. Safe to run any number of times. */
export function parentLoginPhonesPipeline(): Record<string, any>[] {
  return [
    {
      $set: {
        [PARENT_LOGIN_PHONES_FIELD]: {
          $setUnion: [
            {
              $filter: {
                input: PARENT_PHONE_FIELDS.map(normalizedPhoneExpr),
                as: 'p',
                cond: { $eq: [{ $strLenCP: '$$p' }, 10] },
              },
            },
          ],
        },
      },
    },
  ];
}

// ── Lookup ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Filter for the fast path: one equality on the multikey index of the derived field. */
export const parentPhoneFilter = (phone: string) => ({ [PARENT_LOGIN_PHONES_FIELD]: phone });

/** Filter for documents that do not carry the derived field yet: exact match on the stored value, each field indexed. */
export const legacyParentPhoneFilter = (phone: string) => ({ $or: PARENT_PHONE_FIELDS.map((f) => ({ [f]: phone })) });

/**
 * True once every student document carries the derived field (set by the startup backfill). Until then a lookup that
 * finds nothing also tries the exact-match filter above, so nobody is locked out while an old database is being filled in.
 */
let backfillComplete = false;
export const markParentPhoneBackfillComplete = (done = true): void => {
  backfillComplete = done;
};
export const isParentPhoneBackfillComplete = (): boolean => backfillComplete;

interface FindableModel {
  find(filter: any): { lean(): PromiseLike<any[]> | any };
}

/**
 * Students whose records hold this parent mobile number, in any field and any stored format.
 * ONE indexed query. Only when it finds nothing AND the backfill has not finished is a second, still exact-match
 * and index-served, query made (never a regex).
 */
export async function findStudentsByParentPhone(
  model: FindableModel,
  phone: string
): Promise<{ rows: any[]; usedLegacyFallback: boolean }> {
  if (!isLoginPhone(phone)) return { rows: [], usedLegacyFallback: false };
  let rows: any[] = (await model.find(parentPhoneFilter(phone)).lean()) || [];
  let usedLegacyFallback = false;
  if (rows.length === 0 && !backfillComplete) {
    usedLegacyFallback = true;
    rows = (await model.find(legacyParentPhoneFilter(phone)).lean()) || [];
  }
  return { rows, usedLegacyFallback };
}

/** A database row without Mongo's internal fields, ready to join the in-memory student list. */
export function toStudentRecord<T extends Record<string, any>>(row: T): Omit<T, '_id' | 'parentLoginPhones'> {
  const { _id, [PARENT_LOGIN_PHONES_FIELD]: _derived, ...clean } = row as any;
  return clean;
}

// ── Backfill ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface BackfillCollection {
  updateMany(filter: any, update: any): Promise<{ matchedCount?: number; modifiedCount?: number }>;
}

export type BackfillResult = { status: 'done'; matched: number; modified: number } | { status: 'skipped'; reason: string } | { status: 'failed'; error: string };

/**
 * Fills the derived field on student documents that do not have it yet, in ONE server-side update (no documents are
 * downloaded). Additive and idempotent: it only sets `parentLoginPhones`, never touches another field, and a second
 * run matches nothing. Documents written later by the app get the field at write time.
 * Set DISABLE_PARENT_PHONE_BACKFILL=true to switch it off (sign-in then keeps using the exact-match fallback).
 */
export async function backfillParentLoginPhones(
  collection: BackfillCollection,
  log: Pick<Console, 'log' | 'warn'> = console
): Promise<BackfillResult> {
  if (String(process.env.DISABLE_PARENT_PHONE_BACKFILL || '').toLowerCase() === 'true') {
    log.log('[ParentPhones] Backfill is switched off (DISABLE_PARENT_PHONE_BACKFILL=true).');
    return { status: 'skipped', reason: 'disabled' };
  }
  try {
    const r = await collection.updateMany({ [PARENT_LOGIN_PHONES_FIELD]: { $exists: false } }, parentLoginPhonesPipeline());
    const matched = Number(r.matchedCount || 0);
    const modified = Number(r.modifiedCount || 0);
    markParentPhoneBackfillComplete(true);
    log.log(`[ParentPhones] Parent login phones ready: ${modified} student record(s) filled in, ${matched} checked.`);
    return { status: 'done', matched, modified };
  } catch (err: any) {
    log.warn(`[ParentPhones] Backfill failed (${err?.message}); sign-in keeps using the exact-match fallback.`);
    return { status: 'failed', error: String(err?.message || err) };
  }
}
