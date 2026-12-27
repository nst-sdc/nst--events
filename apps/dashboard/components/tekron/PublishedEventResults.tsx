'use client';

import ui from './participant.module.css';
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
    <section aria-label="Published Event Results" className={ui.panel}>
      <h2 className="text-sm font-semibold uppercase tracking-wider text-[color:var(--muted)]">
        Official Results
      </h2>

      {state === 'loading' && (
        <p className="mt-2 text-sm text-[color:var(--muted)]">Loading official results…</p>
      )}

      {state === 'error' && (
        <p role="alert" className="mt-2 text-sm text-red-300">
          Unable to load official results right now. Please try again later.
        </p>
      )}

      {state === 'ready' && groups.length === 0 && (
        <p className="mt-2 text-sm text-[color:var(--muted)]">
          Official results have not been published yet.
        </p>
      )}

      {state === 'ready' && groups.length > 0 && (
        <div className="mt-3 space-y-4">
          {groups.map((group) => (
            <div key={`${group.kind}-${group.version}`} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold uppercase tracking-wider text-[color:var(--accent)]">
                  {group.kind.replace(/_/g, ' ')}
                </h3>
                {group.publishedAt && (
                  <span className="text-xs text-[color:var(--muted)]">
                    Published{' '}
                    {new Date(group.publishedAt).toLocaleDateString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                    })}
                  </span>
                )}
              </div>
              <ul className="divide-y divide-zinc-800 rounded-lg border border-[var(--line)] bg-[var(--ink)]">
                {group.entries.map((entry, idx) => {
                  const displayName = entry.teamName || entry.name || 'Participant';
                  return (
                    <li
                      key={`${group.kind}-${idx}-${displayName}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[var(--soft)] font-mono text-sm font-bold text-[color:var(--accent)]">
                          {entry.placement ?? '—'}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-white">{displayName}</p>
                          {(entry.label || entry.prizeNote) && (
                            <p className="text-sm text-[color:var(--muted)]">
                              {[entry.label, entry.prizeNote].filter(Boolean).join(' • ')}
                            </p>
                          )}
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-sm font-semibold text-emerald-300">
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
