import React from 'react';
import { FestivalSchedule } from '../../../../components/tekron/FestivalSchedule';
import { RetryLineup } from '../../../../components/tekron/TekronEventCatalog';
import { getServerApiBase } from '../../../../lib/api';
import s from '../../../../components/tekron/participant.module.css';

interface ScheduleItem {
  id: string;
  title: string;
  startsAt?: string;
  starts_at?: string;
  endsAt?: string;
  ends_at?: string;
  venue?: string | null;
  event_id?: string | null;
  eventId?: string | null;
  event_slug?: string | null;
  eventSlug?: string | null;
}

interface PublishedEventRef {
  id: string;
  slug?: string | null;
  title: string;
}

async function fetchData(path: string) {
  try {
    const response = await fetch(`${getServerApiBase()}/v1/fests/tekron${path}`, {
      signal: AbortSignal.timeout(5000),
      headers: { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
      next: { revalidate: 30 },
    });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export default async function TekronSchedulePage() {
  const [fest, data] = await Promise.all([fetchData(''), fetchData('/events')]);
  if (!fest)
    return (
      <main>
        <div className={s.notice} role="alert">
          <h1>Festival schedule</h1>Unable to load the schedule. <RetryLineup />
        </div>
      </main>
    );
  const events: PublishedEventRef[] = Array.isArray(data?.events) ? data.events : [];
  const items: ScheduleItem[] = Array.isArray(fest.schedule) ? fest.schedule : [];
  const slugByEventId = new Map<string, string>();
  const slugByTitle = new Map<string, string>();
  for (const ev of events) {
    if (!ev.slug) continue;
    slugByEventId.set(ev.id, ev.slug);
    slugByTitle.set(ev.title.trim().toLowerCase(), ev.slug);
  }

  const resolveSlug = (item: ScheduleItem): string | null => {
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
