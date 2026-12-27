'use client';

import { useState } from 'react';
import Link from 'next/link';
import dayjs from 'dayjs';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { EVENT_TYPES, EVENT_TYPE_LABELS, type EventListItem } from '@nst/shared';
import { useEvents } from '../../../../../hooks/useEvents';
import { useMyRegistrations } from '../../../../../hooks/useMyRegistrations';
import { Modal } from '../../../../../components/ui/Modal';
import { Status, dateLabel, timeLabel } from '../../../../../components/student/events/EventUI';
import s from '../../../../../components/student/events/Events.module.css';

const campusDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
type Entry = { event: EventListItem; status?: string };

export function StudentCalendarView() {
  const now = new Date();
  const today = campusDate.format(now);
  const [month, setMonth] = useState(() => dayjs(today).startOf('month'));
  const [selected, setSelected] = useState('');
  const [campus, setCampus] = useState(false);
  const [timeline, setTimeline] = useState('all');
  const [type, setType] = useState('');
  const events = useEvents({ filter_state: 'PUBLISHED', limit: 100 });
  const { data: registrations } = useMyRegistrations();

  const all = new Map<string, Entry>();
  if (campus) {
    for (const event of events.data?.data ?? []) all.set(event.id, { event });
  }
  for (const reg of registrations ?? []) {
    if (!reg.event || reg.registrationStatus === 'CANCELLED' || reg.event.state === 'CANCELLED') continue;
    all.set(reg.eventId, {
      event: all.get(reg.eventId)?.event ?? reg.event,
      status: reg.team?.status ?? reg.registrationStatus,
    });
  }

  const first = month.subtract((month.day() + 6) % 7, 'day');
  const days = Math.ceil((month.daysInMonth() + ((month.day() + 6) % 7)) / 7) * 7;
  const last = first.add(days - 1, 'day').format('YYYY-MM-DD');
  const byDate = new Map<string, Entry[]>();
  for (const entry of Array.from(all.values()).sort(
    (a, b) => Date.parse(a.event.startTime) - Date.parse(b.event.startTime)
  )) {
    const { event } = entry;
    if (type && type !== event.eventType) continue;
    const start = Date.parse(event.startTime);
    const end = Date.parse(event.endTime);
    if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
    if (timeline === 'past' && end > now.getTime()) continue;
    if (timeline === 'upcoming' && end <= now.getTime()) continue;
    // An event ending at midnight occupies only the preceding day.
    const from = campusDate.format(start);
    const until = campusDate.format(Math.max(end - 1, start));
    if (from > last || until < first.format('YYYY-MM-DD')) continue;
    let date = first.isAfter(dayjs(from)) ? first : dayjs(from);
    for (let i = 0; i < days; i++) {
      const key = date.format('YYYY-MM-DD');
      if (key > until || key > last) break;
      const entries = byDate.get(key) ?? [];
      entries.push(entry);
      byDate.set(key, entries);
      date = date.add(1, 'day');
    }
  }
  const selectedEvents = byDate.get(selected) ?? [];

  return (
    <section className={s.calendar}>
      <div className={s.bar}>
        <div className={s.row}>
          <button
            className={s.button}
            aria-label="Previous month"
            onClick={() => setMonth(month.subtract(1, 'month'))}
          >
            <ChevronLeft />
          </button>
          <h3 aria-live="polite">{month.format('MMMM YYYY')}</h3>
          <button className={s.button} aria-label="Next month" onClick={() => setMonth(month.add(1, 'month'))}>
            <ChevronRight />
          </button>
          <button
            className={s.textLink}
            onClick={() => {
              setMonth(dayjs(today).startOf('month'));
              setSelected(today);
            }}
          >
            Today
          </button>
        </div>
        <div className={s.actions}>
          <div className={s.segmented} role="group" aria-label="Calendar scope">
            <button aria-pressed={!campus} onClick={() => setCampus(false)}>
              My events
            </button>
            <button aria-pressed={campus} onClick={() => setCampus(true)}>
              All campus
            </button>
          </div>
          <select
            className={s.button}
            aria-label="Filter by date"
            value={timeline}
            onChange={(e) => setTimeline(e.target.value)}
          >
            <option value="all">All dates</option>
            <option value="upcoming">Upcoming</option>
            <option value="past">Past</option>
          </select>
          <select
            className={s.button}
            aria-label="Filter by event type"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="">All types</option>
            {EVENT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {campus && events.isError && (
        <button className={s.textLink} onClick={() => void events.refetch()}>
          Retry loading campus events
        </button>
      )}
      {campus && events.isLoading && <p role="status">Loading campus events…</p>}
      {campus && events.data?.pagination?.has_more && (
        <Link className={s.textLink} href="/student/campus/discover">
          Showing the latest 100 events. Browse all events
        </Link>
      )}
      <div className={s.month}>
        {weekdays.map((day) => (
          <strong key={day}>{day}</strong>
        ))}
        {Array.from({ length: days }, (_, i) => {
          const date = first.add(i, 'day');
          const key = date.format('YYYY-MM-DD');
          const entries = byDate.get(key) ?? [];
          return (
            <button
              key={key}
              className={s.day}
              data-outside={!date.isSame(month, 'month')}
              aria-current={today === key ? 'date' : undefined}
              onClick={() => setSelected(key)}
              aria-label={
                date.format('MMMM D, YYYY') + ', ' + entries.length + (entries.length === 1 ? ' event' : ' events')
              }
            >
              <b>{date.date()}</b>
              {entries.slice(0, 2).map(({ event, status }) => (
                <span key={event.id} data-status={status}>
                  {event.title}
                </span>
              ))}
              {entries.length > 2 && <small>+{entries.length - 2} more</small>}
            </button>
          );
        })}
      </div>
      <p className={s.muted}>Times shown in IST. Select a day to see its events.</p>
      {selected && (
        <Modal isOpen title={dayjs(selected).format('dddd, MMMM D, YYYY')} onClose={() => setSelected('')}>
          <div style={{ padding: 24 }}>
            {!selectedEvents.length && <p>No events for this day.</p>}
            {selectedEvents.map(({ event, status }) => (
              <article key={event.id} className={s.item}>
                <div>
                  <small>
                    {EVENT_TYPE_LABELS[event.eventType]} {event.eventClubs?.find((c) => c.isPrimary)?.club.name}
                  </small>
                  <Link className={s.textLink} href={'/student/events/' + event.id}>
                    {event.title}
                  </Link>
                  <small>
                    {dateLabel(event.startTime)} · {timeLabel(event.startTime)} –{' '}
                    {campusDate.format(Date.parse(event.startTime)) !==
                      campusDate.format(Date.parse(event.endTime)) && dateLabel(event.endTime)}{' '}
                    {timeLabel(event.endTime)}
                  </small>
                  <small>{event.locationName}</small>
                  {new Date(event.startTime) <= now && new Date(event.endTime) > now && <strong>Live now</strong>}
                </div>
                {status && <Status value={status} />}
              </article>
            ))}
          </div>
        </Modal>
      )}
    </section>
  );
}
