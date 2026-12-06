import { PendingQueue, RosterCache, chunkedStore, secureKeyValueStore } from '../utils/rosterCache';

/**
 * One shared copy of the class-roster cache and the send-later queue for the whole app.
 * Both live in the phone's secure store (see utils/rosterCache.ts).
 */
const store = chunkedStore(secureKeyValueStore());
export const rosterCache = new RosterCache(store);
export const pendingAttendance = new PendingQueue(store);
/** Per-teacher key used for the cache entries. */
export const attendanceUserKey = (u: { id?: string } | null | undefined): string => String(u?.id || 'anon').replace(/[^A-Za-z0-9._-]/g, '_');

/** The teacher's own class list (Class Incharge sections), so the screen can open with no internet. */
export async function readCachedClasses(userKey: string): Promise<any[] | null> {
  try {
    const raw = await store.get(`pds.attclasses.${userKey}`);
    const v = raw ? JSON.parse(raw) : null;
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
export async function writeCachedClasses(userKey: string, classes: any[]): Promise<void> {
  try {
    await store.set(`pds.attclasses.${userKey}`, JSON.stringify(classes));
  } catch {
    /* memory only */
  }
}
