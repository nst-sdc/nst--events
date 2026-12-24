import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import TekronStaffResultsPage from '../app/(fest)/tekron/staff/results/page';
import TekronLeaderboardsPage from '../app/(fest)/tekron/leaderboards/page';

vi.mock('next/link', () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => (
    <a href={href}>{children}</a>
  ),
}));

describe('Tekron Results & Leaderboards UI', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('publishes FINAL results and marks prize handover', async () => {
    let published = false;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/auth/refresh')) {
        return new Response(JSON.stringify({ access_token: 'tok-test' }), { status: 200 });
      }
      if (url.includes('/v1/staff/events/ev-1/results/entries/ent-1/handover') && init?.method === 'PATCH') {
        return new Response(JSON.stringify({ entryId: 'ent-1', prizeHandedOver: true }), { status: 200 });
      }
      if (url.includes('/v1/staff/events/ev-1/results/FINAL/publish') && init?.method === 'POST') {
        published = true;
        return new Response(JSON.stringify({ published: true, kind: 'FINAL' }), { status: 200 });
      }
      if (url.includes('/v1/staff/events/ev-1/results')) {
        return new Response(
          JSON.stringify({
            results: [
              {
                id: 'res-1',
                kind: 'FINAL',
                status: published ? 'PUBLISHED' : 'DRAFT',
                version: 1,
                entries: [
                  {
                    id: 'ent-1',
                    placement: 1,
                    label: '1st Place',
                    userId: 'u-1',
                    userName: 'Alice Winner',
                    points: 150,
                    prizeNote: 'Trophy',
                    prizeHandedOver: false,
                  },
                ],
              },
            ],
            eligiblePeople: [{ userId: 'u-1', fullName: 'Alice Winner', email: 'a@example.com' }],
            eligibleTeams: [],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/v1/fests/tekron')) {
        return new Response(JSON.stringify({ fest: { id: 'fest-1' } }));
      }
      if (url.endsWith('/v1/staff/events?festId=fest-1')) {
        return new Response(JSON.stringify({ events: [{ id: 'ev-1', title: 'Code Finals' }] }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<TekronStaffResultsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'FINAL' }));
    expect((await screen.findAllByText(/Alice Winner/)).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole('button', { name: 'Publish FINAL' }));
    await waitFor(() => {
      expect(screen.getByText(/WINNER certificates issued/i)).toBeTruthy();
    });

    fireEvent.change(await screen.findByLabelText('Handover note for Alice Winner'), {
      target: { value: 'Handed over at main desk #101' },
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Mark Handed Over' }));
    await waitFor(() => {
      expect(screen.getByText(/Prize marked as handed over/i)).toBeTruthy();
    });
  });

  it('renders people and college leaderboards', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/leaderboard/people')) {
          return new Response(
            JSON.stringify({
              people: [{ full_name: 'Alice Winner', organisation_name: 'NST', total_points: 150 }],
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify({
            colleges: [{ organisationName: 'NST', totalPoints: 300, participants: 2 }],
          }),
          { status: 200 }
        );
      })
    );

    render(<TekronLeaderboardsPage />);
    expect(await screen.findByText('Alice Winner')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'colleges' }));
    expect(await screen.findByText('NST')).toBeTruthy();
    expect(screen.getByText('300')).toBeTruthy();
  });
});
