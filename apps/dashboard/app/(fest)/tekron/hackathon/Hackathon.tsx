'use client';

import Image from 'next/image';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarPlus,
  Check,
  ChevronDown,
  Copy,
  Plus,
  RotateCw,
  Users,
  Clock3,
  MapPin,
} from 'lucide-react';
import { publicRead, watchSchedule } from './refresh';
import type { TekronEventSummary } from '@/components/tekron/RegisterPanel';
import {
  registrationWindow,
  registrationCalendar,
  campusFor,
  campusLabel,
  range,
  ist,
  campaign,
  campuses,
  eventFor,
  period,
  type Edition,
  type Campus,
  type EventLink,
} from './campaign';
import s from './hackathon.module.css';

const RegisterPanel = dynamic(
  () => import('@/components/tekron/RegisterPanel').then((m) => m.RegisterPanel),
  { loading: () => <p role="status">Opening team registration…</p> },
);
const milestones = [
  [
    'Team registration',
    'Create or join a team of 3–4 from one NST campus. Every member must register individually.',
  ],
  [
    'Round 01 · The pitch',
    'Submit a link to your slide deck in the team hub. Describe the user, problem, agent workflow, tools, assumptions and impact. No prototype required.',
  ],
  [
    'Proposal review',
    'Judges review your pitch for originality, technical understanding, feasibility and impact. Around 10–15 teams per campus advance. Leaders confirm their seats in the hub.',
  ],
  [
    'Round 02 · Hack day',
    'A 12-hour event on your campus, with eight hours for development, followed by testing, submission and live demos. Bring a laptop, charger and student ID.',
  ],
  [
    'Campus winners',
    'One team takes first place at each campus. Winners from all four campuses complete verification for the Tekron showcase in Pune.',
  ],
  [
    'Tekron 3.0 · Pune',
    'Meet the other campus winners at the festival. The organisers will confirm showcase slots separately.',
  ],
];
const criteria = [
  { label: 'Agentic AI integration', weightPct: 25 },
  { label: 'Technical implementation', weightPct: 25 },
  { label: 'Innovation and originality', weightPct: 20 },
  { label: 'Impact and feasibility', weightPct: 20 },
  { label: 'Presentation and demo', weightPct: 10 },
];
const questions = [
  [
    'Who can compete?',
    'NST students in Delhi NCR, Pune, Bangalore and Hyderabad can compete. Form a team of 3–4 students from the same campus. Pune also hosts the Tekron 3.0 showcase.',
  ],
  [
    'How does my team register?',
    'Choose your campus. One person creates the team, then shares the join code. Each teammate signs in with their own account and joins with that code. Check the team hub to confirm every member is registered.',
  ],
  [
    'What should we submit?',
    'For Round 1, share a presentation link that judges can open. For the final, submit your repository and setup instructions through the hub, along with the demo links requested in your brief. Check for a submission receipt each time.',
  ],
  [
    'Can we build with any model?',
    'Follow the tool and API rules in the released problem brief. Be ready to explain how your agent chooses actions, handles errors and knows when to ask for help.',
  ],
  [
    'What do campus winners receive?',
    'Each campus winner is eligible for the proposed Tekron passes. The proposed three days of accommodation in Pune are for visiting teams. Organisers will confirm arrangements after verification. Travel funding is not confirmed.',
  ],
  [
    'What is the Hackbriven connection?',
    'The proposal includes direct entry to Hackbriven / Hack the Deccan for the first-place team from each competing campus, with a waiver of its presentation screening. Final eligibility is subject to organiser confirmation.',
  ],
];
type Winner = { teamId: string; campusName: string; teamName: string };
function publicData(
  path: string,
  signal: AbortSignal,
): Promise<{ event?: TekronEventSummary; edition?: Edition; winners?: Winner[] }> {
  return publicRead(path, signal).then((res) => {
    if (res.status === 404) return {};
    if (!res.ok) throw Error('Unavailable');
    return res.json();
  });
}
function Registration({ link, hub }: { link: EventLink; hub: string }) {
  const [event, setEvent] = useState<TekronEventSummary | null>(null);
  const [failed, fail] = useState(false);
  const [retry, again] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    publicData('/v1/fests/tekron/events/' + encodeURIComponent(link.eventSlug), controller.signal)
      .then(({ event }) => {
        if (controller.signal.aborted) return;
        if (event?.id !== link.eventId || event.registration_type !== 'TEAM')
          throw Error('Campus mismatch');
        setEvent(event);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [link.eventId, link.eventSlug, retry]);
  if (failed)
    return (
      <p role="alert">
        We couldn’t verify this campus event.{' '}
        <button
          onClick={() => {
            fail(false);
            again((v) => v + 1);
          }}
        >
          Try again
        </button>
      </p>
    );
  if (!event) return <p role="status">Checking the campus event…</p>;
  return <RegisterPanel key={event.id} event={event} teamHub={hub} />;
}
function Countdown({ time, target, isOpen }: { time: number; target: number; isOpen: boolean }) {
  const diff = Math.max(0, Math.ceil((target - time) / 1000));
  return (
    <div
      className={s.clock}
      role="timer"
      aria-label={isOpen ? 'Time left to register' : 'Time until registration opens'}
    >
      {[
        Math.floor(diff / 86400),
        Math.floor(diff / 3600) % 24,
        Math.floor(diff / 60) % 60,
        diff % 60,
      ].map((value, i) => (
        <span key={i}>
          {String(value).padStart(2, '0')}
          <small>{['Days', 'Hrs', 'Min', 'Sec'][i]}</small>
        </span>
      ))}
    </div>
  );
}
export default function Hackathon() {
  const [time, tick] = useState<number | null>(null);
  const [published, setEdition] = useState<Edition | null>(null);
  const [selected, select] = useState<Campus | null>(null);
  const [status, setStatus] = useState<'checking' | 'ready' | 'offline'>('checking');
  const [attempt, retry] = useState(0);
  const [winners, setWinners] = useState<Winner[]>([]);
  const [copied, copy] = useState(false);

  const [slug, setSlug] = useState(campaign);
  const edition = published?.slug === slug ? published : null;
  const state = period(edition, time);
  const dates = registrationWindow(edition);
  useEffect(() => {
    const initial = window.setTimeout(() => {
      const params = new URLSearchParams(location.search);
      const requested = params.get('edition');
      if (requested && /^[a-z0-9-]+$/.test(requested) && requested !== 'current')
        setSlug(requested);
      const chosen = campuses.find((c) => c.key === params.get('campus'));
      if (chosen) select(chosen);
      update();
    }, 0);
    const update = () => tick(Date.now());
    const timer = setInterval(update, 1000);
    return () => {
      clearTimeout(initial);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    const url = '/v1/hackathons/' + encodeURIComponent(slug);
    const timeout = setTimeout(() => ctrl.abort('timeout'), 10000);
    publicData(url, ctrl.signal)
      .then(({ edition }) => {
        if (edition && (!Array.isArray(edition.campuses) || edition.slug !== slug))
          throw Error('Invalid edition');
        if (!ctrl.signal.aborted) {
          setEdition(edition?.status === 'ACTIVE' ? edition : null);
          setStatus('ready');
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted || ctrl.signal.reason === 'timeout') {
          setEdition(null);
          setStatus('offline');
        }
      });
    publicData(url + '/winners', ctrl.signal)
      .then((result) => {
        if (!ctrl.signal.aborted) setWinners(Array.isArray(result.winners) ? result.winners : []);
      })
      .catch(() => {});
    return () => {
      clearTimeout(timeout);
      ctrl.abort();
    };
  }, [attempt, slug]);
  useEffect(() => watchSchedule(() => retry((v) => v + 1)), []);
  const hub = '/tekron/hackathon/me?edition=' + encodeURIComponent(slug);
  const link = selected && time ? eventFor(edition, selected, time) : undefined;
  const archived = status === 'ready' && !edition && winners.length > 0;
  const closed = archived || state === 'closed' || slug !== campaign;
  const finished =
    archived ||
    (!!edition?.campuses.length && edition.campuses.every((c) => c.currentPhase === 'COMPLETED'));
  const acceptingPitches =
    !!edition &&
    time !== null &&
    Date.parse(edition.r1OpensAt ?? '') <= time &&
    time < Date.parse(edition.r1ClosesAt ?? '') &&
    edition.campuses.some((c) => ['REGISTRATION', 'R1_SUBMISSION'].includes(c.currentPhase));
  const activity = finished
    ? 'Hackathon complete'
    : acceptingPitches
      ? 'Pitch submissions open'
      : 'Registration closed';
  const destination = archived ? '#winners' : closed ? hub : '#register';
  const action = archived
    ? 'View results'
    : closed
      ? acceptingPitches
        ? 'Submit your pitch'
        : 'Open team hub'
      : state === 'open'
        ? 'Register your team'
        : 'Choose your campus';
  const rubric = edition?.rubrics?.find((r) => r.round === 'ROUND_2_FINAL')?.criteria;
  const calendar = time === null ? undefined : registrationCalendar(edition, time);
  const campusDates = campuses.map((c) => {
    const event = campusFor(edition, c);
    return {
      name: c.name,
      day: ist(event?.eventStartsAt ?? event?.hackathonStartsAt, true),
      times: range(
        event?.eventStartsAt ?? event?.hackathonStartsAt,
        event?.eventEndsAt ?? event?.hackathonEndsAt,
      ),
    };
  });
  const windows = [
    range(edition?.regOpensAt, edition?.regClosesAt),
    range(edition?.r1OpensAt, edition?.r1ClosesAt),
    range(edition?.r1EvalOpensAt, edition?.r1EvalClosesAt),
    null,
    edition?.logisticsCutoffAt ? 'Winner documents due ' + ist(edition.logisticsCutoffAt) : null,
    range(edition?.festStartsAt, edition?.festEndsAt),
  ];
  async function share() {
    try {
      await navigator.clipboard.writeText(
        location.origin +
          location.pathname +
          (selected ? '?campus=' + selected.key + '#register' : ''),
      );
      copy(true);
      setTimeout(() => copy(false), 2500);
    } catch {
      window.prompt('Copy the registration page link', location.href);
    }
  }
  return (
    <div className={s.root} id="top">
      <a className={s.skip} href="#register">
        Skip to registration
      </a>
      <header className={s.header}>
        <div className={s.inner}>
          <Link href="/tekron" aria-label="Tekron home" className={s.brand}>
            <svg viewBox="0 0 42 36" width="35" aria-hidden="true">
              <path
                fill="currentColor"
                d="M7 1h35l-5 8H2zm-5 12h18L7 35H0l9-15H0zm22 0h11l-4 7h-4l-9 15h-8z"
              />
            </svg>
            TEKRON <small>3.0</small>
          </Link>
          <nav aria-label="Hackathon">
            <a href="#register">Registration</a>
            {!archived && <a href="#brief">Challenge</a>}
            {!archived && <a href="#timeline">Timeline</a>}
            <a href="#judging">Judging</a>
            <a href="#faq">FAQ</a>
          </nav>
          <Link href={archived ? '#winners' : hub} className={s.hub}>
            {archived ? 'Results' : 'Team hub'} <ArrowUpRight size={16} />
          </Link>
        </div>
      </header>
      <main>
        <section className={s.hero}>
          <div className={s.inner}>
            <div className={s.intro}>
              <p className={s.kicker}>
                <i /> NST × Tekron 3.0 <span>/</span> 12-hour hackathon
              </p>
              <h1>
                Agentic AI
                <br />
                Hackathon<span>.</span>
              </h1>
              <p className={s.lead}>
                Build an AI agent that can plan, use tools and act. Take it from a pitch to a
                working demo in a 12-hour campus hackathon.
              </p>
              <div className={s.actions}>
                <a className={s.cta} href={destination}>
                  {action} <ArrowDownRight size={21} />
                </a>
                <a
                  className={s.secondary}
                  href={archived ? '#judging' : (calendar ?? '#timeline')}
                  download={calendar ? 'registration.ics' : undefined}
                >
                  {!calendar ? <Clock3 size={17} /> : <CalendarPlus size={17} />}
                  {archived ? 'See judging' : !calendar ? 'See timeline' : 'Add to calendar'}
                </a>
              </div>
            </div>
            <div className={s.art} aria-hidden="true">
              <div className={s.grid} />
              <Image
                src="/tekron/agent-loop.webp"
                unoptimized
                priority
                alt=""
                width={1440}
                height={1440}
              />
              <span className={s.axis}>+</span>
              <span className={s.axis}>+</span>
              <span className={s.axis}>+</span>
              <span className={s.axis}>+</span>
            </div>
          </div>
        </section>
        <div className={s.strip}>
          <div className={s.inner}>
            <div>
              <CalendarPlus />
              <span>
                Registration
                <strong>
                  {archived
                    ? 'Closed'
                    : dates
                      ? range(edition?.regOpensAt, edition?.regClosesAt, true)
                      : 'To be announced'}
                </strong>
              </span>
            </div>
            <div>
              <Users />
              <span>
                Team size<strong>3–4 students</strong>
              </span>
            </div>
            <div>
              <MapPin />
              <span>
                Campuses<strong>{campuses.map((c) => c.name).join(' · ')}</strong>
              </span>
            </div>
            <div>
              <Clock3 />
              <span>
                Format<strong>Online pitch + on campus</strong>
              </span>
            </div>
          </div>
        </div>
        {winners.length > 0 && (
          <section className={s.block} id="winners">
            <p className={s.kicker}>Results</p>
            <h2>Campus winners</h2>
            {winners.map((w) => (
              <h3 key={w.teamId}>
                {campusLabel(w.campusName)} · {w.teamName}
              </h3>
            ))}
          </section>
        )}
        <section className={s.block} id="register">
          <div className={s.row}>
            <div>
              <p className={s.kicker}>
                <i />
                {closed
                  ? activity
                  : state === 'open'
                    ? 'Registration closes in'
                    : state === 'upcoming'
                      ? 'Registration opens in'
                      : 'Registration'}
              </p>
              <h2>
                {finished ? 'Campus results' : closed ? 'Your next step' : 'Choose your campus'}
              </h2>
            </div>
            {!closed && dates && time !== null && (
              <Countdown
                time={time}
                target={state === 'open' ? dates.closes : dates.opens}
                isOpen={state === 'open'}
              />
            )}
          </div>
          {closed ? (
            <>
              {archived ? (
                <p>
                  <a href="#winners">See the published campus winners ↑</a>
                </p>
              ) : (
                <>
                  <p>
                    {acceptingPitches && (
                      <>Submit your presentation by {ist(edition?.r1ClosesAt)}. </>
                    )}
                    Open the <Link href={hub}>team hub</Link> for your submissions, attendance, demo
                    times and results.
                  </p>
                  <div className={s.campuses}>
                    {campuses.map((c) => {
                      const event = campusFor(edition, c);
                      if (!event) return null;
                      const phases: Record<string, string> = {
                        REGISTRATION: 'Team hub',
                        R1_SUBMISSION: 'Pitch submission',
                        R1_EVAL: 'Review',
                        SHORTLISTED: 'Shortlist and RSVP',
                        CHECKIN: 'Check-in',
                        OPENING: 'Opening',
                        PS_BRIEFING: 'Briefing',
                        HACKING: 'Build in progress',
                        FINAL_SUBMISSION: 'Final submissions',
                        DEMOS: 'Live demos',
                        JUDGING: 'Judging',
                        COMPLETED: 'Results',
                      };
                      return (
                        <Link key={c.key} className={s.campusLink} href={hub}>
                          <span className={s.code}>
                            {phases[event.currentPhase] ?? 'Team hub'} <ArrowUpRight />
                          </span>
                          <strong>{c.name}</strong>
                          <span>{ist(event.eventStartsAt ?? event.hackathonStartsAt, true)}</span>
                        </Link>
                      );
                    })}
                  </div>
                </>
              )}
            </>
          ) : (
            <>
              <p>
                {status === 'offline'
                  ? 'Schedule unavailable. Please try again.'
                  : dates
                    ? range(edition?.regOpensAt, edition?.regClosesAt)
                    : 'Registration dates will be announced here.'}{' '}
                Choose the campus where you study.
              </p>
              <div className={s.campuses}>
                {campuses.map((c, i) => (
                  <button
                    type="button"
                    key={c.key}
                    aria-label={c.name + ' campus · ' + c.city + ' · ' + campusDates[i].day}
                    aria-pressed={selected === c}
                    onClick={() => {
                      select(c);
                      const url = new URL(location.href);
                      url.searchParams.set('campus', c.key);
                      history.replaceState(null, '', url);
                    }}
                  >
                    <span className={s.code}>
                      0{i + 1} / NST {selected === c ? <Check /> : <ArrowUpRight />}
                    </span>
                    <strong>{c.name}</strong>
                    <span>
                      {c.city} · {campusDates[i].day}
                    </span>
                  </button>
                ))}
              </div>
              {selected && (
                <div className={s.enroll}>
                  <div>
                    <h3>{selected.name} registration</h3>
                    <ol>
                      <li>Sign in with your student account.</li>
                      <li>One leader creates the team and shares the code.</li>
                      <li>
                        Everyone else joins with the code. Check your{' '}
                        <Link href={hub}>team hub</Link> for the complete roster.
                      </li>
                    </ol>
                    <button onClick={share} className={s.copy}>
                      {copied ? <Check size={16} /> : <Copy size={16} />}
                      {copied ? 'Link copied' : 'Copy campus link'}
                    </button>
                  </div>
                  <div className={s.form} aria-live="polite">
                    {state === 'upcoming' ? (
                      <>
                        <strong>Registration opens {ist(edition?.regOpensAt)}</strong>
                        <p>
                          Get your team together now. Come back here to create or join a team once
                          registration opens.
                        </p>
                        <a href={calendar} download="registration.ics">
                          Save a reminder ↗
                        </a>
                      </>
                    ) : state === 'pending' && status === 'ready' ? (
                      <p>
                        Registration dates are yet to be announced. You can share the campus link
                        with teammates now.
                      </p>
                    ) : link ? (
                      <Registration link={link} hub={hub} key={link.eventId} />
                    ) : status === 'checking' ? (
                      <p>Checking registration…</p>
                    ) : (
                      <>
                        <p>
                          {status === 'offline'
                            ? 'Unable to reach registration.'
                            : 'This campus is not accepting registrations yet.'}{' '}
                          Your place hasn’t been booked.
                        </p>
                        <button
                          onClick={() => {
                            setStatus('checking');
                            retry((v) => v + 1);
                          }}
                        >
                          <RotateCw size={14} /> Try again
                        </button>{' '}
                        · <Link href="/tekron/support">Get help</Link>
                      </>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
        <section className={s.split} id="brief" hidden={archived}>
          <div>
            <p className={s.kicker}>The challenge</p>
            <h2>Problem statements</h2>
            <p>
              {edition?.problemCount
                ? 'Review the official briefs and select a problem in your team hub.'
                : 'The organisers will share the official briefs in the team hub once they’re ready.'}
            </p>
          </div>
          <div className={s.demo}>
            {edition?.problemCount ? (
              <>
                <h3>
                  {edition.problemCount} {edition.problemCount === 1 ? 'problem' : 'problems'}{' '}
                  available
                </h3>
                <Link href={hub}>View problem statements ↗</Link>
              </>
            ) : (
              <>
                <h3>To be announced</h3>
                <p>For now, find teammates on your campus and decide who will lead your team.</p>
              </>
            )}
          </div>
        </section>
        <section className={s.split} id="timeline" hidden={archived}>
          <div>
            <p className={s.kicker}>Event stages</p>
            <h2>
              From pitch
              <br />
              to showcase.
            </h2>
            <p>Dates appear here when the organisers publish them. All times are in IST.</p>
          </div>
          <div>
            {milestones.map(([title, detail], i) => (
              <details className={s.detail} key={title} open={i === 0}>
                <summary>
                  <span className={s.stage}>0{i + 1}</span>
                  {title}
                  <ChevronDown size={18} />
                </summary>
                <p>
                  {i === 3
                    ? campusDates.map((c) => (
                        <strong className={s.when} key={c.name}>
                          {c.name} · {c.times}
                        </strong>
                      ))
                    : windows[i] && <strong className={s.when}>{windows[i]}</strong>}
                  {i === 2 && edition?.r2ConfirmBy && (
                    <strong className={s.when}>RSVP by {ist(edition.r2ConfirmBy)}</strong>
                  )}
                  {detail}
                </p>
              </details>
            ))}
          </div>
        </section>
        <section className={s.split} id="judging">
          <div>
            <p className={s.kicker}>Round 02 · 100 points</p>
            <h2>How judging works</h2>
            <p>
              Bring a live demo. Show which tools your agent calls, where humans stay in control and
              what happens when a step fails.
            </p>
          </div>
          <div>
            {(rubric?.length ? rubric : criteria).map((c) => (
              <div className={s.score} key={c.label}>
                <span>{c.label}</span>
                <b>{c.weightPct}%</b>
                <div>
                  <i style={{ width: c.weightPct + '%' }} />
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className={s.split} id="faq">
          <div>
            <p className={s.kicker}>Before you enter</p>
            <h2>Questions?</h2>
            <Link href="/tekron/support">Contact the crew ↗</Link>
          </div>
          <div>
            {questions.map(([q, a]) => (
              <details className={s.detail} key={q}>
                <summary>
                  {q}
                  <Plus size={18} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className={s.footer}>
        <div className={s.inner}>
          <Link href="/tekron">← Tekron 3.0</Link>
          <span>Organised by Dev Club Pune and the campus Dev Clubs</span>
          <a href="#top">Back to top ↑</a>
        </div>
      </footer>
    </div>
  );
}
