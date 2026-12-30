'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useWorkspace } from '@/components/tekron/staff/workspace';
import { Pager, initialParam } from '@/components/tekron/staff/Pages';
import { tekronFetch } from '@/lib/tekron-fetch';
import { tekronFestId } from '@/lib/tekron-staff';

interface Refund {
  id: string;
  eventTitle: string;
  amountPaise: number;
  status: string;
  gatewayRefundId: string | null;
  refundReason: string | null;
  updatedAt: string;
}

export default function StaffRefundsPage() {
  const fest = useWorkspace()?.id;
  const [offset, setOffset] = useState(0);
  const [rows, setRows] = useState<Refund[] | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState(() => initialParam('q'));

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const festId = fest ?? (await tekronFestId());
        if (!active) return;
        const res = await tekronFetch(
          `/v1/staff/refunds?festId=${encodeURIComponent(festId)}${offset ? '&offset=' + offset : ''}${filter ? '&q=' + encodeURIComponent(filter) : ''}`,
        );
        if (!active) return;
        if (res.status === 401 || res.status === 403) {
          setError(
            res.status === 401
              ? 'Sign in to view refund history.'
              : 'You do not have access to refund history.',
          );
          return;
        }
        if (!res.ok) throw new Error('Refund history unavailable');
        const data = await res.json();
        if (!Array.isArray(data.refunds)) throw new Error('Invalid refund history');
        if (active) setRows(data.refunds);
      } catch {
        if (active) setError('Unable to load refund history. Please retry.');
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [revision, offset, filter, fest]);

  const query = filter.trim().toLowerCase();
  const visible = rows?.filter((row) =>
    [row.eventTitle, row.status, row.gatewayRefundId].some((value) =>
      value?.toLowerCase().includes(query),
    ),
  );

  return (
    <main className="bg-zinc-950 px-6 py-10 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-5">
        <Link href="/tekron/staff" className="text-xs text-blue-400 hover:underline">
          ← Back to Staff Portal
        </Link>
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Tekron Refund History</h1>
            <p className="text-sm text-zinc-400">
              Refunds in pages of 200 across Tekron departments. Times shown in IST.
            </p>
          </div>
          <button
            type="button"
            className="rounded-lg border border-zinc-700 px-4 py-2 text-sm"
            onClick={() => {
              setRows(null);
              setError('');
              setRevision((value) => value + 1);
            }}
          >
            Refresh
          </button>
        </header>
        {error ? (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        ) : !visible ? (
          <p>Loading refunds…</p>
        ) : (
          <>
            <input
              type="search"
              aria-label="Filter refund history"
              placeholder="Search events, statuses or refund IDs"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm"
              value={filter}
              maxLength={140}
              onChange={(e) => {
                setOffset(0);
                setFilter(e.target.value);
              }}
            />
            <Pager count={rows?.length ?? 0} offset={offset} change={setOffset} />
            {!visible.length ? (
              <p>No matching refunds.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-800">
                <table className="w-full text-left text-sm">
                  <thead className="bg-zinc-900 text-zinc-400">
                    <tr>
                      {['Event', 'Amount', 'Status', 'Refund ID', 'Reason', 'Updated'].map((label) => (
                        <th key={label} className="px-4 py-3">
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {visible.map((row) => (
                      <tr key={row.id} className="[&>td]:px-4 [&>td]:py-3">
                        <td>{row.eventTitle}</td>
                        <td>₹{(row.amountPaise / 100).toFixed(2)}</td>
                        <td>{row.status}</td>
                        <td>{row.gatewayRefundId || '—'}</td>
                        <td>{row.refundReason || '—'}</td>
                        <td>
                          {new Date(row.updatedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}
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
