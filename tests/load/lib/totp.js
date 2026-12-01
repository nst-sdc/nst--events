import crypto from 'k6/crypto';

/**
 * Matches apps/api/src/modules/attendance/totp.utils.ts:
 *   TOTP_WINDOW_SECONDS = 30
 *   HMAC_TRUNCATION_LENGTH = 16
 *   VERSION = 'v1'
 *   payload = `v1:${sessionId}:${base64Url(hmac_sha256(qrSecret, "v1:${sessionId}:${windowEpoch}")).slice(0, 16)}`
 */
export function generateTotpToken(sessionId, qrSecret, nowMs = Date.now()) {
  const windowEpoch = Math.floor(nowMs / 30000);
  const hmacInput = `v1:${sessionId}:${windowEpoch}`;
  const base64 = crypto.hmac('sha256', qrSecret, hmacInput, 'base64');
  const base64Url = base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const sig = base64Url.substring(0, 16);
  return `v1:${sessionId}:${sig}`;
}

