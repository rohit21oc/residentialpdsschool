/**
 * Lightweight performance logging (no PII, no request bodies, no query strings, no ids).
 *  - requests slower than SLOW_REQUEST_MS are logged as  "METHOD /route/pattern status ms bytes"
 *  - event-loop lag (the time the whole server was frozen) above LAG_WARN_MS is logged every few seconds
 *  - timed() wraps heavy background jobs (fee engine...) and logs the ones above a threshold
 * Thresholds can be changed with PERF_SLOW_REQUEST_MS / PERF_LAG_WARN_MS (milliseconds).
 */
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';
import type { Request, Response, NextFunction } from 'express';

const SLOW_REQUEST_MS = Number(process.env.PERF_SLOW_REQUEST_MS) || 200;
const LAG_WARN_MS = Number(process.env.PERF_LAG_WARN_MS) || 100;
const LAG_REPORT_EVERY_MS = 5000;

/** Route pattern when Express knows it (/api/students/:id), else the path with long / numeric segments masked. */
export function safeRouteLabel(req: Pick<Request, 'baseUrl' | 'path'> & { route?: { path?: unknown } }): string {
  if (req.route && typeof req.route.path === 'string') return `${req.baseUrl || ''}${req.route.path}`;
  return String(req.path || '/')
    .split('/')
    .map((seg) => (/^\d+$/.test(seg) || seg.length > 24 ? ':x' : seg))
    .join('/');
}

export function slowRequestLogger(req: Request, res: Response, next: NextFunction): void {
  const t0 = performance.now();
  res.on('finish', () => {
    const ms = performance.now() - t0;
    if (ms < SLOW_REQUEST_MS) return;
    const bytes = Number(res.getHeader('Content-Length')) || undefined;
    console.warn(`[perf] slow request ${req.method} ${safeRouteLabel(req)} ${res.statusCode} ${Math.round(ms)}ms${bytes ? ` ${bytes}B` : ''}`);
  });
  next();
}

let lagTimer: NodeJS.Timeout | null = null;
export function startEventLoopLagMonitor(): void {
  if (lagTimer) return;
  const h = monitorEventLoopDelay({ resolution: 10 });
  h.enable();
  lagTimer = setInterval(() => {
    const maxMs = h.max / 1e6;
    const p99Ms = h.percentile(99) / 1e6;
    h.reset();
    if (maxMs >= LAG_WARN_MS) console.warn(`[perf] event-loop lag max=${Math.round(maxMs)}ms p99=${Math.round(p99Ms)}ms (whole server was blocked)`);
  }, LAG_REPORT_EVERY_MS);
  lagTimer.unref();
}

/** Run fn and log when it took longer than warnMs. Returns fn's result. */
export function timed<T>(label: string, fn: () => T, warnMs = 50): T {
  const t0 = performance.now();
  try {
    return fn();
  } finally {
    const ms = performance.now() - t0;
    if (ms >= warnMs) console.warn(`[perf] ${label} took ${Math.round(ms)}ms`);
  }
}
