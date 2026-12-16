/**
 * Query indexes from the MongoDB index audit (docs/mongodb-index-audit/MONGODB_INDEX_AUDIT_REPORT.md).
 *
 * SAFETY RULES (also checked by `npm run verify:mongodb-indexes`):
 *  - This file only ever CREATES indexes. It never drops, rebuilds, renames or "syncs" anything, so every index that
 *    already exists in Atlas stays exactly as it is, including ones created by hand.
 *  - Only plain (non-unique) indexes are built here. Unique indexes need a clean duplicate check on the real data
 *    first (audit section 7, step 4), so none are created automatically.
 *  - Before creating, the existing indexes are read. If an index on the same fields already exists (same or reversed
 *    direction, any options, any name) nothing is created. A name clash or any error is logged and skipped.
 *  - Set DISABLE_QUERY_INDEX_SETUP=true to switch the whole routine off.
 */

export type IndexKey = Record<string, 1 | -1>;

export interface IndexSpec {
  collection: string;
  keys: IndexKey;
  /** Only `sparse` is allowed here: no unique, no partial filters, no TTL. */
  sparse?: boolean;
  /** Section of the audit report that asks for this index. */
  auditRef: string;
  /** The query this index serves. */
  why: string;
}

/** Mongo's default index name for a key pattern, e.g. { a: 1, b: -1 } -> "a_1_b_-1". */
export const defaultIndexName = (keys: IndexKey): string =>
  Object.entries(keys).map(([f, d]) => `${f}_${d}`).join('_');

/**
 * Indexes the startup code in server/db/mongo.ts has always built (kept here unchanged, so the tests can compare them
 * with the Mongoose schema declarations). `users.username` is handled separately in userIndexes.ts.
 */
export interface NativeIndexSpec {
  collection: string;
  keys: IndexKey;
  options?: { unique?: boolean; sparse?: boolean };
}
export const NATIVE_STARTUP_INDEXES: NativeIndexSpec[] = [
  { collection: 'students', keys: { id: 1 }, options: { unique: true, sparse: true } },
  { collection: 'students', keys: { admissionNumber: 1 }, options: { unique: true, sparse: true } },
  { collection: 'students', keys: { classId: 1, section: 1, rollNumber: 1 } },
  { collection: 'users', keys: { email: 1 } },
  { collection: 'users', keys: { role: 1 } },
  { collection: 'file_metadata', keys: { fileKey: 1 }, options: { unique: true } },
  { collection: 'file_metadata', keys: { folder: 1 } },
  { collection: 'file_metadata', keys: { 'associatedEntity.id': 1 } },
  { collection: 'study_materials', keys: { id: 1 }, options: { unique: true } },
  { collection: 'study_materials', keys: { fileKey: 1 } },
  { collection: 'file_binaries', keys: { fileKey: 1 }, options: { unique: true } },
];

/**
 * Missing query indexes named in the audit (section 6). Not in this list on purpose:
 *  - unique indexes (users.id, students.registrationNumber, audit_logs.id, attendance.id): need the duplicate check first;
 *  - payment_webhook_events.receivedAt: declared in the schema and built by ensureOnlinePaymentIndexes();
 *  - redundant-index removal (audit 5.3 / 5.4): a separate step, only after $indexStats shows zero use.
 */
export const QUERY_INDEXES: IndexSpec[] = [
  // 6.1 staff login: users.find({ $or: [username, email, employeeId, id, phone] })
  { collection: 'users', keys: { employeeId: 1 }, auditRef: '6.1', why: 'staff login $or branch' },
  { collection: 'users', keys: { phone: 1 }, auditRef: '6.1', why: 'staff / parent login $or branch' },
  // 6.2 parent login: students.find({ $or: [parentPhone, fatherMobile, motherMobile, guardianMobile, mobile, ...] })
  { collection: 'students', keys: { parentPhone: 1 }, auditRef: '6.2', why: 'parent login $or branch' },
  { collection: 'students', keys: { mobile: 1 }, auditRef: '6.2', why: 'parent login $or branch' },
  { collection: 'students', keys: { fatherMobile: 1 }, auditRef: '6.2', why: 'parent login $or branch (no index existed)' },
  { collection: 'students', keys: { motherMobile: 1 }, auditRef: '6.2', why: 'parent login $or branch (no index existed)' },
  { collection: 'students', keys: { guardianMobile: 1 }, auditRef: '6.2', why: 'parent login $or branch (no index existed)' },
  // 6.2 (follow-up) parent login now asks ONE question: students.find({ parentLoginPhones: <10 digits> })
  { collection: 'students', keys: { parentLoginPhones: 1 }, auditRef: '6.2', why: 'parent login: normalized phone equality (replaces the $or + suffix-regex search)' },
  // 6.3 student login / forgot password
  { collection: 'students', keys: { email: 1 }, sparse: true, auditRef: '6.3', why: 'student login / forgot-password lookup' },
  // 6.4 audit page and archive
  { collection: 'audit_logs', keys: { timestamp: -1 }, auditRef: '6.4', why: 'audit page sort and archive month range' },
  { collection: 'audit_logs', keys: { entity: 1, action: 1 }, auditRef: '6.4', why: 'audit page entity/action filter' },
  // 6.5 attendance background sync every 15 s
  { collection: 'attendance', keys: { updatedAt: 1 }, auditRef: '6.5', why: 'find({ updatedAt: { $gt } }).sort(updatedAt)' },
  // 6.8 attendance save looks each student's record up by { studentId, date }, and the register by class / section / date.
  // Both are declared in the Mongoose schema, but autoIndex is off, so a database not built by an older release never
  // had them: with 150k attendance rows every save scanned the whole collection once per student (see the audit report).
  { collection: 'attendance', keys: { studentId: 1, date: 1 }, auditRef: '6.8', why: 'attendance save: per-student lookup by student and day (was a full scan)' },
  { collection: 'attendance', keys: { classId: 1, section: 1, date: 1 }, auditRef: '6.8', why: 'class register read and the clean-up before a save' },
  // 6.7 password reset (rare path, sparse so they cost almost nothing)
  { collection: 'users', keys: { passwordResetToken: 1 }, sparse: true, auditRef: '6.7', why: 'password reset $or' },
  { collection: 'users', keys: { passwordResetTokenHash: 1 }, sparse: true, auditRef: '6.7', why: 'password reset $or' },
  { collection: 'students', keys: { passwordResetToken: 1 }, sparse: true, auditRef: '6.7', why: 'password reset $or' },
  { collection: 'students', keys: { passwordResetTokenHash: 1 }, sparse: true, auditRef: '6.7', why: 'password reset $or' },
];

export interface ExistingIndex {
  name?: string;
  key?: Record<string, number | string>;
  [option: string]: unknown;
}

export type IndexPlan =
  | { action: 'create'; name: string }
  | { action: 'skip-exists'; name: string; existing: string }
  | { action: 'skip-equivalent'; name: string; existing: string }
  | { action: 'skip-name-conflict'; name: string; existing: string };

const sameFields = (a: string[], b: string[]) => a.length === b.length && a.every((f, i) => f === b[i]);

/**
 * Decides what to do for one index. Pure function: it reads the list of existing indexes and returns a plan,
 * nothing else. The only action that ever changes the database is 'create'.
 */
export function planIndex(existing: ExistingIndex[], spec: Pick<IndexSpec, 'keys' | 'sparse'>): IndexPlan {
  const name = defaultIndexName(spec.keys);
  const wantFields = Object.keys(spec.keys);
  const wantDirs = Object.values(spec.keys).map(Number);

  for (const ix of existing) {
    if (!ix || !ix.key || ix.name === '_id_') continue;
    const haveFields = Object.keys(ix.key);
    if (!sameFields(haveFields, wantFields)) continue;
    const haveDirs = Object.values(ix.key).map(Number);
    const identical = haveDirs.every((d, i) => d === wantDirs[i]);
    const reversed = haveDirs.every((d, i) => d === -wantDirs[i]);
    if (identical && !ix.unique && !ix.partialFilterExpression && !!ix.sparse === !!spec.sparse) {
      return { action: 'skip-exists', name, existing: String(ix.name) };
    }
    // Same fields already indexed (other direction, other options, other name): leave it alone.
    if (identical || reversed) return { action: 'skip-equivalent', name, existing: String(ix.name) };
  }
  // Same default name but different fields would make createIndex fail: skip instead.
  const clash = existing.find((ix) => ix && ix.name === name);
  if (clash) return { action: 'skip-name-conflict', name, existing: String(clash.name) };
  return { action: 'create', name };
}

/** The slice of a MongoDB collection this routine uses. Deliberately has no drop/rename/update methods. */
export interface IndexCollection {
  indexes(): Promise<ExistingIndex[]>;
  createIndex(keys: IndexKey, options: { name: string; sparse?: boolean }): Promise<unknown>;
}

export interface EnsureSummary {
  created: string[];
  skipped: string[];
  failed: string[];
}

export async function ensureQueryIndexes(
  resolve: (collection: string) => IndexCollection | undefined,
  log: Pick<Console, 'log' | 'warn'> = console,
  specs: IndexSpec[] = QUERY_INDEXES
): Promise<EnsureSummary> {
  const summary: EnsureSummary = { created: [], skipped: [], failed: [] };
  if (String(process.env.DISABLE_QUERY_INDEX_SETUP || '').toLowerCase() === 'true') {
    log.log('[Indexes] Query index setup is switched off (DISABLE_QUERY_INDEX_SETUP=true).');
    return summary;
  }

  // One collection at a time, as the audit recommends.
  for (const collectionName of [...new Set(specs.map((s) => s.collection))]) {
    const col = resolve(collectionName);
    if (!col) continue;
    let existing: ExistingIndex[] = [];
    try {
      existing = await col.indexes();
    } catch (err: any) {
      // A collection that does not exist yet has no indexes; any other error: do nothing for this collection.
      if (err?.code !== 26 && !/ns does not exist|does not exist/i.test(String(err?.message))) {
        log.warn(`[Indexes] ${collectionName}: could not read existing indexes (${err?.message}); nothing created.`);
        summary.failed.push(`${collectionName} (read)`);
        continue;
      }
    }
    for (const spec of specs.filter((s) => s.collection === collectionName)) {
      const label = `${collectionName}.${defaultIndexName(spec.keys)}`;
      const plan = planIndex(existing, spec);
      if (plan.action !== 'create') {
        summary.skipped.push(label);
        continue;
      }
      try {
        await col.createIndex(spec.keys, spec.sparse ? { name: plan.name, sparse: true } : { name: plan.name });
        existing.push({ name: plan.name, key: spec.keys, ...(spec.sparse ? { sparse: true } : {}) });
        summary.created.push(label);
        log.log(`[Indexes] Created ${label} (audit ${spec.auditRef}: ${spec.why})`);
      } catch (err: any) {
        summary.failed.push(label);
        log.warn(`[Indexes] ${label} NOT created: ${err?.message}. Existing indexes were left untouched.`);
      }
    }
  }
  return summary;
}
