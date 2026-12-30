import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { TekronParticipantShell } from '../components/tekron/shell/TekronParticipantShell';
import TekronSignInPage from '../app/(fest)/tekron/sign-in/page';

let mockPathname = '/tekron';
let mockSearchParams = new URLSearchParams();

vi.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
  useSelectedLayoutSegments: () => mockPathname.split('/').slice(2),
  useSearchParams: () => mockSearchParams,
  useRouter: () => ({ replace: vi.fn(), push: vi.fn(), back: vi.fn() }),
}));

vi.mock('next/link', () => ({
  default: ({
    children,
    href,
    onClick,
    className,
  }: {
    children: React.ReactNode;
    href: string;
    onClick?: () => void;
    className?: string;
  }) => (
    <a href={href} onClick={onClick} className={className}>
      {children}
    </a>
  ),
}));

vi.mock('../components/tekron/TekronAuthButton', () => ({
  TekronAuthButton: () => <button type="button">Sign in with Google</button>,
}));

describe('TekronParticipantShell & Navigation Boundary', () => {
  beforeEach(() => {
    mockPathname = '/tekron';
    mockSearchParams = new URLSearchParams();
  });

  it('keeps the campaign header separate while retaining hub navigation', () => {
    mockPathname = '/tekron/hackathon';
    const view = render(
      <TekronParticipantShell>
        <h1>Agentic AI Hackathon</h1>
      </TekronParticipantShell>,
    );
    expect(screen.queryByLabelText('Tekron primary navigation')).toBeNull();
    mockPathname += '/me';
    view.rerender(<TekronParticipantShell>Hub</TekronParticipantShell>);
    expect(screen.getByLabelText('Tekron primary navigation')).toBeTruthy();
  });
  it('renders Tekron navbar and footer on participant routes', () => {
    for (const path of [
      '/tekron',
      '/tekron/me',
      '/tekron/leaderboards',
      '/tekron/schedule',
      '/tekron/codestorm',
    ]) {
      mockPathname = path;
      const { unmount } = render(
        <TekronParticipantShell>
          <div>Page Content</div>
        </TekronParticipantShell>,
      );
      expect(screen.getByRole('navigation', { name: /Tekron primary navigation/i })).toBeTruthy();
      expect(screen.getByRole('navigation', { name: /Tekron footer navigation/i })).toBeTruthy();
      expect(screen.getByText('Page Content')).toBeTruthy();
      unmount();
    }
  });

  it('strictly excludes participant navbar and footer on /tekron/staff/* routes', () => {
    for (const path of [
      '/tekron/staff',
      '/tekron/staff/events',
      '/tekron/staff/checkin',
      '/tekron/staff/payments',
      '/tekron/staff/results',
    ]) {
      mockPathname = path;
      const { unmount } = render(
        <TekronParticipantShell>
          <div>Staff Console</div>
        </TekronParticipantShell>,
      );
      expect(screen.queryByRole('navigation', { name: /Tekron primary navigation/i })).toBeNull();
      expect(screen.queryByRole('navigation', { name: /Tekron footer navigation/i })).toBeNull();
      expect(screen.getByText('Staff Console')).toBeTruthy();
      unmount();
    }
  });

  it('opens mobile nav and closes it on Escape', () => {
    render(
      <TekronParticipantShell>
        <div>Home</div>
      </TekronParticipantShell>,
    );
    const toggle = screen.getByRole('button', { name: /Open navigation menu/i });
    fireEvent.click(toggle);
    expect(screen.getByRole('navigation', { name: /Tekron mobile navigation/i })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('navigation', { name: /Tekron mobile navigation/i })).toBeNull();
  });

  it('renders branded /tekron/sign-in and preserves safe returnTo', () => {
    mockSearchParams = new URLSearchParams('returnTo=/tekron/hackathon');
    render(<TekronSignInPage />);
    expect(screen.getByText('Join Tekron 3.0')).toBeTruthy();
    const link = screen.getByRole('link', { name: /Continue with Google/i });
    expect(link.getAttribute('href')).toContain('returnTo=%2Ftekron%2Fhackathon');
  });

  it('rejects external returnTo on /tekron/sign-in and defaults to /tekron/me', () => {
    mockSearchParams = new URLSearchParams('returnTo=https://evil.com');
    render(<TekronSignInPage />);
    const link = screen.getByRole('link', { name: /Continue with Google/i });
    expect(link.getAttribute('href')).toContain('returnTo=%2Ftekron%2Fme');
  });
});
