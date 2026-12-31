import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import Hub from '../app/(fest)/tekron/hackathon/me/page';
import {
  journey,
  type MyHackathon,
  type Submission,
} from '../app/(fest)/tekron/hackathon/me/journey';
import { campaign } from '../app/(fest)/tekron/hackathon/campaign';
import { tekronFetch } from '@/lib/tekron-fetch';
vi.mock('@/lib/tekron-fetch', () => ({ tekronFetch: vi.fn() }));
vi.mock('@/components/tekron/PublishedEventResults', () => ({
  PublishedEventResults: ({ eventSlug }: { eventSlug: string }) => <p>Results for {eventSlug}</p>,
}));
const fetchMock = vi.mocked(tekronFetch);
const now = Date.parse('2027-04-01T10:00:00Z');
const time = (hours: number) => new Date(now + hours * 3600000).toISOString();
const team: MyHackathon = {
  editionId: 'e',
  editionName: 'Agentic AI',
  teamMin: 3,
  teamMax: 4,
  regOpensAt: time(-12),
  regClosesAt: time(-1),
  r1OpensAt: time(-1),
  r1ClosesAt: time(2),
  r1EvalClosesAt: time(4),
  r2ConfirmBy: time(6),
  logisticsCutoffAt: time(30),
  eventStartsAt: time(7),
  eventEndsAt: time(19),
  hackathonStartsAt: time(8),
  hackathonEndsAt: time(16.5),
  phaseEndsAt: null,
  psLocked: false,
  allowLateR1: false,
  shortlistAppealUntil: null,
  finalAppealUntil: null,
  eventSlug: 'ru-event',
  serverTime: time(0),
  hasTeam: true,
  teamId: 't',
  teamName: 'Team Orbit',
  joinCode: 'ORBIT',
  isLeader: true,
  campusId: 'c',
  campusCode: 'ru',
  campusName: 'RU',
  currentPhase: 'R1_SUBMISSION',
  trackStatus: 'REGISTERED',
  directEntryReason: '',
  problemStatementId: null,
  apiCreditRef: '',
  demoSlotOrder: null,
  demoStartsAt: null,
  demoRoom: '',
  members: ['A', 'B', 'C'].map((x, i) => ({
    userId: x,
    fullName: x,
    isLeader: i === 0,
    checkedIn: false,
    isMe: i === 0,
  })),
  submissions: [],
};
function mount(
  changes: Partial<MyHackathon> = {},
  problemStatements: { id: string; title: string }[] = [],
) {
  history.replaceState(null, '', '/?edition=' + campaign);
  const db = { ...team, ...changes };
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => Response.json({ problemStatements })),
  );
  fetchMock.mockImplementation(async (path, opts) => {
    if (path.startsWith('/v1/me/')) return Response.json(db);
    if (path.endsWith('/rsvp')) db.trackStatus = 'R2_CONFIRMED';
    if (path.endsWith('/winner-logistics'))
      return Response.json({
        verificationStatus: 'PENDING',
        tekronPassStatus: 'PENDING',
        accommodationStatus: 'PENDING',
      });
    if (path.includes('/submissions/')) {
      if (opts?.method === 'PUT')
        db.submissions = [
          {
            ...JSON.parse(opts.body as string),
            round: path.endsWith('ROUND_2_FINAL') ? 'ROUND_2_FINAL' : 'ROUND_1_PPT',
            id: 'receipt-1',
            status: 'DRAFT',
            version: JSON.parse(opts.body as string).version + 1,
          },
        ];
      else db.submissions = [{ ...db.submissions[0], status: 'SUBMITTED', submittedAt: time(0) }];
    }
    return Response.json({ ok: true, version: db.submissions[0]?.version });
  });
  render(<Hub />);
  return db;
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  history.replaceState(null, '', '/');
});
it('follows the server time, including exact closing boundaries and an approved late override', () => {
  expect(journey(team, now).pitchOpen).toBe(true);
  expect(journey(team, Date.parse(time(2))).pitchOpen).toBe(false);
  const draft = { round: 'ROUND_1_PPT', status: 'DRAFT', lateAllowedUntil: time(3) } as Submission;
  expect(journey({ ...team, submissions: [draft] }, Date.parse(time(2))).pitchOpen).toBe(true);
  expect(journey({ ...team, currentPhase: 'R1_EVAL', submissions: [draft] }, now).pitchOpen).toBe(
    false,
  );
  expect(journey({ ...team, trackStatus: 'BYPASSED_DIRECT' }, now).tabs).not.toContain('pitch');
  expect(journey({ ...team, r1OpensAt: null }, now).pitchOpen).toBe(false);
});
it('requires a confirmed checked-in team before the effective upload cutoff', () => {
  const build = {
    ...team,
    currentPhase: 'HACKING',
    trackStatus: 'R2_CONFIRMED',
    phaseEndsAt: time(10),
  };
  expect(journey(build, Date.parse(time(9))).projectOpen).toBe(false);
  const checked = { ...build, members: team.members.map((m) => ({ ...m, checkedIn: m.isLeader })) };
  expect(journey(checked, Date.parse(time(9))).projectOpen).toBe(true);
  expect(journey(checked, Date.parse(time(10))).projectOpen).toBe(false);
  expect(
    journey({ ...checked, trackStatus: 'WAITLISTED' }, Date.parse(time(9))).tabs,
  ).not.toContain('project');
});
it('shows the join code during registration and no fabricated briefs', async () => {
  mount({ currentPhase: 'REGISTRATION', regClosesAt: time(1), r1OpensAt: time(2) });
  expect(await screen.findByText('ORBIT')).toBeTruthy();
  expect(screen.getByText('Delhi NCR / Team leader')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Problems' }));
  expect(await screen.findByText(/Official briefs will appear/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Review submission' })).toBeNull();
});
it('keeps local edits on refresh and across tabs, then saves, submits and displays the receipt', async () => {
  mount();
  const deck = await screen.findByLabelText(/Presentation link/);
  fireEvent.change(deck, { target: { value: 'https://example.org/pitch' } });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  fireEvent.click(screen.getByRole('button', { name: 'Team' }));
  fireEvent.click(screen.getByRole('button', { name: 'Pitch' }));
  expect((screen.getByLabelText(/Presentation link/) as HTMLInputElement).value).toBe(
    'https://example.org/pitch',
  );
  fireEvent.change(screen.getByLabelText(/What problem/), {
    target: { value: 'A scheduling problem' },
  });
  fireEvent.change(screen.getByLabelText(/How will your agent/), {
    target: { value: 'Look up slots' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Review submission' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm submission' }));
  await screen.findByText('Submission received.');
  expect(
    fetchMock.mock.calls
      .filter(([url]) => url.includes('/submissions/'))
      .map(([, init]) => init?.method),
  ).toEqual(['PUT', 'POST']);
  expect(
    fetchMock.mock.calls
      .filter(([url]) => url.includes('/submissions/'))
      .map(([, init]) => JSON.parse(init?.body as string).version),
  ).toEqual([0, 1]);
  expect(within(screen.getByRole('complementary')).getByText('receipt-1')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Save draft' })).toBeNull();
});
it('keeps members read-only', async () => {
  mount({ isLeader: false });
  await screen.findByText(/Only the team leader/);
  expect(screen.queryByRole('button', { name: 'Review submission' })).toBeNull();
});
it('opens RSVP for a shortlisted leader and updates after confirmation', async () => {
  mount({ currentPhase: 'SHORTLISTED', trackStatus: 'SHORTLISTED' });
  fireEvent.click(await screen.findByRole('button', { name: 'Confirm seat' }));
  await waitFor(() => expect(screen.getByText('Seat confirmed')).toBeTruthy());
  expect(screen.getByText('Results for ru-event')).toBeTruthy();
});
it('provides final upload and demo information to a checked-in finalist', async () => {
  mount({
    currentPhase: 'HACKING',
    serverTime: time(9),
    trackStatus: 'R2_CONFIRMED',
    demoRoom: 'Hall A',
    demoStartsAt: time(17),
    members: team.members.map((m) => ({ ...m, checkedIn: true })),
  });
  await screen.findByLabelText(/Repository link/);
  fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: 'Hack day' }));
  expect(screen.getByText(/Hall A/)).toBeTruthy();
  expect(screen.getByRole('button', { name: 'Request help' })).toBeTruthy();
});
it('ends the build and exposes winner verification only for winners', async () => {
  mount({ currentPhase: 'COMPLETED', trackStatus: 'WINNER', serverTime: time(20) });
  await screen.findByRole('button', { name: 'Save winner details' });
  expect(screen.queryByRole('button', { name: 'Review submission' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Request help' })).toBeNull();
});
it('keeps final submission open during a late extension even if phaseEndsAt is missing', async () => {
  mount({
    currentPhase: 'FINAL_SUBMISSION',
    serverTime: time(19),
    phaseEndsAt: null,
    hackathonEndsAt: time(18),
    trackStatus: 'R2_CHECKED_IN',
    members: team.members.map((m) => ({ ...m, checkedIn: true })),
    submissions: [
      {
        id: 'sub-r2',
        round: 'ROUND_2_FINAL',
        status: 'DRAFT',
        problemSummary: '',
        targetUsers: '',
        solutionSummary: '',
        agenticApproach: '',
        architectureNotes: '',
        techStack: [],
        impactFeasibility: '',
        assumptions: '',
        externalDeckUrl: '',
        repoUrl: 'https://github.com/example/agent',
        commitSha: '',
        demoUrl: '',
        videoUrl: '',
        finalDeckUrl: '',
        thirdPartyApisUsed: '',
        setupInstructions: '',
        lateAllowedUntil: time(20),
        version: 1,
        submittedAt: null,
      },
    ],
  });
  await screen.findByLabelText(/Repository link/);
  expect(screen.getByRole('button', { name: 'Review submission' })).toBeTruthy();
});

it('keeps drafting available when a published brief still needs to be selected', async () => {
  mount({}, [{ id: 'p', title: 'Access' }]);
  await screen.findByText(/Choose a brief in Problems/);
  expect((screen.getByRole('button', { name: 'Save draft' }) as HTMLButtonElement).disabled).toBe(
    false,
  );
  expect(
    (screen.getByRole('button', { name: 'Review submission' }) as HTMLButtonElement).disabled,
  ).toBe(true);
});
it('locks a submitted pitch choice but lets finalists choose a later published brief', () => {
  const finalist: MyHackathon = {
    ...team,
    currentPhase: 'HACKING',
    trackStatus: 'R2_CONFIRMED',
    submissions: [{ round: 'ROUND_1_PPT', status: 'SUBMITTED' } as Submission],
  };
  expect(journey({ ...finalist, problemStatementId: 'selected' }, Date.now()).canChoose).toBe(
    false,
  );
  expect(journey(finalist, Date.now()).canChoose).toBe(true);
});

it('keeps the final upload cap even with a longer campus day and timer', () => {
  const record = {
    ...team,
    currentPhase: 'HACKING',
    trackStatus: 'R2_CHECKED_IN',
    hackathonEndsAt: time(20),
    phaseEndsAt: time(18),
    members: team.members.map((m) => ({ ...m, checkedIn: true })),
  };
  expect(journey(record, Date.parse(time(16))).projectOpen).toBe(true);
  expect(journey(record, Date.parse(time(17))).projectOpen).toBe(false);
});
it('submits the exact saved version of an existing final project', async () => {
  mount({
    currentPhase: 'HACKING',
    serverTime: time(10),
    trackStatus: 'R2_CHECKED_IN',
    members: team.members.map((m) => ({ ...m, checkedIn: true })),
    submissions: [
      {
        round: 'ROUND_2_FINAL',
        status: 'DRAFT',
        version: 4,
        repoUrl: 'https://example.org/code',
      } as Submission,
    ],
  });
  fireEvent.click(await screen.findByRole('button', { name: 'Review submission' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm submission' }));
  await screen.findByText('Submission received.');
  expect(
    fetchMock.mock.calls
      .filter(([url]) => url.includes('/submissions/ROUND_2_FINAL'))
      .map(([, init]) => JSON.parse(init?.body as string).version),
  ).toEqual([4, 5]);
});
