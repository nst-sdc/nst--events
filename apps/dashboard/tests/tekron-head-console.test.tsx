import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import HeadDepartmentConsolePage from '../app/(fest)/tekron/staff/head/page';

vi.mock('../lib/tekron-fetch', () => ({
  tekronFetch: vi.fn(),
}));

import { tekronFetch } from '../lib/tekron-fetch';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('HeadDepartmentConsolePage', () => {
  it('renders department overview, events, staff delegations, and global tools for HEAD', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string) => {
      if (path.includes('/v1/staff/head/overview')) {
        return new Response(
          JSON.stringify({
            festId: 'fest-1',
            festName: 'Tekron 3.0',
            festSlug: 'tekron',
            refreshedAt: '2026-12-20T00:00:00Z',
            capabilities: { 'dept.ops': true, 'cms.manage': true, 'audit.view': true, 'support.manage': true, 'refund.view_history': true },
            departments: [{ id: 'dept-a', name: 'Robotics' }],
            metrics: {
              totalEvents: 3,
              ongoingEvents: 1,
              upcomingEvents: 2,
              completedEvents: 0,
              totalRegistrations: 120,
              totalCheckedIn: 60,
              checkInPercentage: 50,
              activeSubheads: 2,
              activeVolunteers: 6,
              globalOpenTickets: 4,
            },
            events: [
              {
                id: 'ev-1',
                title: 'RoboWars',
                slug: 'robowars',
                departmentId: 'dept-a',
                departmentName: 'Robotics',
                startTime: '2027-01-29T09:00:00Z',
                endTime: '2027-01-29T12:00:00Z',
                status: 'UPCOMING',
                registrationCount: 80,
                maxCapacity: 100,
                checkedInCount: 40,
                attendancePercent: 50,
                assignedStaffCount: 3,
                timingChangedCount: 0,
              },
            ],
            staff: [
              {
                id: 'fm-1',
                email: 'sub@adypu.edu.in',
                fullName: 'Riya',
                festRole: 'SUBHEAD',
                departmentId: 'dept-a',
                departmentName: 'Robotics',
                active: true,
                canManageVolunteers: true,
                canCheckinDept: true,
                canSwagDept: false,
              },
            ],
            payments: {
              paidCount: 5,
              pendingCount: 1,
              failedCount: 0,
              collectedPaise: 250000,
              globalRefunded: 1,
              globalRefundPending: 0,
            },
            attention: [],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ tickets: [], auditLogs: [], refunds: [] }), { status: 200 });
    });

    render(<HeadDepartmentConsolePage />);
    await waitFor(() => {
      expect(screen.getByText('HEAD Department Console')).toBeTruthy();
      expect(screen.getByText(/Robotics/)).toBeTruthy();
      expect(screen.getByText('RoboWars')).toBeTruthy();
      expect(screen.getByText('Riya')).toBeTruthy();
      expect(screen.getByText('Volunteers, Check-In')).toBeTruthy();
      expect(screen.getByText('Global Refund History (Read-Only)')).toBeTruthy();
    });
    expect(screen.queryByText('Create Event')).toBeNull();
    expect(screen.queryByText('Initiate Refund')).toBeNull();
  });

  it('renders forbidden state for SUBHEAD/VOLUNTEER (403)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 403 }));
    render(<HeadDepartmentConsolePage />);
    await waitFor(() => {
      expect(screen.getByText('HEAD Access Required')).toBeTruthy();
    });
  });

  it('renders sign-in state when unauthenticated (401)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 401 }));
    render(<HeadDepartmentConsolePage />);
    await waitFor(() => {
      expect(screen.getByText(/Sign in with your Google account/)).toBeTruthy();
    });
  });
});
