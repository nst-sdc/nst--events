'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CalendarDays, Clock, List, MapPin, Ticket, Users } from 'lucide-react';
import { useMyRegistrations, type MyRegistration } from '../../../../hooks/useMyRegistrations';
import {
  DateTile,
  EventCover,
  Notice,
  Status,
  dateLabel,
  timeLabel,
} from '../../../../components/student/events/EventUI';
import s from '../../../../components/student/events/Events.module.css';
import { StudentCalendarView } from './components/StudentCalendarView';

function RegistrationRow({ reg }: { reg: MyRegistration }) {
  const event = reg.event;
  const path = '/student/events/' + reg.eventId;
  const cancelled = reg.registrationStatus === 'CANCELLED' || event?.state === 'CANCELLED';
  return (
    <article className={s.pass}>
      <div className={s.thumbnail}>
        <EventCover seed={reg.eventId} metadata={event?.metadata} />
        <DateTile value={event?.startTime} />
      </div>
      <div className={s.passDetails}>
        <strong className={s.category}>{dateLabel(event?.startTime)}</strong>
        <h2>
          <Link className={s.stretch} href={path}>
            {event?.title || 'Campus event'}
          </Link>
        </h2>
        <div className={s.passMeta}>
          <small className={s.row}>
            <Clock /> {timeLabel(event?.startTime)}
          </small>
          <small className={s.row}>
            <MapPin /> {event?.locationName || 'Venue to be announced'}
          </small>
        </div>
      </div>
      <div className={s.stub}>
        <Status value={cancelled ? 'CANCELLED' : (reg.team?.status ?? reg.registrationStatus)} />
        {reg.team && !cancelled ? (
          <Link className={s.textLink} href={path + '/team'}>
            <Users /> {reg.team.name} <ArrowRight />
          </Link>
        ) : (
          <span className={s.row}>
            View event <ArrowRight />
          </span>
        )}
      </div>
    </article>
  );
}

export default function MyEventsPage() {
  const [past, setPast] = useState(false);
  const [calendar, setCalendar] = useState(false);
  useEffect(() => {
    try {
      // Read the browser preference after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCalendar(sessionStorage.getItem('student-events-viewmode') === 'calendar');
    } catch {
      /* Storage may be disabled in private browsing. */
    }
  }, []);
  function changeView(showCalendar: boolean) {
    setCalendar(showCalendar);
    try {
      sessionStorage.setItem('student-events-viewmode', showCalendar ? 'calendar' : 'list');
    } catch {
      /* Keep the in-memory selection. */
    }
  }
  const { data, isLoading, isError, refetch } = useMyRegistrations();
  const now = new Date();
  const upcoming: MyRegistration[] = [];
  const previous: MyRegistration[] = [];
  for (const reg of data ?? []) {
    const inactive =
      reg.registrationStatus === 'CANCELLED' ||
      reg.event?.state === 'CANCELLED' ||
      new Date(reg.event?.endTime) <= now;
    (inactive ? previous : upcoming).push(reg);
  }
  const displayed = (past ? previous : upcoming).sort(
    (a, b) => (past ? -1 : 1) * (Date.parse(a.event?.startTime) - Date.parse(b.event?.startTime))
  );
  const discover = (
    <Link href="/student/campus/discover" className={s.primary}>
      Discover events <ArrowRight />
    </Link>
  );
  return (
    <main className={s.page}>
      <header className={`${s.bar} ${s.heading}`}>
        <div>
          <div className={s.eyebrow}>
            <Ticket /> Personal schedule
          </div>
          <h1>My events</h1>
        </div>
        {discover}
      </header>
      <div className={s.bar}>
        {calendar ? (
          <h2>Event calendar</h2>
        ) : (
          <div className={s.tabs} role="group" aria-label="Registrations">
            <button className={s.tab} aria-pressed={!past} onClick={() => setPast(false)}>
              Upcoming <span>{upcoming.length}</span>
            </button>
            <button className={s.tab} aria-pressed={past} onClick={() => setPast(true)}>
              Past &amp; cancelled <span>{previous.length}</span>
            </button>
          </div>
        )}
        <div className={s.segmented} role="group" aria-label="Schedule view">
          <button aria-pressed={!calendar} onClick={() => changeView(false)}>
            <List /> List
          </button>
          <button aria-pressed={calendar} onClick={() => changeView(true)}>
            <CalendarDays /> Calendar
          </button>
        </div>
      </div>
      {isLoading ? (
        <div role="status" aria-label="Loading registrations" className={s.skeleton} />
      ) : isError ? (
        <Notice title="Could not load your registrations" retry={() => void refetch()} />
      ) : calendar ? (
        <StudentCalendarView />
      ) : !displayed.length ? (
        <Notice title={past ? 'No past or cancelled events' : 'Nothing scheduled yet'}>
          <p className={s.muted}>
            {past
              ? 'Your previous registrations will appear here.'
              : 'Register for a campus event to add it to your schedule.'}
          </p>
        </Notice>
      ) : (
        <div className={s.stack}>
          {displayed.map((reg) => (
            <RegistrationRow key={reg.id} reg={reg} />
          ))}
        </div>
      )}
    </main>
  );
}
