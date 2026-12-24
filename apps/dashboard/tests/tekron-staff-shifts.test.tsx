import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StaffShiftsPage from '../app/(fest)/tekron/staff/shifts/page';

const mockFetch = vi.fn();

vi.mock('@/lib/tekron-fetch', () => ({
  tekronFetch: (...args: unknown[]) => mockFetch(...args),
}));

const HEAD_OVERVIEW = {
  festId: 'f1',
  role: 'HEAD',
  canManageShifts: true,
  canOverrideOverlap: false,
  totalShifts: 0,
  scheduled: 0,
  completed: 0,
  cancelled: 0,
  myUpcoming: 0,
  presentCount: 0,
  lateCount: 0,
  absentCount: 0,
  excusedCount: 0,
};

const ROSTER_MEMBERS = [
  {
    id: 'fm-1',
    userId: 'user-vol-1',
    email: 'priya@nst.edu',
    fullName: 'Priya Volunteer',
    festRole: 'VOLUNTEER',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-2',
    userId: 'user-sub-1',
    email: 'rohan@nst.edu',
    fullName: 'Rohan Subhead',
    festRole: 'SUBHEAD',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-3',
    userId: 'user-head-1',
    email: 'maya@nst.edu',
    fullName: 'Maya Peer Head',
    festRole: 'HEAD',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-4',
    userId: null,
    email: 'pending@nst.edu',
    fullName: 'Pending Signup',
    festRole: 'VOLUNTEER',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-5',
    userId: 'user-inactive',
    email: 'inactive@nst.edu',
    fullName: 'Inactive Staff',
    festRole: 'VOLUNTEER',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: false,
  },
];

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

  it('hides management controls and skips roster fetch for VOLUNTEER role', async () => {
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
    expect(mockFetch.mock.calls.some(([url]) => String(url).includes('/v1/staff/roster'))).toBe(false);
  });

  it('renders eligible staff dropdowns with names and submits selected IDs', async () => {
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify(HEAD_OVERVIEW), { status: 200 });
      }
      if (url.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ members: ROSTER_MEMBERS }), { status: 200 });
      }
      if (init?.method === 'POST' && url === '/v1/staff/shifts') {
        return new Response(JSON.stringify({ id: 'shift-new', version: 1, status: 'SCHEDULED' }), { status: 201 });
      }
      return new Response(JSON.stringify({ shifts: [] }), { status: 200 });
    });

    render(<StaffShiftsPage />);
    await waitFor(() => {
      expect(screen.getByText('+ Schedule Shift')).toBeTruthy();
    });

    fireEvent.click(screen.getByText('+ Schedule Shift'));

    // Raw UUID text inputs are gone.
    expect(screen.queryByPlaceholderText('Department UUID')).toBeNull();
    expect(screen.queryByPlaceholderText('Assignee User UUID')).toBeNull();

    const deptSelect = screen.getByLabelText('Department') as HTMLSelectElement;
    const staffSelect = screen.getByLabelText('Assign staff member') as HTMLSelectElement;

    // Eligible names shown; peer HEAD, unlinked, and inactive members excluded.
    expect(screen.getByRole('option', { name: /Priya Volunteer/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /Rohan Subhead/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Maya Peer Head/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Pending Signup/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Inactive Staff/ })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText('Shift title'), { target: { value: 'Main Gate Duty' } });
    fireEvent.change(deptSelect, { target: { value: 'dept-ops' } });
    fireEvent.change(staffSelect, { target: { value: 'user-vol-1' } });
    fireEvent.change(screen.getByLabelText(/Start time/i), { target: { value: '2027-01-29T09:00' } });
    fireEvent.change(screen.getByLabelText(/End time/i), { target: { value: '2027-01-29T12:00' } });

    fireEvent.click(screen.getByRole('button', { name: 'Save Shift' }));

    await waitFor(() => {
      expect(screen.getByText('Shift scheduled.')).toBeTruthy();
    });

    const postCall = mockFetch.mock.calls.find(([url, init]) => url === '/v1/staff/shifts' && init?.method === 'POST');
    expect(postCall).toBeTruthy();
    const sent = JSON.parse(String(postCall?.[1]?.body));
    expect(sent.departmentId).toBe('dept-ops');
    expect(sent.assignedTo).toBe('user-vol-1');
    expect(sent.title).toBe('Main Gate Duty');
  });

  it('shows empty state when no eligible active staff members exist', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify(HEAD_OVERVIEW), { status: 200 });
      }
      if (url.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ members: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ shifts: [] }), { status: 200 });
    });

    render(<StaffShiftsPage />);
    await waitFor(() => {
      expect(screen.getByText('+ Schedule Shift')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ Schedule Shift'));

    expect(screen.getByText(/No eligible active staff members found/i)).toBeTruthy();
    expect((screen.getByLabelText('Assign staff member') as HTMLSelectElement).disabled).toBe(true);
  });

  it('shows inline error alert when roster loading fails', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify(HEAD_OVERVIEW), { status: 200 });
      }
      if (url.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ detail: 'boom' }), { status: 500 });
      }
      return new Response(JSON.stringify({ shifts: [] }), { status: 200 });
    });

    render(<StaffShiftsPage />);
    await waitFor(() => {
      expect(screen.getByText('+ Schedule Shift')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ Schedule Shift'));

    expect(screen.getByRole('alert').textContent).toContain('Unable to load eligible staff members.');
  });
});
