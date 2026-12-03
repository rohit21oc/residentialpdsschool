/**
 * Optional list parameters for the big collections (attendance, fee ledgers, exam marks, fee payments).
 *
 * BACKWARD COMPATIBLE: a request without any of these parameters is answered exactly as before. Only these are new:
 *   from, to          date window on the collection's date field (YYYY-MM-DD, inclusive)
 *   academicSession   ledgers only; the word `current` means the school's saved current session
 *   updatedSince      delta sync (ISO time or epoch ms): changed records + the ids deleted since
 *   fields            comma list of fields to keep (`id` is always kept)
 *   limit             newest N records (ignored when the old `page` parameter is used)
 *
 * Pure functions only (no database, no Express) so they are unit-tested in scripts/verify-sync-delta.ts.
 */

export interface SyncParams {
  /** True when at least one new parameter is present. When false the caller must answer the old way. */
  active: boolean;
  from?: string;
  to?: string;
  updatedSince?: number;
  fields?: string[];
  limit?: number;
  academicSession?: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

const one = (v: unknown): string | undefined => {
  const s = Array.isArray(v) ? v[0] : v;
  return typeof s === 'string' && s.trim() ? s.trim() : undefined;
};

export function parseSyncParams(query: Record<string, unknown>, opts: { allowLimit?: boolean } = {}): SyncParams {
  const p: SyncParams = { active: false };
  const from = one(query.from);
  const to = one(query.to);
  if (from && ISO_DAY.test(from)) p.from = from;
  if (to && ISO_DAY.test(to)) p.to = to;

  const since = one(query.updatedSince);
  if (since) {
    const t = /^\d{9,}$/.test(since) ? Number(since) : new Date(since).getTime();
    if (Number.isFinite(t) && t >= 0) p.updatedSince = t;
  }

  const fields = one(query.fields);
  if (fields) {
    const list = fields.split(',').map((f) => f.trim()).filter((f) => /^[A-Za-z0-9_.]{1,60}$/.test(f)).slice(0, 60);
    if (list.length > 0) p.fields = list;
  }

  const lim = one(query.limit);
  if (lim && opts.allowLimit !== false && !one(query.page)) {
    const n = parseInt(lim, 10);
    if (Number.isFinite(n) && n > 0) p.limit = Math.min(n, 100000);
  }

  const session = one(query.academicSession);
  if (session) p.academicSession = session;

  p.active = !!(p.from || p.to || p.updatedSince !== undefined || p.fields || p.limit || p.academicSession);
  return p;
}

/** Newest change time of a record (ms), NaN when it carries no timestamp at all. */
export function recordMs(rec: any, timeFields: readonly string[]): number {
  let max = NaN;
  for (const f of timeFields) {
    const v = rec?.[f];
    const t = v instanceof Date ? v.getTime() : typeof v === 'string' || typeof v === 'number' ? new Date(v).getTime() : NaN;
    if (Number.isFinite(t) && !(t <= max)) max = t;
  }
  return max;
}

export function projectFields<T extends Record<string, any>>(rec: T, fields: readonly string[]): Partial<T> {
  const out: any = {};
  if ('id' in rec) out.id = rec.id;
  for (const f of fields) if (f in rec) out[f] = rec[f];
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Tombstones: ids deleted from a collection, so a client that syncs with `updatedSince` can drop them.
// Kept in memory only. If a client's `updatedSince` is older than what is still remembered (server restart or the list
// was trimmed) the answer says `fullResync: true` and the client reloads its scope, which is always safe.
// ---------------------------------------------------------------------------------------------------------------------
export class TombstoneStore {
  private items = new Map<string, Array<{ id: string; at: number }>>();
  private horizons = new Map<string, number>();
  constructor(private readonly startedAt: number = Date.now(), private readonly capPerCollection = 20000) {}

  record(collection: string, ids: Iterable<string>, at: number = Date.now()): void {
    const list = this.items.get(collection) || [];
    for (const id of ids) if (id) list.push({ id, at });
    if (list.length > this.capPerCollection) {
      const dropped = list.splice(0, list.length - this.capPerCollection);
      const lastDropped = dropped[dropped.length - 1]?.at ?? at;
      this.horizons.set(collection, Math.max(this.horizons.get(collection) ?? 0, lastDropped));
    }
    this.items.set(collection, list);
  }

  /** Ids deleted after `sinceMs`, and whether the answer is complete for that moment. */
  since(collection: string, sinceMs: number): { ids: string[]; complete: boolean } {
    const horizon = Math.max(this.startedAt, this.horizons.get(collection) ?? 0);
    const ids = (this.items.get(collection) || []).filter((t) => t.at > sinceMs).map((t) => t.id);
    return { ids: Array.from(new Set(ids)), complete: sinceMs >= horizon };
  }
}

/** Ids present in `before` but not in `after` (for code paths that replace a whole list). */
export function removedIds(before: ReadonlyArray<{ id?: string }>, after: ReadonlyArray<{ id?: string }>): string[] {
  const keep = new Set<string>();
  for (const r of after) if (r?.id) keep.add(r.id);
  const out: string[] = [];
  for (const r of before) if (r?.id && !keep.has(r.id)) out.push(r.id);
  return out;
}

export interface ShapeOptions<T> {
  collection: string;
  /** Field holding the record's day (YYYY-MM-DD) for from/to. */
  dateField?: string;
  /** Fields that say when a record last changed, newest wins. */
  timeFields: readonly string[];
  /** Sort field for `limit` (newest first). Defaults to the time fields. */
  sortFields?: readonly string[];
  /** Session of a record, for the academicSession filter. */
  sessionOf?: (rec: T) => string | undefined;
  /** Session equality (e.g. "2026-27" vs "2026-2027"). */
  sameSession?: (a?: string | null, b?: string | null) => boolean;
  /** What `academicSession=current` means. */
  currentSession?: string;
  tombstones?: TombstoneStore;
  /** Server clock at the START of the request; returned as the next `updatedSince`. */
  now: number;
}

export type ShapedList<T> =
  | { kind: 'array'; body: Array<Partial<T>> }
  | { kind: 'delta'; body: { records: Array<Partial<T>>; deleted: string[]; serverTime: string; fullResync: boolean } };

export function shapeList<T extends Record<string, any>>(records: readonly T[], params: SyncParams, o: ShapeOptions<T>): ShapedList<T> {
  let list: T[] = records as T[];

  if (params.from || params.to) {
    const df = o.dateField || 'date';
    list = list.filter((r) => {
      const d = String(r?.[df] ?? '').slice(0, 10);
      if (!d) return false;
      if (params.from && d < params.from) return false;
      if (params.to && d > params.to) return false;
      return true;
    });
  }

  if (params.academicSession && o.sessionOf) {
    const wanted = params.academicSession === 'current' ? o.currentSession : params.academicSession;
    const same = o.sameSession || ((a, b) => String(a ?? '').trim() === String(b ?? '').trim());
    // A record without a session counts for every session (same rule as the shared outstanding-fees rule).
    if (wanted) list = list.filter((r) => { const s = o.sessionOf!(r); return !s || same(s, wanted); });
  }

  const project = (r: T) => (params.fields ? projectFields(r, params.fields) : r);

  if (params.updatedSince !== undefined) {
    // 1 s overlap: a write in the same second as the previous sync is sent again (harmless: the client merges by id).
    const since = params.updatedSince - 1000;
    const ts = o.tombstones?.since(o.collection, params.updatedSince);
    if (ts && !ts.complete) {
      return { kind: 'delta', body: { records: [], deleted: [], serverTime: new Date(o.now).toISOString(), fullResync: true } };
    }
    const changed = list.filter((r) => { const t = recordMs(r, o.timeFields); return Number.isFinite(t) && t > since; });
    return { kind: 'delta', body: { records: changed.map(project) as any, deleted: ts?.ids ?? [], serverTime: new Date(o.now).toISOString(), fullResync: false } };
  }

  if (params.limit) {
    const sortFields = o.sortFields || o.timeFields;
    list = [...list].sort((a, b) => {
      const tb = recordMs(b, sortFields), ta = recordMs(a, sortFields);
      return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
    }).slice(0, params.limit);
  }

  return { kind: 'array', body: list.map(project) as any };
}
