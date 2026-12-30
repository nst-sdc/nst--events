'use client';

import { downloadReport } from '@/lib/tekron-csv';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TekronAuthButton } from '../../../../../components/tekron/TekronAuthButton';
import { toLocalInput, toISOOrNull } from '../../../../../lib/tekron-time';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface CommandMetrics {
  totalEvents: number;
  ongoingEvents: number;
  upcomingEvents: number;
  completedEvents: number;
  totalRegistrations: number;
  totalCheckedIn: number;
  checkInPercentage: number;
  activeDepartments: number;
  openSupportTickets: number;
  recentTimingChanges: number;
}

interface EventOpRow {
  id: string;
  title: string;
  slug: string;
  departmentId: string | null;
  departmentName: string;
  revision?: string;
  startTime: string;
  endTime: string;
  status: 'LIVE' | 'UPCOMING' | 'COMPLETED';
  visibility: string;
  registrationCount: number;
  maxCapacity: number | null;
  checkedInCount: number;
  attendancePercent: number;
  timingChangedCount: number;
}

interface DeptRow {
  id: string;
  name: string;
  headNames: string[];
  subheadCount: number;
  volunteerCount: number;
  eventCount: number;
  registrationTotal: number;
  checkedInTotal: number;
  openSupportTickets: number;
  upcomingEvents: number;
}

interface PaymentSummary {
  paidCount: number;
  pendingCount: number;
  failedCount: number;
  refundedCount: number;
  refundPendingCount: number;
  collectedPaise: number;
}

interface AttentionItem {
  kind: string;
  title: string;
  detail: string;
  targetHref: string;
  entityId?: string;
  timestamp: string;
}

interface OverviewResponse {
  festId: string;
  festName: string;
  festSlug: string;
  refreshedAt: string;
  capabilities: Record<string, boolean>;
  metrics: CommandMetrics;
  events: EventOpRow[];
  departments: DeptRow[];
  payments: PaymentSummary;
  attention: AttentionItem[];
}

interface AuditLogRow {
  id: number;
  actorId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  createdAt: string;
}

interface SupportTicketRow {
  id: string;
  subject: string;
  status: string;
  category: string;
  email: string;
}

function formatDateTime(iso: string): string {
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

function formatINR(paise: number): string {
  return `₹${(paise / 100).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

import { useWorkspace } from '@/components/tekron/staff/workspace';
export default function SRCCommandCentrePage() {
  const duties = useWorkspace()?.events;
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>(
    'loading',
  );
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  // Filters & sorting
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<'time' | 'registrations' | 'attendance'>('time');
  const [auditFilter, setAuditFilter] = useState('');

  // Timing edit modal
  const [editingEvent, setEditingEvent] = useState<EventOpRow | null>(null);
  const [newStart, setNewStart] = useState('');
  const [newEnd, setNewEnd] = useState('');
  const [reason, setReason] = useState('');
  const [savingTiming, setSavingTiming] = useState(false);
  const [timingMsg, setTimingMsg] = useState<string | null>(null);

  const loadOverview = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);
    try {
      const res = await tekronFetch('/v1/staff/src/overview?festSlug=tekron');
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
        setError('Unable to load SRC Command Centre data.');
        return;
      }
      const json: OverviewResponse = await res.json();
      setData(json);
      setState('ready');

      const [audRes, supRes] = await Promise.all([
        tekronFetch(`/v1/staff/audit-logs?festId=${encodeURIComponent(json.festId)}`),
        tekronFetch(`/v1/staff/support/tickets?festId=${json.festId}`),
      ]);
      if (audRes.ok) {
        const aj = await audRes.json();
        setAuditLogs(Array.isArray(aj?.auditLogs) ? aj.auditLogs.slice(0, 20) : []);
      }
      if (supRes.ok) {
        const sj = await supRes.json();
        setTickets(Array.isArray(sj?.tickets) ? sj.tickets : []);
      }
    } catch {
      setState('error');
      setError('Network error while loading SRC Command Centre.');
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

  useEffect(() => {
    if (state !== 'ready' || refreshing || editingEvent) return;
    const timer = setInterval(() => {
      if (!document.hidden && navigator.onLine) void loadOverview(true);
    }, 30000);
    return () => clearInterval(timer);
  }, [state, refreshing, editingEvent, loadOverview]);

  const filteredEvents = useMemo(() => {
    const list = data?.events || [];
    const q = search.trim().toLowerCase();
    return list
      .filter((ev) => {
        if (q && !ev.title.toLowerCase().includes(q) && !ev.departmentName.toLowerCase().includes(q))
          return false;
        if (deptFilter !== 'ALL' && (ev.departmentId || 'UNASSIGNED') !== deptFilter) return false;
        if (statusFilter !== 'ALL' && ev.status !== statusFilter) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'registrations') return b.registrationCount - a.registrationCount;
        if (sortBy === 'attendance') return b.attendancePercent - a.attendancePercent;
        return new Date(a.startTime).getTime() - new Date(b.startTime).getTime();
      });
  }, [data?.events, search, deptFilter, statusFilter, sortBy]);

  const filteredAudit = useMemo(() => {
    const q = auditFilter.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter(
      (l) => l.action.toLowerCase().includes(q) || l.entityType.toLowerCase().includes(q),
    );
  }, [auditLogs, auditFilter]);

  const hasCap = useCallback((cap: string) => Boolean(data?.capabilities?.[cap]), [data?.capabilities]);
  const isSeniorSRC =
    hasCap('staff.appoint_src') ||
    hasCap('staff.appoint_head') ||
    hasCap('dept.override_decision') ||
    hasCap('dept.resolve_dispute');

  const openTimingEditor = (ev: EventOpRow) => {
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
          <div className="h-10 w-64 animate-pulse rounded bg-slate-800/80" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div
                key={i}
                className="h-24 animate-pulse rounded-xl bg-slate-900/90 border border-slate-800"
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
          <h1 className="text-2xl font-bold">SRC Command Centre</h1>
          <p className="text-sm text-slate-400">
            Sign in with your Google account to access fest-wide operations.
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
          <h1 className="text-xl font-bold text-amber-200">SRC Access Required</h1>
          <p className="text-sm text-slate-300">
            The SRC Command Centre is restricted to appointed{' '}
            <code className="text-amber-200">SRC_2YR</code> and{' '}
            <code className="text-amber-200">SRC_1YR</code> organisers.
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
          <h1 className="text-xl font-bold text-red-200">Unable to Load Command Centre</h1>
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
  const kpis = [
    { label: 'Total Events', value: m.totalEvents },
    { label: 'Live Now', value: m.ongoingEvents, accent: 'text-emerald-400' },
    { label: 'Upcoming', value: m.upcomingEvents, accent: 'text-blue-400' },
    { label: 'Registrations', value: m.totalRegistrations },
    { label: 'Checked In', value: m.totalCheckedIn, accent: 'text-cyan-400' },
    { label: 'Check-In Rate', value: `${m.checkInPercentage}%` },
    { label: 'Departments', value: m.activeDepartments },
    {
      label: 'Open Tickets',
      value: m.openSupportTickets,
      accent: m.openSupportTickets > 0 ? 'text-amber-400' : undefined,
    },
  ];

  return (
    <main className="bg-[var(--tekron-canvas)] px-4 py-8 text-slate-100 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl space-y-8">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-6">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-blue-400 hover:underline">
              ← Back to Staff Portal
            </Link>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
              SRC Command Centre
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              {data.festName} • Auto-refresh every 30s • Last refreshed{' '}
              {formatDateTime(data.refreshedAt)}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void loadOverview(true)}
              disabled={refreshing}
              className="rounded-lg border border-blue-500/40 bg-blue-600/15 px-3.5 py-2 text-xs font-semibold text-blue-200 hover:bg-blue-600/25 disabled:opacity-50"
            >
              {refreshing ? 'Refreshing…' : 'Refresh Data'}
            </button>
            <TekronAuthButton />
          </div>
        </header>

        {/* A. Command Overview KPIs */}
        <section
          aria-label="Command overview metrics"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          {kpis.map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{k.label}</p>
              <p className={`mt-2 text-3xl font-extrabold ${k.accent || 'text-white'}`}>{k.value}</p>
            </div>
          ))}
        </section>

        {/* Quick Navigation */}
        <nav aria-label="SRC tools" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
            href="/tekron/staff/events"
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-blue-500/50"
          >
            <p className="text-sm font-bold text-white">Fest CMS →</p>
            <p className="mt-1 text-xs text-slate-400">Sponsors, schedule &amp; FAQs</p>
          </Link>
          <Link
            href="/tekron/staff/payments"
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-blue-500/50"
          >
            <p className="text-sm font-bold text-white">Payments &amp; Refunds →</p>
            <p className="mt-1 text-xs text-slate-400">Read-only payment &amp; refund analytics</p>
          </Link>
          <Link
            href="/tekron/staff"
            className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 hover:border-blue-500/50"
          >
            <p className="text-sm font-bold text-white">Staff Roster →</p>
            <p className="mt-1 text-xs text-slate-400">Manage authorised staff &amp; volunteers</p>
          </Link>
          <Link
            href="/tekron/staff/tasks"
            className="rounded-xl border border-violet-500/40 bg-violet-600/10 p-4 hover:border-violet-400"
          >
            <p className="text-sm font-bold text-white">Tasks →</p>
            <p className="mt-1 text-xs text-slate-300">
              Fest-wide task assignment &amp; overdue tracking
            </p>
          </Link>
          <Link
            href="/tekron/staff/shifts"
            className="rounded-xl border border-cyan-500/40 bg-cyan-600/10 p-4 hover:border-cyan-400"
          >
            <p className="text-sm font-bold text-white">Shifts &amp; Attendance →</p>
            <p className="mt-1 text-xs text-slate-300">
              Fest calendar, overrides &amp; staff attendance
            </p>
          </Link>
          <Link
            href="/tekron/staff/incidents"
            className="rounded-xl border border-rose-500/40 bg-rose-600/10 p-4 hover:border-rose-400"
          >
            <p className="text-sm font-bold text-white">Incidents →</p>
            <p className="mt-1 text-xs text-slate-300">Operational issues, escalations &amp; alerts</p>
          </Link>
        </nav>

        {/* Senior SRC Controls (SRC_2YR only) */}
        {isSeniorSRC && (
          <section className="rounded-2xl border border-blue-500/40 bg-blue-950/25 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-blue-200">Senior SRC Controls (SRC_2YR)</h2>
                <p className="text-xs text-slate-300">
                  Seniority-exclusive authority enabled by backend capabilities.
                </p>
              </div>
              <Link
                href="/tekron/staff"
                className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
              >
                Open Roster Appointment Tools →
              </Link>
            </div>
            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {hasCap('staff.appoint_src') && (
                <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-3 py-1 text-blue-200">
                  Appoint / remove SRC_1YR
                </span>
              )}
              {hasCap('staff.appoint_head') && (
                <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-3 py-1 text-blue-200">
                  Appoint / remove HEADs
                </span>
              )}
              {hasCap('dept.override_decision') && (
                <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-3 py-1 text-blue-200">
                  Override department decisions
                </span>
              )}
              {hasCap('dept.resolve_dispute') && (
                <span className="rounded-full border border-blue-400/40 bg-blue-500/15 px-3 py-1 text-blue-200">
                  Resolve inter-department disputes
                </span>
              )}
            </div>
          </section>
        )}

        {/* D. Operational Attention Centre */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <h2 className="text-lg font-bold text-white">
            Operational Attention Centre ({data.attention.length})
          </h2>
          {data.attention.length === 0 ? (
            <p className="mt-3 text-sm text-slate-400">
              No active attention items flagged from current database state.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-slate-800">
              {data.attention.map((item, idx) => (
                <li
                  key={`${item.kind}-${item.entityId || idx}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
                >
                  <div>
                    <span className="mr-2 rounded bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                      {item.kind}
                    </span>
                    <span className="font-semibold text-white">{item.title}</span>
                    <span className="ml-2 text-xs text-slate-400">{item.detail}</span>
                  </div>
                  <Link
                    href={item.targetHref}
                    className="text-xs font-medium text-blue-400 hover:underline"
                  >
                    View →
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* B. Live Event Operations */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-white">Live Event Operations</h2>
            <button
              className="rounded-lg border border-slate-600 p-2 text-sm"
              onClick={() =>
                downloadReport('attendance', [
                  ['Event', 'Department', 'Registered', 'Checked in', 'Capacity', 'Start'],
                  ...filteredEvents.map((e) => [
                    e.title,
                    e.departmentName,
                    e.registrationCount,
                    e.checkedInCount,
                    e.maxCapacity,
                    e.startTime,
                  ]),
                ])
              }
            >
              Export filtered CSV
            </button>
            <div className="flex flex-wrap gap-2">
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search events…"
                className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
              />
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                aria-label="Filter by department"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="ALL">All Departments</option>
                {data.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by status"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="ALL">All Statuses</option>
                <option value="LIVE">Live</option>
                <option value="UPCOMING">Upcoming</option>
                <option value="COMPLETED">Completed</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'time' | 'registrations' | 'attendance')}
                aria-label="Sort events"
                className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="time">Sort: Time</option>
                <option value="registrations">Sort: Registrations</option>
                <option value="attendance">Sort: Attendance %</option>
              </select>
            </div>
          </div>
          <div className="overflow-x-auto rounded-xl border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-900 uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Window</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Regs</th>
                  <th className="px-4 py-3">Checked In</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-950/70">
                {filteredEvents.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-slate-500">
                      No events match the current filters.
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
                          <span className="ml-2 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                            Rescheduled ×{ev.timingChangedCount}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-300">{ev.departmentName}</td>
                      <td className="px-4 py-3 text-slate-400">
                        {formatDateTime(ev.startTime)} → {formatDateTime(ev.endTime)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span
                          className={`inline-flex whitespace-nowrap rounded px-2 py-0.5 text-[11px] font-semibold ${
                            ev.status === 'LIVE'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : ev.status === 'UPCOMING'
                                ? 'bg-blue-500/20 text-blue-300'
                                : 'bg-slate-800 text-slate-400'
                          }`}
                        >
                          {ev.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-200">
                        {ev.registrationCount}
                        {ev.maxCapacity ? ` / ${ev.maxCapacity}` : ''}
                        {ev.maxCapacity && ev.registrationCount >= ev.maxCapacity * 0.9 ? (
                          <span className="block text-xs text-amber-300">
                            {ev.registrationCount >= ev.maxCapacity
                              ? 'Registration capacity reached'
                              : 'Over 90% registered'}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-slate-200">
                        {ev.checkedInCount} ({ev.attendancePercent}%)
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        {hasCap('event.change_timings') && (
                          <button
                            type="button"
                            onClick={() => openTimingEditor(ev)}
                            className="whitespace-nowrap rounded border border-blue-500/40 bg-blue-600/15 px-3 py-1.5 font-semibold text-blue-200 hover:bg-blue-600/25"
                          >
                            Change Timings
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* C. Department Overview */}
        <section className="space-y-3">
          <h2 className="text-lg font-bold text-white">Department Overview</h2>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.departments.map((d) => (
              <div
                key={d.id}
                className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 space-y-2"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-white">{d.name}</h3>
                  <span className="text-xs text-slate-400">{d.eventCount} events</span>
                </div>
                <p className="text-xs text-slate-300">
                  HEAD:{' '}
                  {d.headNames.length > 0 ? (
                    d.headNames.join(', ')
                  ) : (
                    <span className="text-amber-300">Unassigned</span>
                  )}
                </p>
                <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
                  <div className="rounded bg-slate-950 p-2">
                    <p className="text-slate-400">SUBHEADs</p>
                    <p className="font-bold text-white">{d.subheadCount}</p>
                  </div>
                  <div className="rounded bg-slate-950 p-2">
                    <p className="text-slate-400">Volunteers</p>
                    <p className="font-bold text-white">{d.volunteerCount}</p>
                  </div>
                  <div className="rounded bg-slate-950 p-2">
                    <p className="text-slate-400">Tickets</p>
                    <p className="font-bold text-white">{d.openSupportTickets}</p>
                  </div>
                </div>
                <p className="text-[11px] text-slate-400">
                  {d.registrationTotal} regs • {d.checkedInTotal} checked in • {d.upcomingEvents}{' '}
                  upcoming
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* E. Read-only Payment & Refund Overview */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-white">Payment &amp; Refund Overview (Read-Only)</h2>
              <p className="text-xs text-slate-400">
                Refund execution and Razorpay settings are handled exclusively by the backend
                payment-gateway workflow.
              </p>
            </div>
            <Link
              href="/tekron/staff/payments"
              className="text-xs font-semibold text-blue-400 hover:underline"
            >
              Open Read-Only Ledger →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6 text-center text-xs">
            <div className="rounded-lg bg-slate-950 p-3">
              <p className="text-slate-400">Collected</p>
              <p className="mt-1 text-base font-bold text-emerald-400">
                {formatINR(data.payments.collectedPaise)}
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
            <div className="rounded-lg bg-slate-950 p-3">
              <p className="text-slate-400">Refund Pending</p>
              <p className="mt-1 text-base font-bold text-amber-300">
                {data.payments.refundPendingCount}
              </p>
            </div>
            <div className="rounded-lg bg-slate-950 p-3">
              <p className="text-slate-400">Refunded</p>
              <p className="mt-1 text-base font-bold text-slate-200">{data.payments.refundedCount}</p>
            </div>
          </div>
        </section>

        {/* Emergency Announcements status note */}
        <section className="rounded-xl border border-slate-800 bg-slate-900/40 p-4 text-xs text-slate-400">
          <strong className="text-slate-200">Emergency Announcements:</strong> Fest-wide emergency
          announcement broadcast API is not yet implemented in the backend. No email-blast stub is
          exposed.
        </section>

        {/* F & G. Support & Audit Grid */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Support Inbox ({tickets.length})</h2>
              <Link href="/tekron/staff#support" className="text-xs text-blue-400 hover:underline">
                Manage →
              </Link>
            </div>
            {tickets.length === 0 ? (
              <p className="text-xs text-slate-500">No support tickets found.</p>
            ) : (
              <ul className="divide-y divide-slate-800 text-xs">
                {tickets.slice(0, 8).map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="font-semibold text-white">{t.subject}</p>
                      <p className="text-slate-400">{t.category}</p>
                    </div>
                    <span className="rounded bg-slate-800 px-2 py-0.5 font-semibold text-slate-300">
                      {t.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-3">
                <h2 className="text-lg font-bold text-white">Audit Activity (Read-Only)</h2>
                <Link
                  href="/tekron/staff/audit"
                  className="text-xs font-medium text-blue-400 hover:underline"
                >
                  View all →
                </Link>
              </div>
              <input
                type="search"
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                placeholder="Filter action…"
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-white"
              />
            </div>
            {filteredAudit.length === 0 ? (
              <p className="text-xs text-slate-500">No matching audit entries.</p>
            ) : (
              <ul className="divide-y divide-slate-800 text-xs">
                {filteredAudit.slice(0, 8).map((l) => (
                  <li key={l.id} className="py-2">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-blue-300">{l.action}</span>
                      <span className="text-slate-500">{formatDateTime(l.createdAt)}</span>
                    </div>
                    <p className="text-slate-400">{l.entityType}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Restricted Timing-Change Modal */}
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
              {editingEvent.title} — Current: {formatDateTime(editingEvent.startTime)} →{' '}
              {formatDateTime(editingEvent.endTime)}
            </p>
            <label className="block text-xs text-slate-300">
              New Start Time
              <input
                type="datetime-local"
                title="India Standard Time (IST)"
                required
                value={newStart}
                onChange={(e) => setNewStart(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="block text-xs text-slate-300">
              New End Time
              <input
                type="datetime-local"
                title="India Standard Time (IST)"
                required
                value={newEnd}
                onChange={(e) => setNewEnd(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="block text-xs text-slate-300">
              Change Reason (required, logged to audit trail)
              <input
                type="text"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., Auditorium rescheduled"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            {timingMsg && <p className="text-xs text-red-300">{timingMsg}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="rounded-lg border border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingTiming}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {savingTiming ? 'Saving…' : 'Confirm Timing Change'}
              </button>
            </div>
          </form>
        </div>
      )}
    </main>
  );
}
