'use client';

import Link from 'next/link';
import { useId } from 'react';
import { ArrowDown, CalendarDays, ChevronLeft, ChevronRight, MapPin, Sparkle } from 'lucide-react';
import { eras, useEra } from './useEra';
import s from './landing.module.css';

// Keep the title sharp at every width. The concentric O echoes the portals in the artwork.
function Wordmark({ version }: { version?: string }) {
  const id = useId();
  return (
    <span className={s.wordmark} aria-hidden="true">
      <svg viewBox="0 0 615 104" fill={`url(#${id})`}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop stopColor="white" />
            <stop offset=".54" stopColor="var(--highlight)" />
            <stop offset="1" stopColor="var(--accent)" />
          </linearGradient>
        </defs>
        <path d="M0 4H98L87 23H58V100H37V23H0Z" />
        <path d="M108 4H193L182 23H97ZM97 42H180L169 60H118V81H193L182 100H97Z" />
        <path d="M204 4H225V43H235L270 4H297L254 51L299 100H270L235 62H225V100H204Z" />
        <path
          fillRule="evenodd"
          d="M306 4H379L395 20V54L379 69H373L401 100H373L345 69H327V100H306ZM327 23V50H369L374 45V28L369 23Z"
        />
        <path
          fillRule="evenodd"
          d="M457 2a50 50 0 1 1 0 100a50 50 0 1 1 0-100M457 19a33 33 0 1 0 0 66a33 33 0 1 0 0-66"
        />
        <g transform="translate(457 52)">
          <circle r="28" fill="none" stroke="currentColor" strokeDasharray="1.2 4.3" />
          <path d="M0-29L4-4L20 0L4 4L0 29L-4 4L-20 0L-4-4Z" />
        </g>
        <path d="M519 100V4H539L594 68V4H615V100H595L540 36V100Z" />
      </svg>
      {version && <sup>{version}</sup>}
    </span>
  );
}

export function EraHero({
  name,
  dates,
  venue,
}: {
  name: string;
  dates: string | null;
  venue: string;
}) {
  const [selected, select] = useEra();
  const brand = /^tekron(?:\s*([\d.]+))?$/i.exec(name.trim());
  const scene = eras[selected];
  const step = (delta: number) => (selected + delta + eras.length) % eras.length;
  return (
    <section aria-label="Festival overview" className={s.hero}>
      <div className={s.sky} aria-hidden="true">
        <picture key={scene.id}>
          <source media="(max-width: 760px)" srcSet={`/tekron/portals/${scene.id}-compact.webp`} />
          <img src={`/tekron/portals/${scene.id}.webp`} alt="" fetchPriority="high" />
        </picture>
      </div>
      <div className={s.stage}>
        <div className={s.intro}>
          <p className={s.present}>
            <Sparkle aria-hidden="true" />
            Newton School of Technology presents
          </p>
          <h1>
            {brand ? (
              <>
                <span className="sr-only">{name}</span>
                <Wordmark version={brand[1]} />
              </>
            ) : (
              name
            )}
          </h1>
          <p className={s.tagline}>A Journey Through Time</p>
          <div className={s.info}>
            {dates && (
              <span>
                <CalendarDays aria-hidden="true" />
                {dates}
              </span>
            )}
            <span>
              <MapPin aria-hidden="true" />
              {venue}
            </span>
          </div>
          <div className={s.actions}>
            <a className={s.gold} href="#events">
              Explore events <ArrowDown aria-hidden="true" />
            </a>
            <Link className={s.outline} href="/tekron/schedule">
              <CalendarDays aria-hidden="true" /> View schedule
            </Link>
          </div>
        </div>
      </div>
      <div className={s.chooser}>
        <div className={s.legend}>
          <span>Choose your era</span>
          <span className={s.index} aria-live="polite">
            <span className="sr-only">{scene.name}, era </span>0{selected + 1} <i /> 03
          </span>
        </div>
        <div
          role="group"
          aria-label="Choose your era"
          className={s.choices}
          onKeyDown={(e) => {
            if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return;
            const index =
              e.key === 'ArrowRight'
                ? step(1)
                : e.key === 'ArrowLeft'
                  ? step(-1)
                  : ['1', '2', '3'].includes(e.key)
                    ? Number(e.key) - 1
                    : -1;
            if (index < 0) return;
            e.preventDefault();
            select(index);
            e.currentTarget.querySelectorAll('button')[index]?.focus();
          }}
        >
          {eras.map(({ id, name, year }, i) => (
            <button
              key={id}
              type="button"
              aria-label={name}
              aria-pressed={selected === i}
              onClick={() => select(i)}
            >
              <span
                className={s.thumb}
                style={{ backgroundImage: `url(/tekron/portals/${id}-thumb.webp)` }}
              />
              <span>
                <small>{year}</small>
                {name}
              </span>
              <Sparkle aria-hidden="true" />
            </button>
          ))}
        </div>
        <div className={s.arrows}>
          <button type="button" aria-label="Previous era" onClick={() => select(step(-1))}>
            <ChevronLeft />
          </button>
          <button type="button" aria-label="Next era" onClick={() => select(step(1))}>
            <ChevronRight />
          </button>
        </div>
      </div>
    </section>
  );
}
