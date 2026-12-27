// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronSignInPage from '../app/(fest)/tekron/sign-in/page';
import { getAuthErrorMessage } from '../app/(fest)/tekron/sign-in/auth-error';

let mockSearch = '';
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mockSearch),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('TekronSignInPage Error Feedback (Feature 9)', () => {
  beforeEach(() => {
    mockSearch = '';
    vi.restoreAllMocks();
  });

  it('shows friendly message for supported error codes and dismisses cleanly', () => {
    mockSearch = 'error=INSTITUTIONAL_DOMAIN_NOT_ALLOWED&returnTo=%2Ftekron%2Fme';
    window.history.replaceState({}, '', `/tekron/sign-in?${mockSearch}`);

    render(<TekronSignInPage />);
    expect(screen.getByRole('alert').textContent).toContain('not permitted to sign in right now');
    expect(screen.getByRole('link', { name: /Try again with Google/i })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss error' }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(window.location.search).toBe('?returnTo=%2Ftekron%2Fme');
  });

  it('maps unknown/invalid codes to safe generic message without echoing raw value', () => {
    mockSearch = 'error=secret_token_leak_12345';
    render(<TekronSignInPage />);

    const alert = screen.getByRole('alert').textContent ?? '';
    expect(alert).toContain('Sign-in could not be completed. Please try again.');
    expect(alert).not.toContain('secret_token_leak_12345');
    expect(getAuthErrorMessage('__proto__')).toBe('Sign-in could not be completed. Please try again.');
    expect(getAuthErrorMessage('access_denied')).toContain('cancelled');
    expect(getAuthErrorMessage('Account deactivated')).toContain('deactivated');
  });

  it('shows no alert when error parameter is missing or empty', () => {
    mockSearch = '';
    const { rerender } = render(<TekronSignInPage />);
    expect(screen.queryByRole('alert')).toBeNull();

    mockSearch = 'error=%20%20';
    rerender(<TekronSignInPage />);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

