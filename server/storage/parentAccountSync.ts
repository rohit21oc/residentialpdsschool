/**
 * Pure planning for saving parent accounts to the MongoDB `users` collection (no database access here, so it is
 * unit-testable). Rules:
 *  - An existing document (matched by id, phone or username) is UPDATED in place: its id, password hash, failed-login
 *    counters and lockout are never overwritten from an in-memory snapshot.
 *  - A parent with no matching document is INSERTED once, with its username set to the phone.
 *  - Student mappings are only ever added to (`$addToSet`); removal is done explicitly elsewhere with `$pull`.
 *  - Nothing is deleted.
 */
export interface ParentLike {
  id: string;
  phone?: string;
  parentName?: string;
  email?: string;
  studentIds?: string[];
  loginEnabled?: boolean;
  accountStatus?: string;
  passwordHash?: string;
  failedLoginAttempts?: number;
  lockoutUntil?: any;
  [key: string]: any;
}

export interface ExistingParentDoc {
  _id: any;
  id?: string;
  phone?: string;
  username?: string;
}

export interface PlannedParentOp {
  op: { updateOne: { filter: any; update: any; upsert: boolean } };
  account: ParentLike;
  mode: 'update-existing' | 'insert';
}

export interface ParentSavePlan {
  ops: PlannedParentOp[];
  skipped: Array<{ id: string; reason: 'DUPLICATE_IN_BATCH' | 'NO_ID' }>;
}

// Fields that must never be written from a snapshot onto an existing document.
const PROTECTED_FIELDS = new Set([
  '_id', 'id', 'passwordHash', 'failedLoginAttempts', 'lockoutUntil', 'name', 'role', 'createdAt', 'userType',
  'username', 'studentIds', 'linkedStudentIds',
]);

export const maskPhone = (phone?: string): string => {
  const p = String(phone ?? '');
  return p.length > 4 ? `${'*'.repeat(p.length - 4)}${p.slice(-4)}` : p ? '****' : 'no-phone';
};

export function planParentUpserts(parents: ParentLike[], existing: ExistingParentDoc[]): ParentSavePlan {
  const byId = new Map<string, ExistingParentDoc>();
  const byPhone = new Map<string, ExistingParentDoc>();
  const byUsername = new Map<string, ExistingParentDoc>();
  for (const d of existing) {
    if (d.id) byId.set(d.id, d);
    if (d.phone) byPhone.set(String(d.phone), d);
    if (d.username) byUsername.set(String(d.username), d);
  }

  const plan: ParentSavePlan = { ops: [], skipped: [] };
  const seenIds = new Set<string>();
  const usedDocs = new Set<any>();
  const seenNewPhones = new Set<string>();

  for (const p of parents) {
    if (!p || !p.id) {
      plan.skipped.push({ id: String(p?.id ?? ''), reason: 'NO_ID' });
      continue;
    }
    const phone = String(p.phone ?? '').trim();
    const found = byId.get(p.id) || (phone ? byPhone.get(phone) || byUsername.get(phone) : undefined);

    // One document is updated at most once per save, and one new parent is inserted at most once.
    const dupKey = found ? `doc:${String(found._id)}` : `new:${phone || p.id}`;
    if (seenIds.has(p.id) || (found ? usedDocs.has(found._id) : seenNewPhones.has(phone || p.id))) {
      plan.skipped.push({ id: p.id, reason: 'DUPLICATE_IN_BATCH' });
      continue;
    }
    seenIds.add(p.id);
    if (found) usedDocs.add(found._id);
    else seenNewPhones.add(phone || p.id);
    void dupKey;

    const set: Record<string, any> = {};
    for (const [k, v] of Object.entries(p)) {
      if (PROTECTED_FIELDS.has(k) || v === undefined || v === null) continue;
      set[k] = v;
    }
    set.userType = 'PARENT';
    if (phone) {
      set.phone = phone;
      set.username = phone;
    }
    if (p.accountStatus) set.status = p.accountStatus;

    const studentIds = Array.isArray(p.studentIds) ? p.studentIds.filter(Boolean) : [];

    if (found) {
      // Keep the stored username if it is already set to something else (never fight an existing login ID).
      if (found.username && found.username !== phone) delete set.username;
      const update: any = { $set: set };
      if (studentIds.length > 0) update.$addToSet = { linkedStudentIds: { $each: studentIds } };
      plan.ops.push({
        op: { updateOne: { filter: { _id: found._id }, update, upsert: false } },
        account: p,
        mode: 'update-existing',
      });
    } else {
      const setOnInsert: Record<string, any> = {
        role: 'PARENT',
        name: p.parentName || 'Parent / Guardian',
        failedLoginAttempts: Number(p.failedLoginAttempts) || 0,
      };
      if (typeof p.passwordHash === 'string' && p.passwordHash) setOnInsert.passwordHash = p.passwordHash;
      if (p.lockoutUntil) setOnInsert.lockoutUntil = p.lockoutUntil;
      const update: any = { $set: set, $setOnInsert: setOnInsert };
      if (studentIds.length > 0) update.$addToSet = { linkedStudentIds: { $each: studentIds } };
      plan.ops.push({
        op: { updateOne: { filter: { id: p.id }, update, upsert: true } },
        account: p,
        mode: 'insert',
      });
    }
  }
  return plan;
}

export interface ParentSaveResult {
  attempted: number;
  inserted: number;
  updated: number;
  skipped: number;
  failed: Array<{ id: string; phone: string; code?: number; message: string }>;
}

/** Turns a bulkWrite error into per-account failures (phones masked) instead of one vague console notice. */
export function describeBulkErrors(err: any, ops: PlannedParentOp[]): ParentSaveResult['failed'] {
  const writeErrors: any[] = err?.writeErrors || err?.result?.writeErrors || err?.result?.result?.writeErrors || [];
  if (!Array.isArray(writeErrors) || writeErrors.length === 0) {
    return [{ id: '*', phone: '*', message: String(err?.message || err) }];
  }
  return writeErrors.map((we: any) => {
    const idx = we.index ?? we.err?.index;
    const acct = typeof idx === 'number' ? ops[idx]?.account : undefined;
    return {
      id: acct?.id ?? '?',
      phone: maskPhone(acct?.phone),
      code: we.code ?? we.err?.code,
      message: String(we.errmsg || we.err?.errmsg || we.message || 'write error').slice(0, 200),
    };
  });
}
