import Link from 'next/link';
import React from 'react';

const API_INTERNAL =
  process.env.API_INTERNAL_URL ||
  process.env.NEXT_PUBLIC_API_URL ||
  'http://localhost:3001';

interface ScheduleItem {
  id: string;
  title: string;
  startsAt?: string;
  starts_at?: string;
  endsAt?: string;
  ends_at?: string;
  venue?: string | null;
}

async function fetchPublishedSchedule(): Promise<ScheduleItem[]> {
  try {
    const res = await fetch(`${API_INTERNAL}/v1/fests/tekron`, {
      headers: { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
      next: { revalidate: 30 },
    });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.schedule) ? data.schedule : [];
  } catch {
    return [];
  }
}

export default async function TekronSchedulePage() {
  const items = await fetchPublishedSchedule();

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
      <div className="border-b border-zinc-800 pb-6">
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

      {items.length === 0 ? (
        <div className="mt-8 rounded-xl border border-zinc-800 bg-[#0b0f19] p-8 text-center">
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
              <div className="mt-3 divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-[#0b0f19]">
                {dayItems.map((item) => {
                  const start = item.startsAt || item.starts_at;
                  const end = item.endsAt || item.ends_at;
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
                        <p className="font-semibold text-white">{item.title}</p>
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
