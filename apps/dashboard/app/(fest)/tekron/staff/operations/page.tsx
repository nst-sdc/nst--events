'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { Pager, initialParam } from '@/components/tekron/staff/Pages';
import { tekronFetch } from '@/lib/tekron-fetch';

const labels = {
  NOTICE: 'Announcement',
  URGENT: 'Urgent broadcast',
  CHECKLIST: 'Readiness check',
  INVENTORY: 'Equipment & stock',
  HANDOVER: 'Shift handover',
  HELP: 'Help request',
  BREAK: 'Break request',
  APPROVAL: 'Approval request',
  REPLACEMENT: 'Replacement request',
};
type Kind = keyof typeof labels;
type Scope = { id: string | null; name: string; manager: boolean };
type Entry = {
  id: string;
  departmentId: string | null;
  kind: Kind;
  title: string;
  detail: string;
  quantity: number;
  version: number;
  state: string;
  author: string;
  mine: boolean;
  updatedAt: string;
  createdAt: string;
  read: boolean;
  reads: number;
};
type Board = { scopes: Scope[]; entries: Entry[] };
const api = '/v1/staff/operations';
const button =
  'rounded-lg border border-slate-600 px-3 py-2 text-sm hover:bg-slate-800 disabled:opacity-50';
const field = 'min-w-0 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm';
const kinds = Object.keys(labels) as Kind[];

export default function Operations() {
  const [offset, setOffset] = useState(0);
  const [record, setRecord] = useState(() => initialParam('record'));
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState('');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<Kind>('HELP');
  const [closed, setClosed] = useState(false);
  const [now, setNow] = useState(0);
  const [preference, setPreference] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        const [saved, include] = (localStorage.getItem('tekron.operations.filters') ?? '').split(',');
        if (kinds.includes(saved as Kind)) setFilter(saved);
        setClosed(include === 'yes');
      } catch {
        /* Storage may be unavailable. */
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const [revision, refresh] = useState(0);
  const load = useCallback(() => refresh((v) => v + 1), []);
  useEffect(() => {
    let active = true;
    const request = async () => {
      try {
        const params = new URLSearchParams();
        if (record) params.set('record', record);
        else {
          if (offset) params.set('offset', String(offset));
          if (filter) params.set('kind', filter);
          if (search.trim()) params.set('q', search.trim());
          if (!closed) params.set('open', '1');
        }
        const r = await tekronFetch(api + (params.size ? '?' + params : ''));
        if (!r.ok) throw new Error();
        const data = await r.json();
        if (active) {
          setBoard(data);
          setError('');
          setNow(Date.now());
        }
      } catch {
        if (active) {
          setError('Operations unavailable. Check your access or retry.');
          setBoard(null);
        }
      }
    };
    const first = setTimeout(request, 0);
    const poll = setInterval(() => {
      if (!document.hidden && navigator.onLine) void load();
    }, 30000);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      active = false;
    };
  }, [load, revision, record, offset, filter, search, closed]);
  const [failure, setFailure] = useState('');
  async function save(body: object, entry?: Entry) {
    if (busy) return false;
    setBusy(true);
    setFailure('');
    try {
      const res = await tekronFetch(api + (entry ? '/' + entry.id : ''), {
        method: entry ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ quantity: 0, ...body, version: entry?.version }),
      });
      if (!res.ok) {
        const problem = await res.json().catch(() => null);
        setFailure(problem?.detail || 'Could not save changes.');
        if (res.status === 409) load();
        return false;
      }
      load();
      return true;
    } catch {
      setFailure('Connection interrupted. Refresh before trying again.');
      return false;
    } finally {
      setBusy(false);
    }
  }
  const department = board?.scopes.find((s) => (s.id ?? '') === scope);
  const allowed = kinds.filter(
    (k) =>
      department?.manager ||
      ['HELP', 'APPROVAL', 'REPLACEMENT', 'BREAK'].includes(k) ||
      (k === 'HANDOVER' && department?.id),
  );
  const selected = allowed.includes(kind) ? kind : 'HELP';
  const entries = (board?.entries ?? []).filter((e) =>
    record
      ? e.id === record
      : (closed || e.state === 'OPEN') &&
        (!filter || filter === e.kind) &&
        [e.title, e.detail, e.author].join(' ').toLowerCase().includes(search.toLowerCase().trim()),
  );
  const checks = board?.entries.filter((e) => e.kind === 'CHECKLIST') ?? [];
  return (
    <main className="bg-slate-950 px-4 py-8 text-slate-100">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Staff operations</h1>
            <p className="text-sm text-slate-400">Updates every 30 seconds · Up to 500 recent entries</p>
          </div>
          <button className={button} disabled={busy} onClick={() => void load()}>
            Refresh
          </button>
        </header>
        {(error || failure) && (
          <p role="alert" className="text-amber-300">
            {error || failure}
          </p>
        )}
        {!board && !error && <p>Loading operations…</p>}
        {board && (
          <>
            <form
              className="grid gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:grid-cols-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const data = new FormData(form);
                if (
                  await save({
                    kind: selected,
                    departmentId: scope || null,
                    title: data.get('title'),
                    detail: data.get('detail'),
                    quantity: Number(data.get('quantity')),
                  })
                )
                  form.reset();
              }}
            >
              <select
                aria-label="Audience"
                value={scope}
                onChange={(e) => setScope(e.target.value)}
                className={field}
              >
                {board.scopes.map((s) => (
                  <option key={s.id ?? 'all'} value={s.id ?? ''}>
                    {s.name}
                  </option>
                ))}
              </select>
              <label className="grid gap-1 text-xs font-medium text-zinc-400">
                Request type
                <select
                  className={field}
                  aria-label="Entry type"
                  value={selected}
                  onChange={(e) => setKind(e.target.value as Kind)}
                >
                  {allowed.map((k) => (
                    <option key={k} value={k}>
                      {labels[k]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1 text-xs font-medium text-zinc-400">
                Title *
                <input
                  required
                  name="title"
                  aria-label="Title"
                  minLength={3}
                  maxLength={160}
                  placeholder="Title or item name"
                  className={field}
                />
              </label>
              {selected === 'INVENTORY' && (
                <label className="grid gap-1 text-xs font-medium text-zinc-400">
                  Quantity *
                  <input
                    name="quantity"
                    className={field}
                    aria-label="Quantity"
                    required
                    type="number"
                    min={0}
                    max={1000000}
                  />
                </label>
              )}
              <label className="grid gap-1 text-xs font-medium text-zinc-400 sm:col-span-2">
                Details &amp; instructions
                <textarea
                  name="detail"
                  aria-label="Details"
                  maxLength={1200}
                  placeholder="Event, location, time and instructions"
                  className={field}
                />
              </label>
              <p className="text-xs text-slate-400">
                {['HELP', 'APPROVAL', 'REPLACEMENT', 'BREAK'].includes(selected)
                  ? 'Visible to you and the selected managers.'
                  : 'Visible to staff in the selected audience.'}
              </p>
              <button
                disabled={busy || !department}
                className="rounded-lg bg-cyan-300 p-2 font-bold text-slate-950 disabled:opacity-50"
              >
                Post {labels[selected].toLowerCase()}
              </button>
            </form>
            <div className="flex flex-wrap items-center gap-3">
              <input
                type="search"
                className={field}
                placeholder="Search entries"
                aria-label="Search entries"
                value={search}
                maxLength={140}
                onChange={(e) => {
                  setOffset(0);
                  setSearch(e.target.value);
                }}
              />
              <select
                className={field}
                aria-label="Filter entries"
                value={filter}
                onChange={(e) => {
                  setOffset(0);
                  setFilter(e.target.value);
                }}
              >
                <option value="">All types</option>
                {kinds.map((k) => (
                  <option value={k} key={k}>
                    {labels[k]}
                  </option>
                ))}
              </select>
              <label>
                <input
                  type="checkbox"
                  checked={closed}
                  onChange={(e) => {
                    setOffset(0);
                    setClosed(e.target.checked);
                  }}
                />{' '}
                Include closed
              </label>
              <button
                className={button}
                onClick={() => {
                  try {
                    localStorage.setItem(
                      'tekron.operations.filters',
                      filter + ',' + (closed ? 'yes' : 'no'),
                    );
                    setPreference('Type and status saved on this device.');
                  } catch {
                    setPreference('Unable to save on this device.');
                  }
                }}
              >
                Save filters
              </button>
              <span className="text-xs text-slate-400">{preference}</span>
              {checks.length > 0 && (
                <span>
                  {checks.filter((e) => e.state === 'DONE').length}/{checks.length} checks complete
                </span>
              )}
            </div>
            <Pager count={board?.entries.length ?? 0} offset={offset} change={setOffset} />
            {record && <button onClick={() => setRecord('')}>Show all entries</button>}
            {!entries.length && <p>No matching entries.</p>}
            {entries.map((e) => {
              const shift = e.detail?.match(/\/tekron\/staff\/shifts\?record=([a-f0-9-]{36})$/i);
              const team = board.scopes.find((s) => s.id === e.departmentId);
              const review = ['APPROVAL', 'BREAK', 'REPLACEMENT'].includes(e.kind);
              const notice = ['NOTICE', 'URGENT'].includes(e.kind);
              const minutes = Math.floor((now - Date.parse(e.createdAt)) / 60000);
              return (
                <article
                  key={e.id}
                  className="space-y-2 rounded-xl border border-slate-700 bg-slate-900 p-4"
                >
                  <p className={e.kind === 'URGENT' ? 'text-rose-300' : 'text-cyan-300'}>
                    {labels[e.kind]} · {team?.name ?? 'Staff'} · {e.state}
                  </p>
                  <h2 className="break-words text-lg font-bold">{e.title}</h2>
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {shift ? (
                      <>
                        {e.detail.slice(0, shift.index)}
                        <Link
                          className="text-blue-300 underline"
                          href={'/tekron/staff/shifts?record=' + shift[1]}
                        >
                          Review shift
                        </Link>
                      </>
                    ) : (
                      e.detail
                    )}
                  </p>
                  <p className="text-xs text-slate-400">
                    {e.author} ·{' '}
                    {new Date(e.updatedAt).toLocaleString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                    })}{' '}
                    IST
                  </p>
                  {e.kind === 'HELP' && e.state === 'OPEN' && (
                    <strong className="text-amber-300">Waiting {Math.max(0, minutes)} min</strong>
                  )}
                  {e.kind === 'INVENTORY' && <p>Stock · {e.quantity}</p>}
                  {notice && team?.manager && <p>{e.reads} acknowledged</p>}
                  <div className="flex flex-wrap gap-2">
                    {notice && !e.read && e.state === 'OPEN' && (
                      <button
                        className={button}
                        disabled={busy}
                        onClick={() => void save({ action: 'READ' }, e)}
                      >
                        Acknowledge
                      </button>
                    )}
                    {e.state === 'OPEN' &&
                      team?.manager &&
                      (review ? (
                        !e.mine &&
                        ['APPROVED', 'DECLINED'].map((action) => (
                          <button
                            key={action}
                            disabled={busy}
                            className={button}
                            onClick={() => void save({ action }, e)}
                          >
                            {action === 'APPROVED' ? 'Approve' : 'Decline'}
                          </button>
                        ))
                      ) : e.kind === 'INVENTORY' ? (
                        <form
                          key={e.version}
                          className="flex flex-wrap gap-2"
                          onSubmit={(event) => {
                            event.preventDefault();
                            void save(
                              {
                                action: 'STOCK',
                                quantity: Number(new FormData(event.currentTarget).get('quantity')),
                              },
                              e,
                            );
                          }}
                        >
                          <input
                            className={field}
                            type="number"
                            required
                            min={0}
                            max={1000000}
                            name="quantity"
                            defaultValue={e.quantity}
                            aria-label="New stock"
                          />
                          <button className={button} disabled={busy}>
                            Update stock
                          </button>
                        </form>
                      ) : (
                        <button
                          className={button}
                          disabled={busy}
                          onClick={() => void save({ action: 'DONE' }, e)}
                        >
                          Mark done
                        </button>
                      ))}
                  </div>
                </article>
              );
            })}
          </>
        )}
      </div>
    </main>
  );
}
