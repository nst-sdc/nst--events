import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Refunds from '../app/(fest)/tekron/staff/refunds/page';
import { staffView, workspace, duty } from './tekron-fixtures';
import Layout from '../app/(fest)/tekron/staff/layout';
import Support from '../app/(fest)/tekron/staff/support/page';
import Roster from '../app/(fest)/tekron/staff/roster/page';
import { staffTools } from '../components/tekron/staff/tools';
vi.mock('next/navigation', () => ({ usePathname: () => '/tekron/staff' }));
import Staff from '../app/(fest)/tekron/staff/page';
import CheckIn from '../app/(fest)/tekron/staff/checkin/page';
import Events from '../app/(fest)/tekron/staff/events/page';
import Results from '../app/(fest)/tekron/staff/results/page';
import Tasks from '../app/(fest)/tekron/staff/tasks/page';
import Shifts from '../app/(fest)/tekron/staff/shifts/page';
import Incidents from '../app/(fest)/tekron/staff/incidents/page';
import { EventStaffManager } from '../components/tekron/EventStaffManager';
import { CheckInScanner } from '../components/tekron/CheckInScanner';
import { tekronFetch } from '../lib/tekron-fetch';

vi.mock('../lib/tekron-fetch', () => ({ tekronFetch: vi.fn() }));
vi.mock('../components/tekron/TekronAuthButton', () => ({ TekronAuthButton: () => null }));
vi.mock('../components/tekron/FestCMSManager', () => ({ FestCMSManager: () => null }));

const request = vi.mocked(tekronFetch);
const events = [
  {
    id: 'a',
    title: 'Hackathon',
    department_id: 'd1',
    start_time: '2027-01-29T09:00:00Z',
    registration_count: 1,
  },
  {
    id: 'b',
    title: 'Robotics',
    department_id: 'd1',
    start_time: '2027-01-30T09:00:00Z',
    registration_count: 2,
  },
];
const fest = { fest: { id: 'f1' } };
const member = {
  revision: '7',
  id: 'm1',
  userId: 'u1',
  email: 'staff@example.com',
  fullName: 'Alex',
  festRole: 'VOLUNTEER',
  departmentId: 'd1',
  active: true,
};
const roles = {
  roles: [{ fest_id: 'f1', fest_role: 'HEAD', department_id: 'd1', active: true }],
  capabilities: {
    'checkin.assigned': true,
    'dept.ops': true,
    'staff.appoint_volunteer': true,
    'staff.appoint_subhead': true,
    'support.manage': true,
    'refund.view_history': true,
  },
};

function respond(path: string, init?: RequestInit) {
  if (path === '/v1/fests/tekron') return Response.json(fest);
  if (path.startsWith('/v1/staff/me/roles')) return Response.json(roles);
  if (path.includes('/departments?'))
    return Response.json({
      departments: [
        { id: 'd1', name: 'Ops' },
        { id: 'd2', name: 'Music' },
      ],
    });
  if (path.endsWith('/roster/m1') && !init?.method)
    return Response.json({ revision: '7', otherRoles: true, grants: [], shifts: 1, tasks: 2 });
  if (path.includes('/roster?'))
    return Response.json({
      scope: 'DEPARTMENT',
      departmentIds: ['d1'],
      members: [member, { ...member, id: 'm2', festRole: 'HEAD' }],
    });
  if (path.includes('/support/tickets?'))
    return Response.json({ tickets: [{ id: 't1', subject: 'Help', status: 'WAITING_USER' }] });
  if (path.includes('/events?')) return Response.json({ events });
  if (path.endsWith('/a/staff')) return Response.json({ staff: [], eligibleMembers: [member] });
  if (path.endsWith('/b/staff')) return Response.json({ staff: [], eligibleMembers: [] });
  if (path.endsWith('/check-in-stats'))
    return Response.json({ confirmed_count: 5, checked_in_count: 1 });
  if (path.endsWith('/check-ins') && init?.method === 'POST')
    return Response.json({ name: 'Alex', organisation: 'NST', checkInId: 'c1' });
  return Response.json({});
}

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(fest)),
  );
  request.mockImplementation(async (path, init) => respond(path, init));
});
afterEach(() => {
  window.history.replaceState({}, '', '/');
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  request.mockReset();
});

it.each([Events, CheckIn])('renders nullable Go event visibility on screen %#', async (Page) => {
  request.mockImplementation(async (path) =>
    path.includes('/events?')
      ? Response.json({
          events: [
            { ...events[0], fest_visibility: { valid: true, TekronEventVisibility: 'PUBLISHED' } },
          ],
        })
      : respond(path),
  );
  staffView(<Page />);
  await waitFor(() =>
    expect(document.querySelector('tbody, #event-select')?.textContent).toContain('PUBLISHED'),
  );
});

it('uses the current fest for role lookup and deactivation and hides out-of-scope controls', async () => {
  staffView(<Roster />, { caps: roles.capabilities, roles: ['HEAD'] });
  const buttons = await screen.findAllByText('Remove role');
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]);
  fireEvent.change(screen.getByLabelText('Removal reason'), { target: { value: 'Duty ended' } });
  await screen.findByText(/2 open tasks/);
  fireEvent.click(screen.getByText('Confirm'));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      '/v1/staff/roster/m1',
      expect.objectContaining({
        method: 'PATCH',
        body: JSON.stringify({ festId: 'f1', revision: '7', action: 'REMOVE', reason: 'Duty ended' }),
      }),
    ),
  );
  expect(screen.getByLabelText('Department').textContent).not.toContain('Music');
});

it('renders the server ticket statuses and recovers from a failed reply', async () => {
  request.mockImplementation(async (path, init) => {
    if (path.endsWith('/messages') && init?.method === 'POST') throw new Error('offline');
    return respond(path, init);
  });
  staffView(<Support />, { caps: roles.capabilities });
  const status = (await screen.findByLabelText('Status for Help')) as HTMLSelectElement;
  expect(status.value).toBe('WAITING_USER');
  expect(status.textContent).not.toContain('CLOSED');
  fireEvent.click(screen.getByText(/View \/ Reply/));
  fireEvent.change(await screen.findByLabelText('Reply to Help'), { target: { value: 'On it' } });
  fireEvent.click(screen.getByText('Send Reply'));
  expect(await screen.findByText(/unable to send/i)).toBeTruthy();
  expect((screen.getByLabelText('Reply to Help') as HTMLInputElement).value).toBe('On it');
});

it('does not show a staff workspace if fest discovery fails', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 500 })),
  );
  request.mockResolvedValue(new Response(null, { status: 500 }));
  render(
    <Layout>
      <Staff />
    </Layout>,
  );
  expect(await screen.findByText('Retry')).toBeTruthy();
  expect(screen.queryByText('My Tasks →')).toBeNull();
});

it('drops the selected volunteer when switching events', async () => {
  render(<EventStaffManager festId="f1" events={events} />);
  await screen.findByText(/Alex/);
  fireEvent.change(screen.getByLabelText('Select fest member'), { target: { value: 'u1' } });
  fireEvent.change(screen.getByLabelText('Select event for volunteer management'), {
    target: { value: 'b' },
  });
  await waitFor(() => expect(screen.queryByText(/Alex/)).toBeNull());
  expect((screen.getByText('Assign Staff') as HTMLButtonElement).disabled).toBe(true);
});

it('isolates undo, QR entry and participant searches by event', async () => {
  const late = Promise.withResolvers<Response>();
  request.mockImplementation(async (path, init) =>
    path.includes('check-ins/search') ? late.promise : respond(path, init),
  );
  staffView(<CheckIn />, {
    events: [
      { ...duty, undo: true },
      { ...duty, id: 'b' },
    ],
  });
  const token = await screen.findByLabelText('QR token input');
  fireEvent.change(token, { target: { value: 'a'.repeat(32) } });
  fireEvent.submit(token.closest('form')!);
  fireEvent.click(await screen.findByText('Undo'));
  fireEvent.change(token, { target: { value: 'partial' } });
  fireEvent.change(screen.getByLabelText('Manual participant search'), { target: { value: 'Al' } });
  await screen.findByText('Searching…');
  await waitFor(() =>
    expect(request.mock.calls.some(([url]) => url.includes('check-ins/search'))).toBe(true),
  );
  fireEvent.change(screen.getByLabelText('Active Event'), { target: { value: 'b' } });
  await act(async () =>
    late.resolve(Response.json({ results: [{ registrationId: 'r', name: 'Old record' }] })),
  );
  expect(screen.queryByText('Old record')).toBeNull();
  expect(screen.queryByText('Confirm Undo')).toBeNull();
  expect(screen.queryByText('Undo')).toBeNull();
  expect((screen.getByLabelText('QR token input') as HTMLInputElement).value).toBe('');
});

it('stops a camera stream that arrived after the scanner was closed', async () => {
  const permission = Promise.withResolvers<MediaStream>();
  const stop = vi.fn();
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => permission.promise } });
  const view = render(<CheckInScanner onScanToken={vi.fn()} />);
  fireEvent.click(screen.getByText('Start Camera'));
  view.unmount();
  await act(async () => permission.resolve({ getTracks: () => [{ stop }] } as unknown as MediaStream));
  expect(stop).toHaveBeenCalledOnce();
});

it.each([Tasks, Shifts, Incidents])(
  'reports failed lists instead of showing an empty workspace %#',
  async (Page) => {
    request.mockImplementation(async (url) =>
      url.includes('/overview')
        ? Response.json({ role: 'VOLUNTEER', festId: 'f1' })
        : Response.json({ detail: 'List unavailable' }, { status: 503 }),
    );
    staffView(<Page />);
    expect(await screen.findByText('List unavailable')).toBeTruthy();
  },
);

it('prevents publishing stale saved results after a draft edit', async () => {
  request.mockImplementation(async (url) =>
    url.endsWith('/results')
      ? Response.json({
          results: [
            {
              id: 'r1',
              kind: 'SHORTLIST',
              status: 'DRAFT',
              version: 1,
              entries: [{ id: 'e1', userId: 'u1', placement: 1, points: 0 }],
            },
          ],
        })
      : respond(url),
  );
  render(<Results />);
  fireEvent.change(await screen.findByLabelText('Rank row 1'), { target: { value: '2' } });
  expect((screen.getByText('Publish SHORTLIST') as HTMLButtonElement).disabled).toBe(true);
});

it('uses scoped refund history without requesting restricted payment data', async () => {
  request.mockImplementation(async (path) =>
    path === '/v1/staff/refunds?festId=f1'
      ? Response.json({
          refunds: [
            {
              id: 'r',
              eventTitle: 'Robotics',
              status: 'REFUNDED',
              amountPaise: 4550,
              updatedAt: '2027-01-29T09:00:00Z',
            },
          ],
        })
      : respond(path),
  );
  const links = staffTools({ ...workspace, caps: roles.capabilities });
  expect(links.find((link) => link.title === 'Refunds')?.href).toBe('/tekron/staff/refunds');
  expect(links.find((link) => link.title === 'Payments')).toBeUndefined();
  render(<Refunds />);
  expect(await screen.findByText('₹45.50')).toBeTruthy();
  expect(request.mock.calls.some(([url]) => url.includes('/staff/payments'))).toBe(false);
});

it.each(['b', 'missing'])(
  'honors an assignment link without silently selecting another gate (%s)',
  async (eventId) => {
    window.history.replaceState({}, '', '?eventId=' + eventId);
    try {
      staffView(<CheckIn />, { events: [duty, { ...duty, id: 'b' }] });
      if (eventId === 'b') {
        expect(((await screen.findByLabelText('Active Event')) as HTMLSelectElement).value).toBe('b');
      } else {
        expect(await screen.findByText(/unavailable for check-in/)).toBeTruthy();
        expect(screen.queryByLabelText('QR token input')).toBeNull();
      }
    } finally {
      window.history.replaceState({}, '', '/');
    }
  },
);

it('keeps other tools available when the support inbox is down', async () => {
  request.mockImplementation(async (url) =>
    url.includes('/support/tickets?') ? new Response(null, { status: 503 }) : respond(url),
  );
  staffView(<Support />, { caps: roles.capabilities });
  expect(await screen.findByText('Unable to load support tickets.')).toBeTruthy();
  expect(staffTools({ ...workspace, caps: roles.capabilities }).some((t) => t.title === 'Tasks')).toBe(
    true,
  );
  expect(screen.queryByText('No support tickets yet.')).toBeNull();
});

it('does not report a kit as issued when a claim is rejected for ineligibility', async () => {
  request.mockImplementation(async (url) => {
    if (url.includes('check-ins/search'))
      return Response.json({
        results: [
          {
            registrationId: 'r',
            name: 'Asha',
            status: 'REGISTERED',
            checkedInAt: '2027-01-29T09:00:00Z',
          },
        ],
      });
    if (url.endsWith('swag-claim'))
      return Response.json({ code: 'SWAG_ALREADY_CLAIMED', detail: 'Not eligible' }, { status: 409 });
    return respond(url);
  });
  staffView(<CheckIn />, { events: [{ ...duty, kit: true }] });
  fireEvent.change(await screen.findByLabelText('Manual participant search'), {
    target: { value: 'As' },
  });
  fireEvent.click(await screen.findByText('Claim Kit'));
  expect(await screen.findByText('Not eligible')).toBeTruthy();
  expect(await screen.findByText('Claim Kit')).toBeTruthy();
  expect(screen.queryByText('Kit Claimed')).toBeNull();
});

it('allows a kit-only volunteer to issue a kit without scanning or loading participant data', async () => {
  request.mockImplementation(async (url, init) => {
    if (url.includes('/staff/me/roles'))
      return Response.json({
        roles: [{ fest_role: 'VOLUNTEER' }],
        capabilities: { 'swag.manage': true },
      });
    if (url.includes('/staff/volunteer/overview'))
      return Response.json({
        assignments: [
          {
            eventId: 'kit',
            title: 'Kits',
            startTime: events[0].start_time,
            status: 'LIVE',
            canSwag: true,
            canCheckin: false,
          },
        ],
      });
    if (url.endsWith('/swag-claim')) return Response.json({ claimed: true });
    return respond(url, init);
  });
  staffView(<CheckIn />, { events: [{ ...duty, id: 'kit', scan: false, kit: true }] });
  const id = '4940ff0b-4b73-4a84-8749-692fa85ab24c';
  fireEvent.change(await screen.findByLabelText('Registration ID'), { target: { value: id } });
  fireEvent.click(screen.getByText('Claim Kit'));
  expect(await screen.findByText(/kit marked as distributed/i)).toBeTruthy();
  expect(request).toHaveBeenCalledWith(
    '/v1/events/kit/swag-claim',
    expect.objectContaining({ body: JSON.stringify({ registrationId: id }) }),
  );
  expect(screen.queryByLabelText('QR token input')).toBeNull();
  expect(screen.queryByLabelText('Manual participant search')).toBeNull();
  expect(request.mock.calls.some(([url]) => url.includes('/check-in'))).toBe(false);
});

it('hides undo and kit actions for a scan-only volunteer', async () => {
  request.mockImplementation(async (url, init) => {
    if (url.includes('/staff/me/roles'))
      return Response.json({
        roles: [{ fest_role: 'VOLUNTEER' }],
        capabilities: { 'checkin.assigned': true },
      });
    if (url.includes('/staff/volunteer/overview'))
      return Response.json({
        assignments: [
          {
            eventId: 'a',
            title: 'Hackathon',
            startTime: events[0].start_time,
            status: 'LIVE',
            canSwag: false,
            canCheckin: true,
          },
        ],
      });
    if (url.includes('check-ins/search'))
      return Response.json({
        results: [
          { registrationId: 'r', name: 'Asha', status: 'REGISTERED', checkedInAt: events[0].start_time },
        ],
      });
    return respond(url, init);
  });
  staffView(<CheckIn />, { events: [duty] });
  const token = await screen.findByLabelText('QR token input');
  fireEvent.change(token, { target: { value: 'a'.repeat(32) } });
  fireEvent.submit(token.closest('form')!);
  await screen.findByText(/checked in successfully/);
  expect(screen.queryByText('Undo')).toBeNull();
  fireEvent.change(screen.getByLabelText('Manual participant search'), { target: { value: 'As' } });
  await screen.findByText('Asha');
  expect(screen.queryByText('Claim Kit')).toBeNull();
});
