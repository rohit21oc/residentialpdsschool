import type { Db } from 'mongodb';

/**
 * The `users` collection holds admins, staff, students and parents. Not every document has a username,
 * but a plain UNIQUE index on `username` treats a missing username as `null`, so only ONE username-less
 * document could ever exist and the next one failed with
 *   E11000 duplicate key error ... index: username_1 dup key: { username: null }
 *
 * The fix is a PARTIAL unique index: usernames stay unique, documents without one are not indexed.
 * Nothing is deleted or changed in any document.
 */
export type UsernameIndexResult =
  | { action: 'created' }
  | { action: 'already-ok' }
  | { action: 'migrated' }
  | { action: 'duplicates-found'; duplicates: Array<{ username: string; count: number }> };

const PARTIAL_FILTER = { username: { $type: 'string' } } as const;

export async function ensureUserUsernameIndex(db: Db): Promise<UsernameIndexResult> {
  const users = db.collection('users');

  let indexes: any[] = [];
  try {
    indexes = await users.indexes();
  } catch {
    // The collection does not exist yet; createIndex below creates it.
  }

  const current = indexes.find((i) => i.name === 'username_1');
  if (current && current.unique && current.partialFilterExpression) return { action: 'already-ok' };

  // Same name, different options cannot coexist, so the old index is dropped first. Documents are untouched.
  if (current) await users.dropIndex('username_1');

  try {
    await users.createIndex(
      { username: 1 },
      { name: 'username_1', unique: true, partialFilterExpression: PARTIAL_FILTER as any }
    );
  } catch (err: any) {
    // Real duplicate usernames exist, so uniqueness cannot be enforced yet. Keep lookups fast with a plain index and
    // report the duplicates; nothing is deleted or merged automatically.
    await users.createIndex({ username: 1 }, { name: 'username_1' }).catch(() => {});
    const duplicates = await users
      .aggregate([
        { $match: { username: { $type: 'string' } } },
        { $group: { _id: '$username', count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $limit: 50 },
      ])
      .toArray()
      .then((rows) => rows.map((r: any) => ({ username: String(r._id), count: Number(r.count) })))
      .catch(() => []);
    if (duplicates.length > 0) return { action: 'duplicates-found', duplicates };
    throw err;
  }
  return current ? { action: 'migrated' } : { action: 'created' };
}
