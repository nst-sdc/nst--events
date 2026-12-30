'use client';
import React, { use, useState } from 'react';
import Link from 'next/link';
import {
  useWorkspace,
  gateLink,
  refreshWorkspace,
  type DutyEvent,
} from '@/components/tekron/staff/workspace';
import { base, staffTools } from '@/components/tekron/staff/tools';
import { EventStaffManager } from '@/components/tekron/EventStaffManager';
import { tekronFetch } from '@/lib/tekron-fetch';
import { toISOOrNull, toLocalInput } from '@/lib/tekron-time';

function Schedule({ event }: { event: DutyEvent }) {
  const [original, reset] = useState(event);
  const [preview, review] = useState<string[][] | null>(null);
  const [message, report] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const startTime = toISOOrNull(String(form.get('start')));
    const endTime = toISOOrNull(String(form.get('end')));
    if (!startTime || !endTime || startTime >= endTime) return report('End must be after start.');
    const registrationStartTime = toISOOrNull(String(form.get('opens')));
    const registrationEndTime = toISOOrNull(String(form.get('closes')));
    if (
      registrationStartTime &&
      registrationEndTime &&
      registrationStartTime >= registrationEndTime
    )
      return report('Registration must close after it opens.');
    if (!preview) {
      const changes = [
        ['Start', toLocalInput(original.start), toLocalInput(startTime)],
        ['End', toLocalInput(original.end), toLocalInput(endTime)],
        [
          'Registration opens',
          toLocalInput(original.registrationStart),
          toLocalInput(registrationStartTime),
        ],
        [
          'Registration closes',
          toLocalInput(original.registrationEnd),
          toLocalInput(registrationEndTime),
        ],
      ].filter(([, before, after]) => before !== after);
      if (!changes.length) return report('Choose a new time before reviewing.');
      review(changes);
      return report(
        changes.some(([label]) => label === 'Start' || label === 'End')
          ? 'Saving will notify affected participants and staff.'
          : 'Only registration hours will change. No event time notification will be sent.',
      );
    }
    setBusy(true);
    try {
      const r = await tekronFetch('/v1/staff/events/' + event.id + '/timings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startTime,
          endTime,
          registrationStartTime,
          registrationEndTime,
          reason: form.get('reason'),
          revision: original.revision,
        }),
      });
      const data = await r.json();
      if (!r.ok) {
        if (r.status === 409) await refreshWorkspace();
        return report(data.detail || 'Schedule could not be saved.');
      }
      review(null);
      report(
        'Saved. Notifications queued for ' +
          data.notifiedParticipants +
          ' participants and ' +
          data.notifiedStaff +
          ' staff.',
      );
      await refreshWorkspace();
    } catch {
      report('Could not confirm the update. Reload before retrying.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      key={original.revision}
      onChange={() => {
        review(null);
        report('');
      }}
      onSubmit={save}
      className="space-y-4"
    >
      <h2>Change schedule · IST</h2>
      <p>
        Currently {toLocalInput(event.start).replace('T', ' ')} –{' '}
        {toLocalInput(event.end).replace('T', ' ')}
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--sub)]">
          <span>Start</span>
          <input
            name="start"
            type="datetime-local"
            required
            className="w-full"
            defaultValue={toLocalInput(original.start)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--sub)]">
          <span>End</span>
          <input
            name="end"
            type="datetime-local"
            required
            className="w-full"
            defaultValue={toLocalInput(original.end)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--sub)]">
          <span>Registration opens</span>
          <input
            type="datetime-local"
            name="opens"
            required={!!original.registrationStart}
            className="w-full"
            defaultValue={toLocalInput(original.registrationStart)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--sub)]">
          <span>Registration closes</span>
          <input
            type="datetime-local"
            name="closes"
            required={!!original.registrationEnd}
            className="w-full"
            defaultValue={toLocalInput(original.registrationEnd)}
          />
        </label>
        <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--sub)] sm:col-span-2">
          <span>Reason for change</span>
          <input
            name="reason"
            aria-label="Reason"
            placeholder="Briefly explain why the schedule is changing…"
            required
            minLength={3}
            className="w-full"
          />
        </label>
      </div>
      {preview && (
        <section
          aria-label="Schedule changes"
          className="rounded-lg border border-[var(--rule)] p-3"
        >
          <h3 className="font-semibold">Review changes · IST</h3>
          {preview.map(([label, before, after]) => (
            <p key={label} className="mt-2 text-sm">
              <strong>{label}</strong> · {before.replace('T', ' ') || 'Unset'} →{' '}
              {after.replace('T', ' ')}
            </p>
          ))}
        </section>
      )}
      <button disabled={busy || event.revision !== original.revision} className="tk-outline">
        {preview
          ? preview.some(([label]) => label === 'Start' || label === 'End')
            ? 'Save and notify'
            : 'Save registration hours'
          : 'Review timing changes'}
      </button>
      {event.revision !== original.revision && (
        <button
          type="button"
          onClick={() => {
            reset(event);
            review(null);
            report('');
          }}
        >
          Use latest schedule
        </button>
      )}
      <p role="status">{message}</p>
    </form>
  );
}
export default function EventWorkspace({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);
  const data = useWorkspace();
  const [tab, select] = useState('Overview');
  const event = data?.events.find((e) => e.id === eventId);
  if (!event || !data)
    return (
      <p role="alert">
        Event unavailable in your current scope. <Link href={base}>Back to Home</Link>
      </p>
    );
  const allowed = staffTools(data).map((t) => t.href);
  const list: [string, string, boolean][] = [
    ['Participants', 'desk', event.desk],
    ['Gate', 'checkin', event.scan],
    ['Kits', 'checkin', event.kit],
    ['Shifts', 'shifts', true],
    ['Tasks', 'tasks', true],
    ['Incidents', 'incidents', true],
    ['Results', 'results', event.desk],
    ['Payments', 'payments', event.desk],
    ['Activity', 'audit', event.desk],
  ];
  const canAssign = !!data.caps['staff.manage_dept'] && event.desk;
  return (
    <main className="tk-home-grid">
      <header className="tk-banner">
        <span>
          {event.department} · {event.visibility}
        </span>
        <h1>{event.title}</h1>
        <p>
          {event.venue} · {toLocalInput(event.start).replace('T', ' ')} IST
        </p>
      </header>
      <nav className="tk-launch" aria-label="Event tools">
        {['Overview', ...(event.desk ? ['Schedule'] : []), ...(canAssign ? ['Staff'] : [])].map(
          (k) => (
            <button
              key={k}
              className="tk-outline"
              aria-pressed={tab === k}
              onClick={() => select(k)}
            >
              {k}
            </button>
          ),
        )}
        {list
          .filter(([label, k, ok]) => ok && (label === 'Kits' || allowed.includes(base + '/' + k)))
          .map(([label, k]) => (
            <Link
              key={label}
              href={
                k === 'checkin'
                  ? gateLink(event, label === 'Kits')
                  : base + '/' + k + '?eventId=' + eventId
              }
            >
              {label} ↗
            </Link>
          ))}
      </nav>
      {tab === 'Overview' && (
        <section className="tk-stats">
          {[
            ['Registration', event.registrationState ?? '—'],
            ['Registered', event.registrations + (event.capacity ? ' / ' + event.capacity : '')],
            ['Absent', event.absent ?? 0],
            ...(event.desk ? [['Admitted', event.checked]] : []),
            ['Scheduled staff', event.scheduled],
            ['Present staff', event.present],
          ].map(([key, count]) => (
            <div className="tk-stat" key={key}>
              {key}
              <strong>{count}</strong>
            </div>
          ))}
        </section>
      )}
      {tab === 'Schedule' && event.desk && (
        <section className="tk-panel">
          <Schedule event={event} />
        </section>
      )}
      {tab === 'Staff' && canAssign && <EventStaffManager festId={data.id} events={[event]} />}
    </main>
  );
}
