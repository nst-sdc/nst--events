import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronContinueRegistrationPage from '../app/(fest)/tekron/register/continue/page';
import { getWebAuthStore } from '../lib/auth-store';

const router = { replace: vi.fn() };
let mockParams = new URLSearchParams('intent=intent-1');

vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => mockParams,
}));

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('Tekron Registration Intent Continuation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockParams = new URLSearchParams('intent=intent-1');
    getWebAuthStore().logout();
    getWebAuthStore().setLoggingOut(false);
  });

  it('preserves the intent across sign-in without confirming it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    render(<TekronContinueRegistrationPage />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith(
      '/tekron/sign-in?returnTo=' + encodeURIComponent('/tekron/register/continue?intent=intent-1'),
    ));
  });

  it('claims intent, displays review, requires explicit confirmation, and completes intent', async () => {
    let completedCalled = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return new Response(JSON.stringify({ access_token: 'tok-1' }), { status: 200 });
      }
      if (url.includes('/v1/me/registration-intents/intent-1/claim') && init?.method === 'POST') {
        return new Response(JSON.stringify({ intentId: 'intent-1', status: 'CLAIMED' }), { status: 200 });
      }
      if (url.includes('/v1/me/registration-intents/intent-1/complete') && init?.method === 'POST') {
        completedCalled = true;
        return new Response(JSON.stringify({ intentId: 'intent-1', status: 'COMPLETED' }), { status: 200 });
      }
      if (url.includes('/v1/me/registration-intents/intent-1')) {
        return new Response(
          JSON.stringify({
            intent: {
              id: 'intent-1',
              eventId: 'ev-1',
              action: 'INDIVIDUAL',
              registrationType: 'INDIVIDUAL',
              status: 'CLAIMED',
              expiresAt: '2027-01-01T00:00:00Z',
            },
            event: {
              id: 'ev-1',
              title: 'Algo Arena',
              slug: 'algo-arena',
              startTime: '2027-01-29T09:00:00Z',
              endTime: '2027-01-29T12:00:00Z',
              locationName: 'Hall A',
              isPaid: false,
              pricePaise: 0,
              registrationCount: 5,
              registrationState: 'OPEN',
              registrationType: 'INDIVIDUAL',
              visibility: 'PUBLISHED',
            },
            profileCompleted: true,
            termsCurrent: true,
          }),
          { status: 200 }
        );
      }
      if (url.includes('/v1/tekron/events/ev-1/register') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({ registrationId: 'reg-99', status: 'REGISTERED', ticketCode: 'TKR99999' }),
          { status: 201 }
        );
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TekronContinueRegistrationPage />);

    expect(await screen.findByText('Algo Arena')).toBeTruthy();
    expect(completedCalled).toBe(false);

    fireEvent.click(screen.getByRole('button', { name: 'Confirm Registration' }));

    await waitFor(() => {
      expect(screen.getByText('Registration confirmed!')).toBeTruthy();
      expect(completedCalled).toBe(true);
    });
  });

  it('shows expired state when intent returns 410', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/auth/refresh')) {
          return new Response(JSON.stringify({ access_token: 'tok-1' }), { status: 200 });
        }
        return new Response(JSON.stringify({ code: 'INTENT_EXPIRED' }), { status: 410 });
      })
    );

    render(<TekronContinueRegistrationPage />);
    expect(await screen.findByText(/Registration session expired/i)).toBeTruthy();
  });

  it('preserves CREATE_TEAM and JOIN_TEAM intents without auto-submitting', async () => {
    for (const action of ['CREATE_TEAM', 'JOIN_TEAM'] as const) {
      let teamSubmitted = false;
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = String(input);
          if (url.includes('/auth/refresh')) {
            return new Response(JSON.stringify({ access_token: 'tok-1' }), { status: 200 });
          }
          if (url.includes('/claim') && init?.method === 'POST') {
            return new Response(JSON.stringify({ intentId: 'intent-1', status: 'CLAIMED' }), { status: 200 });
          }
          if (url.includes('/teams') && init?.method === 'POST') {
            teamSubmitted = true;
            return new Response(JSON.stringify({ registrationId: 'r-t', status: 'REGISTERED' }), { status: 201 });
          }
          return new Response(
            JSON.stringify({
              intent: {
                id: 'intent-1',
                eventId: 'ev-team',
                action,
                registrationType: 'TEAM',
                status: 'CLAIMED',
                teamName: action === 'CREATE_TEAM' ? 'Rocket Squad' : null,
                expiresAt: '2027-01-01T00:00:00Z',
              },
              event: {
                id: 'ev-team',
                title: 'Robo Wars',
                slug: 'robo-wars',
                startTime: '2027-01-29T09:00:00Z',
                endTime: '2027-01-29T12:00:00Z',
                locationName: 'Arena',
                isPaid: false,
                pricePaise: 0,
                registrationCount: 2,
                registrationState: 'OPEN',
                registrationType: 'TEAM',
                teamMin: 2,
                teamMax: 4,
                visibility: 'PUBLISHED',
              },
              profileCompleted: true,
              termsCurrent: true,
            }),
            { status: 200 }
          );
        })
      );

      const { unmount } = render(<TekronContinueRegistrationPage />);
      expect(await screen.findByText('Robo Wars')).toBeTruthy();
      expect(teamSubmitted).toBe(false);
      unmount();
    }
  });
});
