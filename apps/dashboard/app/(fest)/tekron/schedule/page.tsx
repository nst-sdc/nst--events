import Link from 'next/link';
import React from 'react';
import { ScheduleExportButton } from '../../../../components/tekron/ScheduleExportButton';
import { getServerApiBase } from '../../../../lib/api';
import type { TekronICSEvent } from '../../../../lib/tekron-ics';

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

async function fetchScheduleAndEvents(): Promise<{
  items: ScheduleItem[];
  events: PublishedEventRef[];
}> {
  try {
    const apiBase = getServerApiBase();
    const headers = { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' };
    const [festRes, eventsRes] = await Promise.all([
      fetch(`${apiBase}/v1/fests/tekron`, { headers, next: { revalidate: 30 } }),
      fetch(`${apiBase}/v1/fests/tekron/events`, { headers, next: { revalidate: 30 } }),
    ]);
    const festData = festRes.ok ? await festRes.json() : null;
    const eventsData = eventsRes.ok ? await eventsRes.json() : null;
    return {
      items: Array.isArray(festData?.schedule) ? festData.schedule : [],
      events: Array.isArray(eventsData?.events) ? eventsData.events : [],
    };
  } catch {
    return { items: [], events: [] };
  }
}

export default async function TekronSchedulePage() {
  const { items, events } = await fetchScheduleAndEvents();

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

  const icsEvents: TekronICSEvent[] = [];
  for (const item of items) {
    const startTime = item.startsAt || item.starts_at;
    if (!startTime) continue;
    icsEvents.push({
      id: item.id,
      title: item.title,
      startTime,
      endTime: item.endsAt || item.ends_at || null,
      locationName: item.venue || null,
    });
  }

  const byDay = new Map<string, ScheduleItem[]>();
  for (const item of items) {
    const rawStart = item.startsAt || item.starts_at;
    const dayKey = rawStart
      ? new Date(rawStart).toLocaleDateString('en-IN', {
          weekday: 'long',
          day: 'numeric',
          month: 'short',
          timeZone: 'Asia/Kolkata',
        })
      : 'Schedule';
    const existing = byDay.get(dayKey) ?? [];
    existing.push(item);
    byDay.set(dayKey, existing);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800 pb-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
            Tekron 3.0
          </p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
            Festival Schedule
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Published sessions, competitions, and workshops in IST.
          </p>
        </div>
        <ScheduleExportButton events={icsEvents} />
      </div>

      {items.length === 0 ? (
        <div className="mt-8 rounded-xl border border-zinc-800 bg-[var(--tekron-surface)] p-8 text-center">
          <p className="text-sm text-zinc-300">
            The published schedule will appear here once finalized by the Tekron team.
          </p>
          <Link
            href="/tekron"
            className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
          >
            Explore Events →
          </Link>
        </div>
      ) : (
        <div className="mt-8 space-y-10">
          {Array.from(byDay.entries()).map(([day, dayItems]) => (
            <section key={day}>
              <h2 className="text-lg font-bold text-blue-400">{day}</h2>
              <div className="mt-3 divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-[var(--tekron-surface)]">
                {dayItems.map((item) => {
                  const start = item.startsAt || item.starts_at;
                  const end = item.endsAt || item.ends_at;
                  const slug = resolveSlug(item);
                  const fmt = (iso?: string) =>
                    iso
                      ? new Date(iso).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          timeZone: 'Asia/Kolkata',
                        })
                      : '';
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div>
                        {slug ? (
                          <Link
                            href={`/tekron/${slug}`}
                            className="font-semibold text-white hover:text-blue-400 hover:underline"
                          >
                            {item.title}
                          </Link>
                        ) : (
                          <p className="font-semibold text-white">{item.title}</p>
                        )}
                        <p className="text-xs text-zinc-400">
                          {item.venue || 'NST Campus'}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-md bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-300">
                        {fmt(start)}
                        {end ? ` – ${fmt(end)}` : ''} IST
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}
