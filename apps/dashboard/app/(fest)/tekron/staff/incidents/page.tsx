'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useWorkFilter } from '@/components/tekron/staff/Pages';
import { tekronFetch } from '@/lib/tekron-fetch';

interface Incident {
  id: string;
  departmentId: string;
  departmentName: string;
  eventId: string | null;
  eventTitle: string | null;
  reportedBy: string;
  reporterName: string;
  assignedTo: string | null;
  assigneeName: string | null;
  title: string;
  description: string;
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: 'OPEN' | 'ACKNOWLEDGED' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  location: string | null;
  resolutionNotes: string | null;
  escalatedToRole: string | null;
  criticalAlerted: boolean;
  version: number;
  createdAt: string;
}

interface IncidentOverview {
  festId?: string;
  role: string;
  canManage: boolean;
  total: number;
  open: number;
  acknowledged: number;
  inProgress: number;
  resolved: number;
  closed: number;
  highCount: number;
  criticalCount: number;
  myReports: number;
}

interface StaffRosterMember {
  id: string;
  userId: string | null;
  email: string;
  fullName: string | null;
  festRole: string;
  departmentId: string | null;
  departmentName: string | null;
  active: boolean;
}

interface EventOption {
  id: string;
  title: string;
  departmentId: string | null;
  departmentName?: string | null;
}

function formatStaffLabel(m: StaffRosterMember): string {
  const name = m.fullName?.trim() || m.email;
  const role = m.festRole.replace('_', ' ');
  return m.departmentName ? `${name} (${role} · ${m.departmentName})` : `${name} (${role})`;
}

interface ActivityEntry {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  note: string | null;
  createdAt: string;
}

const SEV_STYLE: Record<string, string> = {
  LOW: 'border-slate-600 bg-slate-800 text-slate-300',
  MEDIUM: 'border-amber-500/40 bg-amber-500/15 text-amber-200',
  HIGH: 'border-orange-500/50 bg-orange-500/15 text-orange-200',
  CRITICAL: 'border-rose-500/60 bg-rose-600/20 text-rose-200',
};

const CATEGORIES = [
  'SAFETY',
  'VENUE',
  'EQUIPMENT',
  'STAFFING',
  'CROWD',
  'SCHEDULE',
  'TECHNICAL',
  'OTHER',
];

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

export default function StaffIncidentsPage() {
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>(
    'loading',
  );
  const [overview, setOverview] = useState<IncidentOverview | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [tab, setTab] = useState<'all' | 'mine'>('all');
  const [statusF, setStatusF] = useState('');
  const [sevF, setSevF] = useState('');
  const [catF, setCatF] = useState('');
  const [deptF, setDeptF] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showReport, setShowReport] = useState(false);
  const [selected, setSelected] = useState<Incident | null>(null);
  const [timeline, setTimeline] = useState<ActivityEntry[]>([]);
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [roster, setRoster] = useState<StaffRosterMember[]>([]);
  const [eventOptions, setEventOptions] = useState<EventOption[]>([]);
  const [extraDepts, setExtraDepts] = useState<Array<{ id: string; name: string }>>([]);
  const [rosterState, setRosterState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [assignDrafts, setAssignDrafts] = useState<Record<string, string>>({});
  const [resolutionDrafts, setResolutionDrafts] = useState<Record<string, string>>({});
  const [severityDrafts, setSeverityDrafts] = useState<Record<string, string>>({});

  const [form, setForm] = useState({
    title: '',
    description: '',
    category: 'TECHNICAL',
    severity: 'MEDIUM',
    departmentId: '',
    eventId: '',
    location: '',
  });

  const loadVersion = useRef(0);
  const detailVersion = useRef(0);
  const { controls, filters } = useWorkFilter(
    incidents.length,
    JSON.stringify([statusF, sevF, catF, deptF]),
  );
  const loadData = useCallback(
    async (nextTab: 'all' | 'mine'): Promise<Incident[]> => {
      const version = ++loadVersion.current;
      setError(null);
      let nextIncidents: Incident[] = [];
      try {
        const ovRes = await tekronFetch('/v1/staff/incidents/overview?festSlug=tekron');
        if (version !== loadVersion.current) return nextIncidents;
        if (ovRes.status === 401) {
          setState('unauthenticated');
          return nextIncidents;
        }
        if (ovRes.status === 403) {
          setState('forbidden');
          return nextIncidents;
        }
        if (!ovRes.ok) {
          setState('error');
          setError('Unable to load incidents.');
          return nextIncidents;
        }
        const ov: IncidentOverview = await ovRes.json();
        if (version !== loadVersion.current) return nextIncidents;
        setOverview(ov);

        const effectiveTab = ov.canManage ? nextTab : 'mine';
        const p = new URLSearchParams({ festSlug: 'tekron' });
        if (effectiveTab === 'mine') p.set('scope', 'mine');
        if (statusF) p.set('status', statusF);
        if (sevF) p.set('severity', sevF);
        if (catF) p.set('category', catF);
        if (deptF.trim()) p.set('departmentId', deptF.trim());

        for (const [key, value] of new URLSearchParams(filters)) p.set(key, value);
        if (p.has('record')) p.delete('scope');
        const listRes = await tekronFetch(`/v1/staff/incidents?${p.toString()}`);
        if (version !== loadVersion.current) return nextIncidents;
        if (!listRes.ok) {
          const problem = await listRes.json().catch(() => null);
          if (version !== loadVersion.current) return nextIncidents;
          setState(
            listRes.status === 401 ? 'unauthenticated' : listRes.status === 403 ? 'forbidden' : 'error',
          );
          setError(problem?.detail || 'Unable to load incidents.');
          return nextIncidents;
        }
        const list = await listRes.json();
        if (version !== loadVersion.current) return nextIncidents;
        nextIncidents = Array.isArray(list?.incidents) ? list.incidents : [];
        setIncidents(nextIncidents);

        if (ov.canManage && ov.festId) {
          setRosterState('loading');
          setRosterError(null);
          try {
            const [rosRes, deptRes, evRes] = await Promise.all([
              tekronFetch(`/v1/staff/roster?festId=${encodeURIComponent(ov.festId)}`),
              tekronFetch(`/v1/staff/departments?festId=${encodeURIComponent(ov.festId)}`).catch(
                () => null,
              ),
              tekronFetch(`/v1/staff/events?festId=${encodeURIComponent(ov.festId)}`).catch(() => null),
            ]);
            if (deptRes && deptRes.ok) {
              const dj = await deptRes.json().catch(() => null);
              setExtraDepts(Array.isArray(dj?.departments) ? dj.departments : []);
            }
            if (evRes && evRes.ok) {
              const ej = await evRes.json().catch(() => null);
              const rawEvents = Array.isArray(ej?.events) ? ej.events : [];
              setEventOptions(
                rawEvents.map((ev: { id: string; title: string; department_id?: string | null }) => ({
                  id: ev.id,
                  title: ev.title,
                  departmentId: ev.department_id ?? null,
                })),
              );
            }
            if (!rosRes.ok) {
              setRoster([]);
              setRosterState('error');
              setRosterError(
                rosRes.status === 403
                  ? 'You are not authorized to load the staff roster.'
                  : 'Unable to load eligible staff members.',
              );
            } else {
              const rosJson = await rosRes.json();
              setRoster(Array.isArray(rosJson?.members) ? rosJson.members : []);
              setRosterState('ready');
            }
          } catch {
            setRoster([]);
            setRosterState('error');
            setRosterError('Network error while loading eligible staff members.');
          }
        } else {
          setRoster([]);
          setRosterState('idle');
          setRosterError(null);
          try {
            const volRes = await tekronFetch('/v1/staff/volunteer/overview?festSlug=tekron');
            if (volRes.ok) {
              const vj = await volRes.json().catch(() => null);
              const assignments = Array.isArray(vj?.assignments) ? vj.assignments : [];
              const opts: EventOption[] = assignments.map(
                (a: {
                  eventId: string;
                  title: string;
                  departmentId?: string | null;
                  departmentName?: string;
                }) => ({
                  id: a.eventId,
                  title: a.title,
                  departmentId: a.departmentId ?? null,
                  departmentName: a.departmentName ?? null,
                }),
              );
              setEventOptions(opts);
              setExtraDepts(
                opts
                  .filter((o): o is EventOption & { departmentId: string } => Boolean(o.departmentId))
                  .map((o) => ({ id: o.departmentId, name: o.departmentName || 'Department' })),
              );
            }
          } catch {
            // Keep existing event/dept lists empty if unavailable
          }
        }

        if (version !== loadVersion.current) return nextIncidents;
        setState('ready');
      } catch {
        if (version !== loadVersion.current) return nextIncidents;
        setState('error');
        setError('Network error while loading incidents.');
      }
      return nextIncidents;
    },
    [statusF, sevF, catF, deptF, filters],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(tab);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData, tab]);

  const openTimeline = async (inc: Incident) => {
    setSelected(inc);
    setTimeline([]);
    const version = ++detailVersion.current;
    try {
      const res = await tekronFetch(`/v1/staff/incidents/${inc.id}/activity`);
      if (!res.ok) throw new Error('History unavailable');
      const data = await res.json();
      if (version === detailVersion.current)
        setTimeline(Array.isArray(data?.activity) ? data.activity : []);
    } catch {
      if (version === detailVersion.current) setError('Unable to load incident history.');
    }
  };

  const eligibleMembers = useMemo(() => roster.filter((m) => m.active && Boolean(m.userId)), [roster]);

  const departments = useMemo(() => {
    const byId = new Map<string, string>();
    for (const d of extraDepts) {
      if (d.id && !byId.has(d.id)) {
        byId.set(d.id, d.name?.trim() || 'Department');
      }
    }
    for (const m of eligibleMembers) {
      if (m.departmentId && !byId.has(m.departmentId)) {
        byId.set(m.departmentId, m.departmentName?.trim() || 'Department');
      }
    }
    for (const inc of incidents) {
      if (inc.departmentId && !byId.has(inc.departmentId)) {
        byId.set(inc.departmentId, inc.departmentName?.trim() || 'Department');
      }
    }
    return Array.from(byId.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [extraDepts, eligibleMembers, incidents]);

  const handleAssign = async (inc: Incident) => {
    const selectedUserId = assignDrafts[inc.id] ?? inc.assignedTo ?? '';
    setError(null);
    setNotice(null);
    if (!selectedUserId) {
      setError('Please select an eligible staff member to assign.');
      return;
    }
    if (!eligibleMembers.some((m) => m.userId === selectedUserId)) {
      setError('Selected staff member is not eligible for assignment.');
      return;
    }
    setBusyId(inc.id);
    try {
      const res = await tekronFetch(`/v1/staff/incidents/${inc.id}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedTo: selectedUserId, version: inc.version }),
      });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        if (res.status === 409 && b?.code === 'VERSION_CONFLICT') {
          setSelected(null);
          await loadData(tab);
          setAssignDrafts((prev) => {
            const next = { ...prev };
            delete next[inc.id];
            return next;
          });
        }
        setError(b?.detail || 'Failed to assign incident.');
        return;
      }
      setNotice('Incident assigned.');
      const refreshed = await loadData(tab);
      if (selected?.id === inc.id) {
        const fresh = refreshed.find((item) => item.id === inc.id);
        await openTimeline(fresh ?? inc);
      }
    } catch {
      setError('Network error while updating the incident. Please refresh before retrying.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!form.departmentId.trim()) {
      setError('Please select a department before submitting the incident.');
      return;
    }
    if (creating) return;
    setCreating(true);
    try {
      const res = await tekronFetch('/v1/staff/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          festSlug: 'tekron',
          title: form.title.trim(),
          description: form.description.trim(),
          category: form.category,
          severity: form.severity,
          departmentId: form.departmentId.trim(),
          eventId: form.eventId.trim() || null,
          location: form.location.trim() || null,
        }),
      });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b?.detail || 'Failed to report incident.');
        return;
      }
      setNotice('Incident reported.');
      setShowReport(false);
      setForm({
        title: '',
        description: '',
        category: 'TECHNICAL',
        severity: 'MEDIUM',
        departmentId: '',
        eventId: '',
        location: '',
      });
      await loadData(tab);
    } catch {
      setError('Network error. Check the list before submitting again.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = async (inc: Incident, patch: Record<string, unknown>) => {
    setBusyId(inc.id);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/incidents/${inc.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...patch, version: inc.version }),
      });
      if (!res.ok) {
        const b = await res.json().catch(() => ({}));
        setError(b?.detail || 'Failed to update incident.');
        return;
      }
      setNotice('Incident updated.');
      const refreshed = await loadData(tab);
      if (selected?.id === inc.id) {
        const fresh = refreshed.find((item) => item.id === inc.id);
        await openTimeline(fresh ?? inc);
      }
    } catch {
      setError('Network error while updating the incident. Please refresh before retrying.');
    } finally {
      setBusyId(null);
    }
  };

  if (state === 'loading') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-12 text-slate-100">
        <div className="mx-auto max-w-6xl space-y-4">
          <div className="h-9 w-64 animate-pulse rounded bg-slate-800/80" />
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-20 animate-pulse rounded-xl border border-slate-800 bg-slate-900/80"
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
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900/80 p-8 text-center">
          <h1 className="text-xl font-bold text-white">Sign in required</h1>
          <Link
            href="/tekron/sign-in?returnTo=/tekron/staff/incidents"
            className="inline-block rounded-lg bg-rose-500 px-5 py-2.5 text-sm font-bold text-white"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  if (state === 'forbidden') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-rose-500/30 bg-slate-900/80 p-8 text-center">
          <h1 className="text-xl font-bold text-white">Staff Access Required</h1>
          <p className="text-sm text-slate-400">
            You are not an active Tekron staff member for this fest.
          </p>
        </div>
      </main>
    );
  }

  if (state === 'error') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-16 text-center text-slate-100">
        <p role="alert">{error}</p>
        <button
          type="button"
          onClick={() => void loadData(tab)}
          className="mt-4 rounded-lg bg-blue-600 px-4 py-2"
        >
          Retry
        </button>
      </main>
    );
  }

  return (
    <main className="bg-[var(--tekron-canvas)] px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-rose-400 hover:text-rose-300">
              ← Staff Portal
            </Link>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white">
              Operational Incident Management
            </h1>
            <p className="text-xs text-slate-400">
              Role: <span className="font-semibold text-rose-300">{overview?.role}</span> · Separate from
              participant support tickets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowReport((v) => !v)}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-500"
          >
            {showReport ? 'Close Form' : '+ Report Incident'}
          </button>
        </header>

        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          Operational reporting tool only — for life-safety emergencies, follow on-site emergency
          procedures and call emergency services immediately.
        </div>

        {error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
            {notice}
          </div>
        )}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Open', overview?.open ?? 0, 'text-white'],
            ['In Progress', overview?.inProgress ?? 0, 'text-cyan-300'],
            ['High Active', overview?.highCount ?? 0, 'text-orange-300'],
            ['Critical Active', overview?.criticalCount ?? 0, 'text-rose-300'],
            ['Resolved', overview?.resolved ?? 0, 'text-emerald-300'],
            ['My Reports', overview?.myReports ?? 0, 'text-violet-300'],
          ].map(([label, val, cls]) => (
            <div
              key={String(label)}
              className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5"
            >
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                {label}
              </div>
              <div className={`mt-1 text-2xl font-black ${cls}`}>{val}</div>
            </div>
          ))}
        </section>

        {showReport && (
          <form
            onSubmit={handleReport}
            className="grid gap-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-5 sm:grid-cols-2"
          >
            <h2 className="sm:col-span-2 text-base font-bold text-white">Report Operational Incident</h2>
            <input
              required
              placeholder="Incident title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              placeholder="Location / venue zone"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <select
              aria-label="Category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Severity"
              value={form.severity}
              onChange={(e) => setForm({ ...form, severity: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <label className="text-xs text-slate-400">
              Department
              <select
                required
                aria-label="Department"
                value={form.departmentId}
                disabled={
                  overview?.canManage &&
                  (rosterState === 'loading' || (departments.length === 0 && rosterState === 'error'))
                }
                onChange={(e) => setForm({ ...form, departmentId: e.target.value, eventId: '' })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
              >
                <option value="">
                  {rosterState === 'loading'
                    ? 'Loading departments…'
                    : departments.length === 0
                      ? 'No departments available'
                      : 'Select department…'}
                </option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Event {overview?.canManage ? '(Optional)' : '(Required for volunteers)'}
              <select
                required={!overview?.canManage}
                aria-label="Event"
                value={form.eventId}
                onChange={(e) => {
                  const nextEventId = e.target.value;
                  const ev = eventOptions.find((o) => o.id === nextEventId);
                  setForm({
                    ...form,
                    eventId: nextEventId,
                    departmentId: ev?.departmentId || form.departmentId,
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="">
                  {eventOptions.length === 0
                    ? 'No assigned events available'
                    : overview?.canManage
                      ? 'No specific event (optional)'
                      : 'Select assigned event…'}
                </option>
                {eventOptions
                  .filter(
                    (ev) =>
                      !form.departmentId || !ev.departmentId || ev.departmentId === form.departmentId,
                  )
                  .map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
              </select>
            </label>
            <textarea
              placeholder="Concise factual description (avoid unnecessary personal/medical details)"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              rows={3}
            />
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-rose-600 px-5 py-2 text-sm font-bold text-white hover:bg-rose-500"
              >
                Submit Report
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            {overview?.canManage && (
              <button
                type="button"
                onClick={() => setTab('all')}
                className={`rounded-lg px-3.5 py-2 text-sm font-semibold ${tab === 'all' ? 'bg-rose-600 text-white' : 'border border-slate-700 text-slate-300'}`}
              >
                All Visible
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`rounded-lg px-3.5 py-2 text-sm font-semibold ${!overview?.canManage || tab === 'mine' ? 'bg-rose-600 text-white' : 'border border-slate-700 text-slate-300'}`}
            >
              My Reports
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select
              aria-label="Filter status"
              value={statusF}
              onChange={(e) => setStatusF(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              <option value="">All Status</option>
              {['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter severity"
              value={sevF}
              onChange={(e) => setSevF(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              <option value="">All Severity</option>
              {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter category"
              value={catF}
              onChange={(e) => setCatF(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              <option value="">All Category</option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {overview?.canManage && (
              <select
                aria-label="Filter by department"
                value={deptF}
                onChange={(e) => setDeptF(e.target.value)}
                disabled={rosterState === 'loading' || departments.length === 0}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs disabled:opacity-60"
              >
                <option value="">All Departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {overview?.canManage && rosterError && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-200"
          >
            {rosterError}
          </div>
        )}
        {overview?.canManage && rosterState === 'ready' && eligibleMembers.length === 0 && (
          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
            No eligible active staff members found for assignment. Staff must sign in once before they
            can be assigned incidents.
          </div>
        )}

        <div className="space-y-3">
          {controls}
          {incidents.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
              No incidents match the current filters.
            </div>
          ) : (
            incidents.map((inc) => (
              <article key={inc.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void openTimeline(inc)}
                        className="text-base font-bold text-white hover:text-rose-300"
                      >
                        {inc.title}
                      </button>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold ${SEV_STYLE[inc.severity] || ''}`}
                      >
                        {inc.severity}
                      </span>
                      <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-200">
                        {inc.status}
                      </span>
                      <span className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300">
                        {inc.category}
                      </span>
                      {inc.escalatedToRole && (
                        <span className="rounded border border-rose-500/50 bg-rose-500/15 px-2 py-0.5 text-[10px] font-bold text-rose-200">
                          ESCALATED → {inc.escalatedToRole}
                        </span>
                      )}
                      {inc.criticalAlerted && (
                        <span className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
                          SRC ALERTED
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      {inc.departmentName}
                      {inc.eventTitle ? ` · ${inc.eventTitle}` : ''}
                      {inc.location ? ` · ${inc.location}` : ''} · Reported by {inc.reporterName}
                      {inc.assigneeName ? ` · Assigned to ${inc.assigneeName}` : ''} ·{' '}
                      {fmtDT(inc.createdAt)}
                    </div>
                    {inc.description && <p className="text-xs text-slate-300">{inc.description}</p>}
                  </div>
                  {overview?.canManage && (
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label={`Assign staff for ${inc.title}`}
                        value={assignDrafts[inc.id] ?? inc.assignedTo ?? ''}
                        disabled={
                          Boolean(busyId) ||
                          rosterState === 'loading' ||
                          rosterState === 'error' ||
                          eligibleMembers.length === 0
                        }
                        onChange={(e) =>
                          setAssignDrafts((prev) => ({ ...prev, [inc.id]: e.target.value }))
                        }
                        className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100 disabled:opacity-60"
                      >
                        <option value="">
                          {rosterState === 'loading'
                            ? 'Loading staff…'
                            : rosterState === 'error'
                              ? 'Roster unavailable'
                              : eligibleMembers.length === 0
                                ? 'No eligible staff'
                                : 'Select assignee…'}
                        </option>
                        {eligibleMembers.map((m) => (
                          <option key={m.userId!} value={m.userId!}>
                            {formatStaffLabel(m)}
                          </option>
                        ))}
                      </select>
                      <button
                        disabled={
                          Boolean(busyId) || rosterState !== 'ready' || eligibleMembers.length === 0
                        }
                        type="button"
                        onClick={() => void handleAssign(inc)}
                        className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-bold text-violet-200 disabled:opacity-50"
                      >
                        Assign
                      </button>
                      {inc.status === 'OPEN' && (
                        <button
                          disabled={Boolean(busyId)}
                          type="button"
                          onClick={() => void handleUpdate(inc, { status: 'ACKNOWLEDGED' })}
                          className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-bold text-cyan-200 disabled:opacity-50"
                        >
                          Acknowledge
                        </button>
                      )}
                      {(inc.status === 'OPEN' || inc.status === 'ACKNOWLEDGED') && (
                        <button
                          disabled={Boolean(busyId)}
                          type="button"
                          onClick={() => void handleUpdate(inc, { status: 'IN_PROGRESS' })}
                          className="rounded-lg border border-blue-500/40 bg-blue-500/15 px-2.5 py-1 text-xs font-bold text-blue-200 disabled:opacity-50"
                        >
                          Start
                        </button>
                      )}
                      {inc.status !== 'CLOSED' && (
                        <select
                          aria-label={`Severity for ${inc.title}`}
                          value={severityDrafts[inc.id] ?? inc.severity}
                          disabled={Boolean(busyId)}
                          onChange={(e) => {
                            const nextSev = e.target.value;
                            setSeverityDrafts((prev) => ({ ...prev, [inc.id]: nextSev }));
                            void handleUpdate(inc, { severity: nextSev });
                          }}
                          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100 disabled:opacity-50"
                        >
                          {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      )}
                      {inc.status !== 'RESOLVED' && inc.status !== 'CLOSED' && (
                        <>
                          <input
                            type="text"
                            aria-label={`Resolution note for ${inc.title}`}
                            placeholder="Resolution note"
                            value={resolutionDrafts[inc.id] ?? ''}
                            onChange={(e) =>
                              setResolutionDrafts((prev) => ({ ...prev, [inc.id]: e.target.value }))
                            }
                            className="w-36 rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                          />
                          <button
                            disabled={Boolean(busyId)}
                            type="button"
                            onClick={() => {
                              const note = (resolutionDrafts[inc.id] || '').trim();
                              if (!note) {
                                setError('Please enter a resolution note before resolving.');
                                return;
                              }
                              void handleUpdate(inc, { status: 'RESOLVED', resolutionNotes: note });
                            }}
                            className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-200 disabled:opacity-50"
                          >
                            Resolve
                          </button>
                        </>
                      )}
                      {inc.status === 'RESOLVED' && (
                        <button
                          disabled={Boolean(busyId)}
                          type="button"
                          onClick={() => void handleUpdate(inc, { status: 'CLOSED' })}
                          className="rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-200 disabled:opacity-50"
                        >
                          Close
                        </button>
                      )}
                      {inc.status !== 'RESOLVED' &&
                        inc.status !== 'CLOSED' &&
                        inc.escalatedToRole !== 'SRC' && (
                          <button
                            disabled={Boolean(busyId)}
                            type="button"
                            onClick={() => void handleUpdate(inc, { escalatedToRole: 'SRC' })}
                            className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-200 disabled:opacity-50"
                          >
                            Escalate
                          </button>
                        )}
                    </div>
                  )}
                </div>
              </article>
            ))
          )}
        </div>

        {selected && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={selected.title}
            className="fixed inset-0 z-50 flex justify-end bg-black/60"
          >
            <div className="h-full w-full max-w-md overflow-y-auto border-l border-slate-800 bg-[var(--tekron-surface)] p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">{selected.title}</h2>
                  <p className="text-xs text-slate-400">
                    {selected.category} · {selected.severity} · {selected.status}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="text-sm text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              {overview?.canManage && (
                <Link
                  className="text-blue-300"
                  href={'/tekron/staff/tasks?source=incident%20' + encodeURIComponent(selected.id)}
                >
                  Create follow-up task
                </Link>
              )}
              {selected.resolutionNotes && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-100">
                  <strong>Resolution:</strong> {selected.resolutionNotes}
                </div>
              )}
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Timeline (Immutable)
              </h3>
              <div className="space-y-2">
                {timeline.length === 0 ? (
                  <p className="text-xs text-slate-500">No entries yet.</p>
                ) : (
                  timeline.map((a) => (
                    <div
                      key={a.id}
                      className="rounded-lg border border-slate-800 bg-slate-900/60 p-2.5 text-xs"
                    >
                      <div className="flex justify-between font-semibold text-slate-200">
                        <span>{a.action}</span>
                        <span className="text-[10px] text-slate-500">{fmtDT(a.createdAt)}</span>
                      </div>
                      <div className="text-slate-400">
                        {a.actorName} ({a.actorRole})
                      </div>
                      {a.note && <div className="mt-1 text-slate-300">{a.note}</div>}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
