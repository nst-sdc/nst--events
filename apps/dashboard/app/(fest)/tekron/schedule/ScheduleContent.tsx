'use client';

import { FestivalSchedule } from '../../../../components/tekron/FestivalSchedule';
import s from '../../../../components/tekron/participant.module.css';
import { usePublicSection } from '../usePublicSection';
import type { PublicSections } from '../publicSections';

export default function ScheduleContent({
  initialFest,
  initialEvents,
}: {
  initialFest: PublicSections[''] | null;
  initialEvents: PublicSections['/events'] | null;
}) {
  const schedule = usePublicSection('', initialFest);
  const lineup = usePublicSection('/events', initialEvents);
  if (!schedule.data)
    return (
      <main>
        <div className={s.notice} role="status">
          <h1>Festival schedule</h1>
          {schedule.isError && !schedule.isFetching ? (
            <>
              Unable to load the schedule.{' '}
              <button className={s.secondary} type="button" onClick={() => void schedule.refetch()}>
                Try again
              </button>
            </>
          ) : (
            'Loading schedule…'
          )}
        </div>
      </main>
    );
  const events = lineup.data?.events ?? [];
  const items = schedule.data.schedule ?? [];
  const slugByEventId = new Map<string, string>();
  const slugByTitle = new Map<string, string>();
  for (const ev of events) {
    if (!ev.slug) continue;
    slugByEventId.set(ev.id, ev.slug);
    slugByTitle.set(ev.title.trim().toLowerCase(), ev.slug);
  }

  const resolveSlug = (item: (typeof items)[number]): string | null => {
    const direct = item.eventSlug || item.event_slug;
    if (direct) return direct;
    const evId = item.eventId || item.event_id;
    if (evId && slugByEventId.has(evId)) return slugByEventId.get(evId) ?? null;
    return slugByTitle.get(item.title.trim().toLowerCase()) ?? null;
  };

  const rank = (iso: string) => (Number.isFinite(Date.parse(iso)) ? Date.parse(iso) : Infinity);
  const sessions = items
    .map((item) => ({
      id: item.id,
      title: item.title,
      startTime: item.startsAt || item.starts_at || '',
      endTime: item.endsAt || item.ends_at || null,
      locationName: item.venue || null,
      slug: resolveSlug(item),
    }))
    .sort((a, b) => rank(a.startTime) - rank(b.startTime));
  return (
    <main>
      <FestivalSchedule sessions={sessions} />
    </main>
  );
}
