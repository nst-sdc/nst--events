import { API_BASE_URL } from './api';

// Google OAuth must navigate to the backend, including when it is proxied at the same origin.
export function tekronSignInUrl(returnTo: string) {
  return `${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent(returnTo)}`;
}
