// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TicketQRModal } from '../components/tekron/TicketQRModal';
import { getWebAuthStore } from '../lib/auth-store';

const qrPropsSpy = vi.hoisted(() => vi.fn());
vi.mock('qrcode.react', async () => {
  const actual = await vi.importActual<typeof import('qrcode.react')>('qrcode.react');
  return {
    ...actual,
    QRCodeSVG: (props: React.ComponentProps<typeof actual.QRCodeSVG>) => {
      qrPropsSpy(props);
      return <actual.QRCodeSVG {...props} />;
    },
  };
});

describe('TicketQRModal (Static Event Ticket QR)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    qrPropsSpy.mockClear();
    getWebAuthStore().setAccessToken('owner-token');
  });

  it('fetches once, encodes exact static opaque token with zero countdown or download link', async () => {
    const token = 'abcdef0123456789abcdef0123456789';
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      void input;
      return new Response(JSON.stringify({ token, ticketCode: 'AB12CD34' }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TicketQRModal registrationId="reg-123" eventTitle="Hackathon" onClose={vi.fn()} />);

    await waitFor(() => {
      expect(qrPropsSpy).toHaveBeenCalledWith(
        expect.objectContaining({ value: token, level: 'M', marginSize: 4 })
      );
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/v1/me/tickets/reg-123/secret?format=qr');
    expect(screen.getByText('AB12CD34')).toBeTruthy();
    expect(screen.queryByText(/refreshes automatically/i)).toBeNull();
    expect(screen.queryByRole('button', { name: /download/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /download/i })).toBeNull();
  });

  it('rejects unconfirmed registrations and legacy rotating tokens', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ detail: 'Registration is not confirmed' }), { status: 409 })
      )
    );
    const { rerender } = render(
      <TicketQRModal registrationId="reg-unconf" eventTitle="Hackathon" onClose={vi.fn()} />
    );
    await waitFor(() => {
      expect(screen.getByText('Registration is not confirmed')).toBeTruthy();
    });
    expect(qrPropsSpy).not.toHaveBeenCalled();

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ token: 'reg-123.deadbeef01234567' }), { status: 200 })
      )
    );
    rerender(<TicketQRModal registrationId="reg-legacy" eventTitle="Hackathon" onClose={vi.fn()} />);
    await waitFor(() => {
      expect(screen.getByText('Ticket pass is unavailable.')).toBeTruthy();
    });
    expect(qrPropsSpy).not.toHaveBeenCalled();
  });

  it('closes when pressing Escape', () => {
    const onClose = vi.fn();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<TicketQRModal registrationId="reg-esc" eventTitle="Hackathon" onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
