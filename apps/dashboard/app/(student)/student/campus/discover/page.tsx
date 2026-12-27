'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams, usePathname } from 'next/navigation';
import { ArrowDown, ArrowUpRight, Compass, Eye, MapPin, Search, X } from 'lucide-react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { EVENT_TYPES, EVENT_TYPE_LABELS, type EventListItem, type EventsResponse } from '@nst/shared';
import { apiClient } from '../../../../../lib/api';
import { Modal } from '../../../../../components/ui/Modal';
import {
  DateTile,
  EventCover,
  Notice,
  Status,
  dateLabel,
  timeLabel,
} from '../../../../../components/student/events/EventUI';
import s from '../../../../../components/student/events/Events.module.css';

const categories = [{ label: 'All events', value: '' }, ...EVENT_TYPES];

function EventSearch({ initial, onSearch }: { initial: string; onSearch: (q: string) => void }) {
  const [input, setInput] = useState(initial);
  const [previous, setPrevious] = useState(initial);
  if (previous !== initial) {
    setPrevious(initial);
    if (input.trim() !== initial) setInput(initial);
  }
  useEffect(() => {
    if (input.trim() === initial) return;
    const timeout = setTimeout(() => onSearch(input.trim()), 300);
    return () => clearTimeout(timeout);
  }, [input, initial, onSearch]);
  return (
    <div className={s.search}>
      <Search />
      <input
        type="search"
        aria-label="Search campus events"
        value={input}
        placeholder="Search events, clubs or venues"
        onChange={(e) => setInput(e.target.value)}
      />
      {input && (
        <button aria-label="Clear search" onClick={() => setInput('')}>
          <X />
        </button>
      )}
    </div>
  );
}

function availability(event: EventListItem, past: boolean) {
  if (past) return 'ENDED';
  if (event.isLocked || (event.lock_state && event.lock_state !== 'UNLOCKED')) return 'LOCKED';
  if (event.registrationMode === 'NOT_REQUIRED') return 'NOT_REQUIRED';
  return event.registrationStatus;
}

export default function DiscoverPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = params.get('q') ?? '';
  const category = params.get('type') ?? '';
  const past = params.get('timeline') === 'past';
  const timeline = past ? 'past' : 'upcoming';
  const [preview, setPreview] = useState<EventListItem | null>(null);

  function update(key: string, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    const url = next.size ? pathname + '?' + next : pathname;
    if (key === 'q') router.replace(url, { scroll: false });
    else router.push(url, { scroll: false });
  }

  const result = useInfiniteQuery<EventsResponse>({
    queryKey: ['events', 'discover', query, category, timeline],
    initialPageParam: '',
    queryFn: async ({ pageParam }) => {
      const filters = new URLSearchParams({ limit: '12', filter_state: 'PUBLISHED', timeline });
      if (query) filters.set('q', query);
      if (category) filters.set('filter_event_type', category);
      if (typeof pageParam === 'string' && pageParam) filters.set('cursor', pageParam);
      return apiClient<EventsResponse>('/v1/events?' + filters);
    },
    getNextPageParam: (page) => (page.pagination?.has_more ? page.pagination.next_cursor : undefined),
  });
  const events = result.data?.pages.flatMap((page) => page.data) ?? [];
  const hasFilters = !!(query || category);
  const reset = () => router.push(past ? pathname + '?timeline=past' : pathname, { scroll: false });

  return (
    <main className={s.page}>
      <header className={`${s.bar} ${s.heading}`}>
        <div>
          <div className={s.eyebrow}>
            <Compass /> Campus events
          </div>
          <h1>Discover</h1>
        </div>
        <EventSearch initial={query} onSearch={(value) => update('q', value)} />
      </header>
      <div className={s.filters} role="group" aria-label="Event categories">
        {categories.map((type) => (
          <button
            key={type.value}
            className={s.pill}
            aria-pressed={category === type.value}
            onClick={() => update('type', type.value)}
          >
            {type.label}
          </button>
        ))}
      </div>
      <div className={s.bar}>
        <div className={s.tabs} role="group" aria-label="Event dates">
          <button className={s.tab} aria-pressed={!past} onClick={() => update('timeline', '')}>
            Upcoming
          </button>
          <button className={s.tab} aria-pressed={past} onClick={() => update('timeline', 'past')}>
            Past events
          </button>
        </div>
        <div className={s.row}>
          {hasFilters && (
            <button className={s.textLink} onClick={reset}>
              Clear filters
            </button>
          )}
          {!result.isLoading && !result.isError && (
            <small aria-live="polite">
              {events.length}
              {result.hasNextPage && '+'} {events.length === 1 ? 'event' : 'events'}
            </small>
          )}
        </div>
      </div>

      {result.isLoading ? (
        <div className={s.grid} role="status" aria-label="Loading events">
          {[1, 2, 3].map((key) => (
            <div key={key} className={s.skeleton} />
          ))}
        </div>
      ) : !events.length && result.isError ? (
        <Notice title="Could not load campus events" retry={() => void result.refetch()} />
      ) : !events.length ? (
        <Notice title={hasFilters ? 'No matching events' : past ? 'No past events yet' : 'No upcoming events yet'}>
          {hasFilters ? (
            <button className={s.button} onClick={reset}>
              Reset search and filters
            </button>
          ) : (
            <button className={s.button} onClick={() => update('timeline', past ? '' : 'past')}>
              {past ? 'See upcoming events' : 'Browse past events'}
            </button>
          )}
        </Notice>
      ) : (
        <>
          <div className={s.grid}>
            {events.map((event) => (
              <article key={event.id} className={s.card}>
                <div className={s.poster}>
                  <EventCover metadata={event.metadata} seed={event.id} />
                  <DateTile value={event.startTime} />
                  <button
                    className={s.preview}
                    aria-label={'Preview ' + event.title}
                    onClick={() => setPreview(event)}
                  >
                    <Eye />
                  </button>
                </div>
                <div className={s.cardBody}>
                  <div className={s.row}>
                    <span className={s.category}>{EVENT_TYPE_LABELS[event.eventType] ?? 'Campus event'}</span>
                    <Status value={availability(event, past)} />
                  </div>
                  <h2>
                    <Link className={s.stretch} href={`/student/events/${event.id}`}>
                      {event.title}
                      <ArrowUpRight />
                    </Link>
                  </h2>
                  <div className={s.meta}>
                    <strong>
                      {dateLabel(event.startTime)} · {timeLabel(event.startTime)}
                    </strong>
                    <small className={s.row}>
                      <MapPin />
                      {event.locationName || 'Venue to be announced'}
                    </small>
                  </div>
                </div>
              </article>
            ))}
          </div>
          {result.isFetchNextPageError && <p role="alert">Could not load the next page.</p>}
          {result.hasNextPage && (
            <button
              className={s.button}
              style={{ margin: '28px auto' }}
              disabled={result.isFetchingNextPage}
              onClick={() => void result.fetchNextPage()}
            >
              {result.isFetchingNextPage ? 'Loading…' : result.isFetchNextPageError ? 'Retry' : 'Show more events'}{' '}
              <ArrowDown />
            </button>
          )}
        </>
      )}
      {preview && (
        <Modal isOpen onClose={() => setPreview(null)} title="Event preview">
          <div className={s.poster}>
            <EventCover metadata={preview.metadata} seed={preview.id} />
          </div>
          <div className={s.stack} style={{ padding: 24 }}>
            <Status value={availability(preview, past)} />
            <h2>{preview.title}</h2>
            <p>
              {dateLabel(preview.startTime)} · {timeLabel(preview.startTime)}
              <br />
              {preview.locationName || 'Venue to be announced'}
            </p>
            <p className={s.muted}>{preview.description}</p>
            <p>
              {preview.registrationType === 'TEAM' ? 'Team event' : 'Individual event'}
              {preview.maxCapacity != null &&
                ` · ${preview.registrationCount} of ${preview.maxCapacity} ${preview.registrationType === 'TEAM' ? 'teams' : 'seats'} filled`}
            </p>
            <Link className={s.primary} href={`/student/events/${preview.id}`}>
              View event <ArrowUpRight />
            </Link>
          </div>
        </Modal>
      )}
    </main>
  );
}
