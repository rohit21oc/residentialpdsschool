import { User } from '../types';

/**
 * Parses JWT token expiration safely without external libraries
 */
function parseJwtExp(token: string): number | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    let base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4) base64 += '=';
    const jsonStr =
      typeof atob === 'function'
        ? atob(base64)
        : typeof Buffer !== 'undefined'
        ? Buffer.from(base64, 'base64').toString('utf8')
        : null;

    if (!jsonStr) return null;
    const parsed = JSON.parse(jsonStr);
    return typeof parsed.exp === 'number' ? parsed.exp * 1000 : null;
  } catch {
    return null;
  }
}

/**
 * Mobile Storage Layer
 * Manages JWT tokens, user profiles, and session states.
 * Enforces session expiration, secure memory isolation, and clean wipe on logout.
 */
class AuthStorageService {
  private token: string | null = null;
  private user: User | null = null;
  private activeStudentId: string | null = null;
  private rememberMe = true;

  // In-memory key-value cache
  private memoryCache: Map<string, string> = new Map();

  constructor() {
    this.hydrateFromEnvironment();
  }

  private hydrateFromEnvironment() {
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
        const storedToken = globalThis.localStorage.getItem('pds_mobile_token');
        const storedUser = globalThis.localStorage.getItem('pds_mobile_user');
        const storedChild = globalThis.localStorage.getItem('pds_mobile_active_student_id');

        if (storedToken) {
          // Verify token has not expired
          const exp = parseJwtExp(storedToken);
          if (exp && Date.now() > exp) {
            this.clearSession();
            return;
          }
          this.token = storedToken;
        }

        if (storedUser) {
          try {
            this.user = JSON.parse(storedUser);
          } catch {}
        }
        if (storedChild) this.activeStudentId = storedChild;
      }
    } catch {}
  }

  public async setSession(token: string, user: User, rememberMe = true): Promise<void> {
    this.token = token;
    this.user = user;
    this.rememberMe = rememberMe;

    const userJson = JSON.stringify(user);
    this.memoryCache.set('pds_mobile_token', token);
    this.memoryCache.set('pds_mobile_user', userJson);

    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && rememberMe) {
        globalThis.localStorage.setItem('pds_mobile_token', token);
        globalThis.localStorage.setItem('pds_mobile_user', userJson);
      }
    } catch {}
  }

  public getToken(): string | null {
    const currentToken = this.token || this.memoryCache.get('pds_mobile_token') || null;
    if (!currentToken) return null;

    // Verify token expiration
    const exp = parseJwtExp(currentToken);
    if (exp && Date.now() > exp) {
      this.clearSession();
      return null;
    }

    return currentToken;
  }

  public getUser(): User | null {
    if (!this.getToken()) {
      return null;
    }
    if (!this.user) {
      const cached = this.memoryCache.get('pds_mobile_user');
      if (cached) {
        try {
          this.user = JSON.parse(cached);
        } catch {}
      }
    }
    return this.user;
  }

  public isTokenExpired(): boolean {
    const token = this.token || this.memoryCache.get('pds_mobile_token');
    if (!token) return true;
    const exp = parseJwtExp(token);
    if (!exp) return false;
    return Date.now() > exp;
  }

  public updateUser(updates: Partial<User>): User | null {
    if (!this.user) return null;
    this.user = { ...this.user, ...updates };
    const userJson = JSON.stringify(this.user);
    this.memoryCache.set('pds_mobile_user', userJson);
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
        globalThis.localStorage.setItem('pds_mobile_user', userJson);
      }
    } catch {}
    return this.user;
  }

  public setActiveStudentId(id: string): void {
    this.activeStudentId = id;
    this.memoryCache.set('pds_mobile_active_student_id', id);
    if (this.user) {
      this.user.activeStudentId = id;
    }
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
        globalThis.localStorage.setItem('pds_mobile_active_student_id', id);
      }
    } catch {}
  }

  public getActiveStudentId(): string | null {
    return this.activeStudentId || this.user?.activeStudentId || this.user?.studentId || null;
  }

  public async clearSession(): Promise<void> {
    this.token = null;
    this.user = null;
    this.activeStudentId = null;
    this.memoryCache.clear();

    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
        globalThis.localStorage.removeItem('pds_mobile_token');
        globalThis.localStorage.removeItem('pds_mobile_user');
        globalThis.localStorage.removeItem('pds_mobile_active_student_id');
      }
    } catch {}
  }

  public isAuthenticated(): boolean {
    return !!this.getToken() && !!this.getUser();
  }
}

export const authStorage = new AuthStorageService();
