import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import StaffShiftsPage from '../app/(fest)/tekron/staff/shifts/page';

const mockFetch = vi.fn();

vi.mock('@/lib/tekron-fetch', () => ({
  tekronFetch: (...args: unknown[]) => mockFetch(...args),
}));

describe('StaffShiftsPage', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('shows unauthenticated prompt on 401', async () => {
    mockFetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
    render(<StaffShiftsPage />);
    await waitFor(() => {
      expect(screen.getByText(/Sign in required/i)).toBeTruthy();
    });
  });

  it('hides management controls for VOLUNTEER role', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify({
          festId: 'f1', role: 'VOLUNTEER', canManageShifts: false, canOverrideOverlap: false,
          totalShifts: 1, scheduled: 1, completed: 0, cancelled: 0, myUpcoming: 1,
          presentCount: 1, lateCount: 0, absentCount: 0, excusedCount: 0,
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        shifts: [{
          id: 's1', festId: 'f1', departmentId: 'd1', departmentName: 'Ops',
          eventId: null, eventTitle: 'Hackathon', assignedTo: 'u1', assignedName: 'Alex Vol',
          createdBy: 'h1', supervisorName: 'Maya Head', title: 'Gate 1 Morning',
          description: '', venue: 'Main Gate', instructions: 'Wear badge',
          startsAt: '2027-01-29T04:00:00Z', endsAt: '2027-01-29T08:00:00Z',
          status: 'SCHEDULED', version: 1,
        }],
      }), { status: 200 });
    });
    render(<StaffShiftsPage />);
    await waitFor(() => {
      expect(screen.getByText('Gate 1 Morning')).toBeTruthy();
    });
    expect(screen.queryByText('+ Schedule Shift')).toBeNull();
    expect(screen.queryByText('Manage Shifts')).toBeNull();
  });

  it('shows scheduling controls for authorized managers', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify({
          festId: 'f1', role: 'HEAD', canManageShifts: true, canOverrideOverlap: false,
          totalShifts: 2, scheduled: 2, completed: 0, cancelled: 0, myUpcoming: 0,
          presentCount: 0, lateCount: 0, absentCount: 0, excusedCount: 0,
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ shifts: [] }), { status: 200 });
    });
    render(<StaffShiftsPage />);
    await waitFor(() => {
      expect(screen.getByText('+ Schedule Shift')).toBeTruthy();
      expect(screen.getByText('Manage Shifts')).toBeTruthy();
    });
  });
});
