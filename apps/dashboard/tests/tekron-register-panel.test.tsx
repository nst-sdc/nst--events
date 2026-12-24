// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RegisterPanel, type TekronEventSummary } from '../components/tekron/RegisterPanel';
import { getWebAuthStore } from '../lib/auth-store';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const soloEvent: TekronEventSummary = {
  id: 'ev-solo',
  title: 'Prompt Workshop',
  slug: 'prompt-workshop',
  start_time: '2027-01-29T09:00:00Z',
  end_time: '2027-01-29T12:00:00Z',
  is_paid: false,
  price_paise: 0,
  registration_count: 10,
  registration_state: 'OPEN',
  registration_type: 'INDIVIDUAL',
};

describe('RegisterPanel Duplicate Registration Prevention (Feature 6)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    getWebAuthStore().setAccessToken('owner-token');
  });

  it('detects existing registration on mount and hides the registration form', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/live')) {
          return new Response(JSON.stringify({ registrationState: 'OPEN', seatsLeft: 50, isPaid: false, pricePaise: 0, paymentsMode: 'test' }), { status: 200 });
        }
        if (url.includes('/v1/tekron/me/registrations')) {
          return new Response(
            JSON.stringify({
              registrations: [
                {
                  id: 'reg-1',
                  eventId: 'ev-solo',
                  status: 'REGISTERED',
                  ticketCode: 'ABC12345',
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<RegisterPanel event={soloEvent} />);

    await waitFor(() => expect(screen.getByText('ABC12345')).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Register Now' })).toBeNull();
    expect(screen.getByText('Registered')).toBeTruthy();
  });

  it('reuses Idempotency-Key on retry after network failure and rotates after success/cancel', async () => {
    const keys: string[] = [];
    let attempt = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/live')) {
          return new Response(JSON.stringify({ registrationState: 'OPEN', seatsLeft: 50, isPaid: false, pricePaise: 0, paymentsMode: 'test' }), { status: 200 });
        }
        if (url.includes('/v1/tekron/me/registrations')) {
          return new Response(JSON.stringify({ registrations: [] }), { status: 200 });
        }
        if (url.includes('/v1/tekron/events/ev-solo/register') && init?.method === 'POST') {
          const hdrs = init.headers as Record<string, string>;
          keys.push(hdrs['Idempotency-Key']);
          attempt += 1;
          if (attempt === 1) {
            throw new Error('offline');
          }
          return new Response(
            JSON.stringify({ registrationId: `reg-${attempt}`, status: 'REGISTERED', ticketCode: `CODE${attempt}` }),
            { status: 201 }
          );
        }
        if (url.includes('/v1/tekron/registrations/') && init?.method === 'DELETE') {
          return new Response(JSON.stringify({ cancelled: true, refundQueued: false }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<RegisterPanel event={soloEvent} />);
    const btn = await screen.findByRole('button', { name: 'Register Now' });

    // Attempt 1: network failure.
    fireEvent.click(btn);
    await screen.findByText(/Network error/i);
    expect(keys).toHaveLength(1);

    // Attempt 2: retry reuses the exact same Idempotency-Key and succeeds.
    fireEvent.click(screen.getByRole('button', { name: 'Register Now' }));
    await screen.findByText('CODE2');
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);

    // Cancel and start a genuinely new registration -> new Idempotency-Key.
    fireEvent.click(screen.getByRole('button', { name: 'Cancel Registration' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Cancel' }));
    await screen.findByRole('button', { name: 'Register Now' });

    fireEvent.click(screen.getByRole('button', { name: 'Register Now' }));
    await screen.findByText('CODE3');
    expect(keys).toHaveLength(3);
    expect(keys[2]).not.toBe(keys[0]);
  });

  it('prevents synchronous duplicate submissions on rapid double click', async () => {
    let calls = 0;
    let resolveReq: ((res: Response) => void) | undefined;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/live')) {
          return new Response(JSON.stringify({ registrationState: 'OPEN', seatsLeft: 50, isPaid: false, pricePaise: 0, paymentsMode: 'test' }), { status: 200 });
        }
        if (url.includes('/v1/tekron/me/registrations')) {
          return new Response(JSON.stringify({ registrations: [] }), { status: 200 });
        }
        if (url.includes('/v1/tekron/events/ev-solo/register') && init?.method === 'POST') {
          calls += 1;
          return new Promise<Response>((resolve) => {
            resolveReq = resolve;
          });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<RegisterPanel event={soloEvent} />);
    const btn = await screen.findByRole('button', { name: 'Register Now' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(calls).toBe(1);

    resolveReq?.(new Response(JSON.stringify({ registrationId: 'reg-1', status: 'REGISTERED', ticketCode: 'ONE1' }), { status: 201 }));
    await screen.findByText('ONE1');
  });
});

