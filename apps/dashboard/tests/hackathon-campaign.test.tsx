import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Hackathon from '../app/(fest)/tekron/hackathon/Hackathon';
import {
  campaign,
  campuses,
  registrationCalendar,
  eventFor,
  period,
} from '../app/(fest)/tekron/hackathon/campaign';
vi.mock('@/components/tekron/RegisterPanel', () => ({
  RegisterPanel: ({ event }: { event: { title: string } }) => <p>Join {event.title}</p>,
}));
const link = {
  code: 'ru',
  eventSlug: 'ru-competition',
  eventId: 'a',
  currentPhase: 'REGISTRATION',
};
const dates = {
  regOpensAt: '2027-03-04T00:00:00+05:30',
  regClosesAt: '2027-03-11T00:00:00+05:30',
};
const edition = {
  ...dates,
  slug: campaign,
  status: 'ACTIVE',
  campuses: [link],
};
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
});
it('uses the full seven calendar days in IST', () => {
  const start = Date.parse(dates.regOpensAt),
    end = Date.parse(dates.regClosesAt);
  expect(end - start).toBe(7 * 86400000);
  expect(period(edition, Date.parse('2027-03-03T18:29:59.999Z'))).toBe('upcoming');
  expect(period(edition, start)).toBe('open');
  expect(period(edition, Date.parse('2027-03-10T18:29:59.999Z'))).toBe('open');
  expect(period(edition, end)).toBe('closed');
  expect(eventFor(edition, campuses[0], start)).toEqual(link);
  expect(eventFor(edition, campuses[0], end)).toBeUndefined();
  expect(eventFor({ ...edition, campuses: [link, link] }, campuses[0], start)).toBeUndefined();
  expect(eventFor({ ...edition, status: 'DRAFT' }, campuses[0], start)).toBeUndefined();
  expect(eventFor(edition, campuses[1], start)).toBeUndefined();
  expect(campuses.map((c) => c.key)).toEqual(['ru', 'bangalore', 'hyderabad']);
});
it('keeps unknown dates, countdown and sample briefs off the page', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(null, { status: 404 })),
  );
  render(<Hackathon />);
  fireEvent.click(screen.getByRole('button', { name: /Bangalore/ }));
  expect(await screen.findByText(/Registration dates are yet/)).toBeTruthy();
  expect(screen.queryByRole('timer')).toBeNull();
  expect(screen.queryByText('Add to calendar')).toBeNull();
  expect(screen.queryByText(/January|missed quiz|planned/)).toBeNull();
  expect(screen.getByRole('heading', { name: 'Problem statements' })).toBeTruthy();
});
it('rejects incomplete and invalid schedules', () => {
  for (const value of [null, 'bad', dates.regOpensAt]) {
    const incomplete = { ...edition, regClosesAt: value };
    expect(period(incomplete, Date.parse(dates.regOpensAt))).toBe('pending');
    expect(registrationCalendar(incomplete, 0)).toBeUndefined();
  }
});
it('uses the live backend schedule in the campus, countdown and calendar', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-02-28T00:00:00Z'));
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        edition: {
          ...edition,
          problemCount: 2,
          campuses: [
            {
              ...link,
              eventStartsAt: '2027-03-21T03:30:00Z',
              eventEndsAt: '2027-03-21T15:30:00Z',
            },
          ],
        },
      }),
    ),
  );
  render(<Hackathon />);
  expect(await screen.findByRole('timer')).toBeTruthy();
  expect(screen.getByRole('button', { name: /RU .*21 Mar 2027/ })).toBeTruthy();
  expect(screen.getByText('2 problems available')).toBeTruthy();
  const ics = decodeURIComponent(screen.getByText('Add to calendar').getAttribute('href')!);
  expect(ics).toContain('DTSTART:20270303T183000Z');
  expect(ics).toContain('DTEND:20270310T183000Z');
});
it('opens the native team form for a verified campus and clears it after a switch', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-03-09T00:00:00Z'));
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      Response.json(
        url.endsWith('/winners')
          ? { winners: [] }
          : url.endsWith('ru-competition')
            ? {
                event: {
                  id: 'a',
                  registration_type: 'TEAM',
                  title: 'RU challenge',
                },
              }
            : { edition },
      ),
    ),
  );
  render(<Hackathon />);
  fireEvent.click(screen.getByRole('button', { name: /RU / }));
  await waitFor(() => expect(screen.getByText('Join RU challenge')).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: /Hyderabad/ }));
  expect(screen.queryByText('Join RU challenge')).toBeNull();
  expect(screen.getByText(/not accepting/)).toBeTruthy();
});
it('hands participants to the pitch window when registration ends', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2027-03-12T05:00:00Z'));
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      Response.json({
        edition: { ...edition, r1OpensAt: dates.regClosesAt, r1ClosesAt: '2027-03-14T00:00:00Z' },
      }),
    ),
  );
  render(<Hackathon />);
  expect((await screen.findByText('Submit your pitch')).getAttribute('href')).toContain(
    '/tekron/hackathon/me',
  );
  expect(screen.queryByRole('timer')).toBeNull();
  expect(screen.queryByText('Add to calendar')).toBeNull();
});
it('shows the published winners after archive without advertising a new registration', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      url.endsWith('/winners')
        ? Response.json({ winners: [{ teamId: 't', campusName: 'RU', teamName: 'Orbit' }] })
        : new Response(null, { status: 404 }),
    ),
  );
  render(<Hackathon />);
  expect(await screen.findByText('RU · Orbit')).toBeTruthy();
  expect(await screen.findByText('Hackathon complete')).toBeTruthy();
  expect(screen.queryByText('Choose your campus')).toBeNull();
});
