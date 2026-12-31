export const campaign = 'nst-tekron-2027-agentic-ai';
export const campuses = [
  {
    key: 'ru',
    name: 'Delhi NCR',
    city: 'Rishihood',
    codes: ['ru', 'delhi', 'rishihood'],
  },
  {
    key: 'pune',
    name: 'Pune',
    city: 'ADYPU',
    codes: ['pune'],
  },
  {
    key: 'bangalore',
    name: 'Bangalore',
    city: 'Karnataka',
    codes: ['bangalore', 'bengaluru', 'blr'],
  },
  {
    key: 'hyderabad',
    name: 'Hyderabad',
    city: 'Telangana',
    codes: ['hyderabad', 'hyd'],
  },
];
// Old registration links and event bindings still use the original campus code.
export function campusLabel(name: string) {
  return /^ru(?: campus)?$/i.test(name.trim()) ? 'Delhi NCR' : name;
}

export type Campus = (typeof campuses)[number];
export type EventLink = {
  code: string;
  eventId: string;
  eventSlug: string;
  currentPhase: string;
  hackathonStartsAt?: string | null;
  hackathonEndsAt?: string | null;
  eventStartsAt?: string | null;
  eventEndsAt?: string | null;
};
export type Edition = {
  slug: string;
  status: string;
  regOpensAt: string | null;
  regClosesAt: string | null;
  r1OpensAt?: string | null;
  r1ClosesAt?: string | null;
  r1EvalOpensAt?: string | null;
  r1EvalClosesAt?: string | null;
  r2ConfirmBy?: string | null;
  logisticsCutoffAt?: string | null;
  festStartsAt?: string | null;
  festEndsAt?: string | null;
  problemCount?: number;
  campuses: EventLink[];
  rubrics?: {
    round: string;
    criteria: { label: string; weightPct: number }[];
  }[];
};
const day = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const stamp = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});
export function ist(value?: string | null, dateOnly = false) {
  const time = Date.parse(value ?? '');
  return Number.isFinite(time)
    ? dateOnly
      ? day.format(time)
      : stamp.format(time) + ' IST'
    : 'To be announced';
}
export function range(start?: string | null, end?: string | null, dateOnly = false) {
  const a = Date.parse(start ?? ''),
    b = Date.parse(end ?? '');
  if (!(a < b)) return 'To be announced';
  return dateOnly ? day.formatRange(a, b - 1) : stamp.formatRange(a, b) + ' IST';
}
export function registrationWindow(edition: Edition | null) {
  if (edition?.status !== 'ACTIVE' || edition.slug !== campaign) return null;
  const opens = Date.parse(edition.regOpensAt ?? ''),
    closes = Date.parse(edition.regClosesAt ?? '');
  return opens < closes ? { opens, closes } : null;
}
export function period(edition: Edition | null, now: number | null) {
  const dates = registrationWindow(edition);
  if (!dates || now === null) return 'pending';
  return now < dates.opens ? 'upcoming' : now < dates.closes ? 'open' : 'closed';
}
export function campusFor(edition: Edition | null, campus: Campus) {
  const matches = edition?.campuses.filter((c) => campus.codes.includes(c.code.toLowerCase()));
  return matches?.length === 1 ? matches[0] : undefined;
}
export function eventFor(edition: Edition | null, campus: Campus, now: number) {
  if (period(edition, now) !== 'open') return;
  const event = campusFor(edition, campus);
  if (
    event?.eventId &&
    event.eventSlug &&
    ['REGISTRATION', 'R1_SUBMISSION'].includes(event.currentPhase)
  )
    return event;
}
export function registrationCalendar(edition: Edition | null, now: number) {
  const window = registrationWindow(edition);
  if (!window || now >= window.closes) return;
  const utc = (ms: number) =>
    new Date(ms)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d+Z$/, 'Z');
  const rows = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NST//Tekron 3.0//EN',
    'BEGIN:VEVENT',
    'UID:register-agentic-ai-2027@events.nstsdc.org',
    'DTSTAMP:' + utc(now),
    'DTSTART:' + utc(window.opens),
    'DTEND:' + utc(window.closes),
    'TRANSP:TRANSPARENT',
    'SUMMARY:Register for the NST Tekron Agentic AI Hackathon',
    'URL:https://events.nstsdc.org/tekron/hackathon',
    'BEGIN:VALARM',
    'TRIGGER;RELATED=END:-PT12H',
    'ACTION:DISPLAY',
    'DESCRIPTION:Confirm your hackathon team before registration closes.',
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ];
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(rows.join('\r\n'));
}
