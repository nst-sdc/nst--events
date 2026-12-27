import React from 'react';
import { renderToString } from 'react-dom/server';
import { LandingShell } from '../components/tekron/shell/LandingShell';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { it, expect, vi, afterEach } from 'vitest';
import { FeedbackButton } from '../components/tekron/FeedbackButton';
import { FestivalSchedule } from '../components/tekron/FestivalSchedule';
import Support from '../app/(fest)/tekron/support/page';
import Leaderboards from '../app/(fest)/tekron/leaderboards/page';
import { ParticipantDialog } from '../components/tekron/ParticipantDialog';
import { tekronFetch } from '../lib/tekron-fetch';

vi.mock('../lib/tekron-fetch', () => ({ tekronFetch: vi.fn() }));
afterEach(() => {
  vi.restoreAllMocks();
});

it('removes the old conversation before a different tracking token can receive a reply', async () => {
  vi.mocked(tekronFetch).mockResolvedValueOnce(
    Response.json({ subject: 'First case', body: 'Test', messages: [] }),
  );
  render(<Support />);
  const input = screen.getByLabelText('Tracking token');
  fireEvent.change(input, { target: { value: 'first' } });
  fireEvent.click(screen.getByRole('button', { name: 'Check Status' }));
  fireEvent.change(await screen.findByLabelText('Reply message'), {
    target: { value: 'Private reply' },
  });
  fireEvent.change(input, { target: { value: 'second' } });
  expect(screen.queryByText('First case')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Send Reply' })).toBeNull();
  expect(tekronFetch).toHaveBeenCalledTimes(1);
});

it('filters by IST session day and venue without losing event links', () => {
  render(
    <FestivalSchedule
      sessions={['Hall A', 'Hall B'].map((locationName, i) => ({
        id: String(i),
        slug: 'event-' + i,
        title: 'Session ' + i,
        startTime: `2027-03-1${i}T21:00:00Z`,
        endTime: null,
        locationName,
      }))}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /11 Mar/ }));
  expect(screen.queryByText('Hall B')).toBeNull();
  expect(screen.getByRole('link', { name: 'Session 0' }).getAttribute('href')).toBe('/tekron/event-0');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Hall B' } });
  fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
  expect(screen.getByText('Hall B')).toBeTruthy();
});

it('keeps the published rank when searching standings', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
    Response.json({
      people: [
        { full_name: 'Alex', total_points: 95 },
        { full_name: 'Riya', total_points: 80 },
      ],
    }),
  );
  render(<Leaderboards />);
  await screen.findByText('Alex');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Riya' } });
  expect(within(screen.getByRole('listitem')).getByText('#2')).toBeTruthy();
});

it('locks background scrolling during a dialog and restores it on close', () => {
  const before = document.body.style.overflow;
  const { unmount } = render(
    <ParticipantDialog label="Entry pass" onClose={() => {}}>
      <button>Close</button>
    </ParticipantDialog>,
  );
  expect(document.body.style.overflow).toBe('hidden');
  unmount();
  expect(document.body.style.overflow).toBe(before);
});

it('shows the actual day an overnight competition ends in IST', () => {
  render(
    <FestivalSchedule
      sessions={[
        {
          id: '1',
          slug: null,
          title: 'Build weekend',
          startTime: '2027-03-11T12:00:00Z',
          endTime: '2027-03-13T10:00:00Z',
          locationName: null,
        },
      ]}
    />,
  );
  expect(screen.getByText(/13 Mar, 2027/)).toBeTruthy();
});

it('acknowledges an accepted support ticket even when the response omits a token', async () => {
  vi.mocked(tekronFetch).mockResolvedValueOnce(Response.json({}));
  render(<Support />);
  for (const [label, value] of [
    ['Email', 'demo@example.com'],
    ['Subject', 'Venue'],
    ['Message', 'Where is Hall B?'],
  ]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  fireEvent.click(screen.getByRole('button', { name: 'Submit Ticket' }));
  expect(await screen.findByText('Ticket submitted!')).toBeTruthy();
  expect(screen.getByText(/did not return a tracking token/)).toBeTruthy();
});

it('acknowledges successful feedback without a response body', async () => {
  vi.mocked(tekronFetch)
    .mockResolvedValueOnce(Response.json({ submitted: false }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  render(<FeedbackButton eventId="one" eventTitle="Design sprint" />);
  fireEvent.click(screen.getByRole('button', { name: 'Rate Event' }));
  fireEvent.click(screen.getByRole('button', { name: 'Submit Feedback' }));
  expect(await screen.findByText(/Feedback submitted/)).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('hydrates sign-in without replacing the shell and then restores the saved era', async () => {
  const content = (
    <LandingShell pathname="/tekron/sign-in">
      <main>Participant access</main>
    </LandingShell>
  );
  const container = document.createElement('div');
  const onRecoverableError = vi.fn();
  const key = 'tekron:era';
  const memoryStore = new Map<string, string>();
  const hadStorage = Boolean(window.localStorage);
  if (!hadStorage) {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => memoryStore.get(k) ?? null,
        setItem: (k: string, v: string) => memoryStore.set(k, v),
        removeItem: (k: string) => memoryStore.delete(k),
        clear: () => memoryStore.clear(),
      },
    });
  }
  const previous = window.localStorage.getItem(key);
  document.body.appendChild(container);
  try {
    window.localStorage.setItem(key, 'retro');
    container.innerHTML = renderToString(content);
    const shell = container.querySelector('#home');
    expect(shell?.getAttribute('data-era')).toBe('arabian-nights');
    expect(shell?.querySelector('script')).toBeNull();
    expect(shell?.firstElementChild?.getAttribute('href')).toBe('#participant-content');

    const view = render(content, { container, hydrate: true, onRecoverableError });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelector('#home')).toBe(shell);
    expect(shell?.getAttribute('data-era')).toBe('retro');
    expect(view.getByRole('combobox', { name: 'Festival era' })).toHaveProperty('value', '1');
  } finally {
    if (previous === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, previous);
    if (!hadStorage) {
      Object.defineProperty(window, 'localStorage', { configurable: true, value: undefined });
    }
    container.remove();
  }
});
