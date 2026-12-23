import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronSignInPage from '../app/(fest)/tekron/sign-in/page';
import { TekronAuthButton } from '../components/tekron/TekronAuthButton';
import { getWebAuthStore } from '../lib/auth-store';

const replaceMock = vi.fn();
let currentSearchParams = new URLSearchParams();

vi.mock('next/link', () => ({
  default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: replaceMock, push: vi.fn(), back: vi.fn() }),
  useSearchParams: () => currentSearchParams,
}));

describe('Tekron public-first auth & sign-in separation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    replaceMock.mockReset();
    currentSearchParams = new URLSearchParams();
    getWebAuthStore().setAccessToken(null);
    getWebAuthStore().setLoggingOut(false);
  });

  it('renders error alert on /tekron/sign-in?error=ACCESS_DENIED and allows dismissal', async () => {
    currentSearchParams = new URLSearchParams('error=ACCESS_DENIED&returnTo=/tekron/codestorm');
    render(<TekronSignInPage />);

    expect(await screen.findByText('Google sign-in cancelled')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Try again with Google/i }).getAttribute('href')).toContain(
      encodeURIComponent('/tekron/codestorm')
    );
    expect(screen.getByRole('link', { name: /Campus sign-in/i }).getAttribute('href')).toBe('/login');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }));
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });

  it('rejects external URLs and /tekron/sign-in loop in returnTo', async () => {
    currentSearchParams = new URLSearchParams('error=authentication_failed&returnTo=https://evil.com/tekron');
    const { rerender } = render(<TekronSignInPage />);
    expect(await screen.findByRole('link', { name: /Try again with Google/i })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Try again with Google/i }).getAttribute('href')).toContain(
      encodeURIComponent('/tekron/me')
    );

    currentSearchParams = new URLSearchParams('error=authentication_failed&returnTo=/tekron/sign-in');
    rerender(<TekronSignInPage />);
    expect(screen.getByRole('link', { name: /Try again with Google/i }).getAttribute('href')).toContain(
      encodeURIComponent('/tekron/me')
    );
  });

  it('redirects already-authenticated users on /tekron/sign-in directly to returnTo', async () => {
    currentSearchParams = new URLSearchParams('returnTo=/tekron/register/continue?intent=i-1');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).includes('/auth/refresh')) {
          return new Response(JSON.stringify({ access_token: 'tok-live' }), { status: 200 });
        }
        return new Response(JSON.stringify({ user: { id: 'u1', email: 'a@example.com' } }), { status: 200 });
      })
    );

    render(<TekronSignInPage />);

    await waitFor(() => {
      expect(replaceMock).toHaveBeenCalledWith('/tekron/register/continue?intent=i-1');
    });
  });

  it('keeps public visitors on Tekron pages when session probe returns 401/SESSION_DEAD', async () => {
    const logoutSpy = vi.spyOn(getWebAuthStore(), 'logout');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 }))
    );

    render(<TekronAuthButton />);

    expect(await screen.findByRole('button', { name: /Sign in with Google/i })).toBeTruthy();
    expect(logoutSpy).not.toHaveBeenCalled();
  });

  it('handles AUTHENTICATION_FAILED, INSTITUTIONAL_DOMAIN_NOT_ALLOWED, Account deactivated, and unknown errors', async () => {
    const cases = [
      { code: 'AUTHENTICATION_FAILED', heading: 'Authentication failed' },
      { code: 'INSTITUTIONAL_DOMAIN_NOT_ALLOWED', heading: 'Account could not be signed in' },
      { code: 'Account deactivated', heading: 'Account deactivated' },
      { code: 'WEIRD_ERROR_CODE', heading: 'Unable to sign in' },
    ];
    for (const tc of cases) {
      currentSearchParams = new URLSearchParams({ error: tc.code });
      const { unmount } = render(<TekronSignInPage />);
      expect(await screen.findByText(tc.heading)).toBeTruthy();
      expect(screen.getByRole('link', { name: /Try again with Google/i })).toBeTruthy();
      unmount();
    }
  });

  it('redirects expired Tekron sessions to /tekron/sign-in stripping sensitive query params, without looping', () => {
    const originalLocation = window.location;
    const setLocation = (pathname: string, search: string) => {
      let href = `${pathname}${search}`;
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: {
          pathname,
          search,
          get href() { return href; },
          set href(val: string) { href = val; },
        },
      });
      return () => href;
    };

    try {
      const getHref1 = setLocation('/tekron/codestorm', '?token=secret&code=123&state=abc&error=x&tab=rules');
      getWebAuthStore().logout();
      expect(getHref1()).toBe('/tekron/sign-in?returnTo=' + encodeURIComponent('/tekron/codestorm?tab=rules'));

      const getHref2 = setLocation('/tekron/sign-in', '?error=ACCESS_DENIED');
      getWebAuthStore().logout();
      expect(getHref2()).toBe('/tekron/sign-in');

      const getHref3 = setLocation('/student/events/123', '');
      getWebAuthStore().logout();
      expect(getHref3()).toBe('/login');
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    }
  });
});

