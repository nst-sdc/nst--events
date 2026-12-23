'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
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

const CATEGORIES = ['SAFETY', 'VENUE', 'EQUIPMENT', 'STAFFING', 'CROWD', 'SCHEDULE', 'TECHNICAL', 'OTHER'];

function fmtDT(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function StaffIncidentsPage() {
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>('loading');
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
  const [busyId, setBusyId] = useState<string | null>(null);

  const [form, setForm] = useState({
    title: '', description: '', category: 'TECHNICAL', severity: 'MEDIUM',
    departmentId: '', eventId: '', location: '',
  });

  const loadData = useCallback(async (nextTab: 'all' | 'mine') => {
    setError(null);
    try {
      const ovRes = await tekronFetch('/v1/staff/incidents/overview?festSlug=tekron');
      if (ovRes.status === 401) { setState('unauthenticated'); return; }
      if (ovRes.status === 403) { setState('forbidden'); return; }
      if (!ovRes.ok) { setState('error'); setError('Unable to load incidents.'); return; }
      const ov: IncidentOverview = await ovRes.json();
      setOverview(ov);

      const effectiveTab = ov.canManage ? nextTab : 'mine';
      const p = new URLSearchParams({ festSlug: 'tekron' });
      if (effectiveTab === 'mine') p.set('scope', 'mine');
      if (statusF) p.set('status', statusF);
      if (sevF) p.set('severity', sevF);
      if (catF) p.set('category', catF);
      if (deptF.trim()) p.set('departmentId', deptF.trim());

      const listRes = await tekronFetch(`/v1/staff/incidents?${p.toString()}`);
      if (listRes.ok) {
        const j = await listRes.json();
        setIncidents(Array.isArray(j?.incidents) ? j.incidents : []);
      }
      setState('ready');
    } catch {
      setState('error');
      setError('Network error while loading incidents.');
    }
  }, [statusF, sevF, catF, deptF]);

  useEffect(() => {
    const id = window.setTimeout(() => { void loadData(tab); }, 0);
    return () => window.clearTimeout(id);
  }, [loadData, tab]);

  const openTimeline = async (inc: Incident) => {
    setSelected(inc);
    setTimeline([]);
    const res = await tekronFetch(`/v1/staff/incidents/${inc.id}/activity`);
    if (res.ok) {
      const j = await res.json();
      setTimeline(Array.isArray(j?.activity) ? j.activity : []);
    }
  };

  const handleReport = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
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
    setForm({ title: '', description: '', category: 'TECHNICAL', severity: 'MEDIUM', departmentId: '', eventId: '', location: '' });
    await loadData(tab);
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
      await loadData(tab);
      if (selected?.id === inc.id) await openTimeline(inc);
    } finally {
      setBusyId(null);
    }
  };

  if (state === 'loading') {
    return (
      <main className="min-h-screen bg-[#060b16] px-6 py-12 text-slate-100">
        <div className="mx-auto max-w-6xl space-y-4">
          <div className="h-9 w-64 animate-pulse rounded bg-slate-800/80" />
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-20 animate-pulse rounded-xl border border-slate-800 bg-slate-900/80" />)}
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
          <Link href="/tekron/sign-in?returnTo=/tekron/staff/incidents" className="inline-block rounded-lg bg-rose-500 px-5 py-2.5 text-sm font-bold text-white">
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
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#060b16] px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-rose-400 hover:text-rose-300">← Staff Portal</Link>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white">Operational Incident Management</h1>
            <p className="text-xs text-slate-400">
              Role: <span className="font-semibold text-rose-300">{overview?.role}</span> · Separate from participant support tickets.
            </p>
          </div>
          <button type="button" onClick={() => setShowReport((v) => !v)}
            className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-500">
            {showReport ? 'Close Form' : '+ Report Incident'}
          </button>
        </header>

        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          Operational reporting tool only — for life-safety emergencies, follow on-site emergency procedures and call emergency services immediately.
        </div>

        {error && <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</div>}
        {notice && <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">{notice}</div>}

        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {[
            ['Open', overview?.open ?? 0, 'text-white'],
            ['In Progress', overview?.inProgress ?? 0, 'text-cyan-300'],
            ['High Active', overview?.highCount ?? 0, 'text-orange-300'],
            ['Critical Active', overview?.criticalCount ?? 0, 'text-rose-300'],
            ['Resolved', overview?.resolved ?? 0, 'text-emerald-300'],
            ['My Reports', overview?.myReports ?? 0, 'text-violet-300'],
          ].map(([label, val, cls]) => (
            <div key={String(label)} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">{label}</div>
              <div className={`mt-1 text-2xl font-black ${cls}`}>{val}</div>
            </div>
          ))}
        </section>

        {showReport && (
          <form onSubmit={handleReport} className="grid gap-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-5 sm:grid-cols-2">
            <h2 className="sm:col-span-2 text-base font-bold text-white">Report Operational Incident</h2>
            <input required placeholder="Incident title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <input placeholder="Location / venue zone" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <select aria-label="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select aria-label="Severity" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white">
              {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input required placeholder="Department UUID" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <input placeholder="Optional Event UUID (required for volunteers)" value={form.eventId} onChange={(e) => setForm({ ...form, eventId: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" />
            <textarea placeholder="Concise factual description (avoid unnecessary personal/medical details)" value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="sm:col-span-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white" rows={3} />
            <div className="sm:col-span-2 flex justify-end">
              <button type="submit" className="rounded-lg bg-rose-600 px-5 py-2 text-sm font-bold text-white hover:bg-rose-500">
                Submit Report
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-2">
            {overview?.canManage && (
              <button type="button" onClick={() => setTab('all')}
                className={`rounded-lg px-3.5 py-2 text-sm font-semibold ${tab === 'all' ? 'bg-rose-600 text-white' : 'border border-slate-700 text-slate-300'}`}>
                All Visible
              </button>
            )}
            <button type="button" onClick={() => setTab('mine')}
              className={`rounded-lg px-3.5 py-2 text-sm font-semibold ${!overview?.canManage || tab === 'mine' ? 'bg-rose-600 text-white' : 'border border-slate-700 text-slate-300'}`}>
              My Reports
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Filter status" value={statusF} onChange={(e) => setStatusF(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs">
              <option value="">All Status</option>
              {['OPEN', 'ACKNOWLEDGED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select aria-label="Filter severity" value={sevF} onChange={(e) => setSevF(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs">
              <option value="">All Severity</option>
              {['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select aria-label="Filter category" value={catF} onChange={(e) => setCatF(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs">
              <option value="">All Category</option>
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            {overview?.canManage && (
              <input placeholder="Dept UUID" value={deptF} onChange={(e) => setDeptF(e.target.value)}
                className="w-36 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs" />
            )}
          </div>
        </div>

        <div className="space-y-3">
          {incidents.length === 0 ? (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
              No incidents match the current filters.
            </div>
          ) : incidents.map((inc) => (
            <article key={inc.id} className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={() => void openTimeline(inc)} className="text-base font-bold text-white hover:text-rose-300">
                      {inc.title}
                    </button>
                    <span className={`rounded border px-2 py-0.5 text-[10px] font-bold ${SEV_STYLE[inc.severity] || ''}`}>{inc.severity}</span>
                    <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-bold text-slate-200">{inc.status}</span>
                    <span className="rounded border border-slate-700 px-2 py-0.5 text-[10px] text-slate-300">{inc.category}</span>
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
                    {inc.departmentName}{inc.eventTitle ? ` · ${inc.eventTitle}` : ''}{inc.location ? ` · ${inc.location}` : ''} · Reported by {inc.reporterName} · {fmtDT(inc.createdAt)}
                  </div>
                  {inc.description && <p className="text-xs text-slate-300">{inc.description}</p>}
                </div>
                {overview?.canManage && (
                  <div className="flex flex-wrap gap-2">
                    {inc.status === 'OPEN' && (
                      <button disabled={busyId === inc.id} type="button" onClick={() => void handleUpdate(inc, { status: 'ACKNOWLEDGED' })}
                        className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-1 text-xs font-bold text-cyan-200">
                        Acknowledge
                      </button>
                    )}
                    {inc.status !== 'RESOLVED' && inc.status !== 'CLOSED' && (
                      <button disabled={busyId === inc.id} type="button" onClick={() => void handleUpdate(inc, { status: 'RESOLVED', resolutionNotes: 'Resolved by staff' })}
                        className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-200">
                        Resolve
                      </button>
                    )}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>

        {selected && (
          <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
            <div className="h-full w-full max-w-md overflow-y-auto border-l border-slate-800 bg-[#0b1222] p-6 space-y-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">{selected.title}</h2>
                  <p className="text-xs text-slate-400">{selected.category} · {selected.severity} · {selected.status}</p>
                </div>
                <button type="button" onClick={() => setSelected(null)} className="text-sm text-slate-400 hover:text-white">Close</button>
              </div>
              {selected.resolutionNotes && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-100">
                  <strong>Resolution:</strong> {selected.resolutionNotes}
                </div>
              )}
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Timeline (Immutable)</h3>
              <div className="space-y-2">
                {timeline.length === 0 ? <p className="text-xs text-slate-500">No entries yet.</p> : timeline.map((a) => (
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
        )}
      </div>
    </main>
  );
}
