'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TekronAuthButton } from '../../../../../components/tekron/TekronAuthButton';
import { toLocalInput, toISOOrNull } from '../../../../../lib/tekron-time';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface HeadMetrics {
  totalEvents: number;
  ongoingEvents: number;
  upcomingEvents: number;
  completedEvents: number;
  totalRegistrations: number;
  totalCheckedIn: number;
  checkInPercentage: number;
  activeSubheads: number;
  activeVolunteers: number;
  globalOpenTickets: number;
}

interface DeptInfo {
  id: string;
  name: string;
}

interface HeadEventRow {
  id: string;
  title: string;
  slug: string;
  departmentId: string;
  departmentName: string;
  revision?: string;
  startTime: string;
  endTime: string;
  status: 'LIVE' | 'UPCOMING' | 'COMPLETED';
  registrationCount: number;
  maxCapacity: number | null;
  checkedInCount: number;
  attendancePercent: number;
  assignedStaffCount: number;
  timingChangedCount: number;
}

interface DeptStaffRow {
  id: string;
  email: string;
  fullName: string;
  festRole: string;
  departmentId: string;
  departmentName: string;
  active: boolean;
  canManageVolunteers: boolean;
  canCheckinDept: boolean;
  canSwagDept: boolean;
}

interface HeadPayments {
  paidCount: number;
  pendingCount: number;
  failedCount: number;
  collectedPaise: number;
  globalRefunded: number;
  globalRefundPending: number;
}

interface AttentionItem {
  kind: string;
  title: string;
  detail: string;
  targetHref: string;
  entityId?: string;
  timestamp: string;
}

interface HeadOverviewResponse {
  festId: string;
  festName: string;
  festSlug: string;
  refreshedAt: string;
  capabilities: Record<string, boolean>;
  departments: DeptInfo[];
  metrics: HeadMetrics;
  events: HeadEventRow[];
  staff: DeptStaffRow[];
  payments: HeadPayments;
  attention: AttentionItem[];
}

interface AuditLogRow {
  id: number;
  action: string;
  entityType: string;
  createdAt: string;
}

interface SupportTicketRow {
  id: string;
  subject: string;
  status: string;
  category: string;
}

interface RefundRow {
  id: string;
  eventTitle: string;
  amountPaise: number;
  status: string;
  refundReason: string | null;
  updatedAt: string;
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
export default function HeadDepartmentConsolePage() {
  const duties = useWorkspace()?.events;
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>(
    'loading',
  );
  const [data, setData] = useState<HeadOverviewResponse | null>(null);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [refunds, setRefunds] = useState<RefundRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [auditFilter, setAuditFilter] = useState('');

  // Timing edit modal
  const [editingEvent, setEditingEvent] = useState<HeadEventRow | null>(null);
  const [newStart, setNewStart] = useState('');
  const [newEnd, setNewEnd] = useState('');
  const [reason, setReason] = useState('');
  const [savingTiming, setSavingTiming] = useState(false);
  const [timingMsg, setTimingMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);
    try {
      const res = await tekronFetch('/v1/staff/head/overview?festSlug=tekron');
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
        setError('Unable to load HEAD Department Console.');
        return;
      }
      const json: HeadOverviewResponse = await res.json();
      setData(json);
      setState('ready');

      // Global exceptions loaded independently so a partial failure never breaks dept ops.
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
      setError('Network error while loading HEAD Department Console.');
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
    return (data?.events || []).filter((ev) => {
      if (q && !ev.title.toLowerCase().includes(q)) return false;
      if (statusFilter !== 'ALL' && ev.status !== statusFilter) return false;
      return true;
    });
  }, [data?.events, search, statusFilter]);

  const filteredAudit = useMemo(() => {
    const q = auditFilter.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) => l.action.toLowerCase().includes(q) || l.entityType.toLowerCase().includes(q),
    );
  }, [auditLogs, auditFilter]);

  const openTimingEditor = (ev: HeadEventRow) => {
    setEditingEvent(ev);
    setNewStart(toLocalInput(ev.startTime));
    setNewEnd(toLocalInput(ev.endTime));
    setReason('');
    setTimingMsg(null);
  };

  const handleSaveTimings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent || savingTiming) return;
    const startTime = toISOOrNull(newStart);
    const endTime = toISOOrNull(newEnd);
    if (!startTime || !endTime || endTime <= startTime || reason.trim().length < 3) {
      setTimingMsg(
        'Choose an end time after the start and enter a reason of at least three characters.',
      );
      return;
    }
    setSavingTiming(true);
    setTimingMsg(null);
    try {
      const res = await tekronFetch(`/v1/staff/events/${editingEvent.id}/timings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revision: editingEvent.revision,
          startTime,
          endTime,
          reason: reason.trim(),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setTimingMsg(err.detail || 'Failed to update event timings.');
        return;
      }
      setEditingEvent(null);
      await loadOverview(true);
    } catch {
      setTimingMsg('Unable to confirm the timing change. Refresh the schedule before retrying.');
    } finally {
      setSavingTiming(false);
    }
  };

  if (state === 'loading') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-12 text-slate-100">
        <div className="mx-auto max-w-7xl space-y-4">
          <div className="h-10 w-72 animate-pulse rounded bg-slate-800/80" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {Array.from({ length: 5 }).map((_, i) => (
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
          <h1 className="text-2xl font-bold">HEAD Department Console</h1>
          <p className="text-sm text-slate-400">
            Sign in with your Google account to manage your department.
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
          <h1 className="text-xl font-bold text-amber-200">HEAD Access Required</h1>
          <p className="text-sm text-slate-300">
            This console is restricted to appointed department{' '}
            <code className="text-amber-200">HEAD</code> members.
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
          <h1 className="text-xl font-bold text-red-200">Unable to Load Console</h1>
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

  const m = data.metrics;
  const deptLabel = data.departments.map((d) => d.name).join(', ');
  const kpis = [
    { label: 'Dept Events', value: m.totalEvents },
    {
      label: 'Live / Upcoming',
      value: `${m.ongoingEvents} / ${m.upcomingEvents}`,
      accent: 'text-blue-400',
    },
    { label: 'Registrations', value: m.totalRegistrations },
    {
      label: 'Checked In',
      value: `${m.totalCheckedIn} (${m.checkInPercentage}%)`,
      accent: 'text-emerald-400',
    },
    { label: 'SUBHEAD / Vol', value: `${m.activeSubheads} / ${m.activeVolunteers}` },
  ];

  return (
    <main className="bg-[var(--tekron-canvas)] px-4 py-8 text-slate-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-blue-400 hover:underline">
              ← Back to Staff Portal
            </Link>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
              HEAD Department Console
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

        {/* A. Department KPIs */}
        <section aria-label="Department metrics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {kpis.map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{k.label}</p>
              <p className={`mt-2 text-2xl font-extrabold ${k.accent || 'text-white'}`}>{k.value}</p>
            </div>
          ))}
        </section>

        {/* Quick Navigation */}
        <nav aria-label="HEAD tools" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {duties?.some((e) => e.scan) && (
            <Link className="tk-outline" href="/tekron/staff/checkin">
              Gate scanner →
            </Link>
          )}
          {duties?.some((e) => e.kit) && (
            <Link className="tk-outline" href="/tekron/staff/checkin?mode=swag">
              Kit pickup →
            </Link>
          )}
          <Link
            href="/tekron/staff/results"
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-blue-500/50"
          >
            <p className="text-sm font-bold text-white">Department Results →</p>
            <p className="mt-1 text-xs text-slate-400">Publish final results &amp; certificates</p>
          </Link>
          <Link
            href="/tekron/staff/events"
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-blue-500/50"
          >
            <p className="text-sm font-bold text-white">Global Fest CMS →</p>
            <p className="mt-1 text-xs text-slate-400">Sponsors, schedule &amp; FAQs</p>
          </Link>
          <Link
            href="/tekron/staff"
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-blue-500/50"
          >
            <p className="text-sm font-bold text-white">Roster &amp; Assignments →</p>
            <p className="mt-1 text-xs text-slate-400">SUBHEADs, volunteers &amp; delegations</p>
          </Link>
          <Link
            href="/tekron/staff/tasks"
            className="rounded-xl border border-violet-500/40 bg-violet-600/10 p-4 hover:border-violet-400"
          >
            <p className="text-sm font-bold text-white">Department Tasks →</p>
            <p className="mt-1 text-xs text-slate-300">Assign &amp; track department tasks</p>
          </Link>
          <Link
            href="/tekron/staff/shifts"
            className="rounded-xl border border-cyan-500/40 bg-cyan-600/10 p-4 hover:border-cyan-400"
          >
            <p className="text-sm font-bold text-white">Department Shifts →</p>
            <p className="mt-1 text-xs text-slate-300">Schedules &amp; staff attendance</p>
          </Link>
          <Link
            href="/tekron/staff/incidents"
            className="rounded-xl border border-rose-500/40 bg-rose-600/10 p-4 hover:border-rose-400"
          >
            <p className="text-sm font-bold text-white">Incidents →</p>
            <p className="mt-1 text-xs text-slate-300">Department incident handling &amp; escalation</p>
          </Link>
        </nav>

        {/* Attention */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-lg font-bold text-white">
            Operational Attention ({data.attention.length})
          </h2>
          {data.attention.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">No active department alerts.</p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-800 text-xs">
              {data.attention.map((item, i) => (
                <li
                  key={`${item.kind}-${item.entityId || i}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <span className="mr-2 rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                      {item.kind}
                    </span>
                    <span className="font-semibold text-white">{item.title}</span>
                    <span className="ml-2 text-slate-400">{item.detail}</span>
                  </div>
                  <Link href={item.targetHref} className="text-blue-400 hover:underline">
                    Open →
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* B. Department Events */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">Department Events</h2>
            <div className="flex gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search department events…"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter status"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="LIVE">Live</option>
                <option value="UPCOMING">Upcoming</option>
                <option value="COMPLETED">Completed</option>
              </select>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Timings</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Regs</th>
                  <th className="px-4 py-3">Checked In</th>
                  <th className="px-4 py-3">Staff</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-950/70">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      No department events match your filters.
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
                      <td className="px-4 py-3 text-slate-200">
                        {ev.registrationCount}
                        {ev.maxCapacity ? ` / ${ev.maxCapacity}` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-200">
                        {ev.checkedInCount} ({ev.attendancePercent}%)
                      </td>
                      <td className="px-4 py-3 text-slate-300">{ev.assignedStaffCount}</td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => openTimingEditor(ev)}
                          className="rounded border border-blue-500/40 bg-blue-600/15 px-2.5 py-1 font-semibold text-blue-200 hover:bg-blue-600/25"
                        >
                          Change Timings
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* D. Department Staff Roster */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">Department Staff &amp; Delegations</h2>
            <Link href="/tekron/staff" className="text-xs text-blue-400 hover:underline">
              Manage Roster →
            </Link>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 uppercase text-slate-400">
                <tr>
                  <th className="px-3 py-2.5">Member</th>
                  <th className="px-3 py-2.5">Role</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Delegations</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-950/70">
                {data.staff.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-white">{s.fullName}</p>
                      <p className="text-slate-400">{s.email}</p>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-slate-200">{s.festRole}</td>
                    <td className="px-3 py-2.5">{s.active ? 'ACTIVE' : 'INACTIVE'}</td>
                    <td className="px-3 py-2.5 text-slate-300">
                      {[
                        s.canManageVolunteers ? 'Volunteers' : null,
                        s.canCheckinDept ? 'Check-In' : null,
                        s.canSwagDept ? 'Swag' : null,
                      ]
                        .filter(Boolean)
                        .join(', ') || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* E. Department Payment Status (read-only) */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
          <h2 className="text-lg font-bold text-white">Department Payment Status (Read-Only)</h2>
          <div className="grid gap-3 sm:grid-cols-4 text-center text-xs">
            <div className="rounded-lg bg-slate-950 p-3">
              <p className="text-slate-400">Collected</p>
              <p className="mt-1 text-base font-bold text-emerald-400">
                {fmtINR(data.payments.collectedPaise)}
              </p>
            </div>
            <div className="rounded-lg bg-slate-950 p-3">
              <p className="text-slate-400">Paid</p>
              <p className="mt-1 text-base font-bold text-white">{data.payments.paidCount}</p>
            </div>
            <div className="rounded-lg bg-slate-950 p-3">
              <p className="text-slate-400">Pending</p>
              <p className="mt-1 text-base font-bold text-amber-300">{data.payments.pendingCount}</p>
            </div>
            <div className="rounded-lg bg-slate-950 p-3">
              <p className="text-slate-400">Failed</p>
              <p className="mt-1 text-base font-bold text-red-400">{data.payments.failedCount}</p>
            </div>
          </div>
        </section>

        {/* H, I, J. Global Exceptions */}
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
              {data.payments.globalRefunded} refunded • {data.payments.globalRefundPending} pending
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

      {/* Timing Change Modal */}
      {editingEvent && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Change Event Timings"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <form
            onSubmit={handleSaveTimings}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6"
          >
            <h3 className="text-lg font-bold text-white">Change Event Timings</h3>
            <p className="text-xs text-slate-400">
              {editingEvent.title} — Current: {fmtDT(editingEvent.startTime)} →{' '}
              {fmtDT(editingEvent.endTime)}
            </p>
            <input
              type="datetime-local"
              title="India Standard Time (IST)"
              required
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              type="datetime-local"
              title="India Standard Time (IST)"
              required
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              type="text"
              required
              minLength={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Change reason (required)"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            {timingMsg && <p className="text-xs text-red-300">{timingMsg}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTiming}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
              >
                {savingTiming ? 'Saving…' : 'Confirm'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
