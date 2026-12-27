'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { ScheduleExportButton } from './ScheduleExportButton';
import s from './participant.module.css';

export type Session = {
  id: string;
  title: string;
  startTime: string;
  endTime: string | null;
  locationName: string | null;
  slug: string | null;
};

const date = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  weekday: 'short',
});
const time = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});
function dayOf(value: string) {
  const when = Date.parse(value);
  return Number.isFinite(when) ? date.format(when) : 'Time to be announced';
}

export function FestivalSchedule({ sessions }: { sessions: Session[] }) {
  const [day, setDay] = useState('');
  const [query, setQuery] = useState('');
  const days = [...new Set(sessions.map((item) => dayOf(item.startTime)))];
  const filtered = sessions.filter(
    (item) =>
      (!day || dayOf(item.startTime) === day) &&
      [item.title, item.locationName].join(' ').toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <div className={s.heading}>
        <div>
          <span className={s.kicker}>Tekron 3.0</span>
          <h1>Festival schedule</h1>
          <p className={s.sub}>All times are in Indian Standard Time (IST).</p>
        </div>
        <ScheduleExportButton
          events={sessions.filter((item) => Number.isFinite(Date.parse(item.startTime)))}
        />
      </div>
      {!sessions.length ? (
        <div className={s.notice}>
          The schedule will appear here when sessions are published.
          <Link href="/tekron#events">Explore events →</Link>
        </div>
      ) : (
        <>
          <div className={s.tools}>
            <div className={s.tabs} role="group" aria-label="Schedule dates">
              {['', ...days].map((d) => (
                <button key={d} type="button" onClick={() => setDay(d)} aria-pressed={day === d}>
                  {d || 'All days'}
                </button>
              ))}
            </div>
            <input
              type="search"
              aria-label="Search schedule"
              placeholder="Search sessions or venues"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {!filtered.length ? (
            <div className={s.notice} role="status">
              No matching sessions.
              <button
                className={s.secondary}
                onClick={() => {
                  setQuery('');
                  setDay('');
                }}
              >
                Clear filters
              </button>
            </div>
          ) : null}
          <div className={s.stack}>
            {days.map((d) => {
              const list = filtered.filter((item) => dayOf(item.startTime) === d);
              return list.length ? (
                <section key={d}>
                  <h2 className="mb-4">{d}</h2>
                  <div className={s.rowList}>
                    {list.map((item) => {
                      const start = Date.parse(item.startTime);
                      const end = Date.parse(item.endTime || '');
                      return (
                        <div className={s.row} key={item.id}>
                          {Number.isFinite(start) && (
                            <time dateTime={item.startTime}>
                              {time.format(start)}
                              {item.endTime &&
                                end > start &&
                                ` – ${time.format(end)}${dayOf(item.endTime) !== d ? ', ' + dayOf(item.endTime) : ''}`}
                            </time>
                          )}
                          <div>
                            {item.slug ? (
                              <Link href={`/tekron/${encodeURIComponent(item.slug)}`}>
                                <strong>{item.title}</strong>
                              </Link>
                            ) : (
                              <strong>{item.title}</strong>
                            )}
                            <small>{item.locationName || 'Venue to be announced'}</small>
                          </div>
                          {item.slug && <ArrowUpRight aria-hidden="true" />}
                        </div>
                      );
                    })}
                  </div>
                </section>
              ) : null;
            })}
          </div>
        </>
      )}
    </>
  );
}
