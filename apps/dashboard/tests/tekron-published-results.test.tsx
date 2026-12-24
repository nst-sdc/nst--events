// @vitest-environment jsdom
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PublishedEventResults } from '../components/tekron/PublishedEventResults';

describe('PublishedEventResults (Feature 8)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders officially published results with placement, name/team, points, and prize note', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            results: [
              {
                kind: 'WINNERS',
                version: 1,
                publishedAt: '2027-01-30T10:00:00Z',
                entries: [
                  {
                    placement: 1,
                    label: 'First Place',
                    teamName: 'Team Alpha',
                    points: 100,
                    prizeNote: 'Trophy + Cash Prize',
                  },
                  {
                    placement: 2,
                    label: 'Runner Up',
                    name: 'Priya Nair',
                    points: 70,
                  },
                ],
              },
            ],
          }),
          { status: 200 }
        )
      )
    );

    render(<PublishedEventResults eventSlug="tekron-hackathon" />);
    expect(screen.getByText(/Loading official results/i)).toBeTruthy();

    await waitFor(() => expect(screen.getByText('Team Alpha')).toBeTruthy());
    expect(screen.getByText('First Place • Trophy + Cash Prize')).toBeTruthy();
    expect(screen.getByText('100 pts')).toBeTruthy();
    expect(screen.getByText('Priya Nair')).toBeTruthy();
    expect(screen.getByText('70 pts')).toBeTruthy();
  });

  it('shows clean empty state when no results are published yet', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ results: [] }), { status: 200 }))
    );

    render(<PublishedEventResults eventSlug="prompt-engineering-workshop" />);
    await waitFor(() =>
      expect(screen.getByText(/Official results have not been published yet/i)).toBeTruthy()
    );
  });

  it('shows clean error state when results endpoint fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 500 })));

    render(<PublishedEventResults eventSlug="robowars-arena" />);
    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toContain('Unable to load official results')
    );
  });
});

