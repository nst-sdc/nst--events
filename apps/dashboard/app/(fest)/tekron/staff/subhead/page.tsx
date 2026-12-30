'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TekronAuthButton } from '../../../../../components/tekron/TekronAuthButton';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface Delegations {
  canManageVolunteers: boolean;
  canCheckinDept: boolean;
  canSwagDept: boolean;
  hasEventCheckin: boolean;
  hasEventSwag: boolean;
}

interface SubheadMetrics {
  assignedEvents: number;
  ongoingEvents: number;
  upcomingEvents: number;
  totalRegistrations: number;
  activeVolunteers: number;
  globalOpenTickets: number;
  globalRefunded: number;
  globalRefundPending: number;
}

interface SubheadEventRow {
  id: string;
  title: string;
  slug: string;
  departmentId: string | null;
  departmentName: string;
  startTime: string;
  endTime: string;
  status: 'LIVE' | 'UPCOMING' | 'COMPLETED';
  registrationCount: number;
  assignedStaffCount: number;
  canCheckin: boolean;
  canSwag: boolean;
  timingChangedCount: number;
}

interface DeptInfo {
  id: string;
  name: string;
}

interface SubheadOverviewResponse {
  festId: string;
  festName: string;
  festSlug: string;
  refreshedAt: string;
  capabilities: Record<string, boolean>;
  delegations: Delegations;
  departments: DeptInfo[];
  metrics: SubheadMetrics;
  events: SubheadEventRow[];
}

interface SupportTicketRow {
  id: string;
  subject: string;
  status: string;
  category: string;
}

interface AuditLogRow {
  id: number;
  action: string;
  entityType: string;
  createdAt: string;
}

interface RefundRow {
  id: string;
  eventTitle: string;
  amountPaise: number;
  status: string;
}

function fmtDT(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function fmtINR(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

import { useWorkspace } from '@/components/tekron/staff/workspace';
export default function SubheadWorkbenchPage() {
  const duties = useWorkspace()?.events;
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>(
    'loading',
  );
  const [data, setData] = useState<SubheadOverviewResponse | null>(null);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [auditFilter, setAuditFilter] = useState('');

  const loadOverview = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);
    try {
      const res = await tekronFetch('/v1/staff/subhead/overview?festSlug=tekron');
      if (res.status === 401) {
        setState('unauthenticated');
        return;
      }
      if (res.status === 403) {
        setState('forbidden');
        return;
      }
      if (!res.ok) {
        setState('error');
        setError('Unable to load SUBHEAD Operations Workbench.');
        return;
      }
      const json: SubheadOverviewResponse = await res.json();
      setData(json);
      setState('ready');

      void Promise.allSettled([
        tekronFetch(`/v1/staff/support/tickets?festId=${json.festId}`).then(async (r) => {
          if (r.ok) setTickets((await r.json()).tickets || []);
        }),
        tekronFetch(`/v1/staff/audit-logs?festId=${encodeURIComponent(json.festId)}`).then(async (r) => {
          if (r.ok) setAuditLogs(((await r.json()).auditLogs || []).slice(0, 20));
        }),
        tekronFetch(`/v1/staff/refunds?festId=${encodeURIComponent(json.festId)}`).then(async (r) => {
          if (r.ok) setRefunds(((await r.json()).refunds || []).slice(0, 20));
        }),
      ]);
    } catch {
      setState('error');
      setError('Network error while loading workbench.');
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadOverview(false);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadOverview]);

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (data?.events || []).filter((ev) => !q || ev.title.toLowerCase().includes(q));
  }, [data?.events, search]);

  const filteredAudit = useMemo(() => {
    const q = auditFilter.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) => l.action.toLowerCase().includes(q) || l.entityType.toLowerCase().includes(q),
    );
  }, [auditLogs, auditFilter]);

  if (state === 'loading') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-12 text-slate-100">
        <div className="mx-auto max-w-6xl space-y-4">
          <div className="h-10 w-72 animate-pulse rounded bg-slate-800/80" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-xl border border-slate-800 bg-slate-900/80"
              />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (state === 'unauthenticated') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-lg space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
          <h1 className="text-2xl font-bold">SUBHEAD Operations Workbench</h1>
          <p className="text-sm text-slate-400">
            Sign in with your Google account to view your assigned operations.
          </p>
          <TekronAuthButton />
        </div>
      </main>
    );
  }

  if (state === 'forbidden') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-lg space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-amber-200">SUBHEAD Access Required</h1>
          <p className="text-sm text-slate-300">
            This workbench is strictly for active <code className="text-amber-200">SUBHEAD</code>{' '}
            coordinators.
          </p>
          <Link href="/tekron/staff" className="inline-block text-sm text-blue-400 hover:underline">
            ← Return to Staff Portal
          </Link>
        </div>
      </main>
    );
  }

  if (state === 'error' || !data) {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-lg space-y-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-red-200">Unable to Load Workbench</h1>
          <p className="text-sm text-slate-300">{error || 'Unexpected error occurred.'}</p>
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  const d = data.delegations;
  const m = data.metrics;
  const canCheckin = duties?.some((e) => e.scan) ?? d.hasEventCheckin;
  const canSwag = duties?.some((e) => e.kit) ?? (d.canSwagDept || d.hasEventSwag);
  const deptLabel = data.departments.map((dep) => dep.name).join(', ') || 'Assigned Events';

  return (
    <main className="bg-[var(--tekron-canvas)] px-4 py-8 text-slate-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-blue-400 hover:underline">
              ← Back to Staff Portal
            </Link>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
              SUBHEAD Operations Workbench
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {deptLabel} • {data.festName} • Refreshed {fmtDT(data.refreshedAt)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void loadOverview(true)}
              disabled={refreshing}
              className="rounded-lg border border-blue-500/40 bg-blue-600/15 px-3.5 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-600/25 disabled:opacity-50"
            >
              {refreshing ? 'Refreshing…' : 'Refresh'}
            </button>
            <TekronAuthButton />
          </div>
        </header>

        {/* A. Operational Overview KPIs */}
        <section aria-label="Operational metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">Assigned Events</p>
            <p className="mt-2 text-3xl font-extrabold text-white">{m.assignedEvents}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">Live / Upcoming</p>
            <p className="mt-2 text-3xl font-extrabold text-blue-400">
              {m.ongoingEvents} / {m.upcomingEvents}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <p className="text-xs uppercase tracking-wider text-slate-400">Registrations</p>
            <p className="mt-2 text-3xl font-extrabold text-white">{m.totalRegistrations}</p>
          </div>
          {d.canManageVolunteers ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Active Volunteers</p>
              <p className="mt-2 text-3xl font-extrabold text-emerald-400">{m.activeVolunteers}</p>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs uppercase tracking-wider text-slate-400">Global Open Tickets</p>
              <p className="mt-2 text-3xl font-extrabold text-amber-400">{m.globalOpenTickets}</p>
            </div>
          )}
        </section>

        {/* Delegation Status */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/50 p-4 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-white">Effective Delegations</h2>
            <span className="text-[11px] text-slate-400">
              Controlled by your department HEAD or authorised SRC
            </span>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span
              className={`rounded-full px-3 py-1 font-semibold ${d.canManageVolunteers ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}
            >
              Volunteer Management: {d.canManageVolunteers ? 'Enabled' : 'Disabled'}
            </span>
            <span
              className={`rounded-full px-3 py-1 font-semibold ${canCheckin ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}
            >
              Check-In: {canCheckin ? 'Enabled' : 'Disabled'}
            </span>
            <span
              className={`rounded-full px-3 py-1 font-semibold ${canSwag ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-800 text-slate-400'}`}
            >
              Swag Distribution: {canSwag ? 'Enabled' : 'Disabled'}
            </span>
          </div>
        </section>

        {/* Shared Operations */}
        <nav aria-label="Shared operations" className="grid gap-3 sm:grid-cols-3">
          <Link
            href="/tekron/staff/tasks"
            className="rounded-xl border border-violet-500/40 bg-violet-600/10 p-4 hover:border-violet-400"
          >
            <p className="text-sm font-bold text-white">Tasks →</p>
            <p className="mt-1 text-xs text-slate-300">Assigned tasks &amp; delegated tracking</p>
          </Link>
          <Link
            href="/tekron/staff/shifts"
            className="rounded-xl border border-cyan-500/40 bg-cyan-600/10 p-4 hover:border-cyan-400"
          >
            <p className="text-sm font-bold text-white">Shifts &amp; Attendance →</p>
            <p className="mt-1 text-xs text-slate-300">My shifts &amp; delegated volunteer scheduling</p>
          </Link>
          <Link
            href="/tekron/staff/incidents"
            className="rounded-xl border border-rose-500/40 bg-rose-600/10 p-4 hover:border-rose-400"
          >
            <p className="text-sm font-bold text-white">Incidents →</p>
            <p className="mt-1 text-xs text-slate-300">Report &amp; manage scoped incidents</p>
          </Link>
        </nav>

        {/* Delegated Tool Links */}
        {(d.canManageVolunteers || canCheckin || canSwag) && (
          <nav aria-label="Delegated operations" className="grid gap-3 sm:grid-cols-3">
            {d.canManageVolunteers && (
              <Link
                href="/tekron/staff/roster#assignments"
                className="rounded-xl border border-blue-500/40 bg-blue-600/15 p-4 hover:border-blue-400"
              >
                <p className="text-sm font-bold text-white">Volunteer Coordination →</p>
                <p className="mt-1 text-xs text-slate-300">
                  Assign &amp; revoke volunteers in your scope
                </p>
              </Link>
            )}
            {canCheckin && (
              <Link
                href="/tekron/staff/checkin"
                className="rounded-xl border border-emerald-500/40 bg-emerald-600/15 p-4 hover:border-emerald-400"
              >
                <p className="text-sm font-bold text-white">Check-In Scanner →</p>
                <p className="mt-1 text-xs text-slate-300">QR scanning &amp; live attendance</p>
              </Link>
            )}
            {canSwag && (
              <Link
                href="/tekron/staff/checkin?mode=swag"
                className="rounded-xl border border-cyan-500/40 bg-cyan-600/15 p-4 hover:border-cyan-400"
              >
                <p className="text-sm font-bold text-white">Swag Distribution →</p>
                <p className="mt-1 text-xs text-slate-300">Track kit claims for authorised events</p>
              </Link>
            )}
          </nav>
        )}

        {/* B. My Events */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">My Events</h2>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search assigned events…"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
            />
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Timings</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Regs</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-4 py-3 text-right">Delegated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-950/70">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-slate-500">
                      No assigned events found.
                    </td>
                  </tr>
                ) : (
                  filteredEvents.map((ev) => (
                    <tr key={ev.id}>
                      <td className="px-4 py-3">
                        <Link
                          href={`/tekron/${ev.slug}`}
                          className="font-semibold text-white hover:text-blue-400"
                        >
                          {ev.title}
                        </Link>
                        {ev.timingChangedCount > 0 && (
                          <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                            Rescheduled
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-400">
                        {fmtDT(ev.startTime)} → {fmtDT(ev.endTime)}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-200">{ev.status}</td>
                      <td className="px-4 py-3 text-slate-200">{ev.registrationCount}</td>
                      <td className="px-4 py-3 text-slate-300">{ev.assignedStaffCount}</td>
                      <td className="px-4 py-3 text-right text-slate-300">
                        {[ev.canCheckin ? 'Check-In' : null, ev.canSwag ? 'Swag' : null]
                          .filter(Boolean)
                          .join(', ') || 'View'}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* F, G, H. Explicit Global Exceptions */}
        <div className="grid gap-6 lg:grid-cols-3">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Global Support Tickets ({tickets.length})</h2>
              <Link
                href="/tekron/staff#support"
                className="text-[11px] font-medium text-blue-400 hover:underline"
              >
                View all →
              </Link>
            </div>
            <ul className="divide-y divide-slate-800 text-xs">
              {tickets.slice(0, 6).map((t) => (
                <li key={t.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="truncate text-slate-200">{t.subject}</span>
                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-300">
                    {t.status}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-white">Global Audit Logs</h2>
                <Link
                  href="/tekron/staff/audit"
                  className="text-[11px] font-medium text-blue-400 hover:underline"
                >
                  View all →
                </Link>
              </div>
              <input
                type="search"
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                placeholder="Filter…"
                className="w-28 rounded border border-slate-700 bg-slate-950 px-2 py-0.5 text-[11px] text-white"
              />
            </div>
            <ul className="divide-y divide-slate-800 text-xs">
              {filteredAudit.slice(0, 6).map((l) => (
                <li key={l.id} className="py-2">
                  <p className="font-semibold text-blue-300">{l.action}</p>
                  <p className="text-slate-500">
                    {l.entityType} • {fmtDT(l.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-white">Global Refund History (Read-Only)</h2>
              <Link
                href="/tekron/staff/refunds"
                className="text-[11px] font-medium text-blue-400 hover:underline"
              >
                View all →
              </Link>
            </div>
            <p className="text-[11px] text-slate-400">
              {m.globalRefunded} refunded • {m.globalRefundPending} pending
            </p>
            <ul className="divide-y divide-slate-800 text-xs">
              {refunds.slice(0, 6).map((r) => (
                <li key={r.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="truncate text-slate-200">{r.eventTitle}</span>
                  <span className="text-slate-400">{fmtINR(r.amountPaise)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
