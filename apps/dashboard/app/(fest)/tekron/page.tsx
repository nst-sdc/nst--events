import { ArrowUpRight } from 'lucide-react';
import { EraHero } from '../../../components/tekron/EraHero';
import s from '../../../components/tekron/landing.module.css';
import Link from 'next/link';
import React from 'react';
import {
  HackathonFeature,
  RetryLineup,
  TekronEventCatalog,
  type FestEventCard,
} from '../../../components/tekron/TekronEventCatalog';
import { getServerApiBase } from '../../../lib/api';
import { safeExternalUrl } from '../../../lib/utils';

export const metadata = {
  title: { absolute: 'Tekron 3.0 — A Journey Through Time | Newton School of Technology' },
  alternates: { canonical: '/tekron' },
  icons: { icon: '/tekron/emblem.webp' },
};

export const revalidate = 30;

async function loadSection(path: string) {
  const url = `${getServerApiBase()}/v1/fests/tekron${path}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { 'X-App-Version': '1.0.0', 'X-Client-Platform': 'web' },
        signal: AbortSignal.timeout(8000),
        next: { revalidate: 30 },
      });
      if (response.ok) return await response.json();
      if (response.status < 500) return null;
    } catch {
      // Retry once on transient network/timeout error during rollout or blip.
    }
  }
  return null;
}

interface LeaderboardPerson {
  user_id: string;
  full_name: string;
  organisation_name: string;
  total_points: number;
}

interface ScheduleItem {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  venue?: string | null;
  event_id?: string | null;
  eventId?: string | null;
  event_slug?: string | null;
  eventSlug?: string | null;
}

interface SponsorItem {
  id: string;
  name: string;
  logo_url: string;
  link?: string | null;
  tier: string;
}

interface FaqItem {
  id: string;
  question: string;
  answer: string;
}

function formatEventDateRange(
  events: Array<FestEventCard & { end_time?: string | null }>,
): string | null {
  const times: number[] = [];
  for (const ev of events) {
    const s = ev.start_time ? Date.parse(ev.start_time) : NaN;
    if (Number.isFinite(s)) times.push(s);
    const e = ev.end_time ? Date.parse(ev.end_time) : NaN;
    if (Number.isFinite(e)) times.push(e);
  }
  if (times.length === 0) return null;
  const min = new Date(Math.min(...times));
  const max = new Date(Math.max(...times));
  const fmt = (d: Date, opts: Intl.DateTimeFormatOptions) =>
    d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', ...opts });
  const minKey = fmt(min, { year: 'numeric', month: '2-digit', day: '2-digit' });
  const maxKey = fmt(max, { year: 'numeric', month: '2-digit', day: '2-digit' });
  if (minKey === maxKey) {
    return fmt(min, { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const sameMonthYear =
    fmt(min, { year: 'numeric', month: '2-digit' }) ===
    fmt(max, { year: 'numeric', month: '2-digit' });
  if (sameMonthYear) {
    return `${fmt(min, { day: 'numeric' })}–${fmt(max, { day: 'numeric', month: 'short', year: 'numeric' })}`;
  }
  return `${fmt(min, { day: 'numeric', month: 'short', year: 'numeric' })} – ${fmt(max, { day: 'numeric', month: 'short', year: 'numeric' })}`;
}

export default async function TekronHubPage() {
  const [festData, eventsData, leaderboard] = await Promise.all([
    loadSection(''),
    loadSection('/events'),
    loadSection('/leaderboard/people'),
  ]);
  const events: FestEventCard[] = Array.isArray(eventsData?.events) ? eventsData.events : [];
  const people: LeaderboardPerson[] = leaderboard?.people ?? [];
  const schedule: ScheduleItem[] = festData?.schedule ?? [];
  const sponsors: SponsorItem[] = festData?.sponsors ?? [];
  const faqs: FaqItem[] = festData?.faqs ?? [];
  const dateRange = formatEventDateRange(events);
  const slugByEventId = new Map<string, string>();
  const slugByTitle = new Map<string, string>();
  for (const ev of events) {
    if (!ev.slug) continue;
    slugByEventId.set(ev.id, ev.slug);
    slugByTitle.set(ev.title.trim().toLowerCase(), ev.slug);
  }
  const resolveScheduleHref = (s: ScheduleItem): string => {
    const direct = s.eventSlug || s.event_slug;
    if (direct) return `/tekron/${direct}`;
    const evId = s.eventId || s.event_id;
    if (evId && slugByEventId.has(evId)) return `/tekron/${slugByEventId.get(evId)}`;
    const byTitle = slugByTitle.get(s.title.trim().toLowerCase());
    return byTitle ? `/tekron/${byTitle}` : '/tekron/schedule';
  };
  const now = new Date().getTime();
  const ordered = [...schedule].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const live = ordered.filter(
    (slot) => Date.parse(slot.starts_at) <= now && Date.parse(slot.ends_at) > now,
  );
  const next = ordered.filter((slot) => Date.parse(slot.starts_at) > now).slice(0, 3);
  const name = festData?.fest?.name?.trim() || 'Tekron 3.0';
  return (
    <>
      <EraHero
        name={name}
        dates={dateRange}
        venue={festData?.fest?.venue || 'Newton School of Technology, Pune'}
      />
      <div className={s.content}>
        <div className={s.inner}>
          {live.length + next.length > 0 && (
            <section className={s.block}>
              <div className={s.heading}>
                <h2>{live.length ? 'Happening now' : 'Up next'}</h2>
                <Link className={s.textLink} href="/tekron/schedule">
                  Full schedule <ArrowUpRight />
                </Link>
              </div>
              <div className={s.timeline}>
                {[...live, ...next].map((slot) => (
                  <Link href={resolveScheduleHref(slot)} key={slot.id}>
                    <time dateTime={slot.starts_at}>
                      {live.includes(slot)
                        ? 'Live now'
                        : new Date(slot.starts_at).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                            day: 'numeric',
                            month: 'short',
                            hour: 'numeric',
                            minute: '2-digit',
                          }) + ' IST'}
                    </time>
                    <strong>{slot.title}</strong>
                    <span>{slot.venue}</span>
                    <ArrowUpRight />
                  </Link>
                ))}
              </div>
            </section>
          )}
          <section id="events" className={s.block}>
            <div className={s.heading}>
              <div>
                <span className={s.kicker}>The lineup</span>
                <h2>Explore events</h2>
              </div>
              <Link className={s.textLink} href="/tekron/me#registrations">
                My registrations <ArrowUpRight />
              </Link>
            </div>
            {eventsData ? (
              <TekronEventCatalog events={events} />
            ) : (
              <>
                <HackathonFeature />
                <div className={s.notice}>
                  We couldn’t load the event lineup. <RetryLineup />
                </div>
              </>
            )}
          </section>
          <section id="about" className={s.block}>
            <div className={s.about}>
              <div>
                <span className={s.kicker}>A journey through time</span>
                <h2>About {name}</h2>
              </div>
              <div>
                <p>
                  Tekron brings students from across India to ADYPU Pune for hackathons,
                  competitions and workshops hosted by the NST Student Developer Club.
                </p>
                <p>
                  Compete solo or invite your team with a six-character code. Your registrations,
                  points and certificates stay together in My Tekron.
                </p>
                <Link href="/tekron/sign-in" className={s.textLink}>
                  Join Tekron <ArrowUpRight />
                </Link>
              </div>
            </div>
          </section>
          {people.length > 0 && (
            <section className={s.block}>
              <div className={s.heading}>
                <h2>Leaderboard</h2>
                <Link href="/tekron/leaderboards" className={s.textLink}>
                  All standings <ArrowUpRight />
                </Link>
              </div>
              <ol className={s.board}>
                {people.slice(0, 20).map((row, i) => (
                  <li className={s.person} key={row.user_id}>
                    <span>#{i + 1}</span>
                    <div>
                      {row.full_name}
                      <small>{row.organisation_name}</small>
                    </div>
                    <strong>{row.total_points} pts</strong>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {sponsors.length > 0 && (
            <section className={s.block}>
              <div className={s.heading}>
                <h2>Sponsors &amp; partners</h2>
              </div>
              <div className={s.sponsors}>
                {sponsors.map((sp) => {
                  const logo = safeExternalUrl(sp.logo_url);
                  const url = safeExternalUrl(sp.link);
                  const body = (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {logo && <img src={logo} alt={sp.name} loading="lazy" />}
                      <small>{sp.tier}</small>
                      {sp.name}
                    </>
                  );
                  return url ? (
                    <a key={sp.id} href={url} target="_blank" rel="noopener noreferrer">
                      {body}
                    </a>
                  ) : (
                    <div key={sp.id}>{body}</div>
                  );
                })}
              </div>
            </section>
          )}
          {faqs.length > 0 && (
            <section className={s.block}>
              <div className={s.heading}>
                <h2>Frequently asked questions</h2>
                <Link href="/tekron/support" className={s.textLink}>
                  Contact support <ArrowUpRight />
                </Link>
              </div>
              {faqs.map((faq) => (
                <details key={faq.id} className={s.faq}>
                  <summary>{faq.question}</summary>
                  <p>{faq.answer}</p>
                </details>
              ))}
            </section>
          )}
        </div>
      </div>
    </>
  );
}
