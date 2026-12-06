/**
 * Cache-first class roster for the teacher attendance screen, and the small "send later" queue used when the
 * internet is down.
 *
 * Everything here is plain logic around a key/value store, so it is tested without a phone. On the phone the store
 * is expo-secure-store (already part of the app: no new native module), written in small chunks because secure
 * store values are meant to be small; when it is not available the data lives in memory only.
 *
 * Privacy: rosters hold student names, so they are kept per teacher and wiped on logout / session expiry. The
 * send-later queue holds only student ids and marks and is kept until it has been sent.
 */

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export const memoryStore = (): KeyValueStore => {
  const m = new Map<string, string>();
  return {
    async get(k) { return m.has(k) ? (m.get(k) as string) : null; },
    async set(k, v) { m.set(k, v); },
    async remove(k) { m.delete(k); },
  };
};

const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

/** Stores a long string as several small values: `${key}.n` = number of chunks, `${key}.0`, `${key}.1`, ... */
export function chunkedStore(base: KeyValueStore, chunkSize = 1800): KeyValueStore {
  return {
    async get(key) {
      const k = safeKey(key);
      const n = parseInt((await base.get(`${k}.n`)) || '', 10);
      if (!Number.isFinite(n) || n < 1) return null;
      const parts: string[] = [];
      for (let i = 0; i < n; i++) {
        const p = await base.get(`${k}.${i}`);
        if (p === null) return null; // a missing piece = unusable, never half a roster
        parts.push(p);
      }
      return parts.join('');
    },
    async set(key, value) {
      const k = safeKey(key);
      const old = parseInt((await base.get(`${k}.n`)) || '0', 10) || 0;
      const n = Math.max(1, Math.ceil(value.length / chunkSize));
      for (let i = 0; i < n; i++) await base.set(`${k}.${i}`, value.slice(i * chunkSize, (i + 1) * chunkSize));
      await base.set(`${k}.n`, String(n)); // the count is written last: a cut-off write keeps the old data readable
      for (let i = n; i < old; i++) await base.remove(`${k}.${i}`);
    },
    async remove(key) {
      const k = safeKey(key);
      const n = parseInt((await base.get(`${k}.n`)) || '0', 10) || 0;
      await base.remove(`${k}.n`);
      for (let i = 0; i < n; i++) await base.remove(`${k}.${i}`);
    },
  };
}

/** expo-secure-store when it is installed, otherwise memory. */
export function secureKeyValueStore(): KeyValueStore {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const S = require('expo-secure-store');
    if (S?.getItemAsync && S?.setItemAsync && S?.deleteItemAsync) {
      return {
        get: (k) => S.getItemAsync(safeKey(k)).catch(() => null),
        set: (k, v) => S.setItemAsync(safeKey(k), v),
        remove: (k) => S.deleteItemAsync(safeKey(k)).catch(() => undefined),
      };
    }
  } catch {
    /* fall through */
  }
  return memoryStore();
}

// ------------------------------------------------------------------------------------------------
// Roster cache
// ------------------------------------------------------------------------------------------------
export interface RosterStudentLite {
  id: string;
  name: string;
  rollNumber?: string;
  admissionNumber?: string;
}
export interface RosterMarkLite {
  studentId: string;
  status: string;
  remarks?: string;
  checkInTime?: string;
  markedAt?: string;
}
export interface RosterEntry {
  classId: string;
  section: string;
  date: string;
  rev: string;
  savedAt: number;
  students: RosterStudentLite[];
  attendance: RosterMarkLite[];
}

const MAX_ROSTERS = 6;
const idxKey = (userKey: string) => `pds.roster.${userKey}.index`;
const rosterKey = (userKey: string, classId: string, section: string, date: string) =>
  `pds.roster.${userKey}.${classId}.${String(section).toUpperCase()}.${date}`;

export class RosterCache {
  /** Same-session copies: a class opened again is on screen with no storage read at all. */
  private mem = new Map<string, RosterEntry>();
  constructor(private readonly store: KeyValueStore, private readonly now: () => number = Date.now) {}

  async read(userKey: string, classId: string, section: string, date: string): Promise<RosterEntry | null> {
    const key = rosterKey(userKey, classId, section, date);
    const hit = this.mem.get(key);
    if (hit) return hit;
    try {
      const raw = await this.store.get(key);
      if (!raw) return null;
      const e = JSON.parse(raw) as RosterEntry;
      if (!e || !Array.isArray(e.students) || e.classId !== classId || e.date !== date) return null;
      this.mem.set(key, e);
      return e;
    } catch {
      return null;
    }
  }

  async write(userKey: string, entry: Omit<RosterEntry, 'savedAt'>): Promise<void> {
    const key = rosterKey(userKey, entry.classId, entry.section, entry.date);
    const full: RosterEntry = { ...entry, section: String(entry.section).toUpperCase(), savedAt: this.now() };
    this.mem.set(key, full);
    try {
      await this.store.set(key, JSON.stringify(full));
      const idx = await this.readIndex(userKey);
      const next = [key, ...idx.filter((k) => k !== key)];
      const evict = next.slice(MAX_ROSTERS);
      await this.store.set(idxKey(userKey), JSON.stringify(next.slice(0, MAX_ROSTERS)));
      for (const k of evict) {
        this.mem.delete(k);
        await this.store.remove(k);
      }
    } catch {
      /* the memory copy still works for this session */
    }
  }

  /** Wipes every saved roster of this teacher (logout, session expired). */
  async clear(userKey: string): Promise<void> {
    try {
      const idx = await this.readIndex(userKey);
      for (const k of idx) {
        this.mem.delete(k);
        await this.store.remove(k);
      }
      await this.store.remove(idxKey(userKey));
    } catch {
      /* ignore */
    }
    for (const k of Array.from(this.mem.keys())) if (k.startsWith(`pds.roster.${userKey}.`)) this.mem.delete(k);
  }

  private async readIndex(userKey: string): Promise<string[]> {
    try {
      const raw = await this.store.get(idxKey(userKey));
      const v = raw ? JSON.parse(raw) : [];
      return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  }
}

/** Server answer -> cache entry. */
export function entryFromServer(
  r: { classId: string; section: string; date: string; rev: string; students: RosterStudentLite[]; attendance: RosterMarkLite[] }
): Omit<RosterEntry, 'savedAt'> {
  return { classId: r.classId, section: r.section, date: r.date, rev: r.rev, students: r.students, attendance: r.attendance };
}

/**
 * Applies a fresh server answer to what the teacher has on screen without losing her work: a student she has
 * touched since the screen opened keeps her choice, everyone else shows the saved status.
 */
export function mergeServerMarks(
  current: Record<string, string>,
  serverMarks: RosterMarkLite[],
  students: Array<{ id: string }>,
  touched: ReadonlySet<string>
): { map: Record<string, string>; savedIds: string[] } {
  const ids = new Set(students.map((s) => s.id));
  const map: Record<string, string> = {};
  const savedIds: string[] = [];
  for (const m of serverMarks || []) {
    if (!ids.has(m.studentId)) continue;
    map[m.studentId] = m.status;
    savedIds.push(m.studentId);
  }
  for (const id of touched) if (ids.has(id) && current[id]) map[id] = current[id];
  return { map, savedIds };
}

// ------------------------------------------------------------------------------------------------
// Send-later queue (bulk class saves that could not reach the server)
// ------------------------------------------------------------------------------------------------
export interface PendingSave {
  requestId: string;
  classId: string;
  section: string;
  date: string;
  records: Array<{ studentId: string; status: string; remarks?: string }>;
  createdAt: number;
}

export const pendingKey = (p: { classId: string; section: string; date: string }) =>
  `${p.classId}|${String(p.section).toUpperCase()}|${p.date}`;

/** A token for one save attempt. Retrying with the same token can never save twice. */
export function createRequestId(now: number = Date.now(), rnd: () => number = Math.random): string {
  const r = Math.floor(rnd() * 0xffffffff).toString(36).padStart(7, '0');
  return `att-${now.toString(36)}-${r}`;
}

export class PendingQueue {
  constructor(private readonly store: KeyValueStore) {}
  private key = (userKey: string) => `pds.attqueue.${userKey}`;

  async list(userKey: string): Promise<PendingSave[]> {
    try {
      const raw = await this.store.get(this.key(userKey));
      const v = raw ? JSON.parse(raw) : [];
      return Array.isArray(v) ? (v as PendingSave[]) : [];
    } catch {
      return [];
    }
  }

  /** One waiting save per class section and day: the newest marks replace an older waiting save. */
  async put(userKey: string, p: PendingSave): Promise<void> {
    const rest = (await this.list(userKey)).filter((x) => pendingKey(x) !== pendingKey(p));
    await this.store.set(this.key(userKey), JSON.stringify([...rest, p]));
  }

  /** Removes the save only if it is still the same attempt (a newer one for the same class day stays). */
  async remove(userKey: string, p: Pick<PendingSave, 'classId' | 'section' | 'date' | 'requestId'>): Promise<void> {
    const all = await this.list(userKey);
    const next = all.filter((x) => !(pendingKey(x) === pendingKey(p) && x.requestId === p.requestId));
    if (next.length === 0) await this.store.remove(this.key(userKey));
    else await this.store.set(this.key(userKey), JSON.stringify(next));
  }

  async get(userKey: string, classId: string, section: string, date: string): Promise<PendingSave | null> {
    const k = pendingKey({ classId, section, date });
    return (await this.list(userKey)).find((x) => pendingKey(x) === k) || null;
  }
}

export type SaveOutcome = 'SAVED' | 'QUEUE' | 'REJECTED';
/**
 * What to do with a save answer:
 *  - ok                      -> SAVED
 *  - no answer (offline / timeout) or a server fault (5xx) -> QUEUE (retry later with the same requestId)
 *  - any other refusal (400 / 401 / 403 / 404 ...)  -> REJECTED (retrying cannot help; show the reason)
 */
export function classifySaveResult(r: { ok: boolean; status: number }): SaveOutcome {
  if (r.ok) return 'SAVED';
  if (r.status === 0 || r.status >= 500 || r.status === 408 || r.status === 429) return 'QUEUE';
  return 'REJECTED';
}
