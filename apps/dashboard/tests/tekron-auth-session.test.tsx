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

describe('Tekron /tekron/me auth & onboarding state machine', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    getWebAuthStore().logout();
    getWebAuthStore().setLoggingOut(false);
  });

  it('exchanges refreshToken cookie via /auth/refresh and auto-opens onboarding when profile incomplete', async () => {
    let sawBearerOnProfile = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return new Response(JSON.stringify({ access_token: 'tok-abc' }), { status: 200 });
      }
      if (url.includes('/v1/me/profile')) {
        const headers = new Headers(init?.headers);
        sawBearerOnProfile = headers.get('Authorization') === 'Bearer tok-abc';
        return new Response(
          JSON.stringify({
            completed: false,
            currentTermsVersion: 1,
            profile: { full_name: 'New User', email: 'new@example.com' },
          }),
          { status: 200 }
        );
      }
      if (url.includes('/v1/tekron/me/registrations')) {
        return new Response(JSON.stringify({ registrations: [] }), { status: 200 });
      }
      if (url.includes('/v1/me/points')) {
        return new Response(JSON.stringify({ totalPoints: 0, entries: [] }), { status: 200 });
      }
      if (url.includes('/v1/me/certificates')) {
        return new Response(JSON.stringify({ certificates: [] }), { status: 200 });
      }
      if (url.includes('/users/me')) {
        return new Response(JSON.stringify({ user: { id: 'u1', email: 'new@example.com', fullName: 'New User' } }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TekronParticipantDashboardPage />);

    expect(await screen.findByText(/Complete your participant profile/i)).toBeTruthy();
    expect(screen.queryByText(/Sign in to view your Tekron pass/i)).toBeNull();
    expect(sawBearerOnProfile).toBe(true);
  });

  it('shows SESSION_ERROR with Retry on transient failure instead of guest login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/auth/refresh')) {
          return new Response('server error', { status: 500 });
        }
        return new Response('{}', { status: 500 });
      })
    );

    render(<TekronParticipantDashboardPage />);

    await waitFor(() => {
      expect(screen.getByText(/Unable to verify your session/i)).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
    });
    expect(screen.queryByText(/Sign in to view your Tekron pass/i)).toBeNull();
  });

  it('shows guest sign-in screen only when refresh returns 401', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/auth/refresh')) {
          return new Response('{}', { status: 401 });
        }
        return new Response('{}', { status: 401 });
      })
    );

    render(<TekronParticipantDashboardPage />);

    expect(await screen.findByText(/Sign in to view your Tekron pass/i)).toBeTruthy();
  });

  it('downloads a PDF with the participant session and handles withdrawal during download', async () => {
    const create = vi.fn(() => 'blob:certificate');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.spyOn(URL, 'createObjectURL').mockImplementation(create);
    let bearer: string | null = null;
    let revoked = false;
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) return Response.json({ access_token: 'test-owner' });
      if (url.endsWith('/me/profile')) return Response.json({
        completed: true, currentTermsVersion: 1, profile: { full_name: 'Test', terms_version: 1 },
      });
      if (url.endsWith('/me/certificates')) return Response.json({
        certificates: [{ id: 'cert', event_id: 'e', event_title: 'Design', kind: 'WINNER' }],
      });
      if (url.endsWith('/me/certificates/cert/download')) {
        bearer = new Headers(init?.headers).get('Authorization');
        return revoked ? new Response('', { status: 409 }) :
          new Response('%PDF', { headers: { 'Content-Type': 'application/pdf' } });
      }
      return Response.json({ registrations: [], totalPoints: 0, entries: [] });
    }));
    render(<TekronParticipantDashboardPage />);
    fireEvent.click(await screen.findByText('Certificates (1)'));
    fireEvent.click(await screen.findByText('Download PDF'));
    await waitFor(() => expect(click).toHaveBeenCalledOnce());
    expect(bearer).toBe('Bearer test-owner');
    revoked = true;
    fireEvent.click(await screen.findByText('Download PDF'));
    expect(await screen.findByText(/Certificate unavailable/)).toBeTruthy();
    expect(create).toHaveBeenCalledOnce();
  });
});
