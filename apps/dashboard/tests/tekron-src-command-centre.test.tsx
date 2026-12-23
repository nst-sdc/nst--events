import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import SRCCommandCentrePage from '../app/(fest)/tekron/staff/src/page';

vi.mock('../lib/tekron-fetch', () => ({
  tekronFetch: vi.fn(),
}));

import { tekronFetch } from '../lib/tekron-fetch';

const baseOverview = (caps: Record<string, boolean>) => ({
  festId: 'fest-1',
  festName: 'Tekron 3.0',
  festSlug: 'tekron',
  refreshedAt: '2026-12-20T00:00:00Z',
  capabilities: caps,
  metrics: {
    totalEvents: 12,
    ongoingEvents: 2,
    upcomingEvents: 8,
    completedEvents: 2,
    totalRegistrations: 450,
    totalCheckedIn: 180,
    checkInPercentage: 40,
    activeDepartments: 5,
    openSupportTickets: 3,
    recentTimingChanges: 1,
  },
  events: [
    {
      id: 'ev-1',
      title: 'RoboWars',
      slug: 'robowars',
      departmentId: 'dept-1',
      departmentName: 'Robotics',
      startTime: '2027-01-29T09:00:00Z',
      endTime: '2027-01-29T12:00:00Z',
      status: 'UPCOMING',
      visibility: 'PUBLISHED',
      registrationCount: 80,
      maxCapacity: 100,
      checkedInCount: 0,
      attendancePercent: 0,
      timingChangedCount: 1,
    },
  ],
  departments: [
    {
      id: 'dept-1',
      name: 'Robotics',
      headNames: ['Aarav'],
      subheadCount: 2,
      volunteerCount: 8,
      eventCount: 3,
      registrationTotal: 150,
      checkedInTotal: 60,
      openSupportTickets: 1,
      upcomingEvents: 2,
    },
  ],
  payments: {
    paidCount: 10,
    pendingCount: 2,
    failedCount: 1,
    refundedCount: 1,
    refundPendingCount: 0,
    collectedPaise: 500000,
  },
  attention: [
    {
      kind: 'TIMING_CHANGE',
      title: 'RoboWars',
      detail: 'Event timings were updated',
      targetHref: '/tekron/robowars',
      entityId: 'ev-1',
      timestamp: '2027-01-29T09:00:00Z',
    },
  ],
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('SRCCommandCentrePage', () => {
  it('shows KPIs and Senior SRC Controls for SRC_2YR', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string) => {
      if (path.includes('/v1/staff/src/overview')) {
        return new Response(
          JSON.stringify(
            baseOverview({
              'fest.ops': true,
              'event.change_timings': true,
              'staff.appoint_src': true,
              'staff.appoint_head': true,
              'dept.override_decision': true,
              'dept.resolve_dispute': true,
            }),
          ),
          { status: 200 },
        );
      }
      if (path.includes('/v1/staff/audit-logs')) return new Response(JSON.stringify({ auditLogs: [] }), { status: 200 });
      if (path.includes('/v1/staff/support/tickets')) return new Response(JSON.stringify({ tickets: [] }), { status: 200 });
      return new Response('{}', { status: 404 });
    });

    render(<SRCCommandCentrePage />);
    await waitFor(() => {
      expect(screen.getByText('SRC Command Centre')).toBeTruthy();
      expect(screen.getByText('450')).toBeTruthy();
      expect(screen.getByText('Senior SRC Controls (SRC_2YR)')).toBeTruthy();
      expect(screen.getByText('Change Timings')).toBeTruthy();
    });
    expect(screen.queryByText('Initiate Refund')).toBeNull();
    expect(screen.queryByText('Create Event')).toBeNull();
  });

  it('hides Senior SRC Controls for SRC_1YR', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string) => {
      if (path.includes('/v1/staff/src/overview')) {
        return new Response(
          JSON.stringify(baseOverview({ 'fest.ops': true, 'event.change_timings': true })),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ auditLogs: [], tickets: [] }), { status: 200 });
    });

    render(<SRCCommandCentrePage />);
    await waitFor(() => {
      expect(screen.getByText('SRC Command Centre')).toBeTruthy();
      expect(screen.getByText('Change Timings')).toBeTruthy();
    });
    expect(screen.queryByText('Senior SRC Controls (SRC_2YR)')).toBeNull();
  });

  it('renders forbidden state for non-SRC roles (403)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 403 }));
    render(<SRCCommandCentrePage />);
    await waitFor(() => {
      expect(screen.getByText('SRC Access Required')).toBeTruthy();
    });
  });

  it('renders sign-in state when unauthenticated (401)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 401 }));
    render(<SRCCommandCentrePage />);
    await waitFor(() => {
      expect(screen.getByText(/Sign in with your Google account/)).toBeTruthy();
    });
  });
});
