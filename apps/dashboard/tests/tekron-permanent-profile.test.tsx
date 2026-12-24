import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronPublicProfilePage from '../app/(fest)/tekron/p/[token]/page';
import {
  buildPublicProfileUrl,
  PermanentProfileEditor,
} from '../components/tekron/PermanentProfileEditor';
import { ProfileAvatar } from '../components/tekron/ProfileAvatar';
import { getWebAuthStore } from '../lib/auth-store';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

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

const notFoundMock = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  })
);
vi.mock('next/navigation', () => ({
  notFound: notFoundMock,
}));

describe('Tekron Permanent Participant Profile', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    qrPropsSpy.mockClear();
    notFoundMock.mockClear();
    getWebAuthStore().setAccessToken('owner-token');
  });

  it('renders permanent profile QR with exact public URL, enlarges via dialog, and saves without altering token', async () => {
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes('/v1/me/profile') && init?.method === 'PATCH') {
          sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return new Response(JSON.stringify({ public_token: '0123456789abcdef0123456789abcdef' }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ organisations: [] }), { status: 200 });
      })
    );
    const onSaved = vi.fn();
    const expectedUrl = buildPublicProfileUrl('0123456789abcdef0123456789abcdef');

    render(
      <PermanentProfileEditor
        profile={{
          public_token: '0123456789abcdef0123456789abcdef',
          full_name: 'Alice',
          organisation_name: 'NST',
          branch: 'CS',
          academic_year: '2nd Year',
          bio: 'Hello',
          skills: ['Go'],
          interests: ['Robotics'],
        }}
        onSaved={onSaved}
      />
    );

    expect(expectedUrl).toMatch(/\/tekron\/p\/0123456789abcdef0123456789abcdef$/);
    expect(screen.getByText(expectedUrl!)).toBeTruthy();
    expect(document.querySelector('svg')).not.toBeNull();
    expect(qrPropsSpy).toHaveBeenCalledWith(
      expect.objectContaining({ value: expectedUrl, level: 'M', marginSize: 4 })
    );
    expect(expectedUrl).not.toContain('Alice');
    expect(expectedUrl).not.toContain('@');

    // Enlarge modal opens and closes with Escape.
    fireEvent.click(screen.getByRole('button', { name: 'Enlarge QR' }));
    expect(screen.getByRole('dialog', { name: /Enlarged permanent profile QR/i })).toBeTruthy();
    expect(qrPropsSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({ value: expectedUrl, size: 260, level: 'M', marginSize: 4 })
    );
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: /Enlarged permanent profile QR/i })).toBeNull();

    // Two different participants produce distinct permanent profile URLs.
    expect(buildPublicProfileUrl('0123456789abcdef0123456789abcdef', 'https://events.nstsdc.org')).toBe(
      'https://events.nstsdc.org/tekron/p/0123456789abcdef0123456789abcdef'
    );
    expect(buildPublicProfileUrl('fedcba9876543210fedcba9876543210', 'https://events.nstsdc.org')).not.toBe(
      buildPublicProfileUrl('0123456789abcdef0123456789abcdef', 'https://events.nstsdc.org')
    );

    fireEvent.change(screen.getByLabelText(/Short Bio/i), {
      target: { value: 'Updated bio' },
    });
    fireEvent.change(screen.getByLabelText(/Skills/i), {
      target: { value: 'Go, React, TypeScript' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    await waitFor(() => {
      expect(screen.getByText('Permanent profile updated.')).toBeTruthy();
    });
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(sentBody.bio).toBe('Updated bio');
    expect(sentBody.skills).toEqual(['Go', 'React', 'TypeScript']);
    expect(sentBody).not.toHaveProperty('publicToken');
  });

  it('handles missing public_token gracefully without rendering QR', () => {
    render(
      <PermanentProfileEditor
        profile={{ full_name: 'Alice', public_token: undefined }}
        onSaved={vi.fn()}
      />
    );
    expect(screen.getByText(/unavailable until your profile link is ready/i)).toBeTruthy();
    expect(document.querySelector('svg')).toBeNull();
    expect(qrPropsSpy).not.toHaveBeenCalled();
  });

  it('falls back safely to window.location.origin when NEXT_PUBLIC_APP_URL is empty', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_URL', '');
    const token = '0123456789abcdef0123456789abcdef';
    const expected = `${window.location.origin}/tekron/p/${token}`;
    expect(buildPublicProfileUrl(token)).toBe(expected);
    render(
      <PermanentProfileEditor
        profile={{ full_name: 'Alice', public_token: token }}
        onSaved={vi.fn()}
      />
    );
    expect(qrPropsSpy).toHaveBeenCalledWith(expect.objectContaining({ value: expected }));
  });

  it('sends explicit clear payload when College is emptied and hides invalid preview photo', async () => {
    let sentBody: Record<string, unknown> = {};
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        if (String(input).includes('/v1/me/profile') && init?.method === 'PATCH') {
          sentBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return new Response(JSON.stringify({ public_token: '0123456789abcdef0123456789abcdef' }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ organisations: [] }), { status: 200 });
      })
    );

    render(
      <PermanentProfileEditor
        profile={{
          public_token: '0123456789abcdef0123456789abcdef',
          full_name: 'Alice',
          organisation_id: 'org-1',
          organisation_name: 'NST',
        }}
        onSaved={vi.fn()}
      />
    );

    fireEvent.change(screen.getByLabelText(/Profile Photo URL/i), {
      target: { value: 'javascript:alert(1)' },
    });
    expect(document.querySelector('img')).toBeNull();

    fireEvent.change(screen.getByLabelText(/College/i), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Profile' }));

    await waitFor(() => {
      expect(screen.getByText('Permanent profile updated.')).toBeTruthy();
    });
    expect(sentBody.organisationId).toBeNull();
    expect(sentBody.organisationName).toBe('');
  });

  it('falls back to initials when public avatar image fails to load', () => {
    const { container } = render(
      <ProfileAvatar src="https://images.example.com/broken.png" alt="Alice" initials="AE" />
    );
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    fireEvent.error(img!);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByText('AE')).toBeTruthy();
  });

  it('rejects arbitrary social subdomains and calls notFound on 404', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            publicToken: '0123456789abcdef0123456789abcdef',
            fullName: 'Alice Example',
            skills: [],
            interests: [],
            githubUrl: 'https://sub.github.com/alice',
            instagramUrl: 'https://evil.instagram.com/alice',
            linkedinUrl: 'https://www.linkedin.com/in/alice',
          }),
          { status: 200 }
        )
      )
    );
    const view = await TekronPublicProfilePage({
      params: Promise.resolve({ token: '0123456789abcdef0123456789abcdef' }),
    });
    render(view);
    expect(screen.queryByRole('link', { name: /GitHub/i })).toBeNull();
    expect(screen.queryByRole('link', { name: /Instagram/i })).toBeNull();
    expect(screen.getByRole('link', { name: /LinkedIn/i })).toBeTruthy();

    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 404 })));
    await expect(
      TekronPublicProfilePage({
        params: Promise.resolve({ token: '0123456789abcdef0123456789abcdef' }),
      })
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('renders only approved public fields and safe links without sign-in', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            publicToken: '0123456789abcdef0123456789abcdef',
            fullName: 'Alice Example',
            photoUrl: 'https://images.example.com/alice.png',
            college: 'NST',
            branch: 'Computer Science',
            academicYear: '3rd Year',
            bio: 'Maker and developer',
            skills: ['Go', 'Next.js'],
            interests: ['AI'],
            githubUrl: 'https://github.com/alice',
            portfolioUrl: 'javascript:alert(1)',
            email: 'secret@example.com',
            phone: '+919876543210',
          }),
          { status: 200 }
        )
      )
    );

    const view = await TekronPublicProfilePage({
      params: Promise.resolve({ token: '0123456789abcdef0123456789abcdef' }),
    });
    render(view);

    expect(screen.getByRole('heading', { name: 'Alice Example' })).toBeTruthy();
    expect(screen.getByText('NST')).toBeTruthy();
    expect(screen.getByText('Computer Science • 3rd Year')).toBeTruthy();
    expect(screen.getByText('Maker and developer')).toBeTruthy();
    expect(screen.getByText('Go')).toBeTruthy();
    expect(screen.getByText('AI')).toBeTruthy();

    const gh = screen.getByRole('link', { name: /GitHub/i });
    expect(gh.getAttribute('href')).toBe('https://github.com/alice');
    expect(gh.getAttribute('rel')).toContain('noopener');
    expect(screen.queryByRole('link', { name: /Portfolio/i })).toBeNull();
    expect(screen.queryByText(/secret@example\.com/)).toBeNull();
    expect(screen.queryByText(/9876543210/)).toBeNull();
  });

  it('calls notFound for malformed public token without fetching backend', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      TekronPublicProfilePage({ params: Promise.resolve({ token: '123' }) })
    ).rejects.toThrow('NEXT_NOT_FOUND');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
