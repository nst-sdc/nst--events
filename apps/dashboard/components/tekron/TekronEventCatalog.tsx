'use client';

import Link from 'next/link';
import React, { useMemo, useState } from 'react';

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
    <section id="events" className="mt-12 scroll-mt-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold tracking-tight text-white">Explore Events</h2>
          <p className="mt-1 text-xs text-zinc-400">
            Browse openly as a guest. Sign in only when you are ready to register.
          </p>
        </div>
        <span className="text-xs font-medium text-zinc-500">
          {filtered.length} of {events.length} events
        </span>
      </div>

      {events.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          <input
            type="search"
            aria-label="Search Tekron events"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search events, hackathons, workshops…"
            className="min-w-[220px] flex-1 rounded-lg border border-zinc-800 bg-[#0b0f19] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-blue-500 focus:outline-none"
          />
          <div className="flex rounded-lg border border-zinc-800 bg-[#0b0f19] p-1 text-xs">
            {(['ALL', 'INDIVIDUAL', 'TEAM'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFormat(f)}
                className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                  format === f ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {f === 'ALL' ? 'All' : f === 'INDIVIDUAL' ? 'Solo' : 'Team'}
              </button>
            ))}
          </div>
          <div className="flex rounded-lg border border-zinc-800 bg-[#0b0f19] p-1 text-xs">
            {(['ALL', 'FREE', 'PAID'] as const).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setPrice(p)}
                className={`rounded-md px-3 py-1 font-semibold transition-colors ${
                  price === p ? 'bg-blue-600 text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {p === 'ALL' ? 'Any Fee' : p === 'FREE' ? 'Free' : 'Paid'}
              </button>
            ))}
          </div>
        </div>
      )}

      {events.length === 0 ? (
        <div className="mt-6 rounded-xl border border-zinc-800 bg-[#0b0f19] p-10 text-center text-sm text-zinc-400">
          Events are being finalized and will appear here as soon as they are published.
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-6 rounded-xl border border-zinc-800 bg-[#0b0f19] p-10 text-center">
          <p className="text-sm text-zinc-300">No events match your current search or filters.</p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setFormat('ALL');
              setPrice('ALL');
            }}
            className="mt-3 rounded-lg border border-zinc-700 px-3.5 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((ev) => (
            <Link
              key={ev.id}
              href={`/tekron/${ev.slug}`}
              className="group flex flex-col justify-between rounded-xl border border-zinc-800 bg-[#0b0f19] p-5 transition hover:border-blue-500/60"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-blue-400">
                    {ev.registration_type === 'TEAM' ? 'Team Event' : 'Solo Event'}
                  </span>
                  <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 font-semibold text-zinc-200">
                    {ev.is_paid ? `₹${Math.round((ev.price_paise || 0) / 100)}` : 'Free'}
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-bold text-white group-hover:text-blue-400 transition-colors">
                  {ev.title}
                </h3>
                {ev.description && (
                  <p className="mt-1.5 line-clamp-2 text-sm text-zinc-400">{ev.description}</p>
                )}
                {ev.start_time && (
                  <p className="mt-3 text-xs text-zinc-500">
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
              <div className="mt-5 flex items-center justify-between border-t border-zinc-800/80 pt-3 text-xs text-zinc-500">
                <span>
                  {ev.location_name || 'NST Campus'}
                  {ev.registration_state && ev.registration_state !== 'OPEN' ? ` · ${ev.registration_state}` : ''}
                </span>
                <span className="font-semibold text-zinc-300 group-hover:text-blue-400">
                  View Details →
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
