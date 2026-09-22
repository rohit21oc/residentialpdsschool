/**
 * Centralized API Configuration & Backend Connectivity Management
 * 
 * Supports both:
 * 1. Full-stack unified deployment (backend & frontend on same domain/port)
 * 2. Static frontend deployment (Vercel, Netlify, Cloudflare Pages, GitHub Pages, etc.)
 *    connecting to a separate remote backend server via VITE_API_URL or runtime configuration.
 */

// Storage keys
const BACKEND_URL_STORAGE_KEY = 'PDS_BACKEND_API_URL';
const DEFAULT_CLOUD_RUN_URL = 'https://ais-pre-v4awkku7tjuhs2apewlger-909799153143.asia-southeast1.run.app';

declare global {
  interface Window {
    __PDS_API_URL__?: string;
  }
}

/**
 * Normalizes a URL by trimming trailing slashes and ensuring valid protocol
 */
export function normalizeUrl(url: string): string {
  let cleaned = (url || '').trim();
  if (!cleaned) return '';
  cleaned = cleaned.replace(/\/+$/, ''); // Remove trailing slashes
  if (!/^https?:\/\//i.test(cleaned) && !cleaned.startsWith('/')) {
    // If user provided a domain without protocol, default to https
    cleaned = (cleaned.startsWith('localhost') || cleaned.startsWith('127.0.0.1'))
      ? `http://${cleaned}`
      : `https://${cleaned}`;
  }
  return cleaned;
}

/**
 * Determines whether the current environment is running as an isolated static frontend
 */
export function isStaticFrontendHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  const port = window.location.port;

  // Known static hosting domains or Vite preview port 5173
  const isStaticHost =
    host.includes('vercel.app') ||
    host.includes('netlify.app') ||
    host.includes('github.io') ||
    host.includes('pages.dev') ||
    host.includes('firebaseapp.com') ||
    host.includes('web.app') ||
    host.includes('s3') ||
    host.includes('surge.sh') ||
    port === '5173' ||
    port === '4173';

  return isStaticHost;
}

/**
 * Gets the configured Backend API Base URL
 */
export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') return '';

  // 1. Production Render Deployment Mapping:
  // Frontend: https://residentialpdspublicschool.onrender.com
  // Backend API: https://residentialpdsschool.onrender.com
  const hostname = window.location.hostname.toLowerCase();
  if (hostname.includes('residentialpdspublicschool.onrender.com') || hostname === 'residentialpdspublicschool.onrender.com') {
    return 'https://residentialpdsschool.onrender.com';
  }

  // 2. Vite environment variables (e.g. VITE_API_URL set in deployment)
  const envUrl =
    (import.meta as any).env?.VITE_API_URL ||
    (import.meta as any).env?.VITE_API_BASE_URL ||
    (import.meta as any).env?.VITE_BACKEND_URL;
  if (envUrl) {
    return normalizeUrl(envUrl);
  }

  // 3. Manually configured URL from user/admin saved in localStorage
  const savedUrl = localStorage.getItem(BACKEND_URL_STORAGE_KEY);
  if (savedUrl) {
    return normalizeUrl(savedUrl);
  }

  // 4. Global runtime variable injected by server or deployment script
  if (window.__PDS_API_URL__) {
    return normalizeUrl(window.__PDS_API_URL__);
  }

  // 5. If running on a static hosting platform and no backend URL was supplied,
  // use the default known AI Studio production backend URL
  if (isStaticFrontendHost()) {
    return DEFAULT_CLOUD_RUN_URL;
  }

  // 6. Default to relative root (same origin) for full-stack deployment
  return '';
}

/**
 * Sets a custom backend API URL in localStorage and dispatches a notification event
 */
export function setApiBaseUrl(url: string): void {
  if (typeof window === 'undefined') return;
  const normalized = normalizeUrl(url);
  if (normalized) {
    localStorage.setItem(BACKEND_URL_STORAGE_KEY, normalized);
  } else {
    localStorage.removeItem(BACKEND_URL_STORAGE_KEY);
  }
  window.dispatchEvent(
    new CustomEvent('pds:backend_url_changed', {
      detail: { url: normalized },
    })
  );
}

/**
 * Clears custom backend API URL (reverts to automatic detection)
 */
export function clearApiBaseUrl(): void {
  if (typeof window === 'undefined') return;
  localStorage.removeItem(BACKEND_URL_STORAGE_KEY);
  window.dispatchEvent(
    new CustomEvent('pds:backend_url_changed', {
      detail: { url: '' },
    })
  );
}

/**
 * Resolves any relative API endpoint path to a fully qualified or clean relative URL
 * e.g. '/api/auth/login' -> 'https://backend.domain/api/auth/login' (if external backend)
 *                      or '/api/auth/login' (if same origin)
 */
export function getApiUrl(endpoint: string): string {
  if (!endpoint) return '';
  if (/^https?:\/\//i.test(endpoint) || endpoint.startsWith('blob:') || endpoint.startsWith('data:')) {
    return endpoint;
  }

  const base = getApiBaseUrl();
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

  if (!base) {
    return cleanEndpoint;
  }

  return `${base}${cleanEndpoint}`;
}

/**
 * Resolves a fileKey or stored photo/document URL to an accessible view/download URL.
 * Automatically prepends the active backend API URL if needed.
 */
export function getFileContentUrl(fileKeyOrUrl?: string): string {
  if (!fileKeyOrUrl) return '';
  if (
    fileKeyOrUrl.startsWith('http://') ||
    fileKeyOrUrl.startsWith('https://') ||
    fileKeyOrUrl.startsWith('blob:') ||
    fileKeyOrUrl.startsWith('data:')
  ) {
    return fileKeyOrUrl;
  }

  // If already formatted as /api/files/content?key=..., ensure it points to backend
  if (fileKeyOrUrl.startsWith('/api/files/content')) {
    return getApiUrl(fileKeyOrUrl);
  }

  const cleanKey = fileKeyOrUrl.replace(/^\/+/, '');
  return `${getApiUrl('/api/files/content')}?key=${encodeURIComponent(cleanKey)}`;
}

export interface BackendHealthResponse {
  status: string;
  application?: string;
  school?: string;
  code?: string;
  academicSession?: string;
  timestamp?: string;
}

export interface BackendHealthResult {
  connected: boolean;
  isConnected?: boolean;
  url: string;
  error?: string;
  message?: string;
  latencyMs?: number;
  r2Bucket?: string;
  data?: BackendHealthResponse;
}

// Aliases for component convenience
export const getBackendBaseUrl = getApiBaseUrl;
export const setCustomBackendUrl = (url: string | null): void => {
  if (!url) {
    clearApiBaseUrl();
  } else {
    setApiBaseUrl(url);
  }
};

/**
 * Checks connectivity to the backend server with a 4-second timeout and latency measurement
 */
export async function testBackendConnection(
  targetUrl?: string
): Promise<BackendHealthResult> {
  const base = targetUrl !== undefined ? normalizeUrl(targetUrl) : getApiBaseUrl();
  const testUrl = base ? `${base}/api/health` : '/api/health';

  const startTime = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4000);

  try {
    const res = await fetch(testUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;

    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      const msg = `Server returned HTTP ${res.status} (${contentType || 'non-JSON response'}). Ensure backend is running and CORS is enabled.`;
      return {
        connected: false,
        isConnected: false,
        url: testUrl,
        error: msg,
        message: msg,
        latencyMs,
      };
    }

    const data: BackendHealthResponse = await res.json();
    return {
      connected: true,
      isConnected: true,
      url: testUrl,
      message: `Connected successfully to ${data.school || 'School ERP Backend'}`,
      latencyMs,
      r2Bucket: 'school-management-r2',
      data,
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    const latencyMs = Date.now() - startTime;
    const isTimeout = err.name === 'AbortError';
    const msg = isTimeout
      ? 'Connection timed out after 4 seconds. Please check if the server is active.'
      : err.message || 'Failed to connect to backend server. Network or CORS error.';
    return {
      connected: false,
      isConnected: false,
      url: testUrl,
      error: msg,
      message: msg,
      latencyMs,
    };
  }
}

export const AUTH_TOKEN_KEY = 'pradnya_auth_token';

export function getAuthToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(AUTH_TOKEN_KEY) || sessionStorage.getItem(AUTH_TOKEN_KEY) || null;
}

export function getAuthHeaders(extraHeaders: Record<string, string> = {}): Record<string, string> {
  const token = getAuthToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}
