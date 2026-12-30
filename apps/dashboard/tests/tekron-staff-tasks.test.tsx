import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import StaffTasksPage from '../app/(fest)/tekron/staff/tasks/page';

vi.mock('../lib/tekron-fetch', () => ({
  tekronFetch: vi.fn(),
}));

import { tekronFetch } from '../lib/tekron-fetch';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const MANAGER_OVERVIEW = {
  total: 1,
  open: 1,
  inProgress: 0,
  blocked: 0,
  completed: 0,
  cancelled: 0,
  overdue: 0,
  mineOpen: 0,
  canCreate: true,
};

const HEAD_ROLES = {
  roles: [{ festId: 'fest-1', festRole: 'HEAD', departmentId: 'dept-ops' }],
};

const ROSTER_MEMBERS = [
  {
    id: 'fm-1',
    userId: 'user-vol',
    email: 'vol@nst.edu',
    fullName: 'Priya Vol',
    festRole: 'VOLUNTEER',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-2',
    userId: 'user-sub',
    email: 'sub@nst.edu',
    fullName: 'Rohan Sub',
    festRole: 'SUBHEAD',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-3',
    userId: 'user-head',
    email: 'head@nst.edu',
    fullName: 'Peer Head',
    festRole: 'HEAD',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-4',
    userId: 'user-other',
    email: 'other@nst.edu',
    fullName: 'Other Dept Vol',
    festRole: 'VOLUNTEER',
    departmentId: 'dept-tech',
    departmentName: 'Tech',
    active: true,
  },
  {
    id: 'fm-5',
    userId: null,
    email: 'pending@nst.edu',
    fullName: 'Pending Signup',
    festRole: 'VOLUNTEER',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: true,
  },
  {
    id: 'fm-6',
    userId: 'user-off',
    email: 'off@nst.edu',
    fullName: 'Inactive Vol',
    festRole: 'VOLUNTEER',
    departmentId: 'dept-ops',
    departmentName: 'Operations',
    active: false,
  },
];

describe('StaffTasksPage', () => {
  it('renders scoped task metrics and hides create controls for volunteers', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string) => {
      if (path.includes('/v1/staff/tasks/overview')) {
        return new Response(
          JSON.stringify({
            total: 4,
            open: 2,
            inProgress: 1,
            blocked: 0,
            completed: 1,
            cancelled: 0,
            overdue: 1,
            mineOpen: 2,
            canCreate: false,
          }),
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
    expect(screen.queryByText('+ Create Task')).toBeNull();
    expect(
      vi.mocked(tekronFetch).mock.calls.some(([p]) => String(p).includes('/v1/staff/roster')),
    ).toBe(false);
  });

  it('filters assignees by HEAD permissions and creates a task with readable dropdown', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.includes('/v1/staff/tasks/overview')) {
        return new Response(JSON.stringify(MANAGER_OVERVIEW), { status: 200 });
      }
      if (path.includes('/v1/staff/tasks?')) {
        return new Response(JSON.stringify({ tasks: [] }), { status: 200 });
      }
      if (path === '/v1/fests/tekron') {
        return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
      }
      if (path === '/v1/staff/me/roles?festId=fest-1') {
        return new Response(JSON.stringify(HEAD_ROLES), { status: 200 });
      }
      if (path.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ members: ROSTER_MEMBERS }), { status: 200 });
      }
      if (path === '/v1/staff/tasks' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 't-new',
            title: 'Setup registration desk',
            status: 'OPEN',
            version: 1,
          }),
          { status: 201 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(<StaffTasksPage />);
    await waitFor(() => {
      expect(screen.getByText('+ Create Task')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ Create Task'));

    // Only authorized same-dept active linked SUBHEAD/VOLUNTEER appear.
    expect(screen.getByRole('option', { name: /Priya Vol/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: /Rohan Sub/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /Peer Head/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Other Dept Vol/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Pending Signup/ })).toBeNull();
    expect(screen.queryByRole('option', { name: /Inactive Vol/ })).toBeNull();

    fireEvent.change(screen.getByPlaceholderText(/Task title/i), {
      target: { value: 'Setup registration desk' },
    });
    fireEvent.change(screen.getByPlaceholderText(/Clear action items/i), {
      target: { value: 'Place 4 scanners at Gate A' },
    });
    fireEvent.change(screen.getByLabelText('Priority'), { target: { value: 'HIGH' } });
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-29T10:00' } });
    fireEvent.change(screen.getByLabelText('Assign staff member'), {
      target: { value: 'user-vol' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Create Task' }));

    await waitFor(() => {
      expect(screen.getByText('Task created and assigned.')).toBeTruthy();
    });
    const postCall = vi
      .mocked(tekronFetch)
      .mock.calls.find(([p, init]) => p === '/v1/staff/tasks' && init?.method === 'POST');
    expect(postCall).toBeTruthy();
    const body = JSON.parse(String(postCall?.[1]?.body));
    expect(body.title).toBe('Setup registration desk');
    expect(body.description).toBe('Place 4 scanners at Gate A');
    expect(body.priority).toBe('HIGH');
    expect(body.assignedTo).toBe('user-vol');
    expect(body.dueAt).toBeTruthy();
  });

  it('validates title length and surfaces API errors on creation', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.includes('/v1/staff/tasks/overview')) {
        return new Response(JSON.stringify(MANAGER_OVERVIEW), { status: 200 });
      }
      if (path.includes('/v1/staff/tasks?')) {
        return new Response(JSON.stringify({ tasks: [] }), { status: 200 });
      }
      if (path === '/v1/fests/tekron') {
        return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
      }
      if (path === '/v1/staff/me/roles?festId=fest-1') {
        return new Response(JSON.stringify(HEAD_ROLES), { status: 200 });
      }
      if (path.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ members: ROSTER_MEMBERS }), { status: 200 });
      }
      if (path === '/v1/staff/tasks' && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            detail: 'Insufficient permission to assign tasks to this staff member',
          }),
          { status: 403 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(<StaffTasksPage />);
    await waitFor(() => {
      expect(screen.getByText('+ Create Task')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ Create Task'));

    // Too-short title blocked client-side.
    fireEvent.change(screen.getByPlaceholderText(/Task title/i), { target: { value: 'Hi' } });
    fireEvent.change(screen.getByLabelText('Assign staff member'), {
      target: { value: 'user-vol' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Create Task' }).closest('form')!);
    expect(screen.getByRole('alert').textContent).toContain('3 and 160 characters');
    expect(
      vi
        .mocked(tekronFetch)
        .mock.calls.some(([p, init]) => p === '/v1/staff/tasks' && init?.method === 'POST'),
    ).toBe(false);

    // Backend error surfaced cleanly.
    fireEvent.change(screen.getByPlaceholderText(/Task title/i), {
      target: { value: 'Valid task title' },
    });
    fireEvent.submit(screen.getByRole('button', { name: 'Create Task' }).closest('form')!);
    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        'Insufficient permission to assign tasks',
      );
    });
  });

  it('disables submit when no eligible assignees exist', async () => {
    vi.mocked(tekronFetch).mockImplementation(async (path: string) => {
      if (path.includes('/v1/staff/tasks/overview')) {
        return new Response(JSON.stringify(MANAGER_OVERVIEW), { status: 200 });
      }
      if (path.includes('/v1/staff/tasks?')) {
        return new Response(JSON.stringify({ tasks: [] }), { status: 200 });
      }
      if (path === '/v1/fests/tekron') {
        return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
      }
      if (path === '/v1/staff/me/roles?festId=fest-1') {
        return new Response(JSON.stringify(HEAD_ROLES), { status: 200 });
      }
      if (path.includes('/v1/staff/roster')) {
        return new Response(JSON.stringify({ members: [] }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });

    render(<StaffTasksPage />);
    await waitFor(() => {
      expect(screen.getByText('+ Create Task')).toBeTruthy();
    });
    fireEvent.click(screen.getByText('+ Create Task'));

    expect(screen.getByText(/No eligible active staff members/i)).toBeTruthy();
    expect((screen.getByLabelText('Assign staff member') as HTMLSelectElement).disabled).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Create Task' }) as HTMLButtonElement).disabled,
    ).toBe(true);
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
