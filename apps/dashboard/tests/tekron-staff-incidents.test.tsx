import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import StaffIncidentsPage from '../app/(fest)/tekron/staff/incidents/page';

const mockFetch = vi.fn();

vi.mock('@/lib/tekron-fetch', () => ({
  tekronFetch: (...args: unknown[]) => mockFetch(...args),
}));

const SRC_OVERVIEW = {
  festId: 'f1',
  role: 'SRC_1YR',
  canManage: true,
  total: 1,
  open: 1,
  acknowledged: 0,
  inProgress: 0,
  resolved: 0,
  closed: 0,
  highCount: 1,
  criticalCount: 0,
  myReports: 0,
};

const SAMPLE_INCIDENT = {
  id: 'i2',
  departmentId: 'dept-ops',
  departmentName: 'Operations',
  eventId: null,
  eventTitle: null,
  reportedBy: 'u2',
  reporterName: 'Subhead',
  assignedTo: null,
  assigneeName: null,
  title: 'Projector down',
  description: '',
  category: 'EQUIPMENT',
  severity: 'HIGH',
  status: 'OPEN',
  location: 'Audi',
  resolutionNotes: null,
  escalatedToRole: 'SUPERVISOR',
  criticalAlerted: false,
  version: 1,
  createdAt: '2027-01-29T05:00:00Z',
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
    userId: null,
    email: 'pending@nst.edu',
    fullName: 'Pending User',
    festRole: 'VOLUNTEER',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-3',
    userId: 'user-inactive',
    email: 'old@nst.edu',
    fullName: 'Inactive Staff',
    festRole: 'SUBHEAD',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: false,
  },
];

describe('StaffIncidentsPage', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('shows emergency safety disclaimer and hides manager controls and roster fetch for volunteers', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify({
          festId: 'f1', role: 'VOLUNTEER', canManage: false, total: 1, open: 1, acknowledged: 0,
          inProgress: 0, resolved: 0, closed: 0, highCount: 0, criticalCount: 1, myReports: 1,
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        incidents: [{
          id: 'i1', departmentId: 'd1', departmentName: 'Ops', eventId: 'e1', eventTitle: 'Hackathon',
          reportedBy: 'u1', reporterName: 'Alex Vol', assignedTo: null, assigneeName: null,
          title: 'Power trip at Hall A', description: 'Lights out', category: 'SAFETY',
          severity: 'CRITICAL', status: 'OPEN', location: 'Hall A', resolutionNotes: null,
          escalatedToRole: 'SRC', criticalAlerted: true, version: 1, createdAt: '2027-01-29T05:00:00Z',
        }],
      }), { status: 200 });
    });
    render(<StaffIncidentsPage />);
    await waitFor(() => {
      expect(screen.getByText('Power trip at Hall A')).toBeTruthy();
      expect(screen.getByText(/ESCALATED → SRC/)).toBeTruthy();
      expect(screen.getByText(/SRC ALERTED/)).toBeTruthy();
      expect(screen.getByText(/emergency services/i)).toBeTruthy();
    });
    expect(screen.queryByText('Acknowledge')).toBeNull();
    expect(screen.queryByText('Resolve')).toBeNull();
    expect(mockFetch.mock.calls.some(([url]) => String(url).includes('/v1/staff/roster'))).toBe(false);
  });

  it('shows manager dropdown with eligible staff and submits assignment', async () => {
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify(SRC_OVERVIEW), { status: 200 });
      }
      if (url.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ members: ROSTER_MEMBERS }), { status: 200 });
      }
      if (url === '/v1/staff/incidents/i2/assign' && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'i2', version: 2, assignedTo: 'user-vol-1' }), { status: 200 });
      }
      return new Response(JSON.stringify({ incidents: [SAMPLE_INCIDENT] }), { status: 200 });
    });
    render(<StaffIncidentsPage />);
    await waitFor(() => {
      expect(screen.getByText('Acknowledge')).toBeTruthy();
      expect(screen.getByText('Resolve')).toBeTruthy();
    });

    // Report form replaces raw Department UUID input with a dropdown.
    fireEvent.click(screen.getByText('+ Report Incident'));
    expect(screen.queryByPlaceholderText('Department UUID')).toBeNull();
    expect(screen.getByLabelText('Department')).toBeTruthy();

    // Only active linked staff appear in the assignment dropdown.
    expect(screen.getByRole('option', { name: /Priya Volunteer/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Pending User/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Inactive Staff/ })).toBeNull();

    fireEvent.change(screen.getByLabelText('Assign staff for Projector down'), { target: { value: 'user-vol-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));

    await waitFor(() => {
      expect(screen.getByText('Incident assigned.')).toBeTruthy();
    });
    const assignCall = mockFetch.mock.calls.find(([url, init]) => url === '/v1/staff/incidents/i2/assign' && init?.method === 'POST');
    expect(assignCall).toBeTruthy();
    expect(JSON.parse(String(assignCall?.[1]?.body))).toEqual({ assignedTo: 'user-vol-1', version: 1 });
  });

  it('refreshes the assignment after a version conflict', async () => {
    let version = 1;
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) return Response.json(SRC_OVERVIEW);
      if (url.includes('/roster')) return Response.json({ members: ROSTER_MEMBERS });
      if (url.endsWith('/assign')) {
        version = 2;
        return Response.json({ code: 'VERSION_CONFLICT', detail: 'Assignment changed.' }, { status: 409 });
      }
      return Response.json({ incidents: [{ ...SAMPLE_INCIDENT, version, title: version === 1 ? 'Old' : 'Updated' }] });
    });
    render(<StaffIncidentsPage />);
    fireEvent.change(await screen.findByLabelText('Assign staff for Old'), { target: { value: 'user-vol-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    expect(await screen.findByText('Assignment changed.')).toBeTruthy();
    expect((screen.getByLabelText('Assign staff for Updated') as HTMLSelectElement).value).toBe('');
  });

  it('shows empty state when roster has no eligible active staff', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify(SRC_OVERVIEW), { status: 200 });
      }
      if (url.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ members: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ incidents: [SAMPLE_INCIDENT] }), { status: 200 });
    });
    render(<StaffIncidentsPage />);
    await waitFor(() => {
      expect(screen.getByText(/No eligible active staff members found/i)).toBeTruthy();
    });
    expect((screen.getByLabelText('Assign staff for Projector down') as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Assign' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows inline error alert when roster loading fails', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify(SRC_OVERVIEW), { status: 200 });
      }
      if (url.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ detail: 'boom' }), { status: 500 });
      }
      return new Response(JSON.stringify({ incidents: [SAMPLE_INCIDENT] }), { status: 200 });
    });
    render(<StaffIncidentsPage />);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain('Unable to load eligible staff members.');
    });
    expect(screen.getByText('Acknowledge')).toBeTruthy();
    expect(screen.getByText('Resolve')).toBeTruthy();
  });

  it('surfaces backend error message when assignment fails', async () => {
    mockFetch.mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify(SRC_OVERVIEW), { status: 200 });
      }
      if (url.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ members: ROSTER_MEMBERS }), { status: 200 });
      }
      if (url === '/v1/staff/incidents/i2/assign' && init?.method === 'POST') {
        return new Response(JSON.stringify({ detail: 'Assignee must be an active fest member' }), { status: 400 });
      }
      return new Response(JSON.stringify({ incidents: [SAMPLE_INCIDENT] }), { status: 200 });
    });
    render(<StaffIncidentsPage />);
    await waitFor(() => {
      expect(screen.getByLabelText('Assign staff for Projector down')).toBeTruthy();
    });
    fireEvent.change(screen.getByLabelText('Assign staff for Projector down'), { target: { value: 'user-vol-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Assign' }));
    await waitFor(() => {
      expect(screen.getByText('Assignee must be an active fest member')).toBeTruthy();
    });
  });
});
