import { createHash, randomBytes as nodeRandomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  CryptoEncoding: { BASE64: 'base64' },
  getRandomBytes: (byteCount: number) => new Uint8Array(nodeRandomBytes(byteCount)),
  digestStringAsync: async (_algo: string, data: string) =>
    createHash('sha256').update(data, 'utf8').digest('base64'),
}));

import {
  beginMobilePKCETransaction,
  clearActivePKCETransaction,
  computeS256Challenge,
  exchangeMobilePKCECode,
  generatePKCEVerifier,
  getActivePKCETransaction,
  setActivePKCETransaction,
} from '../src/lib/oauth-pkce';

describe('Mobile OAuth PKCE (E2)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('falls back to expo-crypto when globalThis.crypto is unavailable (Hermes/React Native)', async () => {
    vi.stubGlobal('crypto', undefined);

    const v1 = generatePKCEVerifier(64);
    const v2 = generatePKCEVerifier(64);
    expect(v1).toHaveLength(64);
    expect(v1).not.toEqual(v2);
    expect(v1).toMatch(/^[A-Za-z0-9\-._~]+$/);

    // RFC 7636 Appendix B official S256 test vector
    const rfcVerifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const rfcChallenge = await computeS256Challenge(rfcVerifier);
    expect(rfcChallenge).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');

    const tx = await beginMobilePKCETransaction('https://api.nst-events.nstsdc.org');
    expect(tx.verifier).toHaveLength(64);
    expect(tx.challenge).toBe(await computeS256Challenge(tx.verifier));
    expect(tx.authorizeUrl).toContain('code_challenge_method=S256');
  });
  it('generates RFC 7636 verifier and deterministic S256 challenge', async () => {
    const v1 = generatePKCEVerifier(64);
    const v2 = generatePKCEVerifier(64);
    expect(v1).toHaveLength(64);
    expect(v1).not.toEqual(v2);
    expect(v1).toMatch(/^[A-Za-z0-9\-._~]+$/);

    const c1 = await computeS256Challenge(v1);
    const c2 = await computeS256Challenge(v1);
    expect(c1).toEqual(c2);
    expect(c1).not.toContain('=');
    expect(c1).not.toContain('+');
    expect(c1).not.toContain('/');
  });

  it('builds /auth/google?platform=mobile URL with S256 challenge and exchanges code with verifier once', async () => {
    const tx = await beginMobilePKCETransaction('https://api.nst-events.nstsdc.org');
    const url = new URL(tx.authorizeUrl);
    expect(url.pathname).toBe('/auth/google');
    expect(url.searchParams.get('platform')).toBe('mobile');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('code_challenge')).toBe(tx.challenge);

    const mockFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const headers = init?.headers as Record<string, string> | undefined;
      expect(headers?.['X-Client-Platform']).toBe('mobile');
      expect(headers?.['X-App-Version']).toBeTruthy();
      const body = JSON.parse(String(init?.body));
      expect(body.code).toBe('single-use-code-123');
      expect(body.code_verifier).toHaveLength(64);
      return new Response(
        JSON.stringify({ access_token: 'jwt-access', refresh_token: 'rt-refresh' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as unknown as typeof fetch;

    const tokens = await exchangeMobilePKCECode(
      'https://api.nst-events.nstsdc.org',
      'nstevents://(auth)/callback?code=single-use-code-123',
      tx,
      mockFetch,
    );
    expect(tokens).toEqual({ access_token: 'jwt-access', refresh_token: 'rt-refresh' });

    // Verifier is cleared after single attempt (replay rejected client-side too).
    await expect(
      exchangeMobilePKCECode(
        'https://api.nst-events.nstsdc.org',
        'nstevents://(auth)/callback?code=single-use-code-123',
        tx,
        mockFetch,
      ),
    ).rejects.toThrow(/already consumed/);
  });

  it('rejects OAuth error callbacks, missing codes, and expired/401 exchange responses', async () => {
    const tx1 = await beginMobilePKCETransaction('https://api.nst-events.nstsdc.org');
    await expect(
      exchangeMobilePKCECode(
        'https://api.nst-events.nstsdc.org',
        'nstevents://(auth)/callback?error=access_denied',
        tx1,
      ),
    ).rejects.toThrow(/access_denied/);

    const tx2 = await beginMobilePKCETransaction('https://api.nst-events.nstsdc.org');
    const mock401 = vi.fn(async () => new Response('expired', { status: 401 })) as unknown as typeof fetch;
    await expect(
      exchangeMobilePKCECode(
        'https://api.nst-events.nstsdc.org',
        'nstevents://(auth)/callback?code=expired-code',
        tx2,
        mock401,
      ),
    ).rejects.toThrow(/401/);
  });

  it('tracks and clears the active PKCE transaction across callback route handoff', async () => {
    const tx = await beginMobilePKCETransaction('https://api.nst-events.nstsdc.org');
    expect(getActivePKCETransaction()).toBeNull();
    setActivePKCETransaction(tx);
    expect(getActivePKCETransaction()).toBe(tx);
    clearActivePKCETransaction();
    expect(getActivePKCETransaction()).toBeNull();
  });
});

