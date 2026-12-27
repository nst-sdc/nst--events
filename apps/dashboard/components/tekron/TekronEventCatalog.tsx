'use client';

import Link from 'next/link';
import React, { useMemo, useState } from 'react';
import { ArrowUpRight, Calendar, MapPin, Search, User, Users } from 'lucide-react';

export interface FestEventCard {
  id: string;
  slug: string;
  title: string;
  description?: string | null;
  location_name?: string | null;
  registration_type: string;
  is_paid: boolean;
  price_paise: number;
  start_time?: string | null;
  registration_state?: string | null;
}

type FormatFilter = 'ALL' | 'INDIVIDUAL' | 'TEAM';
type PriceFilter = 'ALL' | 'FREE' | 'PAID';

export function TekronEventCatalog({ events }: { events: FestEventCard[] }) {
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<FormatFilter>('ALL');
  const [price, setPrice] = useState<PriceFilter>('ALL');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (format === 'INDIVIDUAL' && ev.registration_type === 'TEAM') return false;
      if (format === 'TEAM' && ev.registration_type !== 'TEAM') return false;
      if (price === 'FREE' && ev.is_paid) return false;
      if (price === 'PAID' && !ev.is_paid) return false;
      if (q) {
        const hay = `${ev.title} ${ev.description ?? ''} ${ev.location_name ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [events, query, format, price]);

  return (
    <section id="events" className="mt-14 scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--tekron-accent-hover)]">
            Event Lineup
          </p>
          <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Explore Events
          </h2>
          <p className="mt-1 text-sm text-[var(--tekron-text-muted)]">
            Browse openly as a guest. Sign in only when you are ready to register.
          </p>
        </div>
        <span className="rounded-full border border-[var(--tekron-border)] bg-white/[0.03] px-3 py-1 text-xs font-medium tabular-nums text-[var(--tekron-text-secondary)]">
          {filtered.length} of {events.length} events
        </span>
      </div>

      {events.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--tekron-border)] bg-[var(--tekron-surface)]/80 p-2.5 backdrop-blur-md">
          <div className="relative min-w-[220px] flex-1">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--tekron-text-muted)]"
            />
            <input
              type="search"
              aria-label="Search Tekron events"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search events, hackathons, workshops…"
              className="w-full rounded-xl border border-[var(--tekron-border)] bg-[var(--tekron-canvas)] py-2.5 pl-10 pr-3.5 text-sm text-white placeholder:text-[var(--tekron-text-muted)] transition-colors focus:border-[var(--tekron-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)]/40 motion-reduce:transition-none"
            />
          </div>
          <div className="flex rounded-xl border border-[var(--tekron-border)] bg-[var(--tekron-canvas)] p-1 text-xs">
            {(['ALL', 'INDIVIDUAL', 'TEAM'] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={format === f}
                onClick={() => setFormat(f)}
                className={`rounded-lg px-3.5 py-1.5 font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none ${
                  format === f
                    ? 'bg-[var(--tekron-accent)] text-white shadow-sm'
                    : 'text-[var(--tekron-text-muted)] hover:text-white'
                }`}
              >
                {f === 'ALL' ? 'All' : f === 'INDIVIDUAL' ? 'Solo' : 'Team'}
              </button>
            ))}
          </div>
          <div className="flex rounded-xl border border-[var(--tekron-border)] bg-[var(--tekron-canvas)] p-1 text-xs">
            {(['ALL', 'FREE', 'PAID'] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={price === p}
                onClick={() => setPrice(p)}
                className={`rounded-lg px-3.5 py-1.5 font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none ${
                  price === p
                    ? 'bg-[var(--tekron-accent)] text-white shadow-sm'
                    : 'text-[var(--tekron-text-muted)] hover:text-white'
                }`}
              >
                {p === 'ALL' ? 'Any Fee' : p === 'FREE' ? 'Free' : 'Paid'}
              </button>
            ))}
          </div>
        </div>
      )}

      {events.length === 0 ? (
        <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-dashed border-[var(--tekron-border-strong)] bg-[var(--tekron-surface)]/60 p-12 text-center">
          <Calendar className="h-8 w-8 text-[var(--tekron-text-muted)]" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-white">Lineup dropping soon</p>
          <p className="mt-1 max-w-sm text-xs text-[var(--tekron-text-muted)]">
            Events are being finalized and will appear here as soon as they are published.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-6 flex flex-col items-center justify-center rounded-2xl border border-[var(--tekron-border)] bg-[var(--tekron-surface)] p-12 text-center">
          <Search className="h-7 w-7 text-[var(--tekron-text-muted)]" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold text-white">No matching events</p>
          <p className="mt-1 text-xs text-[var(--tekron-text-muted)]">
            No events match your current search or filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFormat('ALL');
              setPrice('ALL');
            }}
            className="mt-4 rounded-xl border border-[var(--tekron-border-strong)] bg-white/[0.04] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/[0.09] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transition-none"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ev) => {
            const isTeam = ev.registration_type === 'TEAM';
            return (
              <Link
                key={ev.id}
                href={`/tekron/${ev.slug}`}
                className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[var(--tekron-border)] bg-[var(--tekron-surface)] p-5 shadow-[var(--tekron-shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:border-[var(--tekron-accent)]/50 hover:bg-[var(--tekron-surface-raised)] active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--tekron-accent)] motion-reduce:transform-none motion-reduce:transition-none"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-blue-400/50 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100 motion-reduce:transition-none"
                />
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-400/25 bg-blue-500/10 px-2.5 py-0.5 font-semibold text-blue-300">
                      {isTeam ? <Users className="h-3 w-3" aria-hidden="true" /> : <User className="h-3 w-3" aria-hidden="true" />}
                      {isTeam ? 'Team Event' : 'Solo Event'}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${
                        ev.is_paid
                          ? 'border border-amber-400/25 bg-amber-500/10 text-amber-300'
                          : 'border border-emerald-400/25 bg-emerald-500/10 text-emerald-300'
                      }`}
                    >
                      {ev.is_paid ? `₹${Math.round((ev.price_paise || 0) / 100)}` : 'Free'}
                    </span>
                  </div>
                  <h3 className="mt-4 text-lg font-bold leading-snug tracking-tight text-white transition-colors group-hover:text-[var(--tekron-accent-hover)] motion-reduce:transition-none">
                    {ev.title}
                  </h3>
                  {ev.description && (
                    <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--tekron-text-muted)]">
                      {ev.description}
                    </p>
                  )}
                  {ev.start_time && (
                    <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--tekron-text-secondary)]">
                      <Calendar className="h-3.5 w-3.5 text-[var(--tekron-text-muted)]" aria-hidden="true" />
                      {new Date(ev.start_time).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                        timeZone: 'Asia/Kolkata',
                      })}{' '}
                      IST
                    </p>
                  )}
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-[var(--tekron-border)] pt-3.5 text-xs">
                  <span className="inline-flex min-w-0 items-center gap-1.5 truncate text-[var(--tekron-text-muted)]">
                    <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {ev.location_name || 'NST Campus'}
                      {ev.registration_state && ev.registration_state !== 'OPEN' ? ` · ${ev.registration_state}` : ''}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-white transition-colors group-hover:text-[var(--tekron-accent-hover)] motion-reduce:transition-none">
                    View Details
                    <ArrowUpRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none" aria-hidden="true" />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </section>
  );
}
