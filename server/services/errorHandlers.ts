import type { NextFunction, Request, Response } from 'express';

const isDbError = (err: any): boolean =>
  !!err &&
  (err.name === 'MongooseError' ||
    err.name === 'MongoNetworkError' ||
    err.name === 'MongoServerSelectionError' ||
    (typeof err.message === 'string' && (err.message.includes('buffering timed out') || err.message.includes('connect ECONNREFUSED'))));

/**
 * Database unreachable: say so (503, Retry-After) for every method. Clients keep their cached data and retry, instead of
 * being handed an empty list as if the school had no records.
 */
export function databaseOfflineHandler(err: any, req: Request, res: Response, next: NextFunction) {
  if (!isDbError(err)) return next(err);
  if (res.headersSent) return next(err);
  console.warn('[Server] Database offline while serving', req.method, req.path);
  res.setHeader('Retry-After', '5');
  return res.status(503).json({
    success: false,
    code: 'DB_UNAVAILABLE',
    error: 'Service temporarily unavailable (database offline). Please try again in a moment.',
  });
}

/** Last-resort handler: JSON, right status for client mistakes (bad JSON, too large), no stack or internals in the body. */
export function finalErrorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return next(err);
  let status = Number(err?.status || err?.statusCode) || 500;
  if (status < 400 || status > 599) status = 500;
  let error = 'Something went wrong on the server. Please try again.';
  if (err?.type === 'entity.too.large' || status === 413) {
    status = 413;
    error = 'The request is too large.';
  } else if (err?.type === 'entity.parse.failed') {
    status = 400;
    error = 'The request body is not valid JSON.';
  } else if (status < 500) {
    error = 'The request could not be processed.';
  } else {
    console.error('[Server] Unhandled error on', req.method, req.path, '-', err?.message || err);
  }
  return res.status(status).json({ success: false, error });
}
