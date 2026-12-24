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
const ready = {
  completed: true,
  currentTermsVersion: 1,
  profile: { terms_version: 1, terms_accepted_at: '2026-12-24T00:00:00Z' },
};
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

it('saves minimal onboarding with prefilled Google name, optional fields empty, and mandatory consent', async () => {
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
          registration_type: 'INDIVIDUAL',
          registration_state: 'OPEN',
          is_paid: false,
          price_paise: 0,
        },
      ],
    })
    .mockResolvedValueOnce({
      completed: false,
      currentTermsVersion: 1,
      profile: { terms_version: 0, full_name: 'Google User' },
    });
  const dispose = await mount();
  await press('My Tekron registrations');
  await press('Browse Tekron events');
  await press('Design ·');
  await screen.findByText('Save profile');
  const nameInput = screen.getByPlaceholderText('Full name');
  expect((document.querySelector('input[placeholder="Full name"]') as HTMLInputElement).value).toBe('Google User');
  fireEvent.changeText(nameInput, 'Edited Person');
  // Terms unchecked blocks submit even with valid name.
  const saveBtn = document.querySelector('button[aria-disabled="true"], button:disabled');
  expect(saveBtn?.textContent).toContain('Save profile');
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
      fullName: 'Edited Person',
      organisationName: '',
      phone: '',
      yearOrRole: null,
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
  expect(screen.queryByText('Show entry pass')).toBeNull();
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

it('rejects a malformed pass, renders a static QR on retry and confirms cancellation before release', async () => {
  const validToken = '0123456789abcdef0123456789abcdef';
  vi.mocked(apiClient)
    .mockReset()
    .mockResolvedValueOnce(config)
    .mockResolvedValueOnce({ registrations: [registered] })
    .mockResolvedValueOnce({ token: 'other.123456' })
    .mockResolvedValueOnce({ token: validToken })
    .mockResolvedValueOnce({ refundQueued: true })
    .mockResolvedValueOnce({ registrations: [] });
  const dispose = await mount();
  await press('My Tekron registrations');
  await press('Show entry pass');
  await screen.findByText('Retry entry pass');
  await React.act(async () => {
    fireEvent.press(screen.getByText('Retry entry pass'));
  });
  await waitFor(() => expect(screen.getByLabelText('Tekron event entry pass QR')).toBeTruthy());
  expect(apiClient).toHaveBeenLastCalledWith('/v1/me/tickets/r/secret?format=qr', expect.anything());
  expect(document.body.textContent).not.toContain(validToken);
  await press('Hide entry pass');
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

it('aborts pending static pass fetch on logout without rotating timers', async () => {
  const validToken = '0123456789abcdef0123456789abcdef';
  vi.mocked(apiClient)
    .mockReset()
    .mockResolvedValueOnce(config)
    .mockResolvedValueOnce({ registrations: [registered] })
    .mockResolvedValueOnce({ token: validToken });
  const dispose = await mount();
  try {
    await press('My Tekron registrations');
    await screen.findByText('Show entry pass');
    await React.act(async () => fireEvent.press(screen.getByText('Show entry pass')));
    await waitFor(() => expect(screen.getByLabelText('Tekron event entry pass QR')).toBeTruthy());
    const options = vi.mocked(apiClient).mock.calls.at(-1)![1];
    expect(options?.cache).toBe('no-store');
    React.act(() => useAuthStore.setState({ userId: null, isLoggedIn: false }));
    expect(options?.signal?.aborted).toBe(true);
    expect(document.querySelector('[aria-label="Tekron event entry pass QR"]')).toBeNull();
  } finally {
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

it('loads /v1/me/profile and displays permanent profile QR when toggled', async () => {
  const token = '0123456789abcdef0123456789abcdef';
  vi.stubEnv('EXPO_PUBLIC_WEB_APP_URL', 'https://events.nstsdc.org');
  vi.mocked(apiClient)
    .mockReset()
    .mockResolvedValueOnce(config)
    .mockResolvedValueOnce({ registrations: [] })
    .mockResolvedValueOnce({
      completed: true,
      currentTermsVersion: 1,
      profile: { terms_version: 1, public_token: token },
    });

  const dispose = await mount();
  try {
    await press('My Tekron registrations');
    await press('My profile QR');
    await waitFor(() =>
      expect(screen.getByLabelText('Permanent Tekron profile QR code')).toBeTruthy(),
    );
    expect(screen.getByText(`https://events.nstsdc.org/tekron/p/${token}`)).toBeTruthy();
    expect(apiClient).toHaveBeenCalledWith('/v1/me/profile', expect.anything());
    await press('Hide profile QR');
    expect(() => screen.getByLabelText('Permanent Tekron profile QR code')).toThrow();
  } finally {
    vi.unstubAllEnvs();
    await dispose();
  }
});
