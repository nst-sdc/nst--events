import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import StaffIncidentsPage from '../app/(fest)/tekron/staff/incidents/page';

const mockFetch = vi.fn();

vi.mock('@/lib/tekron-fetch', () => ({
  tekronFetch: (...args: unknown[]) => mockFetch(...args),
}));

describe('StaffIncidentsPage', () => {
  beforeEach(() => {
    mockFetch.mockReset();
  });

  it('shows emergency safety disclaimer and hides manager controls for volunteers', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify({
          role: 'VOLUNTEER', canManage: false, total: 1, open: 1, acknowledged: 0,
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
  });

  it('shows manager resolve/acknowledge controls for SRC', async () => {
    mockFetch.mockImplementation(async (url: string) => {
      if (url.includes('/overview')) {
        return new Response(JSON.stringify({
          role: 'SRC_1YR', canManage: true, total: 1, open: 1, acknowledged: 0,
          inProgress: 0, resolved: 0, closed: 0, highCount: 1, criticalCount: 0, myReports: 0,
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        incidents: [{
          id: 'i2', departmentId: 'd1', departmentName: 'Ops', eventId: null, eventTitle: null,
          reportedBy: 'u2', reporterName: 'Subhead', assignedTo: null, assigneeName: null,
          title: 'Projector down', description: '', category: 'EQUIPMENT',
          severity: 'HIGH', status: 'OPEN', location: 'Audi', resolutionNotes: null,
          escalatedToRole: 'SUPERVISOR', criticalAlerted: false, version: 1, createdAt: '2027-01-29T05:00:00Z',
        }],
      }), { status: 200 });
    });
    render(<StaffIncidentsPage />);
    await waitFor(() => {
      expect(screen.getByText('Acknowledge')).toBeTruthy();
      expect(screen.getByText('Resolve')).toBeTruthy();
    });
  });
});
