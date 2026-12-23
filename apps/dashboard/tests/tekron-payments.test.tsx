import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RegisterPanel } from '../components/tekron/RegisterPanel';
import TekronStaffPaymentsPage from '../app/(fest)/tekron/staff/payments/page';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

const paidEvent = {
  id: 'ev-paid-1',
  title: 'CodeStorm Finals',
  slug: 'codestorm-finals',
  start_time: '2027-01-29T09:00:00Z',
  end_time: '2027-01-29T18:00:00Z',
  location_name: 'Main Auditorium',
  is_paid: true,
  price_paise: 25000,
  max_capacity: 100,
  max_participants: 100,
  registration_count: 10,
  registration_state: 'OPEN',
  registration_type: 'INDIVIDUAL',
};

describe('Tekron Payments & Refunds UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each(['PAID', 'REFUND_PENDING', 'UNKNOWN'])('handles verified checkout status %s', async (status) => {
    vi.stubGlobal('Razorpay', class {
      constructor(private options: { handler: (data: object) => void }) {}
      on() {}
      open() {
        this.options.handler({ razorpay_payment_id: 'payment-fixture', razorpay_signature: 'fixture' });
      }
    });
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return new Response(JSON.stringify({ access_token: 'tok-test' }), { status: 200 });
      }
      if (url.includes('/live')) {
        return new Response(
          JSON.stringify({
            registrationState: 'OPEN',
            seatsLeft: 90,
            isPaid: true,
            pricePaise: 25000,
            paymentsMode: 'test',
          }),
          { status: 200 }
        );
      }
      if (url.includes('/register')) {
        return new Response(
          JSON.stringify({
            registrationId: 'reg-1',
            status: 'PENDING_PAYMENT',
            ticketCode: 'TKR11111',
          }),
          { status: 201 }
        );
      }
      if (url.includes('/v1/registrations/reg-1/payments')) {
        expect(init?.headers).toMatchObject({ 'Idempotency-Key': expect.any(String) });
        return new Response(
          JSON.stringify({
            payment: { id: 'pay-1' },
            order: {
              gateway: 'razorpay',
              gatewayOrderId: 'fake_order_abc',
              amountPaise: 25000,
              currency: 'INR',
              checkoutPayload: { mode: 'test', keyId: 'fixture' },
            },
          }),
          { status: 201 }
        );
      }
      if (url.includes('/v1/payments/pay-1/confirm')) {
        expect(JSON.parse(String(init?.body))).toEqual({ gatewayPaymentId: 'payment-fixture', signature: 'fixture' });
        return new Response(JSON.stringify({ paymentId: 'pay-1', status }), {
          status: 200,
        });
      }
      if (url.includes('/v1/tekron/me/registrations')) {
        return new Response(
          JSON.stringify({
            registrations: [
              { id: 'reg-1', status: 'REGISTERED', ticketCode: 'TKR11111' },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<RegisterPanel event={paidEvent} />);

    fireEvent.click(await screen.findByRole('button', { name: /Pay ₹250 & Register/i }));
    const payNowBtn = await screen.findByRole('button', { name: /Pay ₹250 Now/i });
    fireEvent.click(payNowBtn);

    if (status !== 'PAID') {
      expect(await screen.findByText(status === 'REFUND_PENDING' ? /refund is pending/i : /could not be verified/i)).toBeTruthy();
      expect(screen.queryByText(/Payment verified!/i)).toBeNull();
      return;
    }
    await waitFor(() => {
      expect(screen.getByText(/Payment verified! Registration confirmed./i)).toBeTruthy();
    });
  });

  it('lists payment status without offering an organizer refund', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return new Response(JSON.stringify({ access_token: 'tok-test' }), { status: 200 });
      }
      if (url.includes('/v1/staff/payments')) {
        return new Response(
          JSON.stringify({
            payments: [
              {
                id: 'pay-1',
                registrationId: 'reg-1',
                participantName: 'Aarav Sharma',
                participantEmail: 'aarav@example.com',
                eventId: 'ev-1',
                eventTitle: 'CodeStorm Finals',
                gateway: 'razorpay',
                gatewayOrderId: 'order_123',
                amountPaise: 25000,
                isTest: true,
                status: 'PAID',
                createdAt: '2026-12-20T00:00:00Z',
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TekronStaffPaymentsPage />);

    expect(await screen.findByText('Aarav Sharma')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Refund' })).toBeNull();
    expect(screen.getByRole('row', { name: /Aarav Sharma.*PAID/ })).toBeTruthy();
  });

  it('shows SRC access denied on 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/auth/refresh')) {
          return new Response(JSON.stringify({ access_token: 'tok-test' }), { status: 200 });
        }
        return new Response(JSON.stringify({ title: 'Forbidden' }), { status: 403 });
      })
    );

    render(<TekronStaffPaymentsPage />);
    expect(await screen.findByText(/Access denied/i)).toBeTruthy();
  });
});
