import Link from 'next/link';
import { notFound } from 'next/navigation';
import React from 'react';
import { RegisterPanel, type TekronEventSummary } from '../../../../components/tekron/RegisterPanel';

export const revalidate = 30;

const API_INTERNAL = process.env.API_INTERNAL_URL || 'http://localhost:3001';

// Registry mapping event slugs to custom hardcoded React components.
// Add bespoke per-event page components here as designs are finalized.
const CUSTOM_EVENT_COMPONENTS: Record<
  string,
  React.ComponentType<{ event: TekronEventSummary & { content?: Record<string, string> } }>
> = {};

async function loadEvent(slug: string) {
  try {
    const res = await fetch(`${API_INTERNAL}/v1/fests/tekron/events/${encodeURIComponent(slug)}`, {
      headers: { 'X-App-Version': '1.0.0', 'X-Client-Platform': 'web' },
      next: { revalidate: 30 },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

export default async function TekronEventPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const data = await loadEvent(slug);
  if (!data?.event) {
    notFound();
  }

  const event = data.event;
  const CustomView = CUSTOM_EVENT_COMPONENTS[slug];
  if (CustomView) {
    return <CustomView event={event} />;
  }

  const content = (event.content || {}) as Record<string, string | undefined>;

  return (
    <main className="min-h-screen bg-zinc-950 text-zinc-100">
      <div className="mx-auto max-w-5xl px-6 py-10">
        <Link href="/tekron" className="text-xs font-medium text-blue-400 hover:underline">
          ← Back to Tekron 3.0 Events
        </Link>

        {data.preview && (
          <div className="mt-4 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            Staff Preview Mode — this event is currently HIDDEN from the public.
          </div>
        )}

        <div className="mt-6 grid gap-8 lg:grid-cols-3">
          <div className="lg:col-span-2 space-y-6">
            <div>
              <h1 className="text-3xl font-extrabold tracking-tight text-white">{event.title}</h1>
              <p className="mt-2 text-sm text-zinc-400">
                {event.location_name || 'NST Campus'} •{' '}
                {new Date(event.start_time).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
              </p>
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">About</h2>
              <p className="mt-2 whitespace-pre-line text-sm text-zinc-200">
                {event.description || content.overview || content.description || 'Details will be updated soon.'}
              </p>
            </div>

            {content.rules && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">Rules &amp; Eligibility</h2>
                <p className="mt-2 whitespace-pre-line text-sm text-zinc-200">{content.rules}</p>
              </div>
            )}

            {content.requirements && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">Requirements</h2>
                <p className="mt-2 whitespace-pre-line text-sm text-zinc-200">{content.requirements}</p>
              </div>
            )}

            {content.prizes && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">Prizes</h2>
                <p className="mt-2 whitespace-pre-line text-sm text-zinc-200">{content.prizes}</p>
              </div>
            )}

            {content.instructions && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">Instructions</h2>
                <p className="mt-2 whitespace-pre-line text-sm text-zinc-200">{content.instructions}</p>
              </div>
            )}

            {content.contact && (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5">
                <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">Contact</h2>
                <p className="mt-2 text-sm text-zinc-200">{content.contact}</p>
              </div>
            )}
          </div>

          <div className="lg:col-span-1">
            <RegisterPanel event={event} />
          </div>
        </div>
      </div>
    </main>
  );
}
