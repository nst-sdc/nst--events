import Link from 'next/link';
import React from 'react';
import { TekronEventCatalog, type FestEventCard } from '../../../components/tekron/TekronEventCatalog';
import { getServerApiBase } from '../../../lib/api';
import { safeExternalUrl } from '../../../lib/utils';

export const revalidate = 30;

async function loadFestData() {
  const apiBase = getServerApiBase();
  try {
    const headers = { 'X-App-Version': '1.0.0' };
    const [festRes, eventsRes, lbRes] = await Promise.all([
      fetch(`${apiBase}/v1/fests/tekron`, { headers, next: { revalidate: 30 } }),
      fetch(`${apiBase}/v1/fests/tekron/events`, { headers, next: { revalidate: 30 } }),
      fetch(`${apiBase}/v1/fests/tekron/leaderboard/people`, { headers, next: { revalidate: 30 } }),
    ]);
    return {
      festData: festRes.ok ? await festRes.json() : null,
      eventsData: eventsRes.ok ? await eventsRes.json() : { events: [] },
      leaderboard: lbRes.ok ? await lbRes.json() : { people: [] },
    };
  } catch {
    return { festData: null, eventsData: { events: [] }, leaderboard: { people: [] } };
  }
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

function formatEventDateRange(events: Array<FestEventCard & { end_time?: string | null }>): string | null {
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
  const { festData, eventsData, leaderboard } = await loadFestData();
  const events: FestEventCard[] = eventsData?.events ?? [];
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
  const nowMs = new Date().getTime();
  const happeningNow = schedule.filter((s) => Date.parse(s.starts_at) <= nowMs && Date.parse(s.ends_at) >= nowMs);
  const upNext = schedule.filter((s) => Date.parse(s.starts_at) > nowMs).slice(0, 3);

  return (
    <main className="bg-[var(--tekron-canvas)] text-[var(--tekron-text-primary)]">
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <div className="relative overflow-hidden rounded-3xl border border-[var(--tekron-border)] bg-gradient-to-br from-[#080D1A] via-[#0E162B] to-[#132042] p-7 shadow-[var(--tekron-shadow-card)] sm:p-10 lg:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue-500/20 blur-3xl"
          />
          <div className="relative z-10">
            <p className="inline-flex items-center gap-2 rounded-full border border-blue-400/25 bg-blue-500/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-blue-300">
              {festData?.fest?.venue || 'Newton School of Technology, Pune'}
              {dateRange ? ` • ${dateRange}` : ''}
            </p>
            <h1 className="mt-4 max-w-3xl text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl">
              {festData?.fest?.name || 'Tekron 3.0'}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-[var(--tekron-text-secondary)]">
              Competitions, hackathons, and hands-on workshops open to students from ADYPU and colleges across India. Explore freely and sign in only when you are ready to register.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <a
                href="#events"
                className="rounded-xl bg-[var(--tekron-accent)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition-all hover:bg-[var(--tekron-accent-hover)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 motion-reduce:transition-none"
              >
                Explore Events
              </a>
              <Link
                href="/tekron/sign-in"
                className="rounded-xl border border-[var(--tekron-border-strong)] bg-white/[0.04] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/[0.09] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 motion-reduce:transition-none"
              >
                Join Tekron
              </Link>
              <Link
                href="/tekron/schedule"
                className="rounded-xl px-3 py-2 text-sm font-medium text-[var(--tekron-text-muted)] transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 motion-reduce:transition-none"
              >
                View Schedule →
              </Link>
            </div>
            <div className="mt-8 grid max-w-xl grid-cols-3 gap-3 border-t border-white/[0.08] pt-6">
              <div>
                <p className="text-xl font-extrabold tabular-nums text-white sm:text-2xl">{events.length}</p>
                <p className="text-xs font-medium text-[var(--tekron-text-muted)]">Events</p>
              </div>
              <div>
                <p className="text-xl font-extrabold tabular-nums text-white sm:text-2xl">{schedule.length}</p>
                <p className="text-xs font-medium text-[var(--tekron-text-muted)]">Sessions</p>
              </div>
              <div>
                <p className="text-xl font-extrabold tabular-nums text-white sm:text-2xl">{people.length}</p>
                <p className="text-xs font-medium text-[var(--tekron-text-muted)]">Ranked</p>
              </div>
            </div>
          </div>
        </div>

        {(happeningNow.length > 0 || upNext.length > 0) && (
          <section className="mt-8 grid gap-4 sm:grid-cols-2">
            {happeningNow.length > 0 && (
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">Happening Now</p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {happeningNow.map((s) => (
                    <li key={s.id} className="font-semibold text-white">
                      <Link href={resolveScheduleHref(s)} className="hover:text-emerald-200 hover:underline">
                        {s.title}
                      </Link>{' '}
                      <span className="text-xs font-normal text-zinc-400">• {s.venue || 'Campus'}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {upNext.length > 0 && (
              <div className="rounded-xl border border-blue-500/30 bg-blue-950/20 p-4">
                <p className="text-xs font-bold uppercase tracking-wider text-blue-300">Up Next</p>
                <ul className="mt-2 space-y-1.5 text-sm">
                  {upNext.map((s) => (
                    <li key={s.id} className="text-zinc-200">
                      <Link href={resolveScheduleHref(s)} className="font-semibold text-white hover:text-blue-300 hover:underline">
                        {s.title}
                      </Link>{' '}
                      <span className="text-xs text-zinc-400">
                        • {new Date(s.starts_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        <TekronEventCatalog events={events} />

        <section id="about" className="mt-16 scroll-mt-24">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-[var(--tekron-border)] bg-[var(--tekron-surface)] p-6 shadow-[var(--tekron-shadow-card)] md:col-span-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--tekron-accent-hover)]">
                About the Fest
              </p>
              <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">About Tekron 3.0</h2>
              <p className="mt-2 max-w-3xl text-sm leading-relaxed text-[var(--tekron-text-secondary)]">
                Tekron 3.0 is the flagship annual technology festival hosted by the NST Student Developer Club at Newton School of Technology, ADYPU Pune. Compete solo or build a team with a 6-character join code, track points on the live leaderboard, and earn verified digital certificates.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--tekron-border)] bg-[var(--tekron-surface)] p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-300">01 · Squads</p>
              <p className="mt-2 text-sm font-bold text-white">Solo or 6-char Team Codes</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--tekron-text-muted)]">
                Create a team in one click and share your invite code with teammates across any college.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--tekron-border)] bg-[var(--tekron-surface)] p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-emerald-300">02 · Live Points</p>
              <p className="mt-2 text-sm font-bold text-white">Real-Time Leaderboards</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--tekron-text-muted)]">
                Every published result updates participant and college standings instantaneously.
              </p>
            </div>
            <div className="rounded-2xl border border-[var(--tekron-border)] bg-[var(--tekron-surface)] p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">03 · Credentials</p>
              <p className="mt-2 text-sm font-bold text-white">Verified Digital Certificates</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--tekron-text-muted)]">
                Every issued certificate includes a permanent public verification link.
              </p>
            </div>
          </div>
        </section>

        {people.length > 0 && (
          <section className="mt-14">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--tekron-accent-hover)]">
                  Standings
                </p>
                <h2 className="mt-1 text-xl font-bold tracking-tight text-white sm:text-2xl">Leaderboard</h2>
              </div>
              <Link
                href="/tekron/leaderboards"
                className="rounded-lg border border-[var(--tekron-border)] bg-white/[0.03] px-3 py-1.5 text-xs font-semibold text-[var(--tekron-accent-hover)] transition-colors hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none"
              >
                Full standings →
              </Link>
            </div>
            <div className="mt-4 overflow-x-auto rounded-2xl border border-[var(--tekron-border)] bg-[var(--tekron-surface)] shadow-[var(--tekron-shadow-card)]">
              <table className="w-full min-w-[520px] text-left text-sm">
                <thead className="border-b border-[var(--tekron-border)] bg-white/[0.03] text-xs uppercase tracking-wider text-[var(--tekron-text-muted)]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Rank</th>
                    <th className="px-4 py-3 font-semibold">Participant</th>
                    <th className="px-4 py-3 font-semibold">Organisation</th>
                    <th className="px-4 py-3 text-right font-semibold">Points</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--tekron-border)]">
                  {people.slice(0, 20).map((row, idx) => (
                    <tr key={row.user_id} className="transition-colors hover:bg-white/[0.03] motion-reduce:transition-none">
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex min-w-8 items-center justify-center rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
                            idx === 0
                              ? 'border border-amber-400/40 bg-amber-500/15 text-amber-300'
                              : idx === 1
                                ? 'border border-slate-300/40 bg-slate-300/15 text-slate-200'
                                : idx === 2
                                  ? 'border border-orange-400/40 bg-orange-500/15 text-orange-300'
                                  : 'text-[var(--tekron-text-secondary)]'
                          }`}
                        >
                          #{idx + 1}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-medium text-white">{row.full_name}</td>
                      <td className="px-4 py-3 text-[var(--tekron-text-muted)]">{row.organisation_name}</td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-[var(--tekron-accent-hover)]">{row.total_points}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
        {sponsors.length > 0 && (
          <section className="mt-12">
            <h2 className="text-xl font-bold">Sponsors &amp; Partners</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {sponsors.map((sp) => {
                const logoUrl = safeExternalUrl(sp.logo_url);
                const linkUrl = safeExternalUrl(sp.link);
                const cardContent = (
                  <>
                    {logoUrl && (
                      <img
                        src={logoUrl}
                        alt={sp.name}
                        className="mb-3 h-10 w-auto max-w-full rounded object-contain bg-white/95 p-1"
                        loading="lazy"
                      />
                    )}
                    <p className="text-xs uppercase tracking-wider text-blue-400">{sp.tier}</p>
                    <p className="mt-1 font-bold text-white">{sp.name}</p>
                  </>
                );
                return linkUrl ? (
                  <a
                    key={sp.id}
                    href={linkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-xl border border-zinc-800 bg-zinc-900/60 p-4 transition-colors hover:border-blue-500/50"
                  >
                    {cardContent}
                  </a>
                ) : (
                  <div key={sp.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                    {cardContent}
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {faqs.length > 0 && (
          <section className="mt-12">
            <h2 className="text-xl font-bold">Frequently Asked Questions</h2>
            <div className="mt-4 space-y-3">
              {faqs.map((faq) => (
                <details key={faq.id} className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-4">
                  <summary className="cursor-pointer text-sm font-semibold text-white">{faq.question}</summary>
                  <p className="mt-2 text-sm text-zinc-300">{faq.answer}</p>
                </details>
              ))}
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
