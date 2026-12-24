import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import VerifyCertificatePage from '../app/(fest)/verify/[id]/page';

const VALID_ID = '11111111-2222-3333-4444-555555555555';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('VerifyCertificatePage', () => {
  it('sends required web and version headers and renders valid certificate details', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: VALID_ID,
          status: 'VALID',
          name: 'Aarav Sharma',
          eventTitle: 'Tekron Hackathon',
          eventStartTime: '2027-01-30T10:00:00Z',
          kind: 'PARTICIPATION',
          issuedAt: '2027-01-31T12:00:00Z',
          revokedAt: null,
        }),
        { status: 200 },
      ),
    );

    const el = await VerifyCertificatePage({ params: Promise.resolve({ id: VALID_ID }) });
    render(el);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(String(url)).toContain(`/v1/verify/${VALID_ID}`);
    const headers = init?.headers as Record<string, string>;
    expect(headers['X-Client-Platform']).toBe('web');
    expect(headers['X-App-Version']).toBe('1.0.0');

    expect(screen.getByText('VALID')).toBeTruthy();
    expect(screen.getByText('Aarav Sharma')).toBeTruthy();
    expect(screen.getByText('Tekron Hackathon')).toBeTruthy();
    expect(screen.getByText('Participation Certificate')).toBeTruthy();
    expect(screen.getByText(`Certificate ID: ${VALID_ID}`)).toBeTruthy();
  });

  it('renders revoked status and date without exposing any revocation reason', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: VALID_ID,
          status: 'REVOKED',
          name: 'Aarav Sharma',
          eventTitle: 'Tekron Hackathon',
          kind: 'PARTICIPATION',
          revokedAt: '2027-02-01T10:00:00Z',
          revokeReason: 'Internal investigation #42',
        }),
        { status: 200 },
      ),
    );

    const el = await VerifyCertificatePage({ params: Promise.resolve({ id: VALID_ID }) });
    render(el);

    expect(screen.getByText('REVOKED')).toBeTruthy();
    expect(screen.getByText(/This certificate was revoked/i)).toBeTruthy();
    expect(screen.queryByText(/Internal investigation/i)).toBeNull();
  });

  it('shows invalid ID message without calling backend for malformed IDs', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const el = await VerifyCertificatePage({ params: Promise.resolve({ id: 'not-a-uuid' }) });
    render(el);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(screen.getByText('Invalid Certificate ID')).toBeTruthy();
    expect(screen.queryByText(/not-a-uuid/)).toBeNull();
  });

  it('shows not found for 404 responses', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 404 }));
    const el = await VerifyCertificatePage({ params: Promise.resolve({ id: VALID_ID }) });
    render(el);

    expect(screen.getByText('Certificate Not Found')).toBeTruthy();
  });

  it('shows unavailable message on 500 or network error without leaking details', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('pg stack trace', { status: 500 }));
    const el = await VerifyCertificatePage({ params: Promise.resolve({ id: VALID_ID }) });
    render(el);

    expect(screen.getByText('Verification Unavailable')).toBeTruthy();
    expect(screen.queryByText(/pg stack trace/)).toBeNull();
  });
});

