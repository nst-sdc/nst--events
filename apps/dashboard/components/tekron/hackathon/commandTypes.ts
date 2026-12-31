export type HackathonRound = 'ROUND_1_PPT' | 'ROUND_2_FINAL';
export type HackathonTab =
  'overview' | 'teams' | 'submissions' | 'judging' | 'hackday' | 'logistics' | 'comms';

export const deadlines = {
  regOpensAt: 'Registration opens',
  regClosesAt: 'Registration closes',
  r1OpensAt: 'PPT opens',
  r1ClosesAt: 'PPT deadline',
  r1EvalOpensAt: 'Judging begins',
  r1EvalClosesAt: 'Judging ends',
  r2ConfirmBy: 'RSVP deadline',
  logisticsCutoffAt: 'Winner documents due',
} as const;
export interface ReviewCoverage {
  teamId: string;
  teamName: string;
  judge: string;
  status: string;
  evaluationId: string | null;
}
export interface HackathonEdition extends Partial<Record<keyof typeof deadlines, string | null>> {
  id: string;
  festId: string;
  slug: string;
  name: string;
  status: string;
}

export interface CampusOverview {
  id: string;
  eventId: string;
  code: string;
  displayName: string;
  currentPhase: string;
  phaseEndsAt: string | null;
  isOutstation?: boolean;
  hackathonStartsAt?: string | null;
  hackathonEndsAt?: string | null;
  shortlistTargetMax?: number;
  totalTeams: number;
  r1Submitted: number;
  directEntryCount: number;
  shortlistedCount: number;
  r2ConfirmedCount: number;
  checkedInCount: number;
  attendees?: number;
  finalSubmitted: number;
  openEscalations: number;
  openMentorRequests: number;
}

export interface TeamRow {
  teamId: string;
  teamName: string;
  joinCode: string;
  memberCount: number;
  trackStatus: string;
  directEntryReason: string;
  demoSlotOrder: number | null;
  demoRoom: string;
  demoStartsAt?: string | null;
  confirmBy?: string | null;
  released?: boolean;
}

export interface SubRow {
  id: string;
  teamId: string;
  teamName: string;
  round: string;
  status: string;
  externalDeckUrl: string;
  repoUrl: string;
  demoUrl: string;
  problemSummary: string;
  isLate: boolean;
  canExtend?: boolean;
  lateAllowedUntil?: string | null;
  submittedAt: string | null;
}

export interface RankedRow {
  teamId: string;
  teamName: string;
  judgeCount: number;
  scoreSpread: number;
  needsThirdJudge: boolean;
  finalScore: number;
  usedMedian: boolean;
  rank: number;
  tiedWith: number;
}

export interface JudgeStat {
  judgeUserId: string;
  judgeName: string;
  submitted: number;
  meanScore: number;
  stdDev: number;
}

export interface MealSlot {
  id: string;
  code: string;
  label: string;
  claimed: number;
}

export interface RepReport {
  id: string;
  reportType: string;
  severity: string;
  summary: string;
  status: string;
  resolution: string;
  authorName: string;
  createdAt: string;
}

export interface WinnerRow {
  teamId: string;
  teamName: string;
  campusName: string;
  verificationStatus: string;
  tekronPassStatus: string;
  accommodationRequired: boolean;
  accommodationStatus: string;
  travelStatus: string;
  showcaseOptIn: boolean;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  arrivalMode?: string;
  arrivalAt?: string | null;
  departureAt?: string | null;
  documents?: Array<{ name: string; url: string }>;
}

export interface AppealRow {
  id: string;
  teamName: string;
  campusName: string;
  round: string;
  reason: string;
  status: string;
  resolution: string;
  createdAt: string;
}

export interface BroadcastRow {
  id: string;
  audience: string;
  subject: string;
  body: string;
  recipientCount: number;
  sentAt: string;
}

export interface ProblemStatement {
  id: string;
  code: string;
  domain: string;
  title: string;
  description: string;
}

export const PHASES = [
  'REGISTRATION',
  'R1_SUBMISSION',
  'R1_EVAL',
  'SHORTLISTED',
  'CHECKIN',
  'OPENING',
  'PS_BRIEFING',
  'HACKING',
  'FINAL_SUBMISSION',
  'DEMOS',
  'JUDGING',
  'COMPLETED',
] as const;

export const STATUS_BADGE: Record<string, string> = {
  REGISTERED: 'bg-zinc-800 text-zinc-200 border-zinc-700',
  FORMING: 'bg-zinc-800/70 text-zinc-400 border-zinc-700',
  R1_SUBMITTED: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  SUBMITTED: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  LOCKED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  LATE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  BYPASSED_DIRECT: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  SHORTLISTED: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  R2_CONFIRMED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  R2_CHECKED_IN: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  FINAL_SUBMITTED: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  WINNER: 'bg-amber-500/20 text-amber-200 border-amber-400/40',
  DISQUALIFIED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  OPEN: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  RESOLVED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

export function badgeClass(status: string): string {
  return STATUS_BADGE[status] ?? 'bg-zinc-800 text-zinc-300 border-zinc-700';
}

export function pct(num: number, den: number): number {
  if (!den || den <= 0) return 0;
  return Math.min(100, Math.round((num / den) * 100));
}

export const buildMinutes = 510;
export function nextCampusPhase(current: string) {
  const i = PHASES.findIndex((phase) => phase === current);
  return i < 0 ? undefined : PHASES[i + 1];
}
