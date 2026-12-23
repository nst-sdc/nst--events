import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import StaffTasksPage from '../app/(fest)/tekron/staff/tasks/page';

vi.mock('../lib/tekron-fetch', () => ({
  tekronFetch: vi.fn(),
}));

import { tekronFetch } from '../lib/tekron-fetch';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('StaffTasksPage', () => {
  it('renders scoped task metrics and task list', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string) => {
      if (path.includes('/v1/staff/tasks/overview')) {
        return new Response(
          JSON.stringify({ total: 4, open: 2, inProgress: 1, blocked: 0, completed: 1, cancelled: 0, overdue: 1, mineOpen: 2, canCreate: false }),
          { status: 200 },
        );
      }
      if (path.includes('/v1/staff/tasks?')) {
        return new Response(
          JSON.stringify({
            tasks: [
              {
                id: 't-1',
                title: 'Check main stage mics',
                description: 'Verify wireless receivers',
                status: 'OPEN',
                priority: 'HIGH',
                creatorName: 'Riya',
                assigneeName: 'Arjun',
                departmentName: 'Tech',
                eventTitle: 'RoboWars',
                location: 'Main Stage',
                dueAt: '2026-12-01T10:00:00Z',
                completionNote: null,
                version: 1,
                isOverdue: true,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(<StaffTasksPage />);
    await waitFor(() => {
      expect(screen.getByText('Shared Staff Tasks')).toBeTruthy();
      expect(screen.getByText('Check main stage mics')).toBeTruthy();
      expect(screen.getByText('OVERDUE')).toBeTruthy();
    });
    expect(screen.queryByText(/Tasks I Manage/)).toBeNull();
  });

  it('renders forbidden state for non-staff (403)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 403 }));
    render(<StaffTasksPage />);
    await waitFor(() => {
      expect(screen.getByText('Staff Access Required')).toBeTruthy();
    });
  });

  it('renders sign-in state when unauthenticated (401)', async () => {
    vi.mocked(tekronFetch).mockResolvedValue(new Response('{}', { status: 401 }));
    render(<StaffTasksPage />);
    await waitFor(() => {
      expect(screen.getByText(/Sign in with your Google account/)).toBeTruthy();
    });
  });
});
