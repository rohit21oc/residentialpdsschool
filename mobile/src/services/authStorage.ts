import { User } from '../types';

/**
 * Mobile Storage Layer
 * In standard React Native, this wraps AsyncStorage.
 * Here we provide an in-memory & persistent storage adapter.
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
    // If running in an environment with global localStorage (web preview/test), hydrate
    try {
      if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
        const storedToken = globalThis.localStorage.getItem('pds_mobile_token');
        const storedUser = globalThis.localStorage.getItem('pds_mobile_user');
        const storedChild = globalThis.localStorage.getItem('pds_mobile_active_student_id');
        if (storedToken) this.token = storedToken;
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
    return this.token || this.memoryCache.get('pds_mobile_token') || null;
  }

  public getUser(): User | null {
    return this.user;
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
