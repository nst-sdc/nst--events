import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import VolunteerWorkspacePage from '../app/(fest)/tekron/staff/volunteer/page';

vi.mock('../lib/tekron-fetch', () => ({
  tekronFetch: vi.fn(),
}));

import { tekronFetch } from '../lib/tekron-fetch';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('VolunteerWorkspacePage', () => {
  it('renders next assignment and only permitted tool links', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          festId: 'fest-1',
          festName: 'Tekron 3.0',
          volunteerName: 'Arjun Mehta',
          refreshedAt: '2026-12-20T00:00:00Z',
          capabilities: { 'checkin.perform': true, 'swag.manage': false },
          nextAssignment: {
            eventId: 'ev-1',
            title: 'RoboWars',
            slug: 'robowars',
            description: null,
            departmentName: 'Robotics',
            venue: 'Main Arena',
            startTime: '2027-01-29T09:00:00Z',
            endTime: '2027-01-29T12:00:00Z',
            status: 'UPCOMING',
            canCheckin: true,
            canSwag: false,
            supervisorName: 'Riya',
          },
          assignments: [
            {
              eventId: 'ev-1',
              title: 'RoboWars',
              slug: 'robowars',
              description: null,
              departmentName: 'Robotics',
              venue: 'Main Arena',
              startTime: '2027-01-29T09:00:00Z',
              endTime: '2027-01-29T12:00:00Z',
              status: 'UPCOMING',
              canCheckin: true,
              canSwag: false,
              supervisorName: 'Riya',
            },
          ],
        }),
        { status: 200 },
      ),
    );

    render(<VolunteerWorkspacePage />);
    await waitFor(() => {
      expect(screen.getByText('Arjun Mehta')).toBeTruthy();
      expect(screen.getByText('Next Assignment')).toBeTruthy();
      expect(screen.getAllByText('RoboWars').length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText('Open Check-In Scanner →')).toBeTruthy();
    });
    expect(screen.queryByText('Swag Distribution →')).toBeNull();
    expect(screen.queryByText('Audit Logs')).toBeNull();
    expect(screen.queryByText('Payment Status')).toBeNull();
  });

  it('renders clean empty state when volunteer has no active assignments', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          festId: 'fest-1',
          festName: 'Tekron 3.0',
          volunteerName: 'Arjun',
          refreshedAt: '2026-12-20T00:00:00Z',
          capabilities: { 'checkin.perform': false, 'swag.manage': false },
          nextAssignment: null,
          assignments: [],
        }),
        { status: 200 },
      ),
    );

    render(<VolunteerWorkspacePage />);
    await waitFor(() => {
      expect(screen.getByText('No Active Event Assignments')).toBeTruthy();
    });
  });

  it('renders forbidden state for non-VOLUNTEER roles (403)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 403 }));
    render(<VolunteerWorkspacePage />);
    await waitFor(() => {
      expect(screen.getByText('Volunteer Access Only')).toBeTruthy();
    });
  });

  it('renders sign-in state when unauthenticated (401)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 401 }));
    render(<VolunteerWorkspacePage />);
    await waitFor(() => {
      expect(screen.getByText(/Sign in with your Google account/)).toBeTruthy();
    });
  });
});
