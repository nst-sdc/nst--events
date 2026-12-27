import * as Crypto from 'expo-crypto';

/**
 * Mobile OAuth2 PKCE (RFC 7636, S256) client helpers for `/auth/google?platform=mobile`
 * and `/auth/mobile/exchange`.
 */

const UNRESERVED = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';

function base64ToBase64Url(base64: string): string {
  return base64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return base64ToBase64Url(btoa(binary));
}

function readSecureRandomBytes(length: number): Uint8Array {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.getRandomValues) {
    const randomBytes = new Uint8Array(length);
    cryptoObj.getRandomValues(randomBytes);
    return randomBytes;
  }
  if (typeof Crypto.getRandomBytes === 'function') {
    return Crypto.getRandomBytes(length);
  }
  throw new Error('Cryptographically secure random generator unavailable');
}

/**
 * Generates a cryptographically random RFC 7636 code_verifier (43-128 chars).
 */
export function generatePKCEVerifier(length = 64): string {
  if (length < 43 || length > 128) {
    throw new Error('PKCE verifier length must be between 43 and 128 characters');
  }
  const randomBytes = readSecureRandomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += UNRESERVED[randomBytes[i] % UNRESERVED.length];
  }
  return out;
}

/**
 * Computes the S256 code_challenge = BASE64URL(SHA256(ASCII(verifier))).
 */
export async function computeS256Challenge(verifier: string): Promise<string> {
  const cryptoObj = globalThis.crypto;
  if (cryptoObj?.subtle?.digest) {
    const encoded = new TextEncoder().encode(verifier);
    const digest = await cryptoObj.subtle.digest('SHA-256', encoded);
    return toBase64Url(new Uint8Array(digest));
  }
  if (typeof Crypto.digestStringAsync === 'function') {
    const digestBase64 = await Crypto.digestStringAsync(
      Crypto.CryptoDigestAlgorithm.SHA256,
      verifier,
      { encoding: Crypto.CryptoEncoding.BASE64 },
    );
    return base64ToBase64Url(digestBase64);
  }
  throw new Error('WebCrypto SubtleCrypto unavailable for S256 PKCE challenge');
}

export interface MobilePKCETransaction {
  verifier: string;
  challenge: string;
  authorizeUrl: string;
}

let activePKCETransaction: MobilePKCETransaction | null = null;
let activePKCECompletion: Promise<boolean> | null = null;

export function setActivePKCETransaction(tx: MobilePKCETransaction | null): void {
  activePKCETransaction = tx;
  activePKCECompletion = null;
}

export function getActivePKCETransaction(): MobilePKCETransaction | null {
  return activePKCETransaction;
}

export function setActivePKCECompletion(promise: Promise<boolean> | null): void {
  activePKCECompletion = promise;
}

export function getActivePKCECompletion(): Promise<boolean> | null {
  return activePKCECompletion;
}

export function clearActivePKCETransaction(): void {
  activePKCETransaction = null;
  activePKCECompletion = null;
}

/**
 * Creates a single-use PKCE authorization transaction for `/auth/google?platform=mobile`.
 */
export async function beginMobilePKCETransaction(apiBaseUrl: string): Promise<MobilePKCETransaction> {
  const verifier = generatePKCEVerifier(64);
  const challenge = await computeS256Challenge(verifier);
  const base = apiBaseUrl.replace(/\/+$/, '');
  const params = new URLSearchParams({
    platform: 'mobile',
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return {
    verifier,
    challenge,
    authorizeUrl: `${base}/auth/google?${params.toString()}`,
  };
}

export interface MobileTokenExchangeResponse {
  access_token: string;
  refresh_token: string;
}

/**
 * Exchanges a single-use mobile authorization code + retained PKCE verifier.
 * Always clears/invalidates the transaction verifier after a single attempt.
 */
export async function exchangeMobilePKCECode(
  apiBaseUrl: string,
  callbackUrl: string,
  tx: MobilePKCETransaction,
  fetchImpl: typeof fetch = fetch,
  appVersion = '1.0.0',
): Promise<MobileTokenExchangeResponse> {
  const verifier = tx.verifier;
  tx.verifier = '';
  if (!verifier) {
    throw new Error('PKCE verifier already consumed or missing');
  }

  let code: string | null = null;
  let oauthError: string | null = null;
  try {
    const parsed = new URL(callbackUrl);
    code = parsed.searchParams.get('code');
    oauthError = parsed.searchParams.get('error');
  } catch {
    throw new Error('Invalid OAuth callback URL');
  }

  if (oauthError) {
    throw new Error(`OAuth authorization failed: ${oauthError}`);
  }
  if (!code) {
    throw new Error('Missing authorization code in OAuth callback');
  }

  const base = apiBaseUrl.replace(/\/+$/, '');
  const resp = await fetchImpl(`${base}/auth/mobile/exchange`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Client-Platform': 'mobile',
      'X-App-Version': appVersion,
    },
    body: JSON.stringify({ code, code_verifier: verifier }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Mobile OAuth exchange failed (${resp.status}): ${errText}`);
  }

  const data = (await resp.json()) as Partial<MobileTokenExchangeResponse>;
  if (!data.access_token || !data.refresh_token) {
    throw new Error('Incomplete token response from /auth/mobile/exchange');
  }
  return {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
  };
}

