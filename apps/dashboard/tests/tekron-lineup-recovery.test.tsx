import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import TekronHubPage from '../app/(fest)/tekron/page';
import TekronSchedulePage from '../app/(fest)/tekron/schedule/page';
import { getQueryClient } from '../lib/query-client';

const event = {
  id: 'one',
  slug: 'demo',
  title: 'Demo day',
  start_time: '2027-04-03T10:00:00Z',
  registration_type: 'TEAM',
  is_paid: false,
  price_paise: 0,
};
const path = '/v1/fests/tekron/events';

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  getQueryClient().clear();
  vi.restoreAllMocks();
});

it('recovers a cached failure from the public events API and restores the date and links', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (String(url).endsWith(path)) {
      if (init?.cache !== 'no-store') return new Response(null, { status: 503 });
      return Response.json({ events: [event] });
    }
    return Response.json(
      String(url).endsWith('/people') ? { people: [] } : { fest: { venue: 'Pune' } },
    );
  });
  render(await TekronHubPage());
  expect((await screen.findByText('Demo day')).closest('a')?.getAttribute('href')).toBe(
    '/tekron/demo',
  );
  expect(screen.getAllByText(/3 Apr 2027/)[0]).toBeTruthy();
  expect(screen.getAllByText('Inter-NST Hackathon')).toHaveLength(1);
  expect(screen.queryByText(/couldn’t load/)).toBeNull();
  const fresh = fetch.mock.calls.filter(([, opts]) => opts?.cache === 'no-store');
  expect(fresh).toHaveLength(1);
  expect(String(fresh[0][0])).toMatch(/\/v1\/fests\/tekron\/events$/);
  expect(fresh[0][1]?.credentials).toBe('omit');
});

it('treats a valid empty lineup as final without a browser refetch', async () => {
  const mock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) =>
      Response.json(
        String(input).endsWith(path)
          ? { events: [] }
          : String(input).endsWith('/people')
            ? { people: [] }
            : { fest: {} },
      ),
    );
  render(await TekronHubPage());
  expect(screen.getByText(/More events will appear/)).toBeTruthy();
  expect(mock).toHaveBeenCalledTimes(3);
  expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
});

it('distinguishes a malformed lineup from an empty one and retries on demand', async () => {
  let attempts = 0;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (String(url).endsWith(path)) {
      if (init?.cache !== 'no-store') return Response.json({ events: null });
      attempts++;
      return attempts === 1 ? new Response(null, { status: 502 }) : Response.json({ events: [] });
    }
    return Response.json(String(url).endsWith('/people') ? { people: [] } : { fest: {} });
  });
  render(await TekronHubPage());
  const retry = await screen.findByRole('button', { name: 'Try again' });
  expect(screen.queryByText(/More events will appear/)).toBeNull();
  fireEvent.click(retry);
  expect(await screen.findByText(/More events will appear/)).toBeTruthy();
  expect(attempts).toBe(2);
});

it('recovers schedule and event mappings when the internal fetch times out', async () => {
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (init?.cache !== 'no-store') throw Error('timeout');
    return Response.json(
      String(url).endsWith(path)
        ? { events: [event] }
        : {
            schedule: [{ id: '1', event_id: 'one', title: 'Opening', starts_at: event.start_time }],
          },
    );
  });
  render(await TekronSchedulePage());
  expect((await screen.findByRole('link', { name: 'Opening' })).getAttribute('href')).toBe(
    '/tekron/demo',
  );
});

it('keeps a healthy server-rendered catalog without duplicate requests', async () => {
  const mock = vi
    .spyOn(globalThis, 'fetch')
    .mockImplementation(async (input) =>
      Response.json(
        String(input).endsWith(path)
          ? { events: [event] }
          : String(input).endsWith('/people')
            ? { people: [] }
            : { fest: { venue: 'ADYPU Campus' } },
      ),
    );
  render(await TekronHubPage());
  expect(screen.getByText('Demo day')).toBeTruthy();
  expect(screen.getByText('ADYPU Campus')).toBeTruthy();
  expect(mock).toHaveBeenCalledTimes(3);
  expect(mock.mock.calls.every(([, init]) => init?.cache !== 'no-store')).toBe(true);
});
