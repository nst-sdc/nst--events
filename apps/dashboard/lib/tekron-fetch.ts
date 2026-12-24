import { API_BASE_URL, refreshToken } from './api';
import { getWebAuthStore } from './auth-store';

/**
 * Authenticated fetch wrapper for Tekron components.
 * Reuses the existing dashboard session architecture:
 *   1. Exchanges the HttpOnly `refreshToken` cookie (Path=/auth) via POST /auth/refresh
 *      for an in-memory access token stored in `getWebAuthStore()`.
 *   2. Attaches `Authorization: Bearer <accessToken>` to API requests.
 *   3. On HTTP 401, transparently refreshes once and retries.
 *
 * Returns a standard Response so callers can cleanly distinguish 401, 403, 409, and 5xx/network errors.
 */
export interface TekronFetchInit extends RequestInit {
  /** Set false for optional session probes on public pages so expired sessions do not redirect. */
  redirectOnSessionDead?: boolean;
}

export async function tekronFetch(pathOrUrl: string, init: TekronFetchInit = {}): Promise<Response> {
  const { redirectOnSessionDead = true, ...requestInit } = init;
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${API_BASE_URL}${pathOrUrl}`;
  const isAuthEndpoint = url.includes('/auth/refresh') || url.includes('/auth/logout');
  const authStore = getWebAuthStore();
  const hadSession = Boolean(authStore.accessToken);

  // Proactively exchange the HttpOnly refreshToken cookie on first authenticated call after OAuth redirect.
  if (!isAuthEndpoint && !authStore.accessToken && !authStore.isLoggingOut) {
    const res = await refreshToken();
    if (res.status === 'SUCCESS' && !authStore.isLoggingOut) {
      authStore.setAccessToken(res.token);
    }
  }

  const buildHeaders = (token: string | null): Record<string, string> => {
    const merged: Record<string, string> = {
      'X-Client-Platform': 'web',
      'X-App-Version': '1.0.0',
      ...(requestInit.headers as Record<string, string> | undefined),
    };
    if (token && !isAuthEndpoint) {
      merged['Authorization'] = `Bearer ${token}`;
    }
    return merged;
  };

  let response = await fetch(url, {
    ...requestInit,
    credentials: 'include',
    headers: buildHeaders(authStore.accessToken),
  });

  if (response.status === 401 && !isAuthEndpoint && !authStore.isLoggingOut) {
    const refreshed = await refreshToken();
    if (refreshed.status === 'SUCCESS' && !authStore.isLoggingOut) {
      authStore.setAccessToken(refreshed.token);
      response = await fetch(url, {
        ...requestInit,
        credentials: 'include',
        headers: buildHeaders(refreshed.token),
      });
    } else if (refreshed.status === 'SESSION_DEAD' && hadSession && redirectOnSessionDead) {
      authStore.logout();
    }
  }

  return response;
}
