'use client';

import React, { useState, useEffect } from 'react';
import { useWorkspace } from '@/components/tekron/staff/workspace';
import { QRCodeSVG } from 'qrcode.react';
import { tekronFetch } from '@/lib/tekron-fetch';
import { tekronFestId, staffVisibility, type StaffVisibility } from '@/lib/tekron-staff';
import { downloadReport } from '@/lib/tekron-csv';

type EventRow = {
  id: string;
  title: string;
  slug: string | null;
  fest_visibility?: StaffVisibility;
};
type Row = {
  kit?: string | null;
  payment?: string | null;
  certificates?: number;
  tickets?: number;
  id: string;
  name: string;
  team: string;
  ticket: string;
  status: string;
  checked: string | null;
  gate: string;
  meal: boolean;
  exited: boolean;
  capacity: number | null;
  position: number | null;
  canPromote: boolean;
  review: string;
  reason: string;
  requestedByMe: boolean;
};
const input =
  'rounded-lg border border-slate-700 bg-slate-900 p-2 text-sm hover:border-cyan-600 disabled:opacity-50';
const actions = {
  REQUEST_BLOCK: 'Request entry restriction',
  APPROVE_BLOCK: 'Approve restriction',
  CLEAR_BLOCK: 'Clear restriction',
  RESEND: 'Resend confirmation',
  EXIT: 'Record exit',
  MEAL: 'Redeem meal',
  PROMOTE: 'Promote from waitlist',
};
type Action = keyof typeof actions;

export default function Desk() {
  const session = useWorkspace();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [id, setId] = useState('');
  const [message, setMessage] = useState('Loading events…');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    async function fetchEvents() {
      try {
        if (session) {
          const allowed = session.events
            .filter((e) => e.desk)
            .map((e) => ({
              id: e.id,
              title: e.title,
              slug: e.slug ?? null,
              start_time: e.start,
              fest_visibility: e.visibility,
            }));
          const requested = new URLSearchParams(window.location.search).get('eventId');
          if (!active) return;
          setEvents(allowed);
          setId((current) => current || requested || allowed[0]?.id || '');
          setMessage(allowed.length ? '' : 'No authorised participant desks.');
          return;
        }
        const fest = await tekronFestId();
        const r = await tekronFetch('/v1/staff/events?festId=' + encodeURIComponent(fest));
        if (!r.ok) throw new Error();
        const { events } = await r.json();
        if (!active) return;
        setEvents(events ?? []);
        const requested = new URLSearchParams(window.location.search).get('eventId');
        setId(requested ?? events?.[0]?.id ?? '');
        setMessage(events?.length ? '' : 'No events available.');
      } catch {
        if (active) setMessage('Unable to load events. Check access or reload.');
      }
    }
    void fetchEvents();
    return () => {
      active = false;
    };
  }, [session]);
  const event = events.find((e) => e.id === id);
  return (
    <main className="bg-slate-950 px-4 py-8 text-slate-100">
      <div className="mx-auto max-w-6xl space-y-5">
        <h1 className="text-2xl font-bold">Participant desk</h1>
        {message ? (
          <p>{message}</p>
        ) : (
          <select
            className={input + ' max-w-full'}
            disabled={busy}
            aria-label="Event"
            value={id}
            onChange={(e) => setId(e.target.value)}
          >
            {!event && <option value={id}>Choose an available event</option>}
            {events.map((e) => (
              <option key={e.id} value={e.id}>
                {e.title}
              </option>
            ))}
          </select>
        )}
        {id && !event && <p role="alert">Participant desk unavailable for this event.</p>}
        {event && <Participants key={id} event={event} busy={busy} setBusy={setBusy} />}
      </div>
    </main>
  );
}

function Participants({
  event,
  busy,
  setBusy,
}: {
  event: EventRow;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const canScan = useWorkspace()?.events.some((e) => e.id === event.id && e.scan);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [q, setQ] = useState(() => new URLSearchParams(window.location.search).get('q') ?? '');
  const [filter, setFilter] = useState('');
  const [reason, setReason] = useState('');
  const [limit, setLimit] = useState(50);
  const [page, setPage] = useState(1);
  const [synced, sync] = useState('');
  const [summary, setSummary] = useState<{
    registered: number;
    admitted: number;
    inside: number;
    total: number;
    capacity: number | null;
    firstWaiting: string | null;
    gates: Record<string, number> | null;
    teams: Record<string, { total: number; present: number }> | null;
  } | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: Action } | null>(null);
  const path = '/v1/staff/events/' + encodeURIComponent(event.id) + '/desk';
  useEffect(() => {
    const c = new AbortController();
    let loading = false;
    async function load() {
      if (loading) return;
      loading = true;
      try {
        const params = new URLSearchParams({ page: String(page), q: q.trim(), filter });
        const res = await tekronFetch(path + '?' + params, { signal: c.signal });
        if (!res.ok) throw new Error();
        const list = await res.json();
        if (!c.signal.aborted) {
          sync(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
          setRows(Array.isArray(list) ? list : list.rows);
          setSummary(Array.isArray(list) ? null : list);
          setError('');
        }
      } catch {
        if (!c.signal.aborted) {
          setRows(null);
          setSummary(null);
          setError('Participant list unavailable. SRC or department head access required.');
        }
      } finally {
        loading = false;
      }
    }
    const first = setTimeout(() => void load(), 200);
    const timer = setInterval(() => {
      if (!document.hidden && navigator.onLine) void load();
    }, 30000);
    return () => {
      c.abort();
      clearInterval(timer);
      clearTimeout(first);
    };
  }, [revision, path, q, filter, page]);
  async function perform(id: string, action: Action) {
    if (busy) return;
    setBusy(true);
    setConfirm(null);
    try {
      const res = await tekronFetch(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          id,
          reason: action === 'REQUEST_BLOCK' ? reason.trim() : '',
        }),
      });
      if (!res.ok) {
        const problem = await res.json().catch(() => null);
        setNotice(problem?.detail || 'Action declined.');
      } else
        setNotice(action === 'RESEND' ? 'Confirmation email queued.' : 'Saved · ' + actions[action]);
    } catch {
      setNotice('Connection interrupted. Check the latest status before retrying.');
    } finally {
      setRevision((v) => v + 1);
      setBusy(false);
    }
  }
  async function manualCheckIn(registrationId: string) {
    setBusy(true);
    setNotice('');
    try {
      const res = await tekronFetch('/v1/events/' + encodeURIComponent(event.id) + '/check-ins', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'MANUAL', registrationId }),
      });
      if (!res.ok) {
        const problem = await res.json().catch(() => null);
        setNotice(problem?.detail || 'Could not check in participant.');
      } else {
        setNotice('Participant checked in manually.');
      }
    } catch {
      setNotice('Connection interrupted. Check status before retrying.');
    } finally {
      setRevision((v) => v + 1);
      setBusy(false);
    }
  }
  const active = rows?.filter((r) => r.checked && !r.exited) ?? [];
  const inside = summary?.inside ?? active.length;
  const cap = summary?.capacity ?? rows?.[0]?.capacity;
  const firstWaiting = summary ? summary.firstWaiting : rows?.find((r) => r.status === 'WAITLISTED')?.id;
  const gates = new Map<string, number>();
  const tickets = new Map<string, number>();
  const teams = new Map<string, { total: number; present: number }>();
  for (const r of rows ?? []) {
    if (r.ticket) tickets.set(r.ticket, (tickets.get(r.ticket) ?? 0) + 1);
    if (r.checked) {
      const gate = r.gate || 'Unlabelled';
      gates.set(gate, (gates.get(gate) ?? 0) + 1);
    }
    if (r.team && r.status === 'REGISTERED') {
      const team = teams.get(r.team) ?? { total: 0, present: 0 };
      team.total++;
      if (r.checked) team.present++;
      teams.set(r.team, team);
    }
  }
  const filtered = summary
    ? (rows ?? [])
    : (rows?.filter(
        (r) =>
          [r.name, r.ticket, r.team, r.id].join(' ').toLowerCase().includes(q.trim().toLowerCase()) &&
          (!filter ||
            (filter === 'missing'
              ? r.team && !r.checked && r.status === 'REGISTERED'
              : filter === 'inside'
                ? r.checked && !r.exited
                : filter === 'duplicates'
                  ? (tickets.get(r.ticket) ?? 0) > 1
                  : r.status === filter)),
      ) ?? []);
  const url =
    event.slug && staffVisibility(event.fest_visibility) === 'PUBLISHED'
      ? window.location.origin + '/tekron/' + encodeURIComponent(event.slug)
      : '';
  return (
    <>
      {notice && <p role="status">{notice}</p>}
      <button className={input} disabled={busy} onClick={() => setRevision((v) => v + 1)}>
        Refresh
      </button>
      {error ? (
        <p role="alert">{error}</p>
      ) : !rows ? (
        <p>Loading participants…</p>
      ) : (
        <>
          {url && (
            <details className="rounded-xl border border-slate-700 p-4">
              <summary className="cursor-pointer font-semibold">Walk-in registration QR</summary>
              <p className="my-3 text-sm">
                Participants scan to register on their own account. Standard registration windows,
                capacity and payment rules apply.
              </p>
              <QRCodeSVG value={url} size={192} marginSize={4} />
              <a className="text-cyan-300" href={url}>
                Open registration
              </a>
            </details>
          )}
          <section className="rounded-xl border border-slate-700 bg-slate-900 p-4">
            <h2 className="text-xl font-semibold">
              Inside · {inside}
              {cap ? ' / ' + cap : ''}
            </h2>
            <p className="text-xs text-slate-400">
              {summary && (
                <>
                  Registered · {summary.registered} · Admitted · {summary.admitted} · Updated {synced}{' '}
                  IST
                  <br />
                </>
              )}
              Estimate based on recorded entries and exits · updates every 30 seconds
            </p>
            {cap && inside >= cap * 0.9 ? (
              <strong className="text-amber-300">At least 90% of event capacity</strong>
            ) : null}
            <div className="mt-3 flex flex-wrap gap-4 text-sm">
              {Array.from(
                summary ? new Map(Object.entries(summary.gates ?? {})) : gates,
                ([gate, n]) => (
                  <span key={gate}>
                    {gate} · {n} entries
                  </span>
                ),
              )}
            </div>
          </section>
          {!!teams.size && (
            <details>
              <summary className="cursor-pointer">Team attendance · {teams.size} teams on page</summary>
              {Array.from(
                summary ? new Map(Object.entries(summary.teams ?? {})) : teams,
                ([team, stat]) => (
                  <button
                    key={team}
                    className={input + ' m-1'}
                    onClick={() => {
                      setQ(team);
                      setFilter('');
                      setConfirm(null);
                    }}
                  >
                    {team} · {stat.present}/{stat.total}
                  </button>
                ),
              )}
            </details>
          )}
          <div className="flex flex-wrap gap-3">
            <input
              className={input + ' flex-1'}
              type="search"
              value={q}
              onChange={(e) => {
                setPage(1);
                setQ(e.target.value);
                setConfirm(null);
              }}
              placeholder="Name, ticket, team, registration ID"
              aria-label="Find participant"
            />
            <select
              className={input}
              value={filter}
              onChange={(e) => {
                setPage(1);
                setFilter(e.target.value);
                setConfirm(null);
              }}
              aria-label="Participant filter"
            >
              <option value="">All participants</option>
              <option value="inside">Inside</option>
              <option value="missing">Missing team members</option>
              <option value="duplicates">Duplicate ticket codes</option>
              <option value="WAITLISTED">Waitlist</option>
              <option value="PENDING_PAYMENT">Pending payment</option>
            </select>
            <button
              className={input}
              onClick={() =>
                downloadReport('attendance', [
                  ['Registration', 'Team', 'Status', 'Checked in', 'Gate', 'Exited', 'Meal'],
                  ...filtered.map((r) => [
                    r.id,
                    r.team,
                    r.status,
                    r.checked,
                    r.gate,
                    r.exited ? 'Yes' : 'No',
                    r.meal ? 'Yes' : 'No',
                  ]),
                ])
              }
            >
              Export visible CSV
            </button>
          </div>
          <p>{summary?.total ?? filtered.length} matches</p>
          {summary && (
            <nav aria-label="Participant pages" className="tk-actions">
              <button disabled={page === 1 || busy} onClick={() => setPage(page - 1)}>
                Previous
              </button>
              Page {page}
              <button disabled={page * 50 >= summary.total || busy} onClick={() => setPage(page + 1)}>
                Next
              </button>
            </nav>
          )}
          {(() => {
            const visible = filtered.slice(0, limit);
            const renderCard = (r: (typeof visible)[number]) => {
              const available: Action[] = [];
              if (r.status === 'REGISTERED') {
                available.push('RESEND');
                if (!r.checked) {
                  if (!r.review) available.push('REQUEST_BLOCK');
                  else {
                    if (r.review === 'PENDING' && !r.requestedByMe) available.push('APPROVE_BLOCK');
                    available.push('CLEAR_BLOCK');
                  }
                }
                if (r.checked && !r.exited) {
                  if (!r.meal) available.push('MEAL');
                  available.push('EXIT');
                }
              }
              if (r.status === 'WAITLISTED' && r.canPromote && firstWaiting === r.id)
                available.push('PROMOTE');
              return (
                <article
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 p-4"
                >
                  <div>
                    <h3 className="font-semibold">
                      {r.name} · {r.ticket}
                    </h3>
                    <p className="text-sm text-slate-300">
                      {r.team} {r.status} {r.position ? '#' + r.position : ''}{' '}
                      {r.exited ? '· Exited' : r.checked ? '· Checked in' : ''}{' '}
                      {r.meal ? '· Meal redeemed' : ''}
                    </p>
                    {r.review && (
                      <p className="text-amber-300">
                        Entry review · {r.review} · {r.reason}
                      </p>
                    )}
                    <details className="text-xs text-slate-400">
                      <summary>Registration details</summary>
                      {r.id}
                      <br />
                      {r.checked &&
                        new Date(r.checked).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}{' '}
                      {r.gate}
                      {r.certificates != null && (
                        <div className="mt-2 grid gap-1">
                          <p>Payment · {r.payment ?? 'No live transaction'}</p>
                          <p>
                            Kit ·{' '}
                            {r.kit
                              ? new Date(r.kit).toLocaleString('en-IN', {
                                  timeZone: 'Asia/Kolkata',
                                }) + ' IST'
                              : 'Not issued'}
                          </p>
                          <p>Meal · {r.meal ? 'Redeemed' : 'Not redeemed'}</p>
                          <p>
                            Active certificates · {r.certificates} · Open event tickets ·{' '}
                            {r.tickets ?? 0}
                          </p>
                        </div>
                      )}
                    </details>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {canScan && r.status === 'REGISTERED' && !r.checked && (
                      <button
                        type="button"
                        disabled={busy}
                        className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                        onClick={() => void manualCheckIn(r.id)}
                      >
                        Check in
                      </button>
                    )}
                    {confirm?.id === r.id && available.includes(confirm.action) ? (
                      <>
                        {confirm.action === 'REQUEST_BLOCK' && (
                          <label className="text-sm">
                            Event-only restriction · a second manager must approve
                            <input
                              className={input + ' block w-full'}
                              placeholder="Reason for review"
                              aria-label="Reason for review"
                              minLength={5}
                              maxLength={400}
                              value={reason}
                              onChange={(e) => setReason(e.target.value)}
                            />
                          </label>
                        )}
                        <button
                          disabled={
                            busy || (confirm.action === 'REQUEST_BLOCK' && reason.trim().length < 5)
                          }
                          className={input}
                          onClick={() => void perform(r.id, confirm.action)}
                        >
                          Confirm {actions[confirm.action]}
                        </button>
                        <button onClick={() => setConfirm(null)}>Cancel</button>
                      </>
                    ) : (
                      available.map((action) => (
                        <button
                          disabled={busy}
                          className={input}
                          key={action}
                          onClick={() => {
                            setReason('');
                            setConfirm({ id: r.id, action });
                          }}
                        >
                          {actions[action]}
                        </button>
                      ))
                    )}
                  </div>
                </article>
              );
            };

            const grouped = new Map<string, typeof visible>();
            const solo: typeof visible = [];
            for (const r of visible) {
              const teamName = (r.team || '').trim();
              if (!teamName) {
                solo.push(r);
                continue;
              }
              const list = grouped.get(teamName);
              if (list) list.push(r);
              else grouped.set(teamName, [r]);
            }

            return (
              <>
                {Array.from(grouped.entries()).map(([teamName, members]) => {
                  const checkedIn = members.filter((m) => m.checked).length;
                  return (
                    <details
                      key={`team-${teamName}`}
                      className="rounded-xl border border-slate-800 bg-zinc-950/40"
                    >
                      <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3 font-semibold text-zinc-100 hover:bg-zinc-900/60">
                        <span>{teamName}</span>
                        <span className="text-xs font-normal text-zinc-400">
                          {members.length} member{members.length === 1 ? '' : 's'} · {checkedIn}/
                          {members.length} checked in
                        </span>
                      </summary>
                      <div className="space-y-3 border-t border-slate-800 p-3">
                        {members.map(renderCard)}
                      </div>
                    </details>
                  );
                })}
                {solo.map(renderCard)}
              </>
            );
          })()}
          {filtered.length > limit && (
            <button className={input} onClick={() => setLimit((v) => v + 50)}>
              Show more
            </button>
          )}
        </>
      )}
    </>
  );
}
