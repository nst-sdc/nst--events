export interface Submission {
  id: string;
  round: string;
  status: string;
  problemSummary: string;
  targetUsers: string;
  solutionSummary: string;
  agenticApproach: string;
  architectureNotes: string;
  techStack: string[];
  impactFeasibility: string;
  assumptions: string;
  externalDeckUrl: string;
  repoUrl: string;
  commitSha: string;
  demoUrl: string;
  videoUrl: string;
  finalDeckUrl: string;
  thirdPartyApisUsed: string;
  setupInstructions: string;
  lateAllowedUntil?: string | null;
  version: number;
  submittedAt: string | null;
}

export interface MyHackathon {
  editionId: string;
  editionName: string;
  teamMin: number;
  teamMax: number;
  regOpensAt: string | null;
  regClosesAt: string | null;
  r1OpensAt: string | null;
  r1EvalClosesAt: string | null;
  logisticsCutoffAt: string | null;
  hackathonStartsAt: string | null;
  hackathonEndsAt: string | null;
  eventStartsAt: string | null;
  eventEndsAt: string | null;
  eventSlug: string;
  psLocked: boolean;
  allowLateR1: boolean;
  shortlistAppealUntil: string | null;
  finalAppealUntil: string | null;
  r1ClosesAt: string | null;
  r2ConfirmBy: string | null;
  serverTime: string;
  hasTeam: boolean;
  teamId: string | null;
  teamName: string;
  joinCode: string;
  isLeader: boolean;
  campusId: string | null;
  campusCode: string;
  campusName: string;
  currentPhase: string;
  phaseEndsAt: string | null;
  trackStatus: string;
  directEntryReason: string;
  problemStatementId: string | null;
  apiCreditRef: string;
  demoSlotOrder: number | null;
  demoStartsAt: string | null;
  demoRoom: string;
  members: Array<{
    userId: string;
    fullName: string;
    isLeader: boolean;
    checkedIn: boolean;
    isMe: boolean;
  }>;
  submissions: Submission[];
}

export interface ProblemStatement {
  id: string;
  code: string;
  domain: string;
  title: string;
  description: string;
  expectedCapabilities?: string[];
  apiGuidelines?: string;
  demoTest: string;
}

export const stages = ['Registration', 'Pitch', 'Review', 'RSVP', 'Hack day', 'Demos', 'Results'];
const phases: Record<string, number> = {
  REGISTRATION: 0,
  R1_SUBMISSION: 1,
  R1_EVAL: 2,
  SHORTLISTED: 3,
  CHECKIN: 4,
  OPENING: 4,
  PS_BRIEFING: 4,
  HACKING: 4,
  FINAL_SUBMISSION: 4,
  DEMOS: 5,
  JUDGING: 5,
  COMPLETED: 6,
};
export type Tab = 'team' | 'problems' | 'pitch' | 'live' | 'project' | 'results' | 'winner';
export const labels: Record<Tab, string> = {
  team: 'Team',
  problems: 'Problems',
  pitch: 'Pitch',
  live: 'Hack day',
  project: 'Final project',
  results: 'Results',
  winner: 'Winner details',
};
export const at = (date?: string | null) => Date.parse(date ?? '');
export const readable = (text: string) =>
  text
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, (x) => x.toUpperCase())
    .replace(/^R([12]) /, 'Round $1 · ');
export function journey(d: MyHackathon, now: number) {
  const phase = d.currentPhase,
    status = d.trackStatus;
  const pitch = d.submissions.find((x) => x.round === 'ROUND_1_PPT');
  const project = d.submissions.find((x) => x.round === 'ROUND_2_FINAL');
  const early = ['REGISTRATION', 'R1_SUBMISSION'].includes(phase);
  const building = ['HACKING', 'FINAL_SUBMISSION'].includes(phase);
  const finalist = ['R2_CONFIRMED', 'R2_CHECKED_IN', 'FINAL_SUBMITTED', 'WINNER'].includes(status);
  const checked = d.members.some((m) => m.checkedIn);
  const complete = d.members.length >= d.teamMin && d.members.length <= d.teamMax;
  const registration = early && now >= at(d.regOpensAt) && now < at(d.regClosesAt);
  const pitchEnd =
    at(pitch?.lateAllowedUntil) > at(d.r1ClosesAt) ? pitch!.lateAllowedUntil : d.r1ClosesAt;
  // A briefing timer is not the upload deadline. Older editions may have a longer campus day.
  const deadlines = [at(d.hackathonEndsAt), at(d.hackathonStartsAt) + 510 * 60_000];
  if (building) deadlines.push(at(d.phaseEndsAt));
  const cutoff = Math.min(...deadlines.filter(Number.isFinite));
  const extension = at(project?.lateAllowedUntil);
  const projectEnd =
    Number.isFinite(extension) && extension > cutoff
      ? project?.lateAllowedUntil
      : Number.isFinite(cutoff)
        ? new Date(cutoff).toISOString()
        : null;
  const pitchOpen =
    early &&
    ['FORMING', 'REGISTERED'].includes(status) &&
    now >= at(d.r1OpensAt) &&
    !!d.r1ClosesAt &&
    (now < at(pitchEnd) || d.allowLateR1) &&
    (!pitch || pitch.status === 'DRAFT');
  const projectOpen =
    building &&
    checked &&
    ['R2_CONFIRMED', 'R2_CHECKED_IN'].includes(status) &&
    now >= at(d.hackathonStartsAt) &&
    now < at(projectEnd) &&
    (!project || project.status === 'DRAFT');
  const invited = ['SHORTLISTED', 'BYPASSED_DIRECT', 'R2_CONFIRMED', 'R2_DECLINED'].includes(
    status,
  );
  const rsvp = phase === 'SHORTLISTED' && invited && now < at(d.r2ConfirmBy);
  const winner = status === 'WINNER';
  const stage =
    winner || d.finalAppealUntil
      ? 6
      : early && (pitchOpen || !!pitch?.submittedAt)
        ? 1
        : (phases[phase] ?? 0);
  const tabs: Tab[] = ['team', 'problems'];
  if (pitch || (early && status !== 'BYPASSED_DIRECT')) tabs.push('pitch');
  if (finalist) tabs.push('live');
  if (project || (finalist && stage >= 4)) tabs.push('project');
  if (stage >= 2 || d.shortlistAppealUntil) tabs.push('results');
  if (winner) tabs.push('winner');
  const canChoose =
    d.isLeader &&
    !d.psLocked &&
    ((early && ['FORMING', 'REGISTERED'].includes(status)) ||
      (['R2_CONFIRMED', 'R2_CHECKED_IN'].includes(status) &&
        ['CHECKIN', 'OPENING', 'PS_BRIEFING', 'HACKING', 'FINAL_SUBMISSION'].includes(phase))) &&
    (!pitch || pitch.status === 'DRAFT' || !d.problemStatementId) &&
    (!project || project.status === 'DRAFT');
  function step(
    title: string,
    detail: string,
    tab: Tab,
    deadline?: string | null,
    caption?: string,
  ) {
    return { title, detail, tab, deadline, caption };
  }
  function next() {
    if (winner)
      return step(
        'Campus winner',
        'Review your passes, documents and showcase arrangements.',
        'winner',
        d.logisticsCutoffAt,
        'Documents due',
      );
    if (status === 'DISQUALIFIED')
      return step('Team disqualified', 'Contact the organisers if you need a review.', 'team');
    if (phase === 'COMPLETED' || d.finalAppealUntil)
      return step(
        'Hackathon complete',
        'See the published results and your submission receipts.',
        'results',
      );
    if (early) {
      if (status === 'BYPASSED_DIRECT')
        return step(
          'Direct entry approved',
          'You can skip the pitch. Confirm your seat when campus RSVP opens.',
          'team',
        );
      if (!complete && registration)
        return step(
          'Complete your team',
          `Register ${d.teamMin}–${d.teamMax} members from your campus. Share your join code below.`,
          'team',
          d.regClosesAt,
          'Registration closes',
        );
      if (pitch?.submittedAt || status === 'R1_SUBMITTED')
        return step(
          'Pitch submitted',
          'Keep your receipt. The shortlist will appear here after review.',
          'pitch',
          d.r1EvalClosesAt,
          'Review ends',
        );
      if (pitchOpen)
        return step(
          pitch ? 'Finish your pitch' : 'Prepare your pitch',
          d.isLeader
            ? 'Share a presentation link and explain how your agent works.'
            : 'Your leader submits the presentation. Check the draft together.',
          'pitch',
          pitchEnd,
          'Pitch deadline',
        );
      if (now >= at(d.r1ClosesAt))
        return step(
          'Pitch window closed',
          'Check your submission record and watch for the shortlist.',
          'pitch',
        );
      return step(
        'Your team is registered',
        'Review the problem statements and plan your pitch.',
        'team',
        d.r1OpensAt,
        'Pitch opens',
      );
    }
    if (phase === 'R1_EVAL')
      return step(
        'Proposal review',
        pitch?.submittedAt
          ? 'Your pitch is with the judges. Check back for the shortlist.'
          : 'The campus shortlist will appear here after review.',
        'results',
        d.r1EvalClosesAt,
        'Review ends',
      );
    if (rsvp)
      return step(
        status === 'R2_CONFIRMED'
          ? 'Seat confirmed'
          : status === 'R2_DECLINED'
            ? 'Seat declined'
            : 'You made the shortlist',
        d.isLeader
          ? 'You can change your response until the deadline.'
          : 'Your team leader manages attendance.',
        'results',
        d.r2ConfirmBy,
        'RSVP closes',
      );
    if (!finalist)
      return step(
        status === 'WAITLISTED' ? 'On the waitlist' : invited ? 'RSVP closed' : 'Campus shortlist',
        'Check the official list and any available review window.',
        'results',
      );
    if (phase === 'JUDGING')
      return step(
        'Final judging',
        'The judges are reviewing the demos. Results will appear here.',
        'results',
      );
    if (phase === 'DEMOS' || project?.submittedAt)
      return step(
        project?.submittedAt ? 'Project submitted' : 'Live demos',
        d.demoRoom
          ? 'Meet the judges in ' + d.demoRoom + '.'
          : 'Check your demo assignment and have your project ready.',
        'live',
        d.demoStartsAt,
        'Demo starts',
      );
    if (building && checked)
      return projectOpen
        ? step(
            'Build and submit',
            'Save your project link, test access and submit before the cutoff.',
            'project',
            projectEnd,
            'Upload closes',
          )
        : step('Project window closed', 'Check the hack day panel for demo details.', 'live');
    if (phase === 'SHORTLISTED')
      return step(
        'Seat confirmed',
        'Bring your student ID, laptop and charger.',
        'live',
        d.eventStartsAt,
        'Campus event',
      );
    return step(
      checked ? 'Campus briefing' : 'Check in on campus',
      checked
        ? 'Review the brief and your team’s check-in status.'
        : 'Show your QR pass to the gate team.',
      'live',
      d.hackathonStartsAt,
      'Build starts',
    );
  }
  return {
    stage,
    tabs,
    focus: next(),
    pitch,
    project,
    early,
    building,
    finalist,
    checked,
    complete,
    registration,
    pitchEnd,
    projectEnd,
    pitchOpen,
    projectOpen,
    rsvp,
    canChoose,
  };
}
