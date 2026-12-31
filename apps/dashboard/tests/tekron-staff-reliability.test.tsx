import React, { Suspense } from 'react';
import { act, fireEvent, screen, waitFor, render, cleanup, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { tekronFetch } from '../lib/tekron-fetch';
import { buildMinutes, nextCampusPhase } from '../components/tekron/hackathon/commandTypes';
import { duty, staffView, workspace } from './tekron-fixtures';
import { pruneGateQueues } from '../components/tekron/staff/gateQueue';
import { BroadcastComposer } from '../components/tekron/hackathon/BroadcastComposer';
import Gate from '../app/(fest)/tekron/staff/checkin/page';
import Tasks from '../app/(fest)/tekron/staff/tasks/page';
import Results from '../app/(fest)/tekron/staff/results/page';
import Hackathon from '../app/(fest)/tekron/staff/hackathon/page';
import EventWorkspace from '../app/(fest)/tekron/staff/events/[eventId]/page';

vi.mock('../lib/tekron-fetch', () => ({ tekronFetch: vi.fn() }));
const request = vi.mocked(tekronFetch);
afterEach(() => {
  cleanup();
  pruneGateQueues(null);
  request.mockReset();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});

it('keeps offline tickets and gate across remounts, isolates operators and clears revoked access', async () => {
  request.mockImplementation(async () => Response.json({}));
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const page = staffView(<Gate />);
  fireEvent.change(screen.getByLabelText('Gate name'), { target: { value: 'West' } });
  const token = screen.getByLabelText('QR token input');
  fireEvent.change(token, { target: { value: 'a'.repeat(32) } });
  fireEvent.submit(token.closest('form')!);
  await screen.findByText(/1 waiting for verification/);
  page.unmount();
  const other = staffView(<Gate />, { userId: 'other' });
  expect(screen.queryByText('Verify next ticket')).toBeNull();
  other.unmount();
  const returned = staffView(<Gate />, { roles: ['VOLUNTEER', 'HEAD'] });
  expect(screen.getByDisplayValue('West')).toBeTruthy();
  fireEvent.click(screen.getByText('Discard first'));
  const dialog = screen.getByRole('dialog');
  expect(document.activeElement).toBe(within(dialog).getByText('Cancel'));
  fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
  expect(document.activeElement).toBe(within(dialog).getByText('Discard scan'));
  fireEvent.keyDown(dialog, { key: 'Escape' });
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('Verify next ticket')).toBeTruthy();
  returned.unmount();
  pruneGateQueues({ ...workspace, events: [] });
  staffView(<Gate />);
  expect(screen.queryByText('Verify next ticket')).toBeNull();
});

it('restores the saved event and search and releases a deep-linked record', async () => {
  request.mockImplementation(async (path) =>
    Response.json(path.includes('overview') ? { mineOpen: 0, canCreate: false } : { tasks: [] }),
  );
  history.replaceState(null, '', '/?eventId=a&q=lights');
  const events = [duty, { ...duty, id: 'b', title: 'Other' }];
  const page = staffView(<Tasks />, { events });
  fireEvent.click(await screen.findByText('Save view'));
  fireEvent.change(screen.getByLabelText('Saved view name'), { target: { value: 'Stage' } });
  fireEvent.click(screen.getByText('Save'));
  page.unmount();
  history.replaceState(null, '', '/?eventId=b&q=other&record=one');
  staffView(<Tasks />, { events });
  fireEvent.click(await screen.findByText('Stage'));
  expect(screen.getByDisplayValue('lights')).toBeTruthy();
  expect(screen.getByDisplayValue('Robotics')).toBeTruthy();
  expect(location.search).not.toContain('record');
  await waitFor(() =>
    expect(request.mock.calls.at(-1)?.[0]).toContain('scope=mine&eventId=a&q=lights'),
  );
});

it('previews the audience and reuses a single broadcast key after a lost response', async () => {
  const keys: string[] = [];
  request.mockImplementation(async (path, init) => {
    if (init?.method !== 'POST') {
      expect(path).toContain('audience=NO_PPT_YET&campusId=c1');
      return Response.json({ recipientCount: 7 });
    }
    keys.push(new Headers(init.headers).get('Idempotency-Key')!);
    if (keys.length === 1) throw Error('lost response');
    return Response.json({ recipientCount: 7 });
  });
  const refresh = vi.fn().mockResolvedValue(undefined);
  render(
    <BroadcastComposer
      edition="ed"
      campus={{ id: 'c1', displayName: 'Pune' }}
      history={[]}
      refresh={refresh}
    />,
  );
  expect(screen.queryByText('Include all campuses')).toBeNull();
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Reminder' } });
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Upload today' } });
  for (const expected of [/Confirmation unavailable/, /Queued for 7/]) {
    fireEvent.click(screen.getByText('Review broadcast'));
    await screen.findByText('Send to 7 recipients?');
    const button = await screen.findByRole('button', { name: 'Send broadcast' });
    fireEvent.click(button);
    fireEvent.click(button);
    await screen.findByText(expected);
    await waitFor(() => expect(screen.queryByText('Send to 7 recipients?')).toBeNull());
  }
  expect(keys).toHaveLength(2);
  expect(keys[0]).toBeTruthy();
  expect(keys[0]).toBe(keys[1]);
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('reviews new certificates before issuing and displays the actual issued count', async () => {
  request.mockImplementation(async (path) => {
    if (path.includes('/fests/')) return Response.json({ fest: { id: 'f' } });
    if (path.includes('/events?')) return Response.json({ events: [duty] });
    if (path.endsWith('/preview')) return Response.json({ eligible: 4 });
    if (path.endsWith('/issue')) return Response.json({ issued: 3 });
    return Response.json({ results: [] });
  });
  render(<Results />);
  const review = screen.getByRole('button', { name: 'Review participation certificates' });
  await waitFor(() => expect((review as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(review);
  await screen.findByText('Issue 4 participation certificates?');
  expect(request.mock.calls.some(([path]) => path.endsWith('/issue'))).toBe(false);
  fireEvent.click(screen.getByText('Issue certificates'));
  await screen.findByText(/Issued 3 new participation certificates to eligible participants/);
});

it('reviews the currently selected round after promoting a shortlist', async () => {
  history.replaceState(null, '', '/?stage=judging');
  request.mockImplementation(async (path) => {
    if (path.endsWith('/hackathons'))
      return Response.json({ editions: [{ id: 'ed', name: 'Hack', slug: 'hack' }] });
    if (path.endsWith('/overview'))
      return Response.json({
        campuses: [
          { id: 'pune', displayName: 'Pune', eventId: 'a', totalTeams: 2, r1Submitted: 2 },
        ],
      });
    if (path.endsWith('/promote')) return Response.json({ kind: 'SHORTLIST', promoted: 1 });
    return Response.json({});
  });
  staffView(<Hackathon />, {
    caps: {
      'hackathon.view_submissions': true,
      'hackathon.publish_shortlist': true,
      'hackathon.manage_edition': true,
      'results.publish': true,
    },
  });
  await screen.findByText(/Review Pune shortlist draft/);
  fireEvent.click(screen.getByText('Promote Top 15'));
  fireEvent.click(within(screen.getByRole('dialog')).getByText('Promote Top 15'));
  await screen.findByText(/Promoted top 1/);
  fireEvent.click(screen.getByText('Round 2 (Final)'));
  expect(screen.getByText(/Review Pune final draft/).getAttribute('href')).toContain('kind=FINAL');
  expect(screen.getByText('Promote Top 1')).toBeTruthy();
  expect((screen.getByLabelText('Teams to promote') as HTMLInputElement).disabled).toBe(true);
  fireEvent.click(screen.getByText('Assign campus final judges'));
  await waitFor(() =>
    expect(
      request.mock.calls.some(([url]) => url.endsWith('/assign-teams/ROUND_2_FINAL?campusId=pune')),
    ).toBe(true),
  );
  fireEvent.click(screen.getByText('Round 1 (PPT)'));
  expect(screen.getByText('Promote Top 15')).toBeTruthy();
});

it('reviews the changed IST time and sends the schedule revision only on confirmation', async () => {
  request.mockImplementation(async () =>
    Response.json({ notifiedParticipants: 2, notifiedStaff: 1 }),
  );
  const params = Promise.resolve({ eventId: 'a' });
  await act(async () => {
    staffView(
      <Suspense fallback={null}>
        <EventWorkspace params={params} />
      </Suspense>,
      { events: [{ ...duty, desk: true }] },
    );
    await params;
  });
  fireEvent.click(await screen.findByText('Schedule'));
  fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2027-01-29T15:00' } });
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Room change' } });
  fireEvent.click(screen.getByText('Review timing changes'));
  expect(screen.getByLabelText('Schedule changes').textContent).toContain(
    '14:30 → 2027-01-29 15:00',
  );
  expect(request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Save and notify'));
  await screen.findByText(/Notifications queued/);
  expect(JSON.parse(String(request.mock.calls[0][1]?.body))).toMatchObject({
    revision: '1',
    startTime: '2027-01-29T09:30:00.000Z',
  });
});

it('offers only the next campus phase and keeps the advertised build duration', () => {
  expect(buildMinutes).toBe(510);
  expect(nextCampusPhase('PS_BRIEFING')).toBe('HACKING');
  expect(nextCampusPhase('HACKING')).toBe('FINAL_SUBMISSION');
  expect(nextCampusPhase('COMPLETED')).toBeUndefined();
  expect(nextCampusPhase('unknown')).toBeUndefined();
});
