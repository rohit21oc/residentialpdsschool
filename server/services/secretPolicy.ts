import crypto from 'crypto';

/** Public in the repository, so it must never sign production tokens. Kept only for local development and tests. */
export const PUBLIC_DEFAULT_JWT_SECRET = 'residential_pds_sheohar_jwt_production_secret_key_2026';

export type JwtSecretSource = 'env' | 'derived' | 'random' | 'dev-default';

/** True for NODE_ENV=production and for the compiled standalone server (dist/server.cjs). */
export function isProductionRuntime(env: NodeJS.ProcessEnv = process.env, filename?: string): boolean {
  if (env.NODE_ENV === 'production') return true;
  const f = String(filename || '');
  return f.endsWith('.cjs') || f.includes(`${'/'}dist${'/'}`) || f.includes('\\dist\\');
}

/**
 * Secret that signs sign-in tokens.
 * - JWT_SECRET set (and not the public default): used as is.
 * - not production: the public development default (tests and local scripts sign with it).
 * - production without a usable JWT_SECRET: never the public default. Derived from MONGODB_URI (secret, stable across
 *   restarts, so people stay signed in), else random for this process. The operator is told to set JWT_SECRET.
 */
export function resolveJwtSecret(env: NodeJS.ProcessEnv, production: boolean): { secret: string; source: JwtSecretSource; warning?: string } {
  const configured = String(env.JWT_SECRET || '').trim();
  if (configured && configured !== PUBLIC_DEFAULT_JWT_SECRET) {
    return {
      secret: configured,
      source: 'env',
      warning: production && configured.length < 32 ? 'JWT_SECRET is shorter than 32 characters. Use a long random value.' : undefined,
    };
  }
  if (!production) return { secret: PUBLIC_DEFAULT_JWT_SECRET, source: 'dev-default' };
  const uri = String(env.MONGODB_URI || '').trim();
  const warning =
    'JWT_SECRET is not set (or is the public default) in production. A private fallback is being used so tokens cannot be forged; set a long random JWT_SECRET in the server environment.';
  if (uri) {
    return { secret: crypto.createHmac('sha256', uri).update('jwt-fallback-v1').digest('hex'), source: 'derived', warning };
  }
  return { secret: crypto.randomBytes(48).toString('hex'), source: 'random', warning };
}

/** Constant-time string comparison (different lengths compare false without leaking where they differ). */
export function timingSafeEqualStr(a: unknown, b: unknown): boolean {
  const ha = crypto.createHash('sha256').update(String(a ?? '')).digest();
  const hb = crypto.createHash('sha256').update(String(b ?? '')).digest();
  return crypto.timingSafeEqual(ha, hb) && String(a ?? '').length === String(b ?? '').length;
}
