'use client';
import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { ArrowUpRight, ChevronRight, Clock3, RefreshCw, ScanLine } from 'lucide-react';
import { SignalArt } from '@/components/tekron/staff/Overview';
import { base, staffTools } from '@/components/tekron/staff/tools';
import {
  useWorkspace,
  primaryDuty,
  gateLink,
  refreshWorkspace,
} from '@/components/tekron/staff/workspace';
import { StaffDay } from '@/components/tekron/StaffDay';
import { downloadReport } from '@/lib/tekron-csv';

const time = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'Asia/Kolkata',
});
export default function StaffHome() {
  const data = useWorkspace();
  const [now, setNow] = useState(0);
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [mode, setMode] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    function route() {
      const key = location.hash.slice(1);
      const paths: Record<string, string> = {
        support: 'support',
        roster: 'roster',
        volunteers: 'roster#assignments',
      };
      if (paths[key]) location.replace(base + '/' + paths[key]);
      else if (/^event-[a-z0-9-]+$/i.test(key)) location.replace(base + '/events/' + key.slice(6));
      else if (key === 'events') document.getElementById(key)?.scrollIntoView();
    }
    route();
    const tick = () => setNow(Date.now());
    const start = setTimeout(tick, 0),
      timer = setInterval(tick, 30000);
    window.addEventListener('hashchange', route);
    return () => {
      clearInterval(timer);
      clearTimeout(start);
      window.removeEventListener('hashchange', route);
    };
  }, []);
  if (!data) return null;
  const { caps, events } = data;
  const tools = staffTools(data);
  const allowed = (key: string) => tools.some((t) => t.href === base + '/' + key);
  const manager = !!(caps['fest.ops'] || caps['dept.ops']);
  const current =
    mode ||
    (now < Date.parse(data.starts)
      ? 'Preparation'
      : now > Date.parse(data.ends)
        ? 'Post-event'
        : 'Event day');
  const duty = primaryDuty(events, now);
  const selected = events.filter((e) => !dept || e.department === dept);
  const shown = selected.filter((e) =>
    (e.title + ' ' + e.venue).toLowerCase().includes(q.trim().toLowerCase()),
  );
  const action = tools.find((t) =>
    ['/judging', '/mentor', '/hackday', '/hackathon'].some((k) => t.href === base + k),
  );
  const metrics: [string, number, string][] = [];
  if (allowed('tasks'))
    metrics.push(
      ['My open tasks', data.tasks, 'tasks'],
      ['Critical incidents', data.incidents, 'incidents'],
      ['Open requests', data.requests, 'operations'],
    );
  if (allowed('support')) metrics.push(['Support tickets', data.tickets, 'support']);
  const shortcuts =
    current === 'Post-event'
      ? ['results', 'payments', 'refunds', 'audit', 'support']
      : current === 'Preparation'
        ? ['roster', 'events', 'shifts', 'tasks', 'hackathon', 'operations']
        : ['checkin', 'checkin?mode=swag', 'desk', 'incidents', 'operations', 'shifts', 'hackday'];
  const title =
    !manager && duty
      ? duty.title
      : manager
        ? caps['fest.ops']
          ? 'Festival briefing'
          : 'Department briefing'
        : allowed('tasks')
          ? 'My day'
          : (action?.title ?? 'My workspace');
  return (
    <main className="tk-home">
      <div className="tk-home-grid">
        <section className="tk-banner">
          <SignalArt />
          <span>
            <i />
            Tekron 3.0 <em />
            {now ? time.format(now) + ' IST' : 'Staff'}
          </span>
          <h1>{title}</h1>
          {duty && !manager && (
            <p>
              {duty.venue || duty.department} · {time.format(Date.parse(duty.start))} IST
            </p>
          )}
          <div className="tk-actions">
            {duty && (
              <Link className="tk-go" href={gateLink(duty)}>
                <ScanLine size={16} />
                {duty.scan ? 'Start scanning' : 'Issue kits'}
              </Link>
            )}
            {!duty && action && !allowed('tasks') && (
              <Link className="tk-go" href={action.href}>
                Open {action.title}
                <ArrowUpRight size={16} />
              </Link>
            )}
            {manager && (
              <select aria-label="Festival view" value={mode} onChange={(e) => setMode(e.target.value)}>
                <option value="">Auto · {current}</option>
                {['Preparation', 'Event day', 'Post-event'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await refreshWorkspace();
                } finally {
                  setBusy(false);
                }
              }}
            >
              <RefreshCw size={16} />
              {busy ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
        </section>
        <nav className="tk-launch" aria-label="Quick actions">
          {shortcuts.filter(allowed).map((k) => {
            const t = tools.find((t) => t.href === base + '/' + k)!;
            return (
              <Link key={k} href={t.href}>
                <t.icon size={16} />
                {t.title}
              </Link>
            );
          })}
        </nav>
        {!!metrics.length && (
          <section className="tk-stats">
            {metrics.map(([label, n, key]) => (
              <Link className="tk-stat" key={key} href={base + '/' + key}>
                <div>
                  {label}
                  <ArrowUpRight size={16} />
                </div>
                <strong>{n}</strong>
                <small>{key === 'tasks' ? 'Assigned to me' : 'Across my scope'}</small>
              </Link>
            ))}
          </section>
        )}
        {allowed('tasks') && <StaffDay manager={manager} />}
        {(events.length > 0 || manager) && (
          <section id="events" className="tk-panel">
            <header>
              <h2>{manager ? 'Event coverage' : 'My events'}</h2>
              <button
                className="tk-outline"
                disabled={!shown.length}
                onClick={() =>
                  downloadReport('coverage', [
                    [
                      'Event',
                      'Department',
                      'Venue',
                      'Start',
                      'Registered',
                      'Admitted',
                      'Scheduled',
                      'Present',
                    ],
                    ...shown.map((e) => [
                      e.title,
                      e.department,
                      e.venue,
                      e.start,
                      e.registrations,
                      e.desk ? e.checked : '',
                      e.scheduled,
                      e.present,
                    ]),
                  ])
                }
              >
                Export CSV
              </button>
            </header>
            <div className="tk-filters">
              <input
                aria-label="Find an event or venue"
                placeholder="Search events or venues"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <select aria-label="Department" value={dept} onChange={(e) => setDept(e.target.value)}>
                <option value="">All departments</option>
                {Array.from(new Set(events.map((e) => e.department))).map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </select>
            </div>
            {manager && (
              <p>
                {selected.length} events ·{' '}
                {selected.filter((e) => !e.scheduled && Date.parse(e.end) > now).length} without
                scheduled staff · {selected.reduce((n, e) => n + e.registrations, 0)} registrations
              </p>
            )}
            {shown.map((e) => (
              <Link className="tk-duty" key={e.id} href={base + '/events/' + e.id}>
                <span>
                  <b>{e.title}</b>
                  <small>
                    <Clock3 size={13} /> {time.format(Date.parse(e.start))} IST ·{' '}
                    {e.venue || e.department}
                  </small>
                </span>
                {manager && (
                  <span className="tk-coverage" data-gap={!e.scheduled}>
                    {e.scheduled
                      ? e.present + ' present · ' + e.scheduled + ' scheduled'
                      : 'No shifts scheduled'}
                  </span>
                )}
                <ChevronRight size={16} />
              </Link>
            ))}
            {!shown.length && <p>No events in this view.</p>}
          </section>
        )}
      </div>
    </main>
  );
}
