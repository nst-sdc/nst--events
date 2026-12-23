// @vitest-environment jsdom
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor, fireEvent } from '@testing-library/react-native';
import { expect, it, vi } from 'vitest';
import { apiClient } from '../src/infrastructure/api';
import { useAuthStore } from '../src/store/auth';
import { AppState } from 'react-native';
import { checkoutDestination, TekronRegistrations } from '../src/ui/TekronRegistrations';

vi.mock('../src/infrastructure/api', () => ({ apiClient: vi.fn() }));

it('loads on demand, recovers from network loss and hides unconfirmed codes', async () => {
  useAuthStore.setState({ userId: 'test-member', isLoggedIn: true });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  vi.mocked(apiClient)
    .mockResolvedValueOnce({ tekronMode: true, festSlug: 'tekron' })
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce({
      registrations: [
        {
          id: 'a',
          eventTitle: 'Robotics',
          status: 'WAITLISTED',
          ticketCode: 'NOT-VALID',
          startTime: '2027-01-28T19:30:00Z',
        },
        {
          id: 'b',
          eventTitle: 'Design',
          status: 'REGISTERED',
          ticketCode: 'TEST-1',
          startTime: '2027-01-29T05:30:00Z',
        },
      ],
    });
  const view = await render(
    <QueryClientProvider client={client}>
      <TekronRegistrations />
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByText('My Tekron registrations')).toBeTruthy());
  expect(apiClient).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByText('My Tekron registrations'));
  await waitFor(() => expect(screen.getByText('Retry registrations')).toBeTruthy());
  fireEvent.press(screen.getByText('Retry registrations'));
  await waitFor(() => expect(screen.getByText('Ticket TEST-1')).toBeTruthy());
  expect(screen.getByText('Robotics')).toBeTruthy();
  expect(document.body.textContent).not.toContain('NOT-VALID');
  expect(document.body.textContent).toContain('29 Jan');
  expect(apiClient).toHaveBeenLastCalledWith('/v1/tekron/me/registrations', expect.anything());
  await view.unmount();
  client.clear();
});

const browser = vi.hoisted(() => vi.fn());
vi.mock('expo-web-browser', () => ({ openBrowserAsync: browser }));
const config = { tekronMode: true, festSlug: 'tekron', paymentsMode: 'test' };
const registered = {
  id: 'r',
  eventTitle: 'Design',
  status: 'REGISTERED',
  ticketCode: 'TEST-1',
  startTime: '2027-01-29T05:30:00Z',
};
const ready = { completed: true, currentTermsVersion: 1, profile: { terms_version: 1 } };
const press = async (label: string) => fireEvent.press(await screen.findByText(label));
async function mount() {
  useAuthStore.setState({ userId: 'test-member', isLoggedIn: true });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = await render(
    <QueryClientProvider client={client}>
      <TekronRegistrations />
    </QueryClientProvider>,
  );
  return async () => {
    await view.unmount();
    client.clear();
  };
}
async function selectEvent(team: boolean, complete: boolean) {
  vi.mocked(apiClient)
    .mockReset()
    .mockResolvedValueOnce(config)
    .mockResolvedValueOnce({ registrations: [] })
    .mockResolvedValueOnce({
      events: [
        {
          id: 'e',
          title: 'Design',
          start_time: registered.startTime,
          registration_type: team ? 'TEAM' : 'INDIVIDUAL',
          registration_state: 'OPEN',
          is_paid: team,
          price_paise: 10000,
        },
      ],
    })
    .mockResolvedValueOnce(complete ? ready : { ...ready, completed: false });
  const dispose = await mount();
  await press('My Tekron registrations');
  await press('Browse Tekron events');
  await press('Design ·');
  return dispose;
}

it('saves onboarding with consent and waits for an explicit solo confirmation', async () => {
  const dispose = await selectEvent(false, false);
  await screen.findByText('Save profile');
  for (const [field, value] of [
    ['Full name', 'Test Person'],
    ['Organisation', 'Campus'],
    ['Phone', '9000000000'],
  ]) {
    fireEvent.changeText(screen.getByPlaceholderText(field), value);
  }
  await press('I accept');
  vi.mocked(apiClient)
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce(ready)
    .mockResolvedValueOnce({ registrations: [] });
  await press('Save profile');
  await screen.findByText('Profile saved');
  expect(apiClient).toHaveBeenCalledWith('/v1/me/profile', {
    method: 'PATCH',
    body: JSON.stringify({
      fullName: 'Test Person',
      organisationName: 'Campus',
      phone: '9000000000',
      acceptTerms: true,
    }),
  });
  expect(apiClient).toHaveBeenCalledTimes(7);
  vi.mocked(apiClient)
    .mockResolvedValueOnce({ status: 'WAITLISTED' })
    .mockResolvedValueOnce({ registrations: [{ ...registered, status: 'WAITLISTED' }] });
  await press('Confirm registration');
  await screen.findByText('Added to the waitlist');
  expect(apiClient).toHaveBeenCalledWith('/v1/tekron/events/e/register', { method: 'POST', body: '{}' });
  expect(screen.queryByText('Show live pass')).toBeNull();
  await dispose();
});

it.each([true, false])(
  'handles paid teams through the configured site without granting a ticket (join=%s)',
  async (joining) => {
    vi.stubEnv('EXPO_PUBLIC_WEB_APP_URL', 'https://qa.invalid/');
    const dispose = await selectEvent(true, true);
    try {
      await screen.findByText('Confirm team creation');
      if (joining) await press('Join an existing team');
      fireEvent.changeText(screen.getByPlaceholderText(joining ? 'Join code' : 'Team name'), ' DESIGN ');
      vi.mocked(apiClient)
        .mockResolvedValueOnce({ status: 'PENDING_PAYMENT' })
        .mockResolvedValueOnce({ registrations: [{ ...registered, status: 'PENDING_PAYMENT' }] })
        .mockResolvedValueOnce({ registrations: [registered] });
      await press(joining ? 'Confirm team join' : 'Confirm team creation');
      await screen.findByText('Continue checkout on web');
      expect(apiClient).toHaveBeenCalledWith('/v1/tekron/events/e/teams' + (joining ? '/join-by-code' : ''), {
        method: 'POST',
        body: JSON.stringify(joining ? { joinCode: 'DESIGN' } : { teamName: 'DESIGN' }),
      });
      expect(screen.queryByText('Ticket TEST-1')).toBeNull();
      await press('Continue checkout on web');
      expect(browser).toHaveBeenCalledWith('https://qa.invalid/tekron/me');
      await screen.findByText('Ticket TEST-1');
    } finally {
      await dispose();
      vi.unstubAllEnvs();
    }
  },
);

it('rejects a mismatched pass, renders a live QR on retry and confirms cancellation before release', async () => {
  vi.mocked(apiClient)
    .mockReset()
    .mockResolvedValueOnce(config)
    .mockResolvedValueOnce({ registrations: [registered] })
    .mockResolvedValueOnce({ token: 'other.123456', refreshInMs: 25000 })
    .mockResolvedValueOnce({ token: 'r.123456', refreshInMs: 25000 })
    .mockResolvedValueOnce({ refundQueued: true })
    .mockResolvedValueOnce({ registrations: [] });
  const dispose = await mount();
  await press('My Tekron registrations');
  await press('Show live pass');
  await screen.findByText('Retry live pass');
  await React.act(async () => {
    fireEvent.press(screen.getByText('Retry live pass'));
  });
  await waitFor(() => expect(screen.getByLabelText('Live Tekron QR pass')).toBeTruthy());
  expect(apiClient).toHaveBeenLastCalledWith('/v1/me/tickets/r/secret?format=qr', expect.anything());
  expect(document.body.textContent).not.toContain('r.123456');
  await press('Hide live pass');
  await press('Cancel booking');
  await press('Keep booking');
  expect(apiClient).toHaveBeenCalledTimes(4);
  await press('Cancel booking');
  await press('Confirm cancellation');
  await screen.findByText('Refund queued');
  expect(apiClient).toHaveBeenCalledWith('/v1/tekron/registrations/r', { method: 'DELETE' });
  await screen.findByText('No Tekron registrations');
  await dispose();
});

it('shows points and withdrawal status and clears the view on account changes', async () => {
  vi.mocked(apiClient)
    .mockReset()
    .mockResolvedValueOnce(config)
    .mockResolvedValueOnce({ registrations: [registered] })
    .mockResolvedValueOnce({ totalPoints: 25 })
    .mockResolvedValueOnce({
      certificates: [{ id: 'cert', event_title: 'Design', kind: 'WINNER', revoked_at: '2027-01-30' }],
    });
  const dispose = await mount();
  await press('My Tekron registrations');
  await screen.findByText('Ticket TEST-1');
  await press('Points and certificates');
  await screen.findByText('25 points');
  expect(screen.getByText('WINNER · Revoked')).toBeTruthy();
  React.act(() => useAuthStore.setState({ userId: 'different' }));
  expect(screen.queryByText('25 points')).toBeNull();
  expect(screen.queryByText('Ticket TEST-1')).toBeNull();
  await dispose();
});

it.each(['http://qa.invalid', 'https://a@b', 'https://a\\b', 'https://a:bad', 'https://a/?x', 'https://a/#code', 'https://a/b'])(
  'declines an invalid checkout destination %s',
  (origin) => expect(checkoutDestination(origin)).toBeNull(),
);

it('clears a pass on background, rejects expired material and aborts on logout', async () => {
  const state = vi.spyOn(AppState, 'addEventListener');
  const pass = { token: 'r.123456', refreshInMs: 25000 };
  vi.mocked(apiClient)
    .mockReset()
    .mockResolvedValueOnce(config)
    .mockResolvedValueOnce({ registrations: [registered] })
    .mockResolvedValueOnce(pass)
    .mockImplementationOnce(async () => {
      vi.advanceTimersByTime(26000);
      return pass;
    })
    .mockResolvedValueOnce(pass);
  const dispose = await mount();
  try {
    await press('My Tekron registrations');
    await screen.findByText('Show live pass');
    await React.act(async () => fireEvent.press(screen.getByText('Show live pass')));
    await waitFor(() => expect(screen.getByLabelText('Live Tekron QR pass')).toBeTruthy());
    const change = state.mock.calls.find(([name]) => name === 'change')![1];
    vi.useFakeTimers();
    React.act(() => change('background'));
    expect(document.querySelector('[aria-label="Live Tekron QR pass"]')).toBeNull();
    await React.act(async () => change('active'));
    expect(document.querySelector('[aria-label="Live Tekron QR pass"]')).toBeNull();
    await React.act(async () => vi.advanceTimersByTimeAsync(1000).then(() => undefined));
    expect(screen.getByLabelText('Live Tekron QR pass')).toBeTruthy();
    const options = vi.mocked(apiClient).mock.calls.at(-1)![1];
    expect(options?.cache).toBe('no-store');
    React.act(() => useAuthStore.setState({ userId: null, isLoggedIn: false }));
    expect(options?.signal?.aborted).toBe(true);
    expect(document.querySelector('[aria-label="Live Tekron QR pass"]')).toBeNull();
  } finally {
    vi.useRealTimers();
    state.mockRestore();
    await dispose();
  }
});

it('submits only once while the first booking is pending', async () => {
  const dispose = await selectEvent(false, true);
  try {
    const button = await screen.findByText('Confirm registration');
    vi.mocked(apiClient).mockClear().mockImplementationOnce(() => new Promise(() => {}));
    fireEvent.press(button);
    fireEvent.press(button);
    expect(apiClient).toHaveBeenCalledTimes(1);
  } finally {
    await dispose();
  }
});
