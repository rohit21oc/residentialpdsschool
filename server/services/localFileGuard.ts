import fs from 'fs';
import path from 'path';

/**
 * Local-disk fallback for stored files (/api/files/content, mock storage download).
 *
 * A file key is request input. It may only ever name a file inside the upload store (data/storage) or the
 * public folder, never the application root, .env, data/*.json (account records), source files or anything
 * reached through ".." or a symlink. Returns the real path of the file, or null when the key is not allowed.
 */
export function resolveConfinedStoragePath(key: unknown, cwd: string = process.cwd()): string | null {
  if (typeof key !== 'string') return null;
  const raw = key.replace(/^\/+/, '');
  if (!raw || raw.length > 600 || raw.includes('\0') || raw.includes('\\')) return null;
  const segments = raw.split('/').filter((s) => s !== '');
  if (segments.length === 0) return null;
  // No "." / ".." segments and no hidden files (.env, .git, ...).
  if (segments.some((s) => s.startsWith('.'))) return null;

  for (const rootName of [path.join('data', 'storage'), 'public']) {
    const root = path.resolve(cwd, rootName);
    const candidate = path.resolve(root, ...segments);
    if (!candidate.startsWith(root + path.sep)) continue;
    try {
      if (!fs.existsSync(candidate)) continue;
      const real = fs.realpathSync(candidate);
      const realRoot = fs.realpathSync(root);
      if (!real.startsWith(realRoot + path.sep)) continue; // a symlink pointing out of the store
      if (!fs.statSync(real).isFile()) continue;
      return real;
    } catch {
      continue;
    }
  }
  return null;
}
