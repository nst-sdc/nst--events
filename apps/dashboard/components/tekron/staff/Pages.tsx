'use client';
import { useState } from 'react';
import { useWorkspace } from './workspace';
export function Pager({
  offset,
  count,
  change,
  total,
}: {
  offset: number;
  count: number;
  change: (offset: number) => void;
  total?: number;
}) {
  if (!offset && count < 200) return null;
  return (
    <nav aria-label="Record pages" className="flex items-center gap-4 py-3 text-sm">
      <button
        type="button"
        disabled={!offset}
        className="rounded border px-3 py-2 disabled:opacity-40"
        onClick={() => change(Math.max(0, offset - 200))}
      >
        Previous
      </button>
      <span aria-live="polite">Page {offset / 200 + 1}</span>
      <button
        type="button"
        disabled={total == null ? count < 200 : offset + count >= total}
        className="rounded border px-3 py-2 disabled:opacity-40"
        onClick={() => change(offset + 200)}
      >
        Next
      </button>
    </nav>
  );
}
export function initialParam(key: string) {
  return typeof window === 'undefined'
    ? ''
    : (new URLSearchParams(window.location.search).get(key) ?? '');
}
export function useWorkFilter(count: number, scope: string) {
  const workspace = useWorkspace();
  const [query, setQuery] = useState(() => initialParam('q'));
  const [record, setRecord] = useState(() => initialParam('record'));
  const [event, setEvent] = useState(() => initialParam('eventId'));
  const key = JSON.stringify([query, record, event, scope]);
  const [page, move] = useState({ key, offset: 0 });
  const offset = page.key === key ? page.offset : 0;
  const params = new URLSearchParams();
  if (offset) params.set('offset', String(offset));
  if (record) params.set('record', record);
  if (event) params.set('eventId', event);
  if (query) params.set('q', query);
  function apply(q: string, id: string) {
    setQuery(q);
    setRecord('');
    setEvent(id);
    move({ key: '', offset: 0 });
    const url = new URL(window.location.href);
    url.searchParams.delete('record');
    for (const [name, value] of [
      ['q', q],
      ['eventId', id],
    ]) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    window.history.replaceState(null, '', url);
  }
  const controls = (
    <>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          apply(String(fields.get('q')).trim(), String(fields.get('event') ?? ''));
        }}
      >
        <input
          key={`q-${query}`}
          name="q"
          type="search"
          maxLength={100}
          className="rounded bg-slate-900 p-2"
          aria-label="Search titles"
          placeholder="Search titles"
          defaultValue={query}
        />
        {!!workspace?.events.length && (
          <select
            key={`ev-${event}`}
            defaultValue={event}
            className="max-w-full rounded bg-slate-900 p-2"
            aria-label="Filter by event"
            name="event"
          >
            <option value="">All events</option>
            {workspace.events
              .filter((e, i, arr) => Boolean(e.id) && arr.findIndex((x) => x.id === e.id) === i)
              .map((e) => (
                <option key={e.id} value={e.id}>
                  {e.title}
                </option>
              ))}
          </select>
        )}
        <button className="rounded border px-3 py-2" type="submit">
          Apply
        </button>
        {(query || event || record) && (
          <button type="button" onClick={() => apply('', '')}>
            Clear {record ? 'selected record' : 'filters'}
          </button>
        )}
      </form>
      <Pager offset={offset} count={count} change={(offset) => move({ key, offset })} />
    </>
  );
  return { controls, filters: params.toString(), query, event, apply };
}
