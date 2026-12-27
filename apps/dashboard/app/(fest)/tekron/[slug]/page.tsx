import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import React from 'react';
import { PublishedEventResults } from '../../../../components/tekron/PublishedEventResults';
import { RegisterPanel, type TekronEventSummary } from '../../../../components/tekron/RegisterPanel';
import { getServerApiBase } from '../../../../lib/api';

export const revalidate = 30;

// Registry mapping event slugs to custom hardcoded React components.
// Add bespoke per-event page components here as designs are finalized.
const CUSTOM_EVENT_COMPONENTS: Record<
  string,
  React.ComponentType<{ event: TekronEventSummary & { content?: Record<string, string> } }>
> = {};

async function loadEvent(slug: string) {
  const res = await fetch(`${getServerApiBase()}/v1/fests/tekron/events/${encodeURIComponent(slug)}`, {
    headers: { 'X-App-Version': '1.0.0', 'X-Client-Platform': 'web' },
    next: { revalidate: 30 },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Unable to load event (HTTP ${res.status})`);
  }
  return await res.json();
}

const siteUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://events.nstsdc.org').replace(/\/$/, '');

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const data = await loadEvent(slug);
  if (!data?.event || data.preview) {
    return {
      title: 'Event Not Found',
      robots: { index: false, follow: false },
    };
  }
  const ev = data.event as { title: string; slug?: string; description?: string | null; location_name?: string | null };
  const rawDesc =
    (typeof ev.description === 'string' && ev.description.trim()) ||
    `Explore ${ev.title} at Tekron 3.0 by Newton School of Technology (NST SDC)${ev.location_name ? ` at ${ev.location_name}` : ''}.`;
  const description = rawDesc.length > 160 ? `${rawDesc.slice(0, 157)}…` : rawDesc;
  const url = `${siteUrl}/tekron/${encodeURIComponent(ev.slug || slug)}`;
  return {
    title: ev.title,
    description,
    openGraph: {
      type: 'website',
      siteName: 'NST Events',
      title: `${ev.title} | Tekron 3.0`,
      description,
      url,
    },
    twitter: {
      card: 'summary_large_image',
      title: `${ev.title} | Tekron 3.0`,
      description,
    },
  };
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
                {event.location_name || 'NST Campus'}
                {event.start_time && !Number.isNaN(Date.parse(event.start_time)) && (
                  <>
                    {' • '}
                    {new Date(event.start_time).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
                  </>
                )}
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

            <PublishedEventResults eventSlug={event.slug || slug} />
          </div>

          <div className="lg:col-span-1">
            <RegisterPanel event={event} />
          </div>
        </div>
      </div>
    </main>
  );
}
