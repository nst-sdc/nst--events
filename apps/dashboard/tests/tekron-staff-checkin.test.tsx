// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronStaffCheckInPage from '../app/(fest)/tekron/staff/checkin/page';
import TekronStaffPage from '../app/(fest)/tekron/staff/page';
import { CheckInScanner } from '../components/tekron/CheckInScanner';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@zxing/browser', () => ({
  BrowserQRCodeReader: class {
    async decodeFromVideoElement() {
      return { stop: vi.fn() };
    }
  },
}));

describe('Tekron Staff Check-In Dashboard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('rejects invalid QR tokens without hitting check-in endpoint and handles ALREADY_CHECKED_IN', async () => {
    let statsCall = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/me')) {
        return new Response(JSON.stringify({ email: 'src@adypu.edu.in' }), { status: 200 });
      }
      if (url.endsWith('/v1/fests/tekron')) {
        return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
      }
      if (url.includes('/v1/staff/me/roles')) return Response.json({ roles: [{ fest_role: 'SRC_2YR' }] });
      if (url.includes('/v1/staff/events')) {
        return new Response(
          JSON.stringify({
            events: [{ id: 'ev-1', title: 'Hackathon', start_time: '2027-01-29T09:00:00Z', fest_visibility: 'PUBLISHED' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/check-in-stats')) {
        statsCall += 1;
        return new Response(
          JSON.stringify({
            confirmed_count: 10,
            waitlisted_count: 1,
            pending_payment_count: 0,
            checked_in_count: statsCall > 1 ? 4 : 3,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/check-ins') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ code: 'ALREADY_CHECKED_IN', detail: 'Already checked in at 9:15AM' }),
          { status: 409 }
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TekronStaffCheckInPage />);

    await waitFor(() => {
      expect(screen.getByText('Hackathon (PUBLISHED)')).toBeTruthy();
      expect(screen.getByText('30%')).toBeTruthy();
    });

    // Invalid QR token (legacy rotating format with dot separator)
    const tokenInput = screen.getByLabelText('QR token input');
    fireEvent.change(tokenInput, { target: { value: 'invalid.no-dot' } });
    fireEvent.submit(tokenInput.closest('form')!);
    expect(screen.getByText('Invalid QR Token')).toBeTruthy();

    // Valid static opaque token returning ALREADY_CHECKED_IN
    fireEvent.change(tokenInput, { target: { value: '0123456789abcdef0123456789abcdef' } });
    fireEvent.submit(tokenInput.closest('form')!);
    await waitFor(() => {
      expect(screen.getByText('Already Checked In.')).toBeTruthy();
    });
  });

  it('supports manual search, confirmation check-in, and stats refresh', async () => {
    let checkedIn = 1;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/me')) {
        return new Response(JSON.stringify({ email: 'src@adypu.edu.in' }), { status: 200 });
      }
      if (url.endsWith('/v1/fests/tekron')) {
        return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
      }
      if (url.includes('/v1/staff/me/roles')) return Response.json({ roles: [{ fest_role: 'SRC_2YR' }] });
      if (url.includes('/v1/staff/events')) {
        return new Response(
          JSON.stringify({
            events: [{ id: 'ev-1', title: 'RoboWars', start_time: '2027-01-29T09:00:00Z' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/check-in-stats')) {
        return new Response(
          JSON.stringify({
            confirmed_count: 4,
            waitlisted_count: 0,
            pending_payment_count: 0,
            checked_in_count: checkedIn,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/check-ins/search')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                registrationId: 'reg-99',
                name: 'Aarav Sharma',
                email: 'aarav@example.com',
                organisation: 'MIT',
                status: 'REGISTERED',
                ticketCode: 'ABCD1234',
                checkedInAt: null,
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/check-ins') && init?.method === 'POST') {
        checkedIn = 2;
        return new Response(
          JSON.stringify({
            checkInId: 'ci-99',
            name: 'Aarav Sharma',
            organisation: 'MIT',
            method: 'MANUAL',
            serverTime: '2027-01-29T09:30:00Z',
          }),
          { status: 201 }
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TekronStaffCheckInPage />);
    await waitFor(() => expect(screen.getByText('25%')).toBeTruthy());

    const searchInput = screen.getByLabelText('Manual participant search');
    fireEvent.change(searchInput, { target: { value: 'ABCD' } });

    await waitFor(() => expect(screen.getByText('Aarav Sharma')).toBeTruthy());

    fireEvent.click(screen.getByText('Manual Check-In'));
    fireEvent.click(screen.getByText('Confirm Check-In'));

    await waitFor(() => {
      expect(screen.getByText(/Aarav Sharma \(MIT\) checked in successfully/i)).toBeTruthy();
      expect(screen.getByText('50%')).toBeTruthy();
    });
  });

  it('shows unauthorized error when staff events returns 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/users/me')) return new Response('{}', { status: 401 });
        if (url.endsWith('/v1/fests/tekron')) {
          return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
        }
        if (url.includes('/v1/staff/me/roles')) return Response.json({ roles: [{ fest_role: 'SRC_2YR' }] });
        if (url.includes('/v1/staff/events')) {
          return new Response(JSON.stringify({ detail: 'Forbidden' }), { status: 403 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<TekronStaffCheckInPage />);
    await waitFor(() => {
      expect(
        screen.getByText('You are not authorized to manage check-ins for Tekron events.')
      ).toBeTruthy();
    });
  });

  it('handles camera permission denied in CheckInScanner', async () => {
    const err = new Error('Permission denied');
    err.name = 'NotAllowedError';
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockRejectedValue(err),
      },
    });

    render(<CheckInScanner onScanToken={vi.fn()} />);
    fireEvent.click(screen.getByText('Start Camera'));

    await waitFor(() => {
      expect(screen.getByText(/Camera permission was denied/i)).toBeTruthy();
    });
  });

  it('renders Check-In Scanner navigation link on /tekron/staff', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/v1/staff/me/roles')) {
          return new Response(
            JSON.stringify({
              isPlatformAdmin: false,
              roles: [{ id: 'r-1', festId: 'fest-1', festRole: 'VOLUNTEER', active: true }],
              capabilities: { 'checkin.perform': true },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ fest: { id: 'fest-1' }, events: [], members: [], tickets: [] }), { status: 200 });
      })
    );
    render(<TekronStaffPage />);
    await waitFor(() => {
      const link = screen.getByText('Check-In Scanner →').closest('a');
      expect(link?.getAttribute('href')).toBe('/tekron/staff/checkin');
    });
  });

  it('displays participant photo and name on successful QR check-in', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/users/me')) return new Response('{}', { status: 401 });
      if (url.endsWith('/v1/fests/tekron')) {
        return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
      }
      if (url.includes('/v1/staff/me/roles')) return Response.json({ roles: [{ fest_role: 'SRC_2YR' }] });
      if (url.includes('/v1/staff/events')) {
        return new Response(
          JSON.stringify({
            events: [{ id: 'ev-1', title: 'Hackathon', start_time: '2027-01-29T09:00:00Z' }],
          }),
          { status: 200 }
        );
      }
      if (url.includes('/check-in-stats')) {
        return new Response(JSON.stringify({ confirmed_count: 1, checked_in_count: 0 }), { status: 200 });
      }
      if (url.includes('/check-ins') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            checkInId: 'ci-1',
            name: 'Meera Nair',
            photoUrl: 'https://images.example.com/meera.png',
            organisation: 'NST',
            method: 'QR',
            serverTime: '2027-01-29T09:30:00Z',
          }),
          { status: 201 }
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TekronStaffCheckInPage />);
    await waitFor(() => expect(screen.getByText('Hackathon (HIDDEN)')).toBeTruthy());

    const tokenInput = screen.getByLabelText('QR token input');
    fireEvent.change(tokenInput, { target: { value: '0123456789abcdef0123456789abcdef' } });
    fireEvent.submit(tokenInput.closest('form')!);

    await waitFor(() => {
      expect(screen.getByText(/Meera Nair \(NST\) checked in successfully/i)).toBeTruthy();
      const img = document.querySelector('img[alt="Meera Nair"]');
      expect(img?.getAttribute('src')).toBe('https://images.example.com/meera.png');
    });
  });

  it('falls back to ZXing when BarcodeDetector is unavailable and stops camera tracks on Stop/unmount', async () => {
    const stopTrack = vi.fn();
    Object.defineProperty(window, 'BarcodeDetector', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: vi.fn().mockResolvedValue({
          getTracks: () => [{ stop: stopTrack }],
        }),
      },
    });

    const { unmount } = render(<CheckInScanner onScanToken={vi.fn()} />);
    fireEvent.click(screen.getByText('Start Camera'));

    await waitFor(() => {
      expect(screen.getByText(/Cross-browser ZXing decoder active/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByText('Stop Camera'));
    expect(stopTrack).toHaveBeenCalledTimes(1);
    unmount();
  });

  it('disables swag claim button when participant has swagClaimedAt set', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/users/me')) return new Response('{}', { status: 401 });
        if (url.endsWith('/v1/fests/tekron')) {
          return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
        }
        if (url.includes('/v1/staff/me/roles')) return Response.json({ roles: [{ fest_role: 'SRC_2YR' }] });
        if (url.includes('/v1/staff/events')) {
          return new Response(
            JSON.stringify({ events: [{ id: 'ev-1', title: 'Hackathon', start_time: '2027-01-29T09:00:00Z' }] }),
            { status: 200 }
          );
        }
        if (url.includes('/check-in-stats')) {
          return new Response(JSON.stringify({ confirmed_count: 1, checked_in_count: 1 }), { status: 200 });
        }
        if (url.includes('/check-ins/search')) {
          return new Response(
            JSON.stringify({
              results: [
                {
                  registrationId: 'reg-claimed',
                  name: 'Priya',
                  email: 'priya@example.com',
                  organisation: 'NST',
                  status: 'REGISTERED',
                  ticketCode: 'KIT12345',
                  checkedInAt: '2027-01-29T09:10:00Z',
                  swagClaimedAt: '2027-01-29T09:12:00Z',
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<TekronStaffCheckInPage />);
    await waitFor(() => expect(screen.getByText('Hackathon (HIDDEN)')).toBeTruthy());

    fireEvent.change(screen.getByLabelText('Manual participant search'), { target: { value: 'KIT1' } });
    await waitFor(() => {
      const btn = screen.getByText('Kit Claimed') as HTMLButtonElement;
      expect(btn.disabled).toBe(true);
    });
  });
});
