'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { tekronFetch } from '@/lib/tekron-fetch';
import { downloadReport } from '@/lib/tekron-csv';

type Duty = {
  id: string;
  title: string;
  startsAt: string;
  endsAt: string;
  venue: string | null;
  supervisorName: string;
  status: string;
  assignedName: string;
  attendance?: { status: string } | null;
};
type Task = {
  id: string;
  title: string;
  assignedTo: string;
  assigneeName: string;
  status: string;
  dueAt: string | null;
  isOverdue: boolean;
  departmentName: string | null;
};
const day = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
const clock = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
});
const panels = ['Duties', 'Deadlines', 'Workload'];
const key = 'tekron.widgets.hidden';
const card = 'rounded-xl border border-slate-800 bg-slate-900 p-4 space-y-2';

export function StaffDay({ manager }: { manager: boolean }) {
  const [duties, setDuties] = useState<Duty[] | null>(null);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [hidden, setHidden] = useState<string[]>([]);
  const [now, setNow] = useState(0);
  useEffect(() => {
    const c = new AbortController();
    let loading = false;
    const list = async (path: string, field: string) => {
      try {
        const r = await tekronFetch('/v1/staff/' + path, { signal: c.signal });
        if (!r.ok) return null;
        const data = (await r.json())[field];
        return Array.isArray(data) ? data : null;
      } catch {
        return null;
      }
    };
    const update = async () => {
      if (loading || document.hidden) return;
      loading = true;
      const [s, t] = await Promise.all([
        list('shifts?festSlug=tekron&scope=mine&status=SCHEDULED', 'shifts'),
        list('tasks?festSlug=tekron' + (manager ? '' : '&scope=mine'), 'tasks'),
      ]);
      if (!c.signal.aborted) {
        setDuties(s);
        setTasks(t);
        setNow(Date.now());
      }
      loading = false;
    };
    const first = setTimeout(() => {
      try {
        setHidden(
          (localStorage.getItem(key) ?? '')
            .split(',')
            .filter((v) => panels.includes(v)),
        );
      } catch {
        /* Preferences are optional. */
      }
      void update();
    }, 0);
    const poll = setInterval(update, 60000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      c.abort();
      document.removeEventListener('visibilitychange', update);
    };
  }, [manager]);
  function toggle(panel: string) {
    const next = hidden.includes(panel)
      ? hidden.filter((p) => p !== panel)
      : [...hidden, panel];
    setHidden(next);
    try {
      localStorage.setItem(key, next.join(','));
    } catch {
      /* In-memory preferences still apply. */
    }
  }
  const today = day.format(now);
  const shifts = duties?.filter(
    (s) =>
      s.status === 'SCHEDULED' &&
      day.format(new Date(s.startsAt)) <= today &&
      day.format(new Date(s.endsAt)) >= today,
  );
  const outstanding =
    tasks?.filter(
      (t) => t.status !== 'CANCELLED' && t.status !== 'COMPLETED',
    ) ?? [];
  const deadlines = outstanding
    .filter(
      (t) =>
        t.isOverdue || (t.dueAt && day.format(new Date(t.dueAt)) === today),
    )
    .sort((a, b) => Date.parse(a.dueAt ?? '') - Date.parse(b.dueAt ?? ''));
  const work = new Map<
    string,
    {
      name: string;
      dept: string;
      open: number;
      blocked: number;
      overdue: number;
    }
  >();
  for (const t of outstanding) {
    const id = t.assignedTo + '-' + t.departmentName;
    const row = work.get(id) ?? {
      name: t.assigneeName,
      dept: t.departmentName ?? 'General',
      open: 0,
      overdue: 0,
      blocked: 0,
    };
    row.open++;
    if (t.status === 'BLOCKED') row.blocked++;
    if (t.isOverdue) row.overdue++;
    work.set(id, row);
  }
  const summary = Array.from(work.values()).sort((a, b) => b.open - a.open);
  return (
    <section className="space-y-3" aria-label="Daily briefing">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Today at Tekron · IST</h2>
        <details>
          <summary className="cursor-pointer text-sm text-cyan-300">
            Customize this device
          </summary>
          {panels.slice(0, manager ? 3 : 2).map((panel) => (
            <label key={panel} className="mr-3 text-xs">
              <input
                type="checkbox"
                checked={!hidden.includes(panel)}
                onChange={() => toggle(panel)}
              />{' '}
              {panel}
            </label>
          ))}
        </details>
      </div>
      {!now ? (
        <p>Loading briefing…</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {!hidden.includes('Duties') && (
            <article className={card}>
              <Link
                className="font-semibold text-cyan-300"
                href="/tekron/staff/shifts"
              >
                My shifts today →
              </Link>
              {!shifts ? (
                <p>Schedule unavailable</p>
              ) : shifts.length ? (
                shifts.map((s) => (
                  <p key={s.id} className="text-sm">
                    {clock.format(new Date(s.startsAt))} · {s.title}
                    <span className="block text-xs text-slate-400">
                      {[s.venue, s.supervisorName, s.attendance?.status]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </p>
                ))
              ) : (
                <p>No shifts scheduled today</p>
              )}
            </article>
          )}
          {!hidden.includes('Deadlines') && (
            <article className={card}>
              <Link
                className="font-semibold text-amber-300"
                href="/tekron/staff/tasks"
              >
                Due today or overdue →
              </Link>
              {!tasks ? (
                <p>Tasks unavailable</p>
              ) : deadlines.length ? (
                deadlines.slice(0, 5).map((t) => (
                  <p key={t.id} className="text-sm">
                    {t.title} ·{' '}
                    {t.isOverdue
                      ? 'Overdue'
                      : t.dueAt && clock.format(new Date(t.dueAt))}{' '}
                    {manager && t.assigneeName}
                  </p>
                ))
              ) : (
                <p>No outstanding deadlines today</p>
              )}
            </article>
          )}
          {manager && !hidden.includes('Workload') && (
            <article className={card}>
              <h3 className="font-semibold">
                Workload · {tasks ? outstanding.length : '—'} open
              </h3>
              {summary.slice(0, 5).map((row) => (
                <p className="text-sm" key={row.name + '-' + row.dept}>
                  {row.name} · {row.dept} · {row.open} open · {row.blocked}{' '}
                  blocked
                </p>
              ))}
              {tasks && tasks.length >= 200 && (
                <p>Based on the first 200 tasks</p>
              )}
              <button
                disabled={!summary.length}
                className="text-xs text-cyan-300"
                onClick={() =>
                  downloadReport('workload', [
                    ['Staff', 'Department', 'Open', 'Blocked', 'Overdue'],
                    ...summary.map((r) => [
                      r.name,
                      r.dept,
                      r.open,
                      r.blocked,
                      r.overdue,
                    ]),
                  ])
                }
              >
                Export workload
              </button>
            </article>
          )}
        </div>
      )}
    </section>
  );
}
