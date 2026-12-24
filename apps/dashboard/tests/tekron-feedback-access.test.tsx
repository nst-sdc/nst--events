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

describe('Tekron /tekron/me Feedback Access (Feature 7)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    getWebAuthStore().setAccessToken('owner-token');
  });

  it('shows Rate Event for checked-in participant without certificate, hides it before check-in, and submits once', async () => {
    let feedbackPosts = 0;
    let postedBody: Record<string, unknown> = {};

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
                  id: 'reg-checked',
                  eventId: 'ev-checked',
                  eventTitle: 'Checked-In Workshop',
                  eventSlug: 'checked-in-workshop',
                  startTime: '2027-01-29T09:00:00Z',
                  status: 'REGISTERED',
                  checkedInAt: '2027-01-29T09:10:00Z',
                },
                {
                  id: 'reg-pending',
                  eventId: 'ev-pending',
                  eventTitle: 'Upcoming Talk',
                  eventSlug: 'upcoming-talk',
                  startTime: '2027-01-30T09:00:00Z',
                  status: 'REGISTERED',
                  checkedInAt: null,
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
        if (url.includes('/v1/me/feedback/ev-checked') && (!init?.method || init.method === 'GET')) {
          return new Response(JSON.stringify({ submitted: false }), { status: 200 });
        }
        if (url.includes('/v1/me/feedback/ev-checked') && init?.method === 'POST') {
          feedbackPosts += 1;
          postedBody = JSON.parse(String(init.body)) as Record<string, unknown>;
          return new Response(JSON.stringify({ ok: true }), { status: 201 });
        }
        return new Response('{}', { status: 404 });
      })
    );

    render(<TekronParticipantDashboardPage />);

    fireEvent.click(await screen.findByRole('tab', { name: 'Registrations & Teams' }));
    await screen.findByText('Checked-In Workshop');

    // Only the checked-in event (without certificate) renders Rate Event.
    const rateButtons = await screen.findAllByRole('button', { name: 'Rate Event' });
    expect(rateButtons).toHaveLength(1);

    fireEvent.click(rateButtons[0]);
    fireEvent.click(screen.getByRole('button', { name: '4★' }));
    fireEvent.change(screen.getByPlaceholderText(/Optional comment/i), {
      target: { value: 'Great hands-on session' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Submit Feedback' }));

    await waitFor(() => expect(screen.getByText('Feedback submitted ✓')).toBeTruthy());
    expect(feedbackPosts).toBe(1);
    expect(postedBody).toEqual({ rating: 4, comment: 'Great hands-on session' });
  });
});

