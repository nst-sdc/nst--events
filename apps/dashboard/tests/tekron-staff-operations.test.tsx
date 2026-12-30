import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { tekronFetch } from '../lib/tekron-fetch';
import { reportCSV } from '../lib/tekron-csv';
import Desk from '../app/(fest)/tekron/staff/desk/page';
import Sessions from '../app/(fest)/tekron/staff/sessions/page';
import Operations from '../app/(fest)/tekron/staff/operations/page';
import { workspace, duty, staffView } from './tekron-fixtures';
import Layout from '../app/(fest)/tekron/staff/layout';
import CheckIn from '../app/(fest)/tekron/staff/checkin/page';
import { StaffDay } from '../components/tekron/StaffDay';

vi.mock('../lib/tekron-fetch', () => ({ tekronFetch: vi.fn() }));
vi.mock('../components/tekron/TekronAuthButton', () => ({
  TekronAuthButton: () => null,
}));
vi.mock('next/navigation', () => ({ usePathname: () => '/tekron/staff' }));
vi.mock('qrcode.react', () => ({
  QRCodeSVG: ({ value }: { value: string }) => <span>{value}</span>,
}));
const request = vi.mocked(tekronFetch);
afterEach(() => {
  request.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const fest = { fest: { id: 'f1' } };
const events = [
  {
    id: 'e1',
    title: 'Robotics',
    slug: 'robots',
    start_time: '2027-01-29T10:00:00Z',
    fest_visibility: 'PUBLISHED',
  },
  { id: 'e2', title: 'Music' },
];
const member = {
  roles: [{ fest_role: 'VOLUNTEER' }],
  capabilities: { 'checkin.perform': true, 'checkin.assigned': true },
};
function setupDesk(rows: object[]) {
  request.mockImplementation(async (url, init) => {
    if (url === '/v1/fests/tekron') return Response.json(fest);
    if (url === '/v1/staff/events?festId=f1') return Response.json({ events });
    if (url.startsWith('/v1/staff/events/e1/desk'))
      return init?.method === 'POST' ? new Response(null, { status: 204 }) : Response.json(rows);
    return new Response(null, { status: 403 });
  });
  render(<Desk />);
}
it('shows event entry and departure counts, team attendance and the correct walk-in link', async () => {
  setupDesk([
    {
      id: '1',
      name: 'Asha',
      team: 'Blue',
      status: 'REGISTERED',
      checked: '2027-01-29T10:00:00Z',
      gate: 'North',
      capacity: 1,
    },
    { id: '2', name: 'Mira', team: 'Blue', status: 'REGISTERED' },
    {
      id: '3',
      name: 'Jai',
      checked: '2027-01-29T10:00:00Z',
      exited: true,
      gate: 'North',
      status: 'REGISTERED',
    },
  ]);
  expect(await screen.findByText(/Inside · 1 \/ 1/)).toBeTruthy();
  expect(screen.getByText('North · 2 entries')).toBeTruthy();
  expect(screen.getByText('Blue · 1/2')).toBeTruthy();
  expect(screen.getByText('Open registration').getAttribute('href')).toBe(
    window.location.origin + '/tekron/robots',
  );
  fireEvent.change(screen.getByLabelText('Participant filter'), {
    target: { value: 'missing' },
  });
  expect(screen.getByText(/Mira/)).toBeTruthy();
  expect(screen.queryByText(/Asha/)).toBeNull();
  fireEvent.change(screen.getByLabelText('Event'), { target: { value: 'e2' } });
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByText(/Mira/)).toBeNull();
});
it('requires confirmation and sends only the selected participant for meal redemption', async () => {
  setupDesk([
    {
      id: 'r',
      name: 'Asha',
      status: 'REGISTERED',
      checked: '2027-01-29T10:00:00Z',
    },
    {
      id: 'm',
      name: 'Mira',
      status: 'REGISTERED',
      checked: '2027-01-29T10:00:00Z',
      meal: true,
    },
  ]);
  fireEvent.click(await screen.findByText('Redeem meal'));
  expect(request.mock.calls.some(([, o]) => o?.method === 'POST')).toBe(false);
  fireEvent.click(screen.getByText('Confirm Redeem meal'));
  await waitFor(() =>
    expect(request).toHaveBeenCalledWith(
      '/v1/staff/events/e1/desk',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ action: 'MEAL', id: 'r', reason: '' }),
      }),
    ),
  );
});
it('prevents self approval of entry restrictions and promotion out of order', async () => {
  setupDesk([
    { id: 'a', status: 'REGISTERED', review: 'PENDING', requestedByMe: true },
    { id: 'b', status: 'WAITLISTED', canPromote: false },
    { id: 'c', status: 'WAITLISTED', canPromote: true },
  ]);
  await screen.findByText(/Entry review/);
  expect(screen.queryByText('Approve restriction')).toBeNull();
  expect(screen.queryByText('Promote from waitlist')).toBeNull();
});
it('hides manager controls for volunteers and acknowledges a notice', async () => {
  request.mockImplementation(async (_, options) =>
    options?.method === 'PATCH'
      ? Response.json({ id: 'n' })
      : Response.json({
          scopes: [{ id: null, name: 'All staff', manager: false }],
          entries: [
            {
              id: 'n',
              title: 'Read me',
              kind: 'NOTICE',
              state: 'OPEN',
              departmentId: null,
              version: 4,
            },
          ],
        }),
  );
  render(<Operations />);
  fireEvent.click(await screen.findByText('Acknowledge'));
  expect(screen.getByLabelText('Entry type').textContent).not.toContain('Urgent');
  expect(screen.queryByText('Mark done')).toBeNull();
  expect(request).toHaveBeenCalledWith(
    '/v1/staff/operations/n',
    expect.objectContaining({
      method: 'PATCH',
      body: JSON.stringify({ quantity: 0, action: 'READ', version: 4 }),
    }),
  );
});
it('prohibits own break approval and refreshes after stale inventory writes', async () => {
  request.mockImplementation(async (_, options) =>
    options?.method === 'PATCH'
      ? Response.json({ detail: 'Version conflict' }, { status: 409 })
      : Response.json({
          scopes: [{ id: null, name: 'All staff', manager: true }],
          entries: [
            {
              id: 'b',
              kind: 'BREAK',
              mine: true,
              state: 'OPEN',
              departmentId: null,
            },
            {
              id: 'i',
              kind: 'INVENTORY',
              title: 'Cable',
              quantity: 2,
              version: 5,
              state: 'OPEN',
              departmentId: null,
            },
          ],
        }),
  );
  render(<Operations />);
  fireEvent.change(await screen.findByLabelText('New stock'), {
    target: { value: '3' },
  });
  expect(screen.queryByText('Approve')).toBeNull();
  fireEvent.click(screen.getByText('Update stock'));
  await screen.findByText('Version conflict');
  await waitFor(() =>
    expect(
      request.mock.calls.filter(([path]) => path.split('?')[0] === '/v1/staff/operations').length,
    ).toBeGreaterThan(1),
  );
});
it('revokes only the selected session after confirmation', async () => {
  request.mockImplementation(async (_, opts) =>
    opts?.method === 'DELETE'
      ? new Response(null, { status: 204 })
      : Response.json([{ id: 'd1', device: 'Personal laptop' }]),
  );
  render(<Sessions />);
  fireEvent.click(await screen.findByText('Revoke session'));
  fireEvent.click(screen.getByText('Confirm revocation'));
  await screen.findByText(/Session revoked/);
  expect(request).toHaveBeenCalledWith('/v1/staff/sessions/d1', {
    method: 'DELETE',
  });
  expect(screen.queryByText('Personal laptop')).toBeNull();
});
it('scopes navigation to current permissions and supports the keyboard shortcut', async () => {
  // jsdom has a dialog element but does not implement the modal API.
  const proto = HTMLDialogElement.prototype;
  if (!proto.showModal)
    proto.showModal = function () {
      this.open = true;
    };
  if (!proto.close)
    proto.close = function () {
      this.open = false;
    };
  request.mockImplementation(async (url) =>
    Response.json(url === '/v1/staff/workspace' ? workspace : {}),
  );
  render(
    <Layout>
      <p>Gate</p>
    </Layout>,
  );
  await screen.findByRole('navigation', { name: 'Staff tools' });
  expect(screen.queryByText('Participant desk')).toBeNull();
  expect(screen.getByRole('link', { name: 'Operations' }).getAttribute('href')).toBe(
    '/tekron/staff/operations',
  );
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  expect(await screen.findByLabelText('Search staff workspace')).toBeTruthy();
});
it('does not admit offline or duplicate a queued ticket, and rechecks against the correct gate', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json(fest)),
  );
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  request.mockImplementation(async (url) => {
    if (url.includes('/roles')) return Response.json(member);
    if (url.includes('/overview'))
      return Response.json({
        assignments: [
          {
            eventId: 'e1',
            title: 'Robotics',
            startTime: events[0].start_time,
            status: 'LIVE',
            canCheckin: true,
          },
        ],
      });
    if (url.endsWith('/check-ins'))
      return Response.json({
        checkInId: 'ci',
        name: 'Asha',
        organisation: 'NST',
      });
    return Response.json({});
  });
  staffView(<CheckIn />, { events: [{ ...duty, id: 'e1' }] });
  const token = await screen.findByLabelText('QR token input');
  fireEvent.change(screen.getByLabelText('Gate name'), {
    target: { value: 'West' },
  });
  for (let n = 0; n < 2; n++) {
    fireEvent.change(token, { target: { value: 'a'.repeat(32) } });
    fireEvent.submit(token.closest('form')!);
  }
  await screen.findByText(/1 waiting for verification/);
  expect(request.mock.calls.some(([path]) => path.endsWith('/check-ins'))).toBe(false);
  expect(fireEvent.click(screen.getByText(/Back to Staff Portal/))).toBe(false);
  expect(screen.getByRole('dialog')).toBeTruthy();
  expect(screen.getByText('Leave the gate?')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.queryByText('Leave the gate?')).toBeNull();
  online.mockReturnValue(true);
  fireEvent.click(screen.getByText('Verify next ticket'));
  await screen.findByText(/checked in successfully/);
  expect(screen.queryByText('Verify next ticket')).toBeNull();
  expect(request).toHaveBeenCalledWith(
    '/v1/events/e1/check-ins',
    expect.objectContaining({
      body: JSON.stringify({
        method: 'QR',
        token: 'a'.repeat(32),
        deviceId: 'West',
      }),
    }),
  );
});
it('uses only personal assignments for the volunteer briefing', async () => {
  request.mockImplementation(async () => Response.json({ tasks: [], shifts: [] }));
  render(<StaffDay manager={false} />);
  await screen.findByText('No shifts scheduled today');
  expect(request.mock.calls.every(([url]) => url.includes('scope=mine'))).toBe(true);
  expect(screen.queryByText('Export workload')).toBeNull();
});
it('quotes report fields and escapes formulas', () => {
  expect(reportCSV([['=A1', 'a"b', -2, null]])).toBe('"\'=A1","a""b","-2",""');
});
