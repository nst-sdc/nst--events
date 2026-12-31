'use client';

import s from './landing.module.css';
import { useRouter } from 'next/navigation';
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

const date = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});
function dayOf(event: FestEventCard) {
  const v = Date.parse(event.start_time ?? '');
  return Number.isFinite(v) ? date.format(v) : '';
}

type FormatFilter = 'ALL' | 'INDIVIDUAL' | 'TEAM';
type PriceFilter = 'ALL' | 'FREE' | 'PAID';

export function TekronEventCatalog({ events }: { events: FestEventCard[] }) {
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<FormatFilter>('ALL');
  const [price, setPrice] = useState<PriceFilter>('ALL');

  const [day, setDay] = useState('');
  const days = useMemo(() => [...new Set(events.map(dayOf).filter(Boolean))], [events]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return events.filter((ev) => {
      if (day && dayOf(ev) !== day) return false;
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
  }, [events, query, format, price, day]);

  const interNstHackathonCard = (
    <Link className={s.event} href="/tekron/hackathon">
      <div className={s.cardTop}>
        <span>
          <Users />
          Team
        </span>
        <strong>Free</strong>
      </div>
      <h3>Inter-NST Hackathon</h3>
      <p>Flagship multi-campus Agentic AI hackathon across RU, Pune, Bangalore &amp; Hyderabad.</p>
      <div className={s.eventInfo}>
        <span>
          <Calendar />
          12-hour build
        </span>
        <span>
          <MapPin />
          4 NST Campuses
        </span>
      </div>
      <div className={s.cardBottom}>
        <span>inter-nst flagship</span>
        <strong>
          View hackathon <ArrowUpRight />
        </strong>
      </div>
    </Link>
  );

  const hasFilters = Boolean(query || day || format !== 'ALL' || price !== 'ALL');

  const reset = (
    <button
      type="button"
      className={s.reset}
      onClick={() => {
        setQuery('');
        setFormat('ALL');
        setPrice('ALL');
        setDay('');
      }}
    >
      Reset Filters
    </button>
  );
  if (!events.length)
    return (
      <>
        <div className={s.cards}>{interNstHackathonCard}</div>
        <p className={s.notice}>More events will appear here as soon as the lineup is announced.</p>
      </>
    );
  return (
    <>
      <div className={s.tools}>
        <label className={s.search}>
          <Search aria-hidden="true" />
          <input
            type="search"
            placeholder="Search events or venues"
            aria-label="Search Tekron events"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        {days.length > 1 && (
          <select aria-label="Event day" value={day} onChange={(e) => setDay(e.target.value)}>
            <option value="">All dates</option>
            {days.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        )}
        <div role="group" aria-label="Registration type" className={s.filter}>
          {(['ALL', 'INDIVIDUAL', 'TEAM'] as const).map((v, i) => (
            <button key={v} aria-pressed={format === v} type="button" onClick={() => setFormat(v)}>
              {['All', 'Solo', 'Team'][i]}
            </button>
          ))}
        </div>
        <div role="group" aria-label="Registration fee" className={s.filter}>
          {(['ALL', 'FREE', 'PAID'] as const).map((v, i) => (
            <button key={v} aria-pressed={price === v} type="button" onClick={() => setPrice(v)}>
              {['Any fee', 'Free', 'Paid'][i]}
            </button>
          ))}
        </div>
      </div>
      {filtered.length === 0 ? (
        <div className={s.notice} role="status">
          <p>No events match your search and filters.</p>
          {reset}
        </div>
      ) : (
        <>
          <div className={s.result}>
            <span role="status">
              {filtered.length} of {events.length} events
            </span>
            {(query || day || format !== 'ALL' || price !== 'ALL') && reset}
          </div>
          <div className={s.cards}>
            {!hasFilters && interNstHackathonCard}
            {filtered.map((ev) => {
              const team = ev.registration_type === 'TEAM';
              const dayLabel = dayOf(ev);
              return (
                <Link className={s.event} key={ev.id} href={`/tekron/${ev.slug}`}>
                  <div className={s.cardTop}>
                    <span>
                      {team ? <Users /> : <User />}
                      {team ? 'Team' : 'Solo'}
                    </span>
                    <strong>
                      {!ev.is_paid
                        ? 'Free'
                        : ev.price_paise
                          ? `₹${(ev.price_paise / 100).toLocaleString('en-IN')}`
                          : 'Paid'}
                    </strong>
                  </div>
                  <h3>{ev.title}</h3>
                  {ev.description && <p>{ev.description}</p>}
                  <div className={s.eventInfo}>
                    <span>
                      <Calendar />
                      {dayLabel && ev.start_time
                        ? `${dayLabel} · ${time.format(new Date(ev.start_time))} IST`
                        : 'Time to be announced'}
                    </span>
                    <span>
                      <MapPin />
                      {ev.location_name?.trim() || 'Venue to be announced'}
                    </span>
                  </div>
                  <div className={s.cardBottom}>
                    <span>{ev.registration_state?.toLowerCase().replaceAll('_', ' ')}</span>
                    <strong>
                      View event <ArrowUpRight />
                    </strong>
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}
    </>
  );
}

export function RetryLineup() {
  const router = useRouter();
  return (
    <button type="button" className={s.reset} onClick={() => router.refresh()}>
      Try again
    </button>
  );
}
