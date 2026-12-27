'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { ArrowDown, ArrowUpRight, CalendarDays, MapPin } from 'lucide-react';
import s from './landing.module.css';

import { eras, useEra } from './useEra';

// The festival lockup uses a live local clock in the O.
function Wordmark() {
  const [time, setTime] = useState<Date | null>(null);
  React.useEffect(() => {
    const tick = () => setTime(new Date());
    tick();
    const timer = window.setInterval(tick, 15000);
    return () => window.clearInterval(timer);
  }, []);
  const minute = time?.getMinutes() ?? 10;
  const hour = time?.getHours() ?? 10;
  return (
    <span className={s.wordmark} aria-hidden="true">
      TEKR
      <span>
        O
        <svg viewBox="-50 -50 100 100">
          <path d="M0 0V-21" transform={`rotate(${minute * 6})`} />
          <path d="M0 0V-14" transform={`rotate(${hour * 30 + minute / 2})`} />
          <circle r="3" />
        </svg>
      </span>
      N
    </span>
  );
}

export function EraHero({ name, dates, venue }: { name: string; dates: string | null; venue: string }) {
  const [selected, select] = useEra();
  const brand = /^tekron(?:\s*([\d.]+))?$/i.exec(name.trim());
  return (
    <section aria-label="Festival overview" className={s.hero}>
      <div className={s.sky} aria-hidden="true">
        {eras.map(({ id }, i) => (
          <picture key={id} data-scene={id}>
            <source media="(max-width:740px)" srcSet={`/tekron/eras/${id}-mobile.webp`} />
            <img src={`/tekron/eras/${id}.webp`} alt="" fetchPriority={i === 0 ? 'high' : 'low'} />
          </picture>
        ))}
        <div className={s.dust}>
          {Array.from({ length: 22 }, (_, i) => (
            <i
              key={i}
              style={{
                left: ((i * 37) % 100) + '%',
                top: ((i * 29) % 82) + '%',
                animationDelay: -(i % 9) + 's',
                animationDuration: 5 + (i % 6) + 's',
              }}
            />
          ))}
        </div>
      </div>
      <div className={s.stage}>
        <div className={s.intro}>
          <p className={s.present}>A Journey Through Time</p>
          <h1>
            {brand ? (
              <>
                <span className="sr-only">{name}</span>
                <Wordmark />
                {brand[1] && (
                  <span aria-hidden="true" className={s.edition}>
                    <i />
                    {brand[1]}
                    <i />
                  </span>
                )}
              </>
            ) : (
              name
            )}
          </h1>
          <div className={s.info}>
            {dates && (
              <span>
                <CalendarDays />
                {dates}
              </span>
            )}
            <span>
              <MapPin />
              {venue}
            </span>
          </div>
          <div className={s.actions}>
            <a className={s.gold} href="#events">
              Explore events <ArrowDown />
            </a>
            <Link className={s.outline} href="/tekron/schedule">
              View schedule <ArrowUpRight />
            </Link>
          </div>
        </div>
      </div>
      <div
        className={s.chooser}
        role="group"
        aria-label="Choose your era"
        onKeyDown={(e) => {
          if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !['1', '2', '3'].includes(e.key))
            return;
          const index = Number(e.key) - 1;
          select(index);
          e.currentTarget.querySelectorAll('button')[index]?.focus();
        }}
      >
        <p className={s.legend}>
          <i />
          Choose your era
          <i />
        </p>
        <div className={s.choices}>
          {eras.map(({ id, name, year }, i) => (
            <button
              key={id}
              type="button"
              aria-label={name}
              aria-pressed={selected === i}
              onClick={() => select(i)}
              style={{ backgroundImage: `url(/tekron/eras/${id}-preview.webp)` }}
            >
              <span>
                <small>{year}</small>
                {name.slice(0, name.lastIndexOf(' '))}{' '}
                <span className={s.lastWord}>{name.slice(name.lastIndexOf(' ') + 1)}</span>
              </span>
              <i aria-hidden="true">{i + 1}</i>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
