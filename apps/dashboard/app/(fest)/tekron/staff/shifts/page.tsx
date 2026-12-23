'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { toISOOrNull } from '../../../../../lib/tekron-time';
import { tekronFetch } from '@/lib/tekron-fetch';

interface ShiftAttendance {
  id: string;
  shiftId: string;
  staffUserId: string;
  staffName: string;
  expectedStart: string;
  expectedEnd: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: 'PRESENT' | 'LATE' | 'ABSENT' | 'EXCUSED';
  recordedBy: string;
  notes: string | null;
  version: number;
  updatedAt: string;
}

interface StaffShift {
  id: string;
  festId: string;
  departmentId: string;
  departmentName: string;
  eventId: string | null;
  eventTitle: string | null;
  assignedTo: string;
  assignedName: string;
  createdBy: string;
  supervisorName: string;
  title: string;
  description: string;
  venue: string | null;
  instructions: string;
  startsAt: string;
  endsAt: string;
  status: 'SCHEDULED' | 'CANCELLED' | 'COMPLETED';
  version: number;
  attendance?: ShiftAttendance | null;
}

interface ShiftOverview {
  festId: string;
  role: string;
  canManageShifts: boolean;
  canOverrideOverlap: boolean;
  totalShifts: number;
  scheduled: number;
  completed: number;
  cancelled: number;
  myUpcoming: number;
  presentCount: number;
  lateCount: number;
  absentCount: number;
  excusedCount: number;
}

interface AuditEntry {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  note: string | null;
  createdAt: string;
}

function fmtDT(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

function fmtDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: '2-digit', month: 'short' });
}

const ATT_BADGE: Record<string, string> = {
  PRESENT: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  LATE: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  ABSENT: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  EXCUSED: 'border-sky-500/40 bg-sky-500/15 text-sky-300',
};

const SHIFT_BADGE: Record<string, string> = {
  SCHEDULED: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200',
  COMPLETED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200',
  CANCELLED: 'border-slate-600 bg-slate-800 text-slate-400',
};

export default function StaffShiftsPage() {
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>('loading');
  const [overview, setOverview] = useState<ShiftOverview | null>(null);
  const [shifts, setShifts] = useState<StaffShift[]>([]);
  const [tab, setTab] = useState<'mine' | 'manage'>('mine');
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [deptFilter, setDeptFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selected, setSelected] = useState<StaffShift | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create shift form
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    title: '',
    departmentId: '',
    assignedTo: '',
    eventId: '',
    venue: '',
    instructions: '',
    startsAt: '',
    endsAt: '',
    overrideOverlap: false,
    overrideReason: '',
  });

  const loadData = useCallback(async (nextTab: 'mine' | 'manage') => {
    setError(null);
    try {
      const ovRes = await tekronFetch('/v1/staff/shifts/overview?festSlug=tekron');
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
        setError('Unable to load shift overview.');
        return;
      }
      const ov: ShiftOverview = await ovRes.json();
      setOverview(ov);

      const params = new URLSearchParams({ festSlug: 'tekron' });
      if (nextTab === 'mine') params.set('scope', 'mine');
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (deptFilter.trim()) params.set('departmentId', deptFilter.trim());

      const listRes = await tekronFetch(`/v1/staff/shifts?${params.toString()}`);
      if (listRes.ok) {
        const j = await listRes.json();
        setShifts(Array.isArray(j?.shifts) ? j.shifts : []);
      }
      setState('ready');
    } catch {
      setState('error');
      setError('Network error while loading shifts.');
    }
  }, [statusFilter, deptFilter]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(tab);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData, tab]);

  const openDetail = async (s: StaffShift) => {
    setSelected(s);
    setAudit([]);
    const res = await tekronFetch(`/v1/staff/shifts/${s.id}/audit`);
    if (res.ok) {
      const j = await res.json();
      setAudit(Array.isArray(j?.audit) ? j.audit : []);
    }
  };

  const handleAttendance = async (s: StaffShift, action: 'CHECK_IN' | 'CHECK_OUT' | 'RECORD', status?: string) => {
    setBusyId(s.id);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/shifts/${s.id}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, status }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.detail || 'Attendance update failed.');
        return;
      }
      setNotice(`Attendance updated (${action.replace('_', ' ')}).`);
      await loadData(tab);
      if (selected?.id === s.id) await openDetail(s);
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const payload = {
      festSlug: 'tekron',
      title: form.title.trim(),
      departmentId: form.departmentId.trim(),
      assignedTo: form.assignedTo.trim(),
      eventId: form.eventId.trim() || null,
      venue: form.venue.trim() || null,
      instructions: form.instructions.trim(),
      startsAt: form.startsAt ? toISOOrNull(form.startsAt) : '',
      endsAt: form.endsAt ? toISOOrNull(form.endsAt) : '',
      overrideOverlap: form.overrideOverlap,
      overrideReason: form.overrideReason.trim(),
    };
    const res = await tekronFetch('/v1/staff/shifts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      setError(body?.detail || 'Failed to schedule shift.');
      return;
    }
    setNotice('Shift scheduled.');
    setShowCreate(false);
    setForm({
      title: '', departmentId: '', assignedTo: '', eventId: '', venue: '',
      instructions: '', startsAt: '', endsAt: '', overrideOverlap: false, overrideReason: '',
    });
    await loadData(tab);
  };

  const groupedByDay = useMemo(() => {
    const map = new Map<string, StaffShift[]>();
    for (const s of shifts) {
      const key = fmtDay(s.startsAt);
      const bucket = map.get(key) || [];
      bucket.push(s);
      map.set(key, bucket);
    }
    return Array.from(map.entries());
  }, [shifts]);

  if (state === 'loading') {
    return (
      <main className="min-h-screen bg-[#060b16] px-6 py-12 text-slate-100">
        <div className="mx-auto max-w-6xl space-y-4">
          <div className="h-9 w-64 animate-pulse rounded bg-slate-800/80" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-20 animate-pulse rounded-xl border border-slate-800 bg-slate-900/80" />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (state === 'unauthenticated') {
    return (
      <main className="min-h-screen bg-[#060b16] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center">
          <h1 className="text-xl font-bold text-white">Sign in required</h1>
          <p className="text-sm text-slate-400">Sign in with your Tekron staff account to view shifts and attendance.</p>
          <Link href="/tekron/sign-in?returnTo=/tekron/staff/shifts" className="inline-block rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950">
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  if (state === 'forbidden') {
    return (
      <main className="min-h-screen bg-[#060b16] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-rose-500/30 bg-slate-900/80 p-8 text-center">
          <h1 className="text-xl font-bold text-white">Staff Access Required</h1>
          <p className="text-sm text-slate-400">You are not an active Tekron staff member for this fest.</p>
          <Link href="/tekron" className="inline-block rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200">
            Back to Tekron
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#060b16] px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-cyan-400 hover:text-cyan-300">
              ← Staff Portal
            </Link>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white">Shift Scheduling & Attendance</h1>
            <p className="text-sm text-slate-400">
              Role: <span className="font-semibold text-cyan-300">{overview?.role || 'STAFF'}</span> · Staff attendance is strictly separate from participant check-in.
            </p>
          </div>
          {overview?.canManageShifts && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400"
            >
              {showCreate ? 'Close Form' : '+ Schedule Shift'}
            </button>
          )}
        </header>

        {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{notice}</div>}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['My Upcoming', overview?.myUpcoming ?? 0, 'text-cyan-300'],
            ['Scheduled', overview?.scheduled ?? 0, 'text-white'],
            ['Present', overview?.presentCount ?? 0, 'text-emerald-300'],
            ['Late', overview?.lateCount ?? 0, 'text-amber-300'],
            ['Absent', overview?.absentCount ?? 0, 'text-rose-300'],
            ['Excused', overview?.excusedCount ?? 0, 'text-sky-300'],
          ].map(([label, val, cls]) => (
            <div key={String(label)} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</div>
              <div className={`mt-1 text-2xl font-black ${cls}`}>{val}</div>
            </div>
          ))}
        </section>

        {showCreate && overview?.canManageShifts && (
          <form onSubmit={handleCreate} className="grid gap-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-5 sm:grid-cols-2">
            <h2 className="sm:col-span-2 text-base font-bold text-white">New Staff Shift</h2>
            <input required placeholder="Shift title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <input placeholder="Reporting venue / gate" value={form.venue} onChange={(e) => setForm({ ...form, venue: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <input required placeholder="Department UUID" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <input required placeholder="Assignee User UUID" value={form.assignedTo} onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <label className="text-xs text-slate-400">
              Start time
              <input required type="datetime-local" title="India Standard Time (IST)" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            </label>
            <label className="text-xs text-slate-400">
              End time
              <input required type="datetime-local" title="India Standard Time (IST)" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            </label>
            <input placeholder="Optional Event UUID" value={form.eventId} onChange={(e) => setForm({ ...form, eventId: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <input placeholder="Reporting instructions" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            {overview.canOverrideOverlap && (
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <label className="flex items-center gap-2 text-xs text-amber-300">
                  <input type="checkbox" checked={form.overrideOverlap} onChange={(e) => setForm({ ...form, overrideOverlap: e.target.checked })} />
                  Override overlap (SRC audited)
                </label>
                {form.overrideOverlap && (
                  <input required placeholder="Mandatory override reason" value={form.overrideReason} onChange={(e) => setForm({ ...form, overrideReason: e.target.value })}
                    className="flex-1 rounded-lg border border-amber-500/40 bg-slate-950 px-3 py-1.5 text-sm text-white" />
                )}
              </div>
            )}
            <div className="sm:col-span-2 flex justify-end">
              <button type="submit" className="rounded-lg bg-cyan-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400">
                Save Shift
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button type="button" onClick={() => setTab('mine')}
              className={`rounded-lg px-3.5 py-2 text-sm font-semibold ${tab === 'mine' ? 'bg-cyan-500 text-slate-950' : 'border border-slate-700 text-slate-300'}`}>
              My Shifts
            </button>
            {overview?.canManageShifts && (
              <button type="button" onClick={() => setTab('manage')}
                className={`rounded-lg px-3.5 py-2 text-sm font-semibold ${tab === 'manage' ? 'bg-cyan-500 text-slate-950' : 'border border-slate-700 text-slate-300'}`}>
                Manage Shifts
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Filter shift status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200">
              <option value="ALL">All statuses</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            {tab === 'manage' && (
              <input placeholder="Dept UUID filter" value={deptFilter} onChange={(e) => setDeptFilter(e.target.value)}
                className="w-40 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200" />
            )}
            <button type="button" onClick={() => setView((v) => (v === 'list' ? 'calendar' : 'list'))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200">
              {view === 'list' ? 'Calendar View' : 'List View'}
            </button>
          </div>
        </div>

        {shifts.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
            No shifts found for the selected filters.
          </div>
        ) : view === 'calendar' ? (
          <div className="space-y-5">
            {groupedByDay.map(([day, items]) => (
              <section key={day} className="space-y-2.5">
                <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300">{day}</h2>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((s) => (
                    <button key={s.id} type="button" onClick={() => void openDetail(s)}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-left transition hover:border-cyan-500/50">
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-white">{s.title}</div>
                        <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${SHIFT_BADGE[s.status] || ''}`}>{s.status}</span>
                      </div>
                      <div className="mt-1 text-xs text-slate-400">{fmtDT(s.startsAt)} → {fmtDT(s.endsAt)}</div>
                      <div className="mt-1 text-xs text-slate-300">{s.venue || 'Location TBA'} · {s.assignedName}</div>
                      {s.attendance && (
                        <span className={`mt-2 inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${ATT_BADGE[s.attendance.status] || ''}`}>
                          {s.attendance.status}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {shifts.map((s) => (
              <article key={s.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" onClick={() => void openDetail(s)} className="text-base font-bold text-white hover:text-cyan-300">
                        {s.title}
                      </button>
                      <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${SHIFT_BADGE[s.status] || ''}`}>{s.status}</span>
                      {s.attendance && (
                        <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${ATT_BADGE[s.attendance.status] || ''}`}>
                          {s.attendance.status}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-300">
                      {fmtDT(s.startsAt)} → {fmtDT(s.endsAt)} · {s.venue || 'Venue TBA'}
                    </div>
                    <div className="text-xs text-slate-400">
                      Assigned: <span className="text-slate-200">{s.assignedName}</span> · Dept: {s.departmentName}
                      {s.eventTitle ? ` · Event: ${s.eventTitle}` : ''} · Supervisor: {s.supervisorName}
                    </div>
                    {s.instructions && <p className="text-xs text-slate-400">{s.instructions}</p>}
                  </div>
                  {overview?.canManageShifts && tab === 'manage' && (
                    <div className="flex flex-wrap gap-2">
                      <button disabled={busyId === s.id} type="button" onClick={() => void handleAttendance(s, 'CHECK_IN')}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 disabled:opacity-50">
                        Check In
                      </button>
                      <button disabled={busyId === s.id} type="button" onClick={() => void handleAttendance(s, 'CHECK_OUT')}
                        className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 disabled:opacity-50">
                        Check Out
                      </button>
                      <button disabled={busyId === s.id} type="button" onClick={() => void handleAttendance(s, 'RECORD', 'ABSENT')}
                        className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 disabled:opacity-50">
                        Mark Absent
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        {selected && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
            <div className="h-full w-full max-w-md overflow-y-auto border-l border-slate-800 bg-[#0b1222] p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">{selected.title}</h2>
                  <p className="text-xs text-slate-400">{selected.departmentName} · {selected.assignedName}</p>
                </div>
                <button type="button" onClick={() => setSelected(null)} className="text-sm text-slate-400 hover:text-white">Close</button>
              </div>
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-1 text-slate-300">
                <div>Time: {fmtDT(selected.startsAt)} → {fmtDT(selected.endsAt)}</div>
                <div>Venue: {selected.venue || 'TBA'}</div>
                <div>Supervisor: {selected.supervisorName}</div>
                <div>Check-in: {fmtDT(selected.attendance?.checkInAt ?? null)}</div>
                <div>Check-out: {fmtDT(selected.attendance?.checkOutAt ?? null)}</div>
              </div>
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Audit History (Immutable)</h3>
                <div className="mt-2 space-y-2">
                  {audit.length === 0 ? (
                    <p className="text-xs text-slate-500">No audit entries yet.</p>
                  ) : audit.map((a) => (
                    <div key={a.id} className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 text-xs">
                      <div className="flex justify-between font-semibold text-slate-200">
                        <span>{a.action}</span>
                        <span className="text-[10px] text-slate-500">{fmtDT(a.createdAt)}</span>
                      </div>
                      <div className="text-slate-400">{a.actorName} ({a.actorRole})</div>
                      {a.note && <div className="mt-1 text-slate-300">{a.note}</div>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
