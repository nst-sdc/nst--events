'use client';

import { tekronFestId } from '@/lib/tekron-staff';
import Link from 'next/link';
import React, { useEffect, useMemo, useState } from 'react';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface AuditLogRow {
  id: number | string;
  action: string;
  entityType: string;
  entityId?: string | null;
  actorId?: string | null;
  createdAt: string;
}

export default function TekronStaffAuditPage() {
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>('loading');
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const festId = await tekronFestId();
        if (!active) return;
        const res = await tekronFetch(`/v1/staff/audit-logs?festId=${encodeURIComponent(festId)}`);
        if (!active) return;
        if (res.status === 401) {
          setState('unauthenticated');
          return;
        }
        if (res.status === 403) {
          setState('forbidden');
          return;
        }
        if (!res.ok) {
          setError('Unable to load audit logs.');
          setState('error');
          return;
        }
        const json = await res.json();
        if (!active) return;
        setLogs(Array.isArray(json?.auditLogs) ? json.auditLogs : []);
        setState('ready');
      } catch {
        if (active) {
          setError('Network error while loading audit logs.');
          setState('error');
        }
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        l.action.toLowerCase().includes(q) ||
        l.entityType.toLowerCase().includes(q) ||
        (l.entityId || '').toLowerCase().includes(q)
    );
  }, [logs, filter]);

  return (
    <main className="min-h-screen bg-zinc-950 px-6 py-10 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="border-b border-zinc-800 pb-4">
          <Link href="/tekron/staff" className="text-xs font-medium text-blue-400 hover:underline">
            ← Staff Portal
          </Link>
          <h1 className="mt-1 text-2xl font-extrabold text-white">Staff Audit Logs</h1>
          <p className="text-xs text-zinc-400">Read-only, fest-scoped activity trail.</p>
        </header>

        {state === 'loading' && <p className="text-sm text-zinc-400">Loading audit logs…</p>}
        {state === 'unauthenticated' && (
          <p className="text-sm text-zinc-300">
            Please <Link href="/tekron/sign-in?returnTo=/tekron/staff/audit" className="text-blue-400 underline">sign in</Link> to view audit logs.
          </p>
        )}
        {state === 'forbidden' && (
          <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200">
            You are not authorized to view staff audit logs.
          </div>
        )}
        {state === 'error' && (
          <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200">
            {error}
          </div>
        )}

        {state === 'ready' && (
          <>
            <input
              type="search"
              aria-label="Filter audit logs"
              placeholder="Filter by action, entity type, or ID…"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs text-white"
            />
            {visible.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-8 text-center text-sm text-zinc-400">
                No audit log entries match your filter.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-900 uppercase text-zinc-400">
                    <tr>
                      <th className="px-4 py-3">Action</th>
                      <th className="px-4 py-3">Entity</th>
                      <th className="px-4 py-3">Entity ID</th>
                      <th className="px-4 py-3">Timestamp (IST)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800 bg-zinc-950">
                    {visible.map((row) => (
                      <tr key={String(row.id)}>
                        <td className="px-4 py-2.5 font-mono font-semibold text-blue-300">{row.action}</td>
                        <td className="px-4 py-2.5 text-zinc-200">{row.entityType}</td>
                        <td className="px-4 py-2.5 font-mono text-zinc-400">{row.entityId || '—'}</td>
                        <td className="px-4 py-2.5 text-zinc-400">
                          {new Date(row.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}

