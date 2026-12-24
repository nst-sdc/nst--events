'use client';

import React, { useEffect, useState } from 'react';
import { API_BASE_URL } from '../../lib/api';

interface PublishedResultEntry {
  placement?: number | null;
  label?: string | null;
  name?: string | null;
  teamName?: string | null;
  points: number;
  prizeNote?: string | null;
}

interface PublishedResultGroup {
  kind: string;
  version: number;
  publishedAt?: string | null;
  entries: PublishedResultEntry[];
}

export function PublishedEventResults({ eventSlug }: { eventSlug: string }) {
  const [groups, setGroups] = useState<PublishedResultGroup[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/v1/fests/tekron/events/${encodeURIComponent(eventSlug)}/results`, {
      cache: 'no-store',
      headers: { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
    })
      .then(async (res) => {
        if (res.status === 404) {
          return { results: [] };
        }
        if (!res.ok) {
          throw new Error('Failed to load results');
        }
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const list = Array.isArray(data?.results) ? (data.results as PublishedResultGroup[]) : [];
        setGroups(list.filter((g) => Array.isArray(g.entries) && g.entries.length > 0));
        setState('ready');
      })
      .catch(() => {
        if (active) setState('error');
      });
    return () => {
      active = false;
    };
  }, [eventSlug]);

  return (
    <section
      aria-label="Published Event Results"
      className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5"
    >
      <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400">
        Official Results
      </h2>

      {state === 'loading' && (
        <p className="mt-2 text-xs text-zinc-400">Loading official results…</p>
      )}

      {state === 'error' && (
        <p role="alert" className="mt-2 text-xs text-red-300">
          Unable to load official results right now. Please try again later.
        </p>
      )}

      {state === 'ready' && groups.length === 0 && (
        <p className="mt-2 text-xs text-zinc-400">
          Official results have not been published yet.
        </p>
      )}

      {state === 'ready' && groups.length > 0 && (
        <div className="mt-3 space-y-4">
          {groups.map((group) => (
            <div key={`${group.kind}-${group.version}`} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-blue-300">
                  {group.kind.replace(/_/g, ' ')}
                </h3>
                {group.publishedAt && (
                  <span className="text-[11px] text-zinc-500">
                    Published{' '}
                    {new Date(group.publishedAt).toLocaleDateString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                    })}
                  </span>
                )}
              </div>
              <ul className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-950/60">
                {group.entries.map((entry, idx) => {
                  const displayName = entry.teamName || entry.name || 'Participant';
                  return (
                    <li
                      key={`${group.kind}-${idx}-${displayName}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-blue-500/15 font-mono text-xs font-bold text-blue-300">
                          {entry.placement ?? '—'}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-white">{displayName}</p>
                          {(entry.label || entry.prizeNote) && (
                            <p className="text-xs text-zinc-400">
                              {[entry.label, entry.prizeNote].filter(Boolean).join(' • ')}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-xs font-semibold text-emerald-300">
                        {entry.points} pts
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

