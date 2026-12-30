'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { TekronAuthButton } from '../../../../../components/tekron/TekronAuthButton';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface AssignmentRow {
  eventId: string;
  title: string;
  slug: string;
  description: string | null;
  departmentName: string;
  venue: string | null;
  startTime: string;
  endTime: string;
  status: 'LIVE' | 'UPCOMING' | 'COMPLETED' | 'CANCELLED';
  canCheckin: boolean;
  canSwag: boolean;
  supervisorName: string | null;
}

interface VolunteerOverviewResponse {
  festId: string;
  festName: string;
  volunteerName: string;
  refreshedAt: string;
  capabilities: {
    'checkin.perform'?: boolean;
    'swag.manage'?: boolean;
  };
  nextAssignment: AssignmentRow | null;
  assignments: AssignmentRow[];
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

export default function VolunteerWorkspacePage() {
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>(
    'loading',
  );
  const [data, setData] = useState<VolunteerOverviewResponse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadOverview = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    setError(null);
    try {
      const res = await tekronFetch('/v1/staff/volunteer/overview?festSlug=tekron');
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
        setError('Unable to load your assignments.');
        return;
      }
      const json: VolunteerOverviewResponse = await res.json();
      setData(json);
      setState('ready');
    } catch {
      setState('error');
      setError('Network error while loading your assignments.');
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

  if (state === 'loading') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-4 py-8 text-slate-100">
        <div className="mx-auto max-w-2xl space-y-4">
          <div className="h-8 w-48 animate-pulse rounded bg-slate-800/80" />
          <div className="h-32 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/80" />
          <div className="h-24 animate-pulse rounded-2xl border border-slate-800 bg-slate-900/80" />
        </div>
      </main>
    );
  }

  if (state === 'unauthenticated') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-4 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
          <h1 className="text-2xl font-bold">Volunteer Workspace</h1>
          <p className="text-sm text-slate-400">
            Sign in with your Google account to see your assigned events.
          </p>
          <TekronAuthButton />
        </div>
      </main>
    );
  }

  if (state === 'forbidden') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-4 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-amber-200">Volunteer Access Only</h1>
          <p className="text-sm text-slate-300">
            This workspace is reserved for active <code className="text-amber-200">VOLUNTEER</code>{' '}
            members.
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
      <main className="bg-[var(--tekron-canvas)] px-4 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-red-200">Unable to Load Assignments</h1>
          <p className="text-sm text-slate-300">{error || 'Unexpected error occurred.'}</p>
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            className="min-h-[44px] rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  const groups: Array<{ label: string; key: AssignmentRow['status'] }> = [
    { label: 'Live Now', key: 'LIVE' },
    { label: 'Upcoming', key: 'UPCOMING' },
    { label: 'Completed', key: 'COMPLETED' },
    { label: 'Cancelled', key: 'CANCELLED' },
  ];

  const hasCheckinCap = Boolean(data.capabilities['checkin.perform']);
  const hasSwagCap = Boolean(data.capabilities['swag.manage']);

  return (
    <main className="bg-[var(--tekron-canvas)] px-4 py-6 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Header */}
        <header className="flex items-start justify-between gap-3 border-b border-slate-800 pb-4">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-blue-400 hover:underline">
              ← Staff Portal
            </Link>
            <h1 className="mt-1 text-2xl font-extrabold text-white">
              {data.volunteerName || 'Volunteer'}
            </h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="rounded-full bg-blue-500/20 px-2.5 py-0.5 font-semibold text-blue-300">
                VOLUNTEER
              </span>
              <span className="text-slate-400">{data.assignments.length} assigned</span>
              {hasCheckinCap && (
                <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-semibold text-emerald-300">
                  Check-In
                </span>
              )}
              {hasSwagCap && (
                <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 font-semibold text-cyan-300">
                  Swag
                </span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadOverview(true)}
            disabled={refreshing}
            className="min-h-[40px] rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-slate-200 disabled:opacity-50"
          >
            {refreshing ? '…' : 'Refresh'}
          </button>
        </header>

        {/* Next Assignment Highlight */}
        <Link
          href="/tekron/staff/tasks"
          className="flex min-h-[48px] items-center justify-between rounded-xl border border-violet-500/40 bg-violet-600/15 px-4 py-3 text-sm font-bold text-white hover:border-violet-400"
        >
          <span>My Tasks</span>
          <span className="text-xs text-violet-200">View &amp; update status →</span>
        </Link>
        <Link
          href="/tekron/staff/shifts"
          className="flex min-h-[48px] items-center justify-between rounded-xl border border-cyan-500/40 bg-cyan-600/15 px-4 py-3 text-sm font-bold text-white hover:border-cyan-400"
        >
          <span>My Shifts</span>
          <span className="text-xs text-cyan-200">Schedule &amp; attendance →</span>
        </Link>
        <Link
          href="/tekron/staff/incidents"
          className="flex min-h-[48px] items-center justify-between rounded-xl border border-rose-500/40 bg-rose-600/15 px-4 py-3 text-sm font-bold text-white hover:border-rose-400"
        >
          <span>Report Incident</span>
          <span className="text-xs text-rose-200">Issues &amp; my reports →</span>
        </Link>

        {data.nextAssignment && (
          <section className="rounded-2xl border border-blue-500/40 bg-blue-950/30 p-5 space-y-3">
            <p className="text-[11px] font-bold uppercase tracking-wider text-blue-300">
              Next Assignment
            </p>
            <div>
              <h2 className="text-xl font-extrabold text-white">{data.nextAssignment.title}</h2>
              <p className="mt-1 text-sm text-slate-300">
                {fmtDT(data.nextAssignment.startTime)} → {fmtDT(data.nextAssignment.endTime)}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Venue: {data.nextAssignment.venue || 'Not provided'} •{' '}
                {data.nextAssignment.departmentName}
              </p>
              <p className="mt-0.5 text-xs text-slate-400">
                Supervisor: {data.nextAssignment.supervisorName || 'Not provided'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {data.nextAssignment.canCheckin && (
                <Link
                  href={`/tekron/staff/checkin?eventId=${encodeURIComponent(data.nextAssignment.eventId)}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-blue-600 px-4 text-sm font-bold text-white hover:bg-blue-500"
                >
                  Open Check-In Scanner →
                </Link>
              )}
              {data.nextAssignment.canSwag && (
                <Link
                  href={`/tekron/staff/checkin?mode=swag&eventId=${encodeURIComponent(data.nextAssignment.eventId)}`}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-cyan-500/40 bg-cyan-600/20 px-4 text-sm font-bold text-cyan-200"
                >
                  Swag Distribution →
                </Link>
              )}
            </div>
          </section>
        )}

        {/* Empty State */}
        {data.assignments.length === 0 ? (
          <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-2">
            <h2 className="text-lg font-bold text-white">No Active Event Assignments</h2>
            <p className="text-sm text-slate-400">
              You currently have no active event assignments. Please contact your department supervisor
              if you expect to be assigned.
            </p>
          </section>
        ) : (
          <div className="space-y-6">
            {groups.map(({ label, key }) => {
              const items = data.assignments.filter((a) => a.status === key);
              if (items.length === 0) return null;
              return (
                <section key={key} className="space-y-3">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {label} ({items.length})
                  </h2>
                  <div className="space-y-3">
                    {items.map((a) => (
                      <article
                        key={a.eventId}
                        className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              href={`/tekron/${a.slug}`}
                              className="text-base font-bold text-white hover:text-blue-400"
                            >
                              {a.title}
                            </Link>
                            <p className="text-xs text-slate-400">{a.departmentName}</p>
                          </div>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              a.status === 'LIVE'
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : a.status === 'CANCELLED'
                                  ? 'bg-red-500/20 text-red-300'
                                  : 'bg-slate-800 text-slate-300'
                            }`}
                          >
                            {a.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-300 space-y-0.5">
                          <p>
                            {fmtDT(a.startTime)} → {fmtDT(a.endTime)}
                          </p>
                          <p className="text-slate-400">Venue: {a.venue || 'Not provided'}</p>
                          <p className="text-slate-400">
                            Supervisor: {a.supervisorName || 'Not provided'}
                          </p>
                        </div>
                        {a.status !== 'CANCELLED' && (a.canCheckin || a.canSwag) && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {a.canCheckin && (
                              <Link
                                href={`/tekron/staff/checkin?eventId=${encodeURIComponent(a.eventId)}`}
                                className="inline-flex min-h-[40px] items-center rounded-lg bg-blue-600/20 border border-blue-500/40 px-3 text-xs font-semibold text-blue-200"
                              >
                                Check-In Scanner →
                              </Link>
                            )}
                            {a.canSwag && (
                              <Link
                                href={`/tekron/staff/checkin?mode=swag&eventId=${encodeURIComponent(a.eventId)}`}
                                className="inline-flex min-h-[40px] items-center rounded-lg bg-cyan-600/20 border border-cyan-500/40 px-3 text-xs font-semibold text-cyan-200"
                              >
                                Swag →
                              </Link>
                            )}
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        <footer className="pt-2 text-center text-[11px] text-slate-500">
          Refreshed {fmtDT(data.refreshedAt)} • Active internet connection required for QR scanning
        </footer>
      </div>
    </main>
  );
}
