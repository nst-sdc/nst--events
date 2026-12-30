'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { Check, Copy, Link2 } from 'lucide-react';
import type { EventMetadata } from '@nst/shared';
import s from './Events.module.css';

const zone = 'Asia/Kolkata';
const day = new Intl.DateTimeFormat('en-US', { timeZone: zone, day: '2-digit' });
const month = new Intl.DateTimeFormat('en-US', { timeZone: zone, month: 'short' });
const when = new Intl.DateTimeFormat('en-US', {
  timeZone: zone,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});
const time = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit' });

export function dateLabel(value?: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? when.format(new Date(value)) : 'Date to be announced';
}

export function timeLabel(value?: string | null) {
  return value && Number.isFinite(Date.parse(value))
    ? time.format(new Date(value)) + ' IST'
    : 'Time to be announced';
}

export function DateTile({ value }: { value?: string }) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  const date = new Date(value);
  return (
    <time dateTime={value} className={s.dateTile} aria-label={dateLabel(value)}>
      <span>{month.format(date)}</span>
      <strong>{day.format(date)}</strong>
    </time>
  );
}

export function EventCover({ metadata, seed }: { metadata?: EventMetadata | null; seed: string }) {
  const raw = metadata?.banner_url ?? metadata?.bannerUrl;
  const url = typeof raw === 'string' ? raw.trim() : '';
  const [broken, setBroken] = useState('');
  const tone = Array.from(seed).reduce((hash, letter) => hash + letter.charCodeAt(0), 0) % 5;
  return (
    <div className={s.cover} data-tone={tone} aria-hidden="true">
      {url && url !== broken ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" decoding="async" onError={() => setBroken(url)} />
      ) : (
        <div className={s.orbit} />
      )}
    </div>
  );
}

const statuses: Record<string, [string, string]> = {
  OPEN: ['Registration open', 'green'],
  REGISTERED: ['Registered', 'green'],
  CONFIRMED: ['Registered', 'green'],
  FORMING: ['Forming team', 'blue'],
  WAITLISTED: ['Waitlisted', 'amber'],
  CANCELLED: ['Cancelled', 'red'],
  UPCOMING: ['Opens soon', 'blue'],
  CLOSING_SOON: ['Closing soon', 'amber'],
  CLOSED: ['Registration closed', 'gray'],
  NOT_REQUIRED: ['No registration required', 'blue'],
  ENDED: ['Ended', 'gray'],
  LOCKED: ['Locked', 'gray'],
};
export function Status({ value, children }: { value?: string; children?: ReactNode }) {
  const [text, tone] = statuses[value ?? ''] ?? ['View details', 'gray'];
  return (
    <span className={s.status} data-tone={tone}>
      {children ?? text}
    </span>
  );
}

export function CopyButton({ teamId }: { teamId?: string }) {
  const [result, setResult] = useState<'ok' | 'error'>();
  useEffect(() => {
    if (!result) return;
    const timeout = setTimeout(() => setResult(undefined), 3000);
    return () => clearTimeout(timeout);
  }, [result]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(teamId ?? window.location.href);
      setResult('ok');
    } catch {
      setResult('error');
    }
  }
  return (
    <>
      <button type="button" className={s.button} onClick={copy} aria-live="polite">
        {result === 'ok' ? <Check /> : teamId ? <Copy /> : <Link2 />}
        {result === 'ok' ? 'Copied' : teamId ? 'Copy team ID' : 'Copy link'}
      </button>
      {result === 'error' && (
        <small role="alert">
          {teamId ? 'Select the ID to copy it manually.' : 'Copy the link from your address bar.'}
        </small>
      )}
    </>
  );
}

export function Notice({ title, children, retry }: { title: string; children?: ReactNode; retry?: () => void }) {
  return (
    <div className={s.notice} role={retry ? 'alert' : 'status'}>
      <h2>{title}</h2>
      {children}
      {retry && (
        <button className={s.button} onClick={retry}>
          Retry
        </button>
      )}
    </div>
  );
}
