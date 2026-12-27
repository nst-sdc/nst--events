import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import EventPage from '../app/(student)/student/events/[id]/page';
import TeamPage from '../app/(student)/student/events/[id]/team/page';
import { apiClient } from '../lib/api';
import { saveRegistration } from '../hooks/registrationCache';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('../lib/api', () => ({ apiClient: vi.fn() }));
vi.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ data: { id: 'me', global_role: 'STUDENT' } }) }));
vi.mock('../components/layout/ClubAdminProvider', () => ({ useClubAdmin: () => ({}) }));

const id = 'event-1';
const teamId = '11111111-2222-3333-4444-555555555555';
const event = {
  id, title: 'Overnight hackathon', registration_type: 'TEAM', state: 'PUBLISHED',
  start_time: '2099-12-28T18:30:00Z', end_time: '2099-12-29T18:30:00Z',
  registrationStatus: 'OPEN', registrationStartTime: '2020-01-01T00:00:00Z',
  registrationEndTime: '2099-12-28T18:30:00Z', registrationMode: 'REQUIRED',
  metadata: { minimum_team_size: 2, maximum_team_size: 4 },
};
const team = {
  id: teamId, event_id: id, name: 'Night Owls', leader_id: 'me', leader_name: 'Student',
  member_count: 1, members: [{ user_id: 'me', full_name: 'Student' }], status: 'FORMING',
};
const path = '/v1/events/' + id;
const registrationPath = path + '/my-registration';
const registrationKey = ['event-my-registration', id];
const params = Promise.resolve({ id });
let client: QueryClient;
const api = vi.mocked(apiClient);
async function mount(Page: typeof TeamPage = EventPage) {
  let page!: ReturnType<typeof render>;
  await act(async () => { page = render(<QueryClientProvider client={client}><Page params={params} /></QueryClientProvider>); });
  return page;
}

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  push.mockClear();
  api.mockReset();
});

afterEach(() => {
  cleanup();
  client.clear();
});

describe('Student team registration with the real query and mutation hooks', () => {
  it.each(['create', 'join'])('keeps membership through a delayed refetch after %s', async action => {
    let submitted = false;
    const delayed = Promise.withResolvers<{ status: string; team_id: string }>();
    api.mockImplementation(async (url, opts) => {
      if (url === path) return event;
      if (url === registrationPath) return submitted ? delayed.promise : { status: 'NOT_REGISTERED' };
      if (opts?.method === 'POST') {
        submitted = true;
        return action === 'create' ? { team_id: teamId, status: 'FORMING' } : { status: 'REGISTERED' };
      }
      if (url.startsWith('/v1/teams/')) return action === 'join' && submitted ? { ...team, member_count: 2, status: 'REGISTERED' } : team;
      return { data: [] };
    });
    const page = await mount();
    fireEvent.click(await screen.findByText(/REGISTER \/ JOIN SQUAD/));
    expect(screen.getByText(/Dec 29, 2099.*Dec 30, 2099/)).toBeVisible();
    if (action === 'create') {
      fireEvent.click(screen.getByText('Create a Squad'));
      const input = screen.getByPlaceholderText('Enter a squad name');
      fireEvent.change(input, { target: { value: ' A ' } });
      fireEvent.click(screen.getByText(/Confirm & Create/));
      expect(screen.getByText(/Use 3 to 50 characters for/)).toBeVisible();
      expect(submitted).toBe(false);
      fireEvent.change(input, { target: { value: '  Night Owls  ' } });
      fireEvent.click(screen.getByText(/Confirm & Create/));
    } else {
      fireEvent.click(screen.getByText('Join Existing Squad'));
      fireEvent.change(screen.getByPlaceholderText('Paste your Team ID here'), { target: { value: teamId } });
      fireEvent.click(screen.getByText(/VERIFY SQUAD ID/));
      fireEvent.click(await screen.findByText(/Confirm Squad Enlistment/));
    }
    await waitFor(() => expect(push).toHaveBeenCalledWith('/student/events/event-1/team'));
    const expected = { status: action === 'create' ? 'FORMING' : 'REGISTERED', team_id: teamId };
    expect(client.getQueryData(registrationKey)).toEqual(expected);
    expect(api.mock.calls.filter(([, opts]) => opts?.method === 'POST')).toHaveLength(1);
    expect(screen.queryByText(/REGISTER \/ JOIN SQUAD/)).toBeNull();
    page.unmount();
    await mount(TeamPage);
    expect(await screen.findByText('Night Owls')).toBeVisible();
    expect(screen.getByText(teamId)).toBeVisible();
    if (action === 'create') expect(screen.getByText(/need 1 more member/)).toBeVisible();
    await act(async () => delayed.resolve(expected));
    expect(push).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ registrationStatus: 'CLOSED' }, 'Registration closed'],
    [{ registrationStatus: undefined, registrationEndTime: null }, 'Retry registration availability'],
    [{ registrationMode: 'NOT_REQUIRED' }, 'No registration required'],
  ] as const)('withholds the join action when registration is unavailable (%o)', async (overrides, label) => {
    api.mockImplementation(async url => {
      if (url === path) return { ...event, ...overrides };
      if (url === registrationPath) return { status: 'NOT_REGISTERED' };
      return { data: [] };
    });
    await mount();
    expect(await screen.findByText(label)).toBeVisible();
    expect(screen.queryByText(/REGISTER \/ JOIN SQUAD/)).toBeNull();
  });

  it('does not reopen an old team from a cancelled registration', async () => {
    api.mockImplementation(async url => {
      if (url === path) return event;
      if (url === registrationPath) return { status: 'CANCELLED', teamId };
      return team;
    });
    await mount(TeamPage);
    expect(await screen.findByText(/not enrolled in a squad/i)).toBeVisible();
    expect(api.mock.calls.some(([url]) => url.startsWith('/v1/teams/'))).toBe(false);
  });

  it('offers retry when an older server returns a standalone form without questions', async () => {
    const form = { id: 'feedback', title: 'Feedback', purpose: 'FEEDBACK', publishedAt: event.registrationStartTime };
    let legacy = true;
    api.mockImplementation(async url => {
      if (url === path) return event;
      if (url === registrationPath) return { status: 'REGISTERED', team_id: teamId };
      if (url.startsWith('/v1/teams/')) return { ...team, status: 'REGISTERED' };
      if (url.endsWith('/forms')) return { data: [form] };
      if (url.endsWith('/forms/feedback')) return legacy ? form : { ...form, fields: [] };
      return { data: [] };
    });
    await mount();
    fireEvent.click(await screen.findByText(/OPEN FORM/));
    expect(await screen.findByText(/Could not load the questions/)).toBeVisible();
    legacy = false;
    fireEvent.click(screen.getByText('Retry'));
    expect(await screen.findByText(/No input fields configured/)).toBeVisible();
  });

  it('ignores a pre-submit status read that arrives after the write', async () => {
    const previous = Promise.withResolvers<{ status: string }>();
    const read = client.fetchQuery({ queryKey: registrationKey, queryFn: () => previous.promise }).catch(() => null);
    await saveRegistration(client, id, 'WAITLISTED', teamId);
    previous.resolve({ status: 'NOT_REGISTERED' });
    await read;
    expect(client.getQueryData(registrationKey)).toEqual({ status: 'WAITLISTED', team_id: teamId });
    await saveRegistration(client, id, 'NOT_REGISTERED');
    expect(client.getQueryData(registrationKey)).toEqual({ status: 'NOT_REGISTERED', team_id: null });
  });

  it('keeps the event visible and offers a retry instead of duplicate registration on error', async () => {
    let failed = true;
    api.mockImplementation(async url => {
      if (url === path) return event;
      if (url === registrationPath) {
        if (failed) throw new Error('Timed out');
        return { status: 'CANCELLED', team_id: teamId };
      }
      return { data: [] };
    });
    await mount();
    expect(await screen.findByRole('heading', { name: 'Overnight hackathon' })).toBeVisible();
    expect(await screen.findByText(/Could not verify your registration/)).toBeVisible();
    expect(screen.queryByText(/REGISTER \/ JOIN SQUAD/)).toBeNull();
    failed = false;
    fireEvent.click(screen.getByText('Retry'));
    expect(await screen.findByText(/REGISTER \/ JOIN SQUAD/)).toBeVisible();
  });

  it('distinguishes a failed roster lookup from no membership', async () => {
    let failed = true;
    api.mockImplementation(async url => {
      if (url === path) return event;
      if (url === registrationPath) return { status: 'WAITLISTED', teamId, waitlist_position: 3 };
      if (failed) throw new Error('Unavailable');
      return { ...team, status: 'WAITLISTED', member_count: 2 };
    });
    await mount(TeamPage);
    expect(await screen.findByText(/Could not load your squad/)).toBeVisible();
    expect(screen.queryByText(/not enrolled/i)).toBeNull();
    failed = false;
    fireEvent.click(screen.getByText('Retry'));
    expect(await screen.findByText(/position #3/)).toBeVisible();
    expect(push).not.toHaveBeenCalled();
  });

  it('blocks questionnaire bypass and keeps entered data through retry', async () => {
    let failed = true;
    api.mockImplementation(async url => {
      if (url === path) return event;
      if (url === registrationPath) return { status: 'NOT_REGISTERED' };
      if (url.endsWith('/form-fields') && failed) throw new Error('Unavailable');
      return { data: [] };
    });
    await mount();
    fireEvent.click(await screen.findByText(/REGISTER \/ JOIN SQUAD/));
    fireEvent.click(screen.getByText('Create a Squad'));
    fireEvent.change(screen.getByPlaceholderText('Enter a squad name'), { target: { value: 'Night Owls' } });
    expect(await screen.findByText(/Could not load registration questions/)).toBeVisible();
    expect(screen.getByText(/Confirm & Create/)).toBeDisabled();
    failed = false;
    fireEvent.click(screen.getByText('Retry'));
    await waitFor(() => expect(screen.getByText(/Confirm & Create/)).toBeEnabled());
    expect(screen.getByDisplayValue('Night Owls')).toBeVisible();
  });
});
