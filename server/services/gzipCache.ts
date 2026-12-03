import { createHash } from 'crypto';

/**
 * Remembers the gzip of recent response bodies, keyed by the SHA-1 of the raw JSON, so 30 people logging in at the same
 * moment compress each list once instead of 30 times. Hashing 1.4 MB costs ~3 ms; gzip level 5 costs 20+ ms.
 * A changed list has a different hash, so a stale copy can never be served. Bounded by total bytes (oldest dropped first).
 */
export class GzipCache {
  private map = new Map<string, Buffer>();
  private bytes = 0;
  constructor(private readonly maxBytes = 40 * 1024 * 1024, private readonly minRawBytes = 64 * 1024) {}

  static keyOf(raw: Buffer): string {
    return `${raw.length}:${createHash('sha1').update(raw).digest('base64url')}`;
  }

  /** Only bodies worth the memory are cached. */
  worthCaching(raw: Buffer): boolean {
    return raw.length >= this.minRawBytes;
  }

  get(key: string): Buffer | undefined {
    const hit = this.map.get(key);
    if (hit) { this.map.delete(key); this.map.set(key, hit); } // most recently used goes last
    return hit;
  }

  set(key: string, zipped: Buffer): void {
    if (zipped.length > this.maxBytes / 2) return;
    const old = this.map.get(key);
    if (old) { this.bytes -= old.length; this.map.delete(key); }
    this.map.set(key, zipped);
    this.bytes += zipped.length;
    for (const [k, v] of this.map) {
      if (this.bytes <= this.maxBytes) break;
      this.map.delete(k);
      this.bytes -= v.length;
    }
  }

  get size(): number { return this.map.size; }
  get totalBytes(): number { return this.bytes; }
}
