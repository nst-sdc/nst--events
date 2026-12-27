import s from '../../../../components/tekron/participant.module.css';
import type { Metadata } from 'next';
import { RetryLineup } from '../../../../components/tekron/TekronEventCatalog';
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
  try {
    const res = await fetch(`${getServerApiBase()}/v1/fests/tekron/events/${encodeURIComponent(slug)}`, {
      headers: { 'X-App-Version': '1.0.0', 'X-Client-Platform': 'web' },
      signal: AbortSignal.timeout(5000),
      next: { revalidate: 30 },
    });
    if (res.status === 404 || res.status === 403) return null;
    if (!res.ok) return { unavailable: true };
    return await res.json();
  } catch {
    return { unavailable: true };
  }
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
  const ev = data.event as {
    title: string;
    slug?: string;
    description?: string | null;
    location_name?: string | null;
  };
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

export default async function TekronEventPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await loadEvent(slug);
  if (data?.unavailable)
    return (
      <main>
        <div role="alert" className={s.notice}>
          <h1>Event unavailable</h1>We couldn’t load this event. <RetryLineup />
        </div>
      </main>
    );
  if (!data?.event) {
    notFound();
  }

  const event = data.event;
  const CustomView = CUSTOM_EVENT_COMPONENTS[slug];
  if (CustomView) {
    return <CustomView event={event} />;
  }

  const content = (event.content || {}) as Record<string, string | undefined>;

  const date = Number.isFinite(Date.parse(event.start_time))
    ? new Date(event.start_time).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }) + ' IST'
    : 'Date to be announced';
  const details = [
    [
      'About',
      event.description || content.overview || content.description || 'Details will be updated soon.',
    ],
    ['Rules & Eligibility', content.rules],
    ['Requirements', content.requirements],
    ['Prizes', content.prizes],
    ['Instructions', content.instructions],
    ['Contact', content.contact],
  ];
  return (
    <main>
      {data.preview && (
        <div role="status" className={s.notice}>
          Staff preview · This event is hidden from the public.
        </div>
      )}
      <div className={s.heading}>
        <div>
          <span className={s.kicker}>
            {event.registration_type === 'TEAM' ? 'Team event' : 'Solo event'}
          </span>
          <h1>{event.title}</h1>
          <p className={s.sub}>
            {date} · {event.location_name || 'Venue to be announced'}
          </p>
        </div>
      </div>
      <div className={s.split}>
        <div className={s.stack}>
          <div className={s.panel}>
            {details.map(([title, text]) =>
              typeof text === 'string' && text.trim() ? (
                <section key={title} className={s.article}>
                  <h2>{title}</h2>
                  <p>{text}</p>
                </section>
              ) : null,
            )}
          </div>
          <PublishedEventResults eventSlug={event.slug || slug} />
        </div>
        <aside aria-label="Registration">
          <RegisterPanel key={event.id} event={event} />
        </aside>
      </div>
    </main>
  );
}
