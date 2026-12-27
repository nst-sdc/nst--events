const GENERIC_AUTH_ERROR = 'Sign-in could not be completed. Please try again.';

const AUTH_ERROR_MESSAGES: Record<string, string> = {
  authentication_failed: 'Google sign-in failed. Please try again.',
  access_denied: 'Google sign-in was cancelled. Click Continue with Google whenever you are ready.',
  INSTITUTIONAL_DOMAIN_NOT_ALLOWED:
    'This Google account is not permitted to sign in right now. Please try another account.',
  STUDENT_ACCESS_NOT_AUTHORIZED:
    'Your account is not authorized to access this portal.',
  'Account deactivated':
    'This account has been deactivated. Contact the Tekron organisers if you believe this is a mistake.',
};

const AUTH_ERROR_HEADINGS: Record<string, string> = {
  authentication_failed: 'Authentication failed',
  access_denied: 'Google sign-in cancelled',
  INSTITUTIONAL_DOMAIN_NOT_ALLOWED: 'Account could not be signed in',
  STUDENT_ACCESS_NOT_AUTHORIZED: 'Account could not be signed in',
  'Account deactivated': 'Account deactivated',
};

export function getAuthErrorHeading(raw: string): string {
  const trimmed = raw.trim();
  const matchedKey = Object.keys(AUTH_ERROR_HEADINGS).find(
    (k) => k.toUpperCase() === trimmed.toUpperCase()
  );
  return matchedKey ? AUTH_ERROR_HEADINGS[matchedKey] : 'Unable to sign in';
}

export function getAuthErrorMessage(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return Object.prototype.hasOwnProperty.call(AUTH_ERROR_MESSAGES, trimmed)
    ? AUTH_ERROR_MESSAGES[trimmed]
    : GENERIC_AUTH_ERROR;
}
