'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { TekronAuthButton } from '../../../../../components/tekron/TekronAuthButton';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface TaskOverview {
  total: number;
  open: number;
  inProgress: number;
  blocked: number;
  completed: number;
  cancelled: number;
  overdue: number;
  mineOpen: number;
  canCreate: boolean;
}

interface TaskRow {
  id: string;
  title: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'BLOCKED' | 'COMPLETED' | 'CANCELLED';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  creatorName: string;
  assigneeName: string;
  departmentName: string | null;
  eventTitle: string | null;
  location: string | null;
  dueAt: string | null;
  completionNote: string | null;
  version: number;
  isOverdue: boolean;
}

interface ActivityRow {
  id: string;
  actorRole: string;
  action: string;
  note: string | null;
  createdAt: string;
}

function fmtDT(iso: string | null): string {
  if (!iso) return 'No deadline';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function StaffTasksPage() {
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>('loading');
  const [overview, setOverview] = useState<TaskOverview | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [statusFilter, setStatusFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskRow | null>(null);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [statusNote, setStatusNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    setError(null);
    try {
      const ovRes = await tekronFetch('/v1/staff/tasks/overview?festSlug=tekron');
      if (ovRes.status === 401) {
        setState('unauthenticated');
        return;
      }
      if (ovRes.status === 403) {
        setState('forbidden');
        return;
      }
      if (!ovRes.ok) {
        setState('error');
        setError('Unable to load task overview.');
        return;
      }
      const ov: TaskOverview = await ovRes.json();
      setOverview(ov);

      const params = new URLSearchParams({ festSlug: 'tekron' });
      if (scope === 'mine') params.set('scope', 'mine');
      if (statusFilter) params.set('status', statusFilter);
      if (overdueOnly) params.set('overdue', 'true');

      const listRes = await tekronFetch(`/v1/staff/tasks?${params.toString()}`);
      if (listRes.ok) {
        setTasks((await listRes.json()).tasks || []);
      }
      setState('ready');
    } catch {
      setState('error');
      setError('Network error while loading tasks.');
    }
  }, [scope, statusFilter, overdueOnly]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadTasks();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadTasks]);

  const openTask = async (t: TaskRow) => {
    setSelectedTask(t);
    setStatusNote('');
    setActivity([]);
    const res = await tekronFetch(`/v1/staff/tasks/${t.id}/activity`);
    if (res.ok) {
      setActivity((await res.json()).activity || []);
    }
  };

  const handleStatusChange = async (taskId: string, newStatus: string) => {
    setError(null);
    const res = await tekronFetch(`/v1/staff/tasks/${taskId}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: newStatus, version: selectedTask?.version, note: statusNote.trim() || null }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      if (res.status === 409) {
        setSelectedTask(null);
        await loadTasks();
      }
      setError(err.detail || 'Failed to update task status.');
      return;
    }
    const updated: TaskRow = await res.json();
    setSelectedTask(updated);
    setStatusNote('');
    await loadTasks();
    const actRes = await tekronFetch(`/v1/staff/tasks/${taskId}/activity`);
    if (actRes.ok) setActivity((await actRes.json()).activity || []);
  };

  if (state === 'loading') {
    return (
      <main className="min-h-screen bg-[#060b16] px-6 py-12 text-slate-100">
        <div className="mx-auto max-w-5xl space-y-4">
          <div className="h-9 w-56 animate-pulse rounded bg-slate-800/80" />
          <div className="h-28 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70" />
        </div>
      </main>
    );
  }

  if (state === 'unauthenticated') {
    return (
      <main className="min-h-screen bg-[#060b16] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
          <h1 className="text-2xl font-bold">Staff Tasks</h1>
          <p className="text-sm text-slate-400">Sign in with your Google account to view your assigned tasks.</p>
          <TekronAuthButton />
        </div>
      </main>
    );
  }

  if (state === 'forbidden') {
    return (
      <main className="min-h-screen bg-[#060b16] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-amber-200">Staff Access Required</h1>
          <p className="text-sm text-slate-300">Active Tekron staff role required to access tasks.</p>
          <Link href="/tekron" className="inline-block text-sm text-blue-400 hover:underline">
            ← Return to Tekron
          </Link>
        </div>
      </main>
    );
  }

  if (state === 'error' || !overview) {
    return (
      <main className="min-h-screen bg-[#060b16] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-red-200">Unable to Load Tasks</h1>
          <p className="text-sm text-slate-300">{error || 'Unexpected error.'}</p>
          <button type="button" onClick={() => void loadTasks()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white">
            Retry
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#060b16] px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-blue-400 hover:underline">
              ← Back to Staff Portal
            </Link>
            <h1 className="mt-1 text-3xl font-extrabold text-white">Shared Staff Tasks</h1>
          </div>
          <TekronAuthButton />
        </header>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-200">{error}</div>
        )}

        {/* Metrics */}
        <section className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 text-center">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <p className="text-[11px] uppercase text-slate-400">Open</p>
            <p className="mt-1 text-2xl font-extrabold text-white">{overview.open}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <p className="text-[11px] uppercase text-slate-400">In Progress</p>
            <p className="mt-1 text-2xl font-extrabold text-blue-400">{overview.inProgress}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <p className="text-[11px] uppercase text-slate-400">Blocked</p>
            <p className="mt-1 text-2xl font-extrabold text-amber-400">{overview.blocked}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <p className="text-[11px] uppercase text-slate-400">Completed</p>
            <p className="mt-1 text-2xl font-extrabold text-emerald-400">{overview.completed}</p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3">
            <p className="text-[11px] uppercase text-slate-400">Overdue</p>
            <p className="mt-1 text-2xl font-extrabold text-red-400">{overview.overdue}</p>
          </div>
        </section>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setScope('mine')}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${scope === 'mine' ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-300 border border-slate-700'}`}
          >
            My Tasks ({overview.mineOpen})
          </button>
          {overview.canCreate && (
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${scope === 'all' ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-300 border border-slate-700'}`}
            >
              Tasks I Manage ({overview.total})
            </button>
          )}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter status"
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="BLOCKED">Blocked</option>
            <option value="COMPLETED">Completed</option>
            <option value="CANCELLED">Cancelled</option>
          </select>
          <label className="flex items-center gap-1.5 text-xs text-slate-300 ml-1">
            <input type="checkbox" checked={overdueOnly} onChange={(e) => setOverdueOnly(e.target.checked)} />
            Overdue only
          </label>
        </div>

        {/* Task List */}
        {tasks.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
            No tasks match the current view.
          </div>
        ) : (
          <div className="space-y-3">
            {tasks.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => void openTask(t)}
                className="w-full rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-left hover:border-blue-500/50 transition"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-white">{t.title}</span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">{t.priority}</span>
                    {t.isOverdue && (
                      <span className="rounded bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-300">OVERDUE</span>
                    )}
                  </div>
                  <span className="rounded bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-300">{t.status}</span>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">
                  Owner: {t.assigneeName} • Due: {fmtDT(t.dueAt)}
                  {t.eventTitle ? ` • ${t.eventTitle}` : ''}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Detail & Status Drawer */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-white">{selectedTask.title}</h2>
                <p className="text-xs text-slate-400">
                  {selectedTask.priority} • {selectedTask.status} • Due {fmtDT(selectedTask.dueAt)}
                </p>
              </div>
              <button type="button" onClick={() => setSelectedTask(null)} className="text-xs text-slate-400 hover:text-white">
                Close
              </button>
            </div>
            {selectedTask.description && <p className="text-sm text-slate-200">{selectedTask.description}</p>}
            <p className="text-xs text-slate-400">
              Assigned to: <span className="text-slate-200">{selectedTask.assigneeName}</span> • Created by:{' '}
              <span className="text-slate-200">{selectedTask.creatorName}</span>
            </p>
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Optional note / blocked reason…"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => void handleStatusChange(selectedTask.id, 'IN_PROGRESS')} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white">
                Mark In Progress
              </button>
              <button type="button" onClick={() => void handleStatusChange(selectedTask.id, 'BLOCKED')} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white">
                Mark Blocked
              </button>
              <button type="button" onClick={() => void handleStatusChange(selectedTask.id, 'COMPLETED')} className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                Mark Completed
              </button>
            </div>
            <div className="border-t border-slate-800 pt-3">
              <h3 className="text-xs font-bold uppercase text-slate-400">Activity History</h3>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {activity.length === 0 ? (
                  <li className="text-slate-500">No activity recorded yet.</li>
                ) : (
                  activity.map((a) => (
                    <li key={a.id}>
                      <span className="font-semibold text-blue-300">{a.action}</span> ({a.actorRole}) • {fmtDT(a.createdAt)}
                      {a.note ? ` — "${a.note}"` : ''}
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
