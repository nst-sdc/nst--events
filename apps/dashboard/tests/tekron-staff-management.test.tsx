// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { staffView } from './tekron-fixtures';
import TekronStaffPage from '../app/(fest)/tekron/staff/roster/page';
import { EventStaffManager } from '../components/tekron/EventStaffManager';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

describe('Tekron Event Staff & Volunteer Management', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('loads departments and volunteers, assigns a fest member, toggles check-in, and revokes with confirmation', async () => {
    let staffState = [
      {
        id: 'es-1',
        userId: 'u-vol-1',
        fullName: 'Riya Verma',
        email: 'riya@adypu.edu.in',
        festRole: 'VOLUNTEER',
        departmentName: 'Technical',
        canCheckin: true,
        active: true,
      },
    ];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/v1/staff/departments')) {
        return new Response(
          JSON.stringify({ departments: [{ id: 'd-1', name: 'Technical', slug: 'technical' }] }),
          { status: 200 },
        );
      }
      if (url.endsWith('/v1/staff/events/ev-1/staff') && (!init?.method || init.method === 'GET')) {
        return new Response(
          JSON.stringify({
            staff: staffState,
            eligibleMembers: [
              {
                userId: 'u-vol-2',
                fullName: 'Kabir Sen',
                email: 'kabir@adypu.edu.in',
                festRole: 'VOLUNTEER',
                departmentName: 'Technical',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/v1/staff/events/ev-1/staff') && init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        if (body.userId === 'u-vol-2') {
          staffState = [
            ...staffState,
            {
              id: 'es-2',
              userId: 'u-vol-2',
              fullName: 'Kabir Sen',
              email: 'kabir@adypu.edu.in',
              festRole: 'VOLUNTEER',
              departmentName: 'Technical',
              canCheckin: body.canCheckin,
              active: true,
            },
          ];
        } else {
          staffState = staffState.map((s) =>
            s.userId === body.userId ? { ...s, canCheckin: body.canCheckin } : s,
          );
        }
        return new Response(JSON.stringify({ id: 'es-2', active: true }), { status: 200 });
      }
      if (url.endsWith('/v1/staff/events/ev-1/staff/u-vol-1') && init?.method === 'DELETE') {
        staffState = staffState.map((s) =>
          s.userId === 'u-vol-1' ? { ...s, active: false, canCheckin: false } : s,
        );
        return new Response(JSON.stringify({ revoked: true }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <EventStaffManager
        festId="fest-1"
        events={[{ id: 'ev-1', title: 'Hackathon 3.0', fest_visibility: 'PUBLISHED' }]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText(/Departments: Technical/i)).toBeTruthy();
      expect(screen.getByText('Riya Verma')).toBeTruthy();
    });

    // Assign Kabir Sen
    fireEvent.change(screen.getByLabelText('Select fest member'), { target: { value: 'u-vol-2' } });
    fireEvent.click(screen.getByText('Assign Staff'));

    await waitFor(() => {
      expect(screen.getByText('Kabir Sen')).toBeTruthy();
      expect(screen.getByText('Event staff assignment saved.')).toBeTruthy();
    });

    // Filter volunteers by search
    fireEvent.change(screen.getByLabelText('Filter assigned volunteers'), { target: { value: 'Riya' } });
    expect(screen.queryByText('Kabir Sen')).toBeNull();
    expect(screen.getByText('Riya Verma')).toBeTruthy();

    // Revoke Riya with confirmation
    fireEvent.click(screen.getByText('Revoke'));
    fireEvent.click(screen.getByText('Confirm Revoke'));

    await waitFor(() => {
      expect(screen.getByText('REVOKED')).toBeTruthy();
      expect(screen.getByText('Event staff assignment revoked.')).toBeTruthy();
    });
  });

  it('displays Department Staff Roster without SRC add form for HEAD/SUBHEAD', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/users/me')) return new Response('{}', { status: 401 });
        if (url.endsWith('/v1/fests/tekron')) {
          return new Response(JSON.stringify({ fest: { id: 'fest-1' } }), { status: 200 });
        }
        if (url.includes('/v1/staff/events?')) {
          return new Response(JSON.stringify({ events: [] }), { status: 200 });
        }
        if (url.includes('/v1/staff/me/roles')) {
          return new Response(
            JSON.stringify({
              isPlatformAdmin: false,
              roles: [{ id: 'r-1', festId: 'fest-1', festRole: 'SUBHEAD', active: true }],
              capabilities: {
                'dept.ops': true,
                'audit.view': true,
                'refund.view_history': true,
                'support.manage': true,
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/v1/staff/roster')) {
          return new Response(
            JSON.stringify({
              scope: 'DEPARTMENT',
              canManage: false,
              festRole: 'SUBHEAD',
              departmentNames: ['Robotics'],
              members: [
                {
                  id: 'fm-1',
                  email: 'vol@adypu.edu.in',
                  fullName: 'Arjun',
                  festRole: 'VOLUNTEER',
                  departmentName: 'Robotics',
                  phone: null,
                  phoneVisible: false,
                  active: true,
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/v1/staff/support/tickets')) {
          return new Response(JSON.stringify({ tickets: [] }), { status: 200 });
        }
        if (url.includes('/v1/staff/departments')) {
          return new Response(JSON.stringify({ departments: [] }), { status: 200 });
        }
        return new Response('{}', { status: 404 });
      }),
    );

    staffView(<TekronStaffPage />, { roles: ['SUBHEAD'], caps: { 'dept.ops': true } });

    await waitFor(() => {
      expect(screen.getByText('Staff Roster & Roles')).toBeTruthy();
      expect(screen.getByText('Robotics')).toBeTruthy();
      expect(screen.getByText('Arjun')).toBeTruthy();
      expect(screen.getByText('Phone hidden')).toBeTruthy();
    });
    expect(screen.queryByText('Add to Roster')).toBeNull();
  });
});
