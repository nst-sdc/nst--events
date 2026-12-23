// In-memory access token store for Web (Next.js client)
// This strictly avoids localStorage to prevent XSS exfiltration of access tokens.
// The refresh token is managed exclusively via HttpOnly cookies by the backend.

import { getQueryClient } from './query-client';

export function extractJwtSubject(token: string | null): string | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length >= 2) {
    try {
      const base64Url = parts[1];
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const jsonPayload = typeof atob === 'function'
        ? atob(base64)
        : Buffer.from(base64, 'base64').toString('utf-8');
      const parsed = JSON.parse(jsonPayload);
      if (parsed && typeof parsed === 'object') {
        const sub = parsed.sub ?? parsed.userId ?? parsed.id;
        if (typeof sub === 'string' && sub.trim()) {
          return sub.trim();
        }
      }
    } catch {
      // In case of non-JWT payload, fall through
    }
  }
  return token.trim();
}

const SENSITIVE_RETURN_PARAMS = ['token', 'access_token', 'refresh_token', 'code', 'state', 'secret', 'error'];

function resolveLogoutRedirect(explicit?: string): string {
  if (explicit && explicit.startsWith('/') && !explicit.startsWith('//') && !explicit.includes('\\')) {
    return explicit;
  }
  if (typeof window === 'undefined') {
    return '/login';
  }
  const pathname = window.location.pathname || '/';
  if (pathname === '/login' || pathname === '/tekron/sign-in') {
    return pathname;
  }
  if (pathname === '/tekron' || pathname.startsWith('/tekron/')) {
    const params = new URLSearchParams(window.location.search || '');
    for (const key of SENSITIVE_RETURN_PARAMS) {
      params.delete(key);
    }
    const qs = params.toString();
    const safeReturn = qs ? `${pathname}?${qs}` : pathname;
    return `/tekron/sign-in?returnTo=${encodeURIComponent(safeReturn)}`;
  }
  return '/login';
}

export interface WebAuthStore {
  accessToken: string | null;
  userId: string | null;
  isLoggingOut: boolean;
  setLoggingOut: (isLoggingOut: boolean) => void;
  setAccessToken: (token: string | null, userId?: string | null) => void;
  logout: (redirectTo?: string) => void;
}

const authState: WebAuthStore = {
  accessToken: null,
  userId: null,
  isLoggingOut: false,
  setLoggingOut: (isLoggingOut: boolean) => {
    authState.isLoggingOut = isLoggingOut;
  },
  setAccessToken: (token: string | null, explicitUserId?: string | null) => {
    // If user is logging out, ignore any token setting (e.g. from a racing in-flight refresh)
    if (authState.isLoggingOut && token !== null) {
      return;
    }

    const prevUserId = authState.userId;
    const nextUserId = token
      ? (explicitUserId !== undefined ? explicitUserId : extractJwtSubject(token))
      : null;

    // Purge cache if session is explicitly cleared (revocation / logout)
    // or if the user principal has transitioned to a different user identity.
    if (prevUserId && (!nextUserId || prevUserId !== nextUserId)) {
      getQueryClient().clear();
    }

    authState.accessToken = token;
    authState.userId = nextUserId;
  },
  logout: (redirectTo?: string) => {
    authState.accessToken = null;
    authState.userId = null;
    authState.isLoggingOut = false;
    getQueryClient().clear();
    if (typeof document !== 'undefined') {
      document.cookie = 'user_role=; Path=/; Expires=Thu, 01 Jan 1970 00:00:01 GMT; SameSite=Lax';
    }
    if (typeof window !== 'undefined') {
      window.sessionStorage?.removeItem('return_to');
      window.location.href = resolveLogoutRedirect(redirectTo);
    }
  },
};

export const getWebAuthStore = () => authState;
