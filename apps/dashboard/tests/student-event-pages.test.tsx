import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import Discover from '../app/(student)/student/campus/discover/page';
import MyEvents from '../app/(student)/student/events/page';
import { apiClient } from '../lib/api';

const router = { push: vi.fn(), replace: vi.fn() };
let search = '';
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => '/student/campus/discover',
}));
vi.mock('../lib/api', () => ({ apiClient: vi.fn() }));
const api = vi.mocked(apiClient);
const event = {
  id: 'robotics',
  title: 'Robotics meetup',
  startTime: '2099-12-28T18:30:00Z',
  endTime: '2099-12-29T18:30:00Z',
  eventType: 'MEETUP',
  locationName: 'Lab 3',
  registrationType: 'TEAM',
  registrationStatus: 'OPEN',
  metadata: { banner_url: '/poster.webp' },
};
let client: QueryClient;
function mount(page: React.ReactNode) {
  return render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
}
beforeEach(() => {
  vi.clearAllMocks();
  search = '';
  sessionStorage.clear();
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
});
afterEach(() => {
  cleanup();
  client.clear();
});

it('previews and links the actual event, keeps filters when loading another page and handles broken artwork', async () => {
  search = 'q=robotics&type=MEETUP';
  api
    .mockResolvedValueOnce({ data: [event], pagination: { has_more: true, next_cursor: 'next' } })
    .mockResolvedValueOnce({
      data: [{ ...event, id: 'two', title: 'Robotics challenge' }],
      pagination: { has_more: false },
    });
  const view = mount(<Discover />);
  expect(await screen.findByRole('link', { name: event.title })).toHaveAttribute(
    'href',
    '/student/events/robotics'
  );
  const img = view.container.querySelector('img')!;
  fireEvent.error(img);
  expect(img).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Preview ' + event.title }));
  const dialog = screen.getByRole('dialog');
  expect(within(dialog).getByRole('link', { name: /View event/ })).toHaveAttribute(
    'href',
    '/student/events/robotics'
  );
  fireEvent.click(within(dialog).getByLabelText('Close modal'));
  fireEvent.click(screen.getByRole('button', { name: 'Show more events' }));
  expect(await screen.findByText('Robotics challenge')).toBeVisible();
  const params = new URL(api.mock.calls[1][0], 'https://example.org').searchParams;
  expect(Object.fromEntries(params)).toMatchObject({
    cursor: 'next',
    q: 'robotics',
    filter_event_type: 'MEETUP',
    timeline: 'upcoming',
    filter_state: 'PUBLISHED',
  });
});

it('debounces search and keeps the date filter when changing categories', async () => {
  search = 'timeline=past';
  api.mockResolvedValue({ data: [] });
  mount(<Discover />);
  expect(await screen.findByText('No past events yet')).toBeVisible();
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '  robotics  ' } });
  await waitFor(() =>
    expect(router.replace).toHaveBeenCalledWith('/student/campus/discover?timeline=past&q=robotics', {
      scroll: false,
    })
  );
  fireEvent.click(screen.getByRole('button', { name: 'Workshop' }));
  expect(router.push).toHaveBeenCalledWith('/student/campus/discover?timeline=past&type=WORKSHOP', {
    scroll: false,
  });
});

it('keeps forming teams distinct from confirmed passes and moves cancelled events into history', async () => {
  api.mockResolvedValue([
    {
      id: 'a',
      event,
      eventId: event.id,
      registrationStatus: 'FORMING',
      team: { name: 'Circuit Crew', status: 'FORMING' },
    },
    {
      id: 'b',
      event: { ...event, state: 'CANCELLED', title: 'Closed workshop' },
      eventId: 'cancelled',
      registrationStatus: 'REGISTERED',
    },
  ]);
  mount(<MyEvents />);
  expect(await screen.findByText('Forming team')).toBeVisible();
  expect(screen.getByRole('link', { name: 'Circuit Crew' })).toHaveAttribute(
    'href',
    '/student/events/robotics/team'
  );
  expect(screen.queryByText('Closed workshop')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Past & cancelled/ }));
  expect(screen.getByText('Closed workshop')).toBeVisible();
  expect(screen.getByText('Cancelled')).toBeVisible();
  expect(screen.queryByText('Registered')).toBeNull();
});

it('uses campus dates for overnight events and treats the midnight end as exclusive', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  try {
    vi.setSystemTime(new Date('2099-12-20T12:00:00Z'));
    const overnight = { ...event, endTime: '2099-12-30T18:30:00Z' };
    api.mockImplementation(async (url) =>
      url.includes('/me/registrations')
        ? [{ id: 'a', event: overnight, eventId: event.id, registrationStatus: 'FORMING' }]
        : { data: [] }
    );
    mount(<MyEvents />);
    fireEvent.click(await screen.findByRole('button', { name: 'Calendar' }));
    expect(await screen.findByRole('button', { name: 'December 29, 2099, 1 event' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'December 31, 2099, 0 events' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'December 30, 2099, 1 event' }));
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('link', { name: event.title })).toHaveAttribute('href', '/student/events/robotics');
    expect(dialog.getByText('Forming team')).toBeVisible();
  } finally {
    vi.useRealTimers();
  }
});
