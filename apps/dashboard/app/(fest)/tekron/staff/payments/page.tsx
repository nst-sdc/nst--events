'use client';

import { downloadReport } from '@/lib/tekron-csv';
import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { API_BASE_URL } from '../../../../../lib/api';
import { useWorkspace } from '@/components/tekron/staff/workspace';
import { Pager, initialParam } from '@/components/tekron/staff/Pages';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface StaffPaymentRow {
  id: string;
  registrationId: string;
  participantName: string;
  participantEmail: string;
  eventId: string;
  eventTitle: string;
  gateway: string;
  gatewayOrderId: string;
  gatewayPaymentId?: string | null;
  gatewayRefundId?: string | null;
  refundReason?: string | null;
  refundError?: string | null;
  amountPaise: number;
  isTest: boolean;
  status: string;
  createdAt: string;
}

function formatINR(paise: number): string {
  const major = paise / 100;
  return `₹${paise % 100 === 0 ? major.toFixed(0) : major.toFixed(2)}`;
}

export default function TekronStaffPaymentsPage() {
  const events = useWorkspace()?.events.filter((e) => e.desk) ?? [];
  const [filters, filter] = useState({ mode: '', from: '', until: '', gateway: '' });
  const [offset, setOffset] = useState(0);
  const [summary, setSummary] = useState<{
    total: number;
    failed: number;
    created: number;
    paidPaise: number;
    testPaise: number;
    refundedPaise: number;
    pendingRefunds: number;
  } | null>(null);
  const [eventId, setEventId] = useState(() => initialParam('eventId'));
  const [payments, setPayments] = useState<StaffPaymentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [unauthenticated, setUnauthenticated] = useState(false);

  const [search, setSearch] = useState(() =>
    typeof window === 'undefined' ? '' : (new URLSearchParams(window.location.search).get('q') ?? ''),
  );
  const [statusFilter, setStatusFilter] = useState('');
  const [reloadTick, setReloadTick] = useState(0);

  const loadPayments = useCallback(() => {
    setLoading(true);
    setPayments([]);
    setSummary(null);
    setError(null);
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams({ summary: '1', offset: String(offset) });
    if (eventId) params.set('eventId', eventId);
    for (const [k, v] of Object.entries(filters)) {
      if (v) params.set(k, v);
    }
    if (statusFilter) params.set('status', statusFilter);
    if (search.trim()) params.set('q', search.trim());
    const qs = params.toString();
    tekronFetch(`/v1/staff/payments${qs ? `?${qs}` : ''}`)
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setForbidden(false);
          setUnauthenticated(true);
          return;
        }
        if (res.status === 403) {
          setUnauthenticated(false);
          setForbidden(true);
          return;
        }
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(data?.detail || data?.title || 'Failed to load payments');
          return;
        }
        setUnauthenticated(false);
        setForbidden(false);
        setError(null);
        setSummary(data.summary ?? null);
        setPayments(Array.isArray(data?.payments) ? data.payments : []);
      })
      .catch(() => {
        if (active) setError('Network error while loading payments.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, statusFilter, reloadTick, offset, eventId, filters]);

  const paidTotalPaise =
    summary?.paidPaise ??
    payments.filter((p) => p.status === 'PAID' && !p.isTest).reduce((acc, p) => acc + p.amountPaise, 0);
  const pendingRefundCount =
    summary?.pendingRefunds ?? payments.filter((p) => p.status === 'REFUND_PENDING').length;

  return (
    <main className="bg-[var(--tekron-canvas)] px-6 py-10 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-blue-400 hover:underline">
              ← Back to Staff Portal
            </Link>
            <h1 className="mt-1 text-2xl font-extrabold text-white">Tekron Payments &amp; Refunds</h1>
            <p className="mt-1 text-xs text-zinc-400">
              Read-only payment status and refund history for your events.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadPayments()}
            className="rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
          >
            Refresh
          </button>
        </div>

        {unauthenticated ? (
          <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-8 text-center">
            <p className="text-sm text-zinc-300">
              Sign in with your staff Google account to view payments.
            </p>
            <a
              href={`${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent('/tekron/staff/payments')}`}
              className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white"
            >
              Sign in with Google
            </a>
          </div>
        ) : forbidden ? (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-6 text-sm text-red-200">
            Access denied. Payment history requires an SRC or department head role.
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}
            {eventId && (
              <button
                onClick={() => {
                  setEventId('');
                  setOffset(0);
                  loadPayments();
                }}
              >
                Show all events
              </button>
            )}
            {summary && (
              <p>
                Live pending {summary.created} · Failed {summary.failed} · Live refunded{' '}
                {formatINR(summary.refundedPaise)} · Test captured {formatINR(summary.testPaise)}
              </p>
            )}
            <Pager
              count={payments.length}
              offset={offset}
              total={summary?.total}
              change={(n) => {
                setOffset(n);
                loadPayments();
              }}
            />
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <p className="text-xs text-zinc-400">Matching transactions</p>
                <p className="mt-1 text-2xl font-bold text-white">{summary?.total ?? payments.length}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <p className="text-xs text-zinc-400">Live captured (PAID)</p>
                <p className="mt-1 text-2xl font-bold text-emerald-400">{formatINR(paidTotalPaise)}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <p className="text-xs text-zinc-400">Refunds Pending</p>
                <p className="mt-1 text-2xl font-bold text-amber-400">{pendingRefundCount}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                disabled={loading || !!error || !payments.length}
                className="rounded-lg border border-zinc-700 px-3 py-2 text-sm"
                onClick={() =>
                  downloadReport('transactions', [
                    [
                      'Event',
                      'Transaction',
                      'Order',
                      'Payment',
                      'Gateway',
                      'Status',
                      'Amount (paise)',
                      'Test',
                      'Created',
                    ],
                    ...payments.map((p) => [
                      p.eventTitle,
                      p.id,
                      p.gatewayOrderId,
                      p.gatewayPaymentId ?? '',
                      p.gateway,
                      p.status,
                      p.amountPaise,
                      p.isTest ? 'Yes' : 'No',
                      p.createdAt,
                    ]),
                  ])
                }
              >
                Export visible CSV
              </button>
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setOffset(0);
                  setSearch(e.target.value);
                  loadPayments();
                }}
                maxLength={120}
                aria-label="Find transactions"
                placeholder="Name, email, order, payment or refund ID…"
                className="min-w-[240px] flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
              />
              <select
                aria-label="Filter by payment status"
                value={statusFilter}
                onChange={(e) => {
                  setOffset(0);
                  setStatusFilter(e.target.value);
                  loadPayments();
                }}
                className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white"
              >
                <option value="">All Statuses</option>
                <option value="CREATED">CREATED</option>
                <option value="PAID">PAID</option>
                <option value="FAILED">FAILED</option>
                <option value="MISMATCH">MISMATCH</option>
                <option value="DISPUTED">DISPUTED</option>
                <option value="REFUND_PENDING">REFUND_PENDING</option>
                <option value="REFUNDED">REFUNDED</option>
              </select>
            </div>

            <form
              className="tk-filters"
              onSubmit={(e) => {
                e.preventDefault();
                const values = new FormData(e.currentTarget);
                const field = (k: string) => String(values.get(k) ?? '');
                filter({
                  mode: field('mode'),
                  gateway: field('gateway'),
                  from: field('from'),
                  until: field('until'),
                });
                setOffset(0);
                loadPayments();
              }}
            >
              <select
                aria-label="Payment event"
                value={eventId}
                onChange={(e) => {
                  setEventId(e.target.value);
                  setOffset(0);
                  loadPayments();
                }}
              >
                <option value="">All events</option>
                {events.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.title}
                  </option>
                ))}
              </select>
              <select name="mode" aria-label="Payment mode">
                <option value="">Test and live</option>
                <option value="live">Live only</option>
                <option value="test">Test only</option>
              </select>
              <input name="gateway" aria-label="Payment gateway" placeholder="Gateway" maxLength={50} />
              <label>
                From (IST) <input type="date" name="from" />
              </label>
              <label>
                Through (IST) <input type="date" name="until" />
              </label>
              <button type="submit" className="tk-outline">
                Apply filters
              </button>
            </form>
            {loading ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400">
                Loading payments…
              </div>
            ) : error ? null : payments.length === 0 ? (
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center text-sm text-zinc-400">
                No payment records match the current filters.
              </div>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/60">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-800 bg-zinc-900 text-zinc-400">
                    <tr>
                      <th className="px-4 py-3">Participant</th>
                      <th className="px-4 py-3">Event</th>
                      <th className="px-4 py-3">Gateway / Order</th>
                      <th className="px-4 py-3">Amount</th>
                      <th className="px-4 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {payments.map((p) => (
                      <tr key={p.id} className="hover:bg-zinc-900/80">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-white">{p.participantName}</p>
                          <p className="text-zinc-400">{p.participantEmail}</p>
                        </td>
                        <td className="px-4 py-3 text-zinc-200">{p.eventTitle}</td>
                        <td className="px-4 py-3 font-mono text-zinc-300">
                          <p>
                            {p.gateway}
                            {p.isTest ? ' (test)' : ''}
                          </p>
                          <p className="text-zinc-500">{p.gatewayOrderId}</p>
                          {p.gatewayRefundId && (
                            <p className="text-amber-300">Refund: {p.gatewayRefundId}</p>
                          )}
                          {p.refundError && <p className="text-red-400">Error: {p.refundError}</p>}
                        </td>
                        <td className="px-4 py-3 font-semibold text-white">
                          {formatINR(p.amountPaise)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 font-semibold text-zinc-200">
                            {p.status}
                          </span>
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
