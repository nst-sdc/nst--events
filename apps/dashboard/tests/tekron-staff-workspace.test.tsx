// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { staffView, duty, workspace } from './tekron-fixtures';
import { staffTools } from '../components/tekron/staff/tools';
import { gateLink, primaryDuty } from '../components/tekron/staff/workspace';
import Roster from '../app/(fest)/tekron/staff/roster/page';
import Desk from '../app/(fest)/tekron/staff/desk/page';
import Support from '../app/(fest)/tekron/staff/support/page';
import Payments from '../app/(fest)/tekron/staff/payments/page';
import HackDay from '../app/(fest)/tekron/staff/hackday/page';
import { tekronFetch } from '../lib/tekron-fetch';
vi.mock('../lib/tekron-fetch', () => ({ tekronFetch: vi.fn() }));
const request = vi.mocked(tekronFetch);
afterEach(() => {
  cleanup();
  request.mockReset();
  history.replaceState(null, '', '/');
});

it('selects the next eligible duty and keeps kit-only entry distinct', () => {
  const kit = { ...duty, id: 'kit a', scan: false, kit: true };
  const assigned = primaryDuty(
    [{ ...duty, end: '2025-01-01T10:00:00Z' }, kit, { ...duty, scan: false }],
    Date.parse('2027-01-01T00:00:00Z'),
  );
  expect(assigned).toEqual(kit);
  expect(gateLink(kit)).toBe('/tekron/staff/checkin?eventId=kit%20a&mode=swag');
  const titles = staffTools({
    ...workspace,
    caps: { 'swag.manage': true, 'checkin.perform': true },
  }).map((t) => t.title);
  expect(titles).toContain('Kit pickup');
  expect(titles).not.toContain('Gate scanner');
});
it('keeps the previous role on a conflict and never submits a delete or add', async () => {
  request.mockImplementation(async (url, init) => {
    if (init?.method === 'PATCH')
      return Response.json({ detail: 'Role changed, reload.' }, { status: 409 });
    if (url.includes('departments?')) return Response.json({ departments: [{ id: 'd1', name: 'Ops' }] });
    if (url.includes('roster?'))
      return Response.json({
        scope: 'DEPARTMENT',
        departmentIds: ['d1'],
        members: [
          {
            id: 'm1',
            email: 'a@example.com',
            active: true,
            revision: '20',
            departmentId: 'd1',
            festRole: 'VOLUNTEER',
          },
        ],
      });
    if (url.endsWith('roster/m1'))
      return Response.json({
        revision: '20',
        grants: [{ eventId: 'e1', title: 'Robotics', scan: true, kit: false }],
        tasks: 1,
        shifts: 2,
        otherRoles: false,
      });
    throw Error('Unexpected request');
  });
  staffView(<Roster />, {
    roles: ['HEAD'],
    caps: { 'dept.ops': true, 'staff.appoint_volunteer': true, 'staff.appoint_subhead': true },
  });
  fireEvent.click(await screen.findByText('Change role'));
  await screen.findByText(/Robotics · Scanner/);
  fireEvent.change(screen.getByLabelText('New role'), { target: { value: 'SUBHEAD' } });
  fireEvent.change(screen.getByLabelText('Change reason'), { target: { value: 'New lead' } });
  fireEvent.click(screen.getByText('Save'));
  await screen.findByText('Role changed, reload.');
  expect(request.mock.calls.filter(([, o]) => o?.method).map(([, o]) => o?.method)).toEqual(['PATCH']);
  expect(screen.getByText(/VOLUNTEER → SUBHEAD/)).toBeTruthy();
});
it('reads admission totals across all pages and prevents unassigned desk check-ins', async () => {
  request.mockImplementation(async () =>
    Response.json({
      rows: [
        {
          id: 'reg1',
          name: 'Student A',
          ticket: 'ABC',
          status: 'REGISTERED',
          certificates: 1,
          payment: 'PAID',
          tickets: 0,
        },
      ],
      registered: 140,
      admitted: 90,
      inside: 81,
      total: 140,
      capacity: 180,
      teams: {},
      gates: {},
    }),
  );
  staffView(<Desk />, { events: [{ ...duty, desk: true, scan: false }] });
  await screen.findByText(/Registered · 140 · Admitted · 90/);
  expect(screen.getByText(/Inside · 81/)).toBeTruthy();
  expect(screen.queryByText('Check in')).toBeNull();
  fireEvent.click(screen.getByText('Next'));
  await waitFor(() => expect(request.mock.calls.some(([path]) => path.includes('page=2'))).toBe(true));
});
it('shows server totals separately from test collections and page size', async () => {
  request.mockImplementation(async () =>
    Response.json({
      payments: [],
      summary: {
        total: 395,
        paidPaise: 100000,
        testPaise: 23500,
        refundedPaise: 5400,
        created: 2,
        failed: 7,
        pendingRefunds: 4,
      },
    }),
  );
  staffView(<Payments />);
  await screen.findByText('395');
  expect(screen.getByText('₹1000')).toBeTruthy();
  expect(screen.getByText(/Test captured ₹235/)).toBeTruthy();
  expect(request.mock.calls[0][0]).toContain('summary=1');
});
it('shows a rejected support claim and keeps the queue intact', async () => {
  request.mockImplementation(async (_, init) =>
    init?.method === 'PATCH'
      ? Response.json({ detail: 'Already assigned.' }, { status: 409 })
      : Response.json({ tickets: [{ id: 't', subject: 'Need help', status: 'OPEN' }] }),
  );
  staffView(<Support />, { caps: { 'support.manage': true } });
  fireEvent.click(await screen.findByText('Assign to me'));
  await screen.findByText('Already assigned.');
  expect(screen.queryByText('Assigned to you')).toBeNull();
  expect(screen.getByText('Need help')).toBeTruthy();
});
it('does not fetch meal records for a timer-only campus', () => {
  staffView(<HackDay />, {
    campuses: [
      {
        editionId: 'h1',
        id: 'c1',
        displayName: 'Pune',
        timer: true,
        meals: false,
        mentor: false,
        currentPhase: 'HACKING',
      },
    ],
  });
  expect(screen.getByText('Start phase')).toBeTruthy();
  expect(screen.queryByText('Confirm handover')).toBeNull();
  expect(request).not.toHaveBeenCalled();
});
