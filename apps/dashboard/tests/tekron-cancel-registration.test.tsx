// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronParticipantDashboardPage from '../app/(fest)/tekron/me/page';
import { getWebAuthStore } from '../lib/auth-store';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('Tekron /tekron/me Registration Cancellation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    getWebAuthStore().setAccessToken('owner-token');
  });

  it('asks for confirmation, cancels via DELETE, notes refund is queued (not completed), and refreshes list', async () => {
    let regs = [
      {
        id: 'reg-paid',
        eventId: 'ev-1',
        eventTitle: 'RoboWars',
        eventSlug: 'robowars',
        startTime: '2027-01-29T09:00:00Z',
        status: 'REGISTERED',
      },
      {
        id: 'reg-checked',
        eventId: 'ev-2',
        eventTitle: 'Workshop',
        eventSlug: 'workshop',
        startTime: '2027-01-29T11:00:00Z',
        status: 'REGISTERED',
        checkedInAt: '2027-01-29T11:05:00Z',
      },
    ];
    let deleteCalls = 0;

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/v1/me/profile')) {
          return new Response(
            JSON.stringify({
              completed: true,
              currentTermsVersion: 1,
              profile: { full_name: 'Alice', terms_version: 1, terms_accepted_at: '2026-12-24T00:00:00Z' },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/v1/tekron/me/registrations')) {
          return new Response(JSON.stringify({ registrations: regs }), { status: 200 });
        }
        if (url.endsWith('/v1/me/points')) {
          return new Response(JSON.stringify({ totalPoints: 0, entries: [] }), { status: 200 });
        }
        if (url.endsWith('/v1/me/certificates')) {
          return new Response(JSON.stringify({ certificates: [] }), { status: 200 });
        }
        if (url.includes('/v1/tekron/registrations/reg-paid') && init?.method === 'DELETE') {
          deleteCalls += 1;
          regs = regs.filter((r) => r.id !== 'reg-paid');
          return new Response(JSON.stringify({ cancelled: true, refundQueued: true }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<TekronParticipantDashboardPage />);

    fireEvent.click(await screen.findByRole('tab', { name: 'Registrations & Teams' }));
    await screen.findByText('RoboWars');

    // Checked-in registration must NOT show a cancel button (only 1 button for RoboWars).
    const cancelButtons = screen.getAllByRole('button', { name: 'Cancel Registration' });
    expect(cancelButtons).toHaveLength(1);

    fireEvent.click(cancelButtons[0]);
    expect(deleteCalls).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Cancel' }));

    await waitFor(() => {
      expect(
        screen.getByText(/refund has been queued for processing \(not yet completed\)/i)
      ).toBeTruthy();
    });
    expect(deleteCalls).toBe(1);
    expect(screen.queryByText('RoboWars')).toBeNull();
    expect(screen.getByText('Workshop')).toBeTruthy();
  });

  it('shows API error cleanly when cancellation is rejected', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/v1/me/profile')) {
          return new Response(
            JSON.stringify({
              completed: true,
              currentTermsVersion: 1,
              profile: { full_name: 'Alice', terms_version: 1, terms_accepted_at: '2026-12-24T00:00:00Z' },
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/v1/tekron/me/registrations')) {
          return new Response(
            JSON.stringify({
              registrations: [
                {
                  id: 'reg-wl',
                  eventId: 'ev-1',
                  eventTitle: 'Design Sprint',
                  eventSlug: 'design-sprint',
                  startTime: '2027-01-29T09:00:00Z',
                  status: 'WAITLISTED',
                },
              ],
            }),
            { status: 200 }
          );
        }
        if (url.endsWith('/v1/me/points')) {
          return new Response(JSON.stringify({ totalPoints: 0, entries: [] }), { status: 200 });
        }
        if (url.endsWith('/v1/me/certificates')) {
          return new Response(JSON.stringify({ certificates: [] }), { status: 200 });
        }
        if (url.includes('/v1/tekron/registrations/reg-wl') && init?.method === 'DELETE') {
          return new Response(JSON.stringify({ detail: 'Cannot cancel after check-in' }), {
            status: 409,
          });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<TekronParticipantDashboardPage />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Registrations & Teams' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel Registration' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Cancel' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Cannot cancel after check-in');
    });
    expect(screen.getByRole('link', { name: 'Design Sprint' })).toBeTruthy();
  });
});
