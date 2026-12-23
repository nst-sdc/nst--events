import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import SubheadWorkbenchPage from '../app/(fest)/tekron/staff/subhead/page';

vi.mock('../lib/tekron-fetch', () => ({
  tekronFetch: vi.fn(),
}));

import { tekronFetch } from '../lib/tekron-fetch';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('SubheadWorkbenchPage', () => {
  it('shows enabled delegations and hides disabled controls for SUBHEAD', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string) => {
      if (path.includes('/v1/staff/subhead/overview')) {
        return new Response(
          JSON.stringify({
            festId: 'fest-1',
            festName: 'Tekron 3.0',
            festSlug: 'tekron',
            refreshedAt: '2026-12-20T00:00:00Z',
            capabilities: { 'support.manage': true, 'audit.view': true, 'refund.view_history': true },
            delegations: {
              canManageVolunteers: true,
              canCheckinDept: false,
              canSwagDept: false,
              hasEventCheckin: false,
              hasEventSwag: false,
            },
            departments: [{ id: 'dept-a', name: 'Robotics' }],
            metrics: {
              assignedEvents: 2,
              ongoingEvents: 1,
              upcomingEvents: 1,
              totalRegistrations: 50,
              activeVolunteers: 4,
              globalOpenTickets: 3,
              globalRefunded: 1,
              globalRefundPending: 0,
            },
            events: [
              {
                id: 'ev-1',
                title: 'Bot Sprint',
                slug: 'bot-sprint',
                departmentId: 'dept-a',
                departmentName: 'Robotics',
                startTime: '2027-01-29T09:00:00Z',
                endTime: '2027-01-29T12:00:00Z',
                status: 'UPCOMING',
                registrationCount: 25,
                assignedStaffCount: 2,
                canCheckin: false,
                canSwag: false,
                timingChangedCount: 0,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ tickets: [], auditLogs: [], refunds: [] }), { status: 200 });
    });

    render(<SubheadWorkbenchPage />);
    await waitFor(() => {
      expect(screen.getByText('SUBHEAD Operations Workbench')).toBeTruthy();
      expect(screen.getByText('Volunteer Management: Enabled')).toBeTruthy();
      expect(screen.getByText('Check-In: Disabled')).toBeTruthy();
      expect(screen.getByText('Swag Distribution: Disabled')).toBeTruthy();
      expect(screen.getByText('Volunteer Coordination →')).toBeTruthy();
      expect(screen.getByText('Global Refund History (Read-Only)')).toBeTruthy();
    });
    expect(screen.queryByText('Check-In Scanner →')).toBeNull();
    expect(screen.queryByText('Swag Distribution →')).toBeNull();
    expect(screen.queryByText('Change Timings')).toBeNull();
    expect(screen.queryByText('Payment Status')).toBeNull();
  });

  it('renders forbidden state for HEAD/VOLUNTEER/SRC (403)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 403 }));
    render(<SubheadWorkbenchPage />);
    await waitFor(() => {
      expect(screen.getByText('SUBHEAD Access Required')).toBeTruthy();
    });
  });

  it('renders sign-in state when unauthenticated (401)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 401 }));
    render(<SubheadWorkbenchPage />);
    await waitFor(() => {
      expect(screen.getByText(/Sign in with your Google account/)).toBeTruthy();
    });
  });
});
