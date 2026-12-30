'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  UserMinus,
  UsersRound,
  X,
} from 'lucide-react';
import { tekronFetch } from '../../../../../lib/tekron-fetch';
import { tekronSignInUrl } from '../../../../../lib/tekron-sign-in';
import {
  StaffEmptyState,
  StaffKpiCard,
  StaffPageHeader,
  StaffStatusBadge,
} from '../../../../../components/tekron/staff/ui';

import { EventStaffManager } from '@/components/tekron/EventStaffManager';
import { refreshWorkspace, useWorkspace, useRoleImpact } from '@/components/tekron/staff/workspace';
interface RosterMember {
  revision: string;
  userId?: string | null;
  id: string;
  email: string;
  fullName?: string | null;
  festRole?: string;
  fest_role?: string;
  departmentId?: string | null;
  departmentName?: string | null;
  phone?: string | null;
  phoneVisible?: boolean;
  active?: boolean;
}

interface DeptOpt {
  id: string;
  name: string;
}

type FestRoleValue =
  | 'SRC_2YR'
  | 'SRC_1YR'
  | 'HEAD'
  | 'SUBHEAD'
  | 'VOLUNTEER'
  | 'JUDGE'
  | 'MENTOR'
  | 'FACULTY_COORDINATOR'
  | 'CAMPUS_REP';

const ROLE_TABS = [
  'ALL',
  'SRC_2YR',
  'SRC_1YR',
  'SRC',
  'HEAD',
  'SUBHEAD',
  'VOLUNTEER',
  'JUDGE',
  'MENTOR',
  'FACULTY_COORDINATOR',
  'CAMPUS_REP',
] as const;

const ROLE_BADGE: Record<string, string> = {
  SRC_2YR: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  SRC_1YR: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  SRC: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  HEAD: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  SUBHEAD: 'bg-teal-500/15 text-teal-300 border-teal-500/30',
  VOLUNTEER: 'bg-zinc-800 text-zinc-200 border-zinc-700',
  JUDGE: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  MENTOR: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  FACULTY_COORDINATOR: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  CAMPUS_REP: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
};

export default function StaffRosterPage() {
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready'>(
    'loading',
  );
  const [festId, setFestId] = useState('');
  const [caps, setCaps] = useState<Record<string, boolean>>({});
  const [roster, setRoster] = useState<RosterMember[]>([]);
  const [departments, setDepartments] = useState<DeptOpt[]>([]);
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const session = useWorkspace();
  const [activeFilter, setActiveFilter] = useState('all');
  const [record, setRecord] = useState(() =>
    typeof window === 'undefined' ? '' : new URLSearchParams(location.search).get('record') || '',
  );
  const [revokeAll, setRevokeAll] = useState(false);
  const [reason, setReason] = useState('');
  const [importText, setImportText] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const confirmMember = roster.find((m) => m.id === confirmId) ?? null;
  const [editingMember, setEditingMember] = useState<RosterMember | null>(null);
  const reviewMember = confirmMember ?? editingMember;
  const impact = useRoleImpact(reviewMember?.id, reviewMember?.revision);
  const reviewed = impact.isSuccess && !impact.isFetching;
  const preview = impact.isError ? (
    <span role="alert">
      {impact.error.message}{' '}
      <button type="button" onClick={() => void impact.refetch()}>
        Retry
      </button>
    </span>
  ) : impact.data ? (
    <span className="block space-y-1 text-left text-sm">
      <span className="block">
        In your scope · {impact.data.tasks} open tasks · {impact.data.shifts} upcoming or active shifts.
        Duties stay assigned until reassigned.
      </span>
      <span className="block">
        {editingMember
          ? 'Other roles and event grants remain. Department delegations will reset.'
          : revokeAll || !impact.data.otherRoles
            ? 'No active Tekron roles or event grants will remain.'
            : 'Other roles and event grants remain active.'}
      </span>
      {impact.data.grants.map((g) => (
        <span key={g.eventId} className="block">
          {g.title} · {g.scan ? 'Scanner ' : ''}
          {g.kit ? 'Kit pickup ' : ''}
          {!g.kit && !g.scan ? 'Assigned ' : ''}·{' '}
          {g.expires
            ? new Date(g.expires).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) + ' IST'
            : 'No expiry'}
        </span>
      ))}
    </span>
  ) : (
    <span role="status">Checking duties and access…</span>
  );
  const [editRole, setEditRole] = useState<FestRoleValue>('VOLUNTEER');
  const [editDeptId, setEditDeptId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<FestRoleValue>('HEAD');
  const [newDeptId, setNewDeptId] = useState('');

  const hasCap = useCallback((c: string) => Boolean(caps[c]), [caps]);

  const appointableRoles: FestRoleValue[] = useMemo(
    () =>
      [
        ...(hasCap('staff.appoint_src') ? ['SRC_1YR', 'SRC_2YR'] : []),
        hasCap('staff.appoint_head') ? 'HEAD' : null,
        hasCap('staff.appoint_subhead') ? 'SUBHEAD' : null,
        hasCap('staff.appoint_volunteer') ? 'VOLUNTEER' : null,
        ...(hasCap('staff.appoint_hackathon_role')
          ? ['JUDGE', 'MENTOR', 'FACULTY_COORDINATOR', 'CAMPUS_REP']
          : []),
      ].filter(Boolean) as FestRoleValue[],
    [hasCap],
  );

  const selectedRole = appointableRoles.includes(newRole) ? newRole : appointableRoles[0];
  const needsDepartment =
    !hasCap('fest.ops') ||
    ['HEAD', 'SUBHEAD', 'JUDGE', 'MENTOR', 'FACULTY_COORDINATOR', 'CAMPUS_REP'].includes(
      selectedRole ?? '',
    );

  const load = useCallback(async () => {
    const id = session?.id;
    if (!id) {
      setAuthState('forbidden');
      return;
    }
    setFestId(id);
    const myCaps = session.caps;
    setCaps(myCaps);
    if (!myCaps['staff.manage_dept'] && !myCaps['dept.ops'] && !myCaps['fest.ops']) {
      setAuthState('forbidden');
      return;
    }
    setAuthState('ready');

    const [rosterRes, deptRes] = await Promise.all([
      tekronFetch(`/v1/staff/roster?festId=${encodeURIComponent(id)}`),
      tekronFetch(`/v1/staff/departments?festId=${encodeURIComponent(id)}`),
    ]);
    if (!rosterRes.ok || !deptRes.ok) throw Error();
    const json = await rosterRes.json();
    setRoster(json.members ?? []);
    const { departments = [] } = await deptRes.json();
    const list: DeptOpt[] = departments.filter(
      (d: DeptOpt) => json.scope === 'FEST' || json.departmentIds?.includes(d.id),
    );
    setDepartments(list);
    setNewDeptId((old) => (list.some((d) => old === d.id) ? old : list[0]?.id || ''));
  }, [session]);

  useEffect(() => {
    const timer = setTimeout(
      () => void load().catch(() => setErr('Unable to load the roster. Retry with Refresh.')),
      0,
    );
    return () => clearTimeout(timer);
  }, [load]);
  const roleOf = (m: RosterMember) => m.festRole || m.fest_role || '';

  const counts = useMemo(() => {
    const map: Record<string, number> = { ALL: roster.filter((m) => m.active !== false).length };
    for (const m of roster) {
      if (m.active === false) continue;
      const r = roleOf(m);
      map[r] = (map[r] ?? 0) + 1;
    }
    return map;
  }, [roster]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster.filter((m) => {
      if (
        (activeFilter === 'active' && m.active === false) ||
        (activeFilter === 'inactive' && m.active !== false) ||
        (activeFilter === 'invited' && (m.userId || m.active === false))
      )
        return false;
      if (record && m.id !== record) return false;
      if (roleFilter !== 'ALL' && roleOf(m) !== roleFilter) return false;
      if (
        q &&
        !`${m.fullName ?? ''} ${m.email} ${m.departmentName ?? ''} ${roleOf(m)}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [roster, roleFilter, search, record, activeFilter]);

  const canRemove = (role: string) =>
    role === 'SRC' || role === 'SRC_2YR'
      ? hasCap('staff.appoint_src')
      : appointableRoles.includes(role as FestRoleValue);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!festId || !selectedRole || !newEmail.trim()) return;
    if (needsDepartment && !newDeptId) {
      setErr('Select a campus / department for this role.');
      return;
    }
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await tekronFetch('/v1/staff/roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          festId,
          email: newEmail.trim().toLowerCase(),
          festRole: selectedRole,
          departmentId: needsDepartment ? newDeptId : null,
        }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setErr(j.detail || 'Could not add staff member.');
        return;
      }
      setMsg(`Added ${newEmail.trim()} as ${selectedRole.replaceAll('_', ' ')}.`);
      setNewEmail('');
      await load();
    } catch {
      setErr('Could not confirm the update. Refresh before retrying.');
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (m: RosterMember) => {
    const r = (roleOf(m) === 'SRC' ? 'SRC_1YR' : roleOf(m)) as FestRoleValue;
    setReason('');
    setEditingMember(m);
    setEditRole(appointableRoles.includes(r) ? r : (appointableRoles[0] ?? 'VOLUNTEER'));
    setEditDeptId(m.departmentId || departments[0]?.id || '');
    setConfirmId(null);
  };

  const editNeedsDept =
    !hasCap('fest.ops') ||
    ['HEAD', 'SUBHEAD', 'JUDGE', 'MENTOR', 'FACULTY_COORDINATOR', 'CAMPUS_REP'].includes(editRole);

  const change = async (member: RosterMember, action: 'REMOVE' | 'REVOKE_ALL' | 'REPLACE') => {
    if (busy) return;
    if (!reviewed || !member.revision || reason.trim().length < 3) {
      setErr('Enter a reason or refresh to get the latest membership.');
      return;
    }
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const res = await tekronFetch('/v1/staff/roster/' + member.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          festId,
          revision: member.revision,
          action,
          reason: reason.trim(),
          ...(action === 'REPLACE'
            ? { festRole: editRole, departmentId: editNeedsDept ? editDeptId : null }
            : {}),
        }),
      });
      if (!res.ok) {
        const problem = await res.json().catch(() => ({}));
        setErr(problem.detail || 'Unable to update membership.');
        setConfirmId(null);
        return;
      }
      setEditingMember(null);
      setConfirmId(null);
      setReason('');
      setMsg('Staff access updated.');
      await refreshWorkspace();
      await load();
    } catch {
      setErr('Could not confirm the change. Refresh before retrying.');
    } finally {
      setBusy(false);
    }
  };
  const addresses = Array.from(
    new Set(
      importText
        .toLowerCase()
        .split(/[\s,;]+/)
        .filter(Boolean),
    ),
  );
  const candidates = addresses.filter(
    (email) =>
      /^[^@]+@[^@]+\.[^@]+$/.test(email) &&
      !roster.some(
        (m) =>
          m.active &&
          m.email.toLowerCase() === email &&
          roleOf(m) === selectedRole &&
          (m.departmentId || '') === (needsDepartment ? newDeptId : ''),
      ),
  );
  async function importMembers() {
    if (busy || !candidates.length || candidates.length > 50) return;
    setBusy(true);
    setErr(null);
    const failed: string[] = [];
    try {
      for (const email of candidates) {
        try {
          const r = await tekronFetch('/v1/staff/roster', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              festId,
              email,
              festRole: selectedRole,
              departmentId: needsDepartment ? newDeptId : null,
            }),
          });
          if (!r.ok) failed.push(email);
        } catch {
          failed.push(email);
        }
      }
      setImportText(failed.join('\n'));
      setMsg(
        `${candidates.length - failed.length} saved · ${failed.length} failed. Review remaining rows before retrying.`,
      );
      await load();
    } catch {
      setErr('Refresh to verify the roster.');
    } finally {
      setBusy(false);
    }
  }
  if (authState === 'loading' && !err) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-sm text-zinc-400">
        <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> Loading Staff Roster…
      </div>
    );
  }
  if (authState === 'unauthenticated') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <Lock className="mx-auto h-10 w-10 text-emerald-400" />
        <h1 className="mt-4 text-2xl font-bold">Sign in required</h1>
        <Link
          href={tekronSignInUrl('/tekron/staff/roster')}
          className="mt-6 inline-flex rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white"
        >
          Sign in to Tekron
        </Link>
      </div>
    );
  }
  if (authState === 'forbidden') {
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <ShieldCheck className="mx-auto h-10 w-10 text-rose-400" />
        <h1 className="mt-4 text-2xl font-bold">403 — Roster Access Restricted</h1>
        <p className="mt-2 text-sm text-zinc-400">
          Only SRC and department leads can manage staff roles.
        </p>
      </div>
    );
  }

  const coreCount = roster.filter(
    (m) => m.active !== false && ['SRC_2YR', 'SRC_1YR', 'SRC', 'HEAD', 'SUBHEAD'].includes(roleOf(m)),
  ).length;
  const hackRoleCount = roster.filter(
    (m) =>
      m.active !== false && ['JUDGE', 'MENTOR', 'FACULTY_COORDINATOR', 'CAMPUS_REP'].includes(roleOf(m)),
  ).length;
  const volCount = roster.filter((m) => m.active !== false && roleOf(m) === 'VOLUNTEER').length;

  return (
    <main className="mx-auto max-w-[1440px] space-y-6">
      <StaffPageHeader
        breadcrumbs={[{ label: 'Tekron Staff', href: '/tekron/staff' }, { label: 'Staff Roster' }]}
        title="Staff Roster & Roles"
        description="Onboard organisers, change campus assignments, and revoke all access cleanly across Tekron 3.0 and the Hackathon."
        context={`${counts.ALL ?? 0} active`}
        primaryAction={
          <button
            type="button"
            onClick={() => {
              setErr(null);
              void load().catch(() => setErr('Unable to reload roster.'));
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--rule)] bg-[var(--sheet)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--wash)]"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Refresh
          </button>
        }
      />

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StaffKpiCard label="Total Active" value={counts.ALL ?? 0} icon={UsersRound} tone="success" />
        <StaffKpiCard
          label="Core Leadership"
          value={coreCount}
          hint="SRC, Heads & Subheads"
          tone="purple"
        />
        <StaffKpiCard
          label="Hackathon Roles"
          value={hackRoleCount}
          hint="Judges, Mentors, Reps, Faculty"
          tone="info"
        />
        <StaffKpiCard label="Volunteers" value={volCount} hint="Gate, swag & floor ops" />
      </section>

      {msg && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-300">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-300">
          {err}
        </div>
      )}

      {/* Add Member Bar */}
      {appointableRoles.length > 0 && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="tk-panel grid gap-3 p-4 sm:grid-cols-12 sm:items-end"
        >
          <div className="sm:col-span-4">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
              Email
            </label>
            <input
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="name@domain.com"
              className="w-full rounded-lg border px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
              Role
            </label>
            <select
              value={selectedRole}
              onChange={(e) => setNewRole(e.target.value as FestRoleValue)}
              className="w-full rounded-lg border px-3 py-2 text-xs"
            >
              {appointableRoles.map((r) => (
                <option key={r} value={r}>
                  {r.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-3">
            <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-zinc-400">
              Campus / Department {needsDepartment ? '*' : '(optional)'}
            </label>
            <select
              aria-label="Department"
              value={needsDepartment ? newDeptId : ''}
              disabled={!needsDepartment}
              onChange={(e) => setNewDeptId(e.target.value)}
              className="w-full rounded-lg border px-3 py-2 text-xs disabled:opacity-50"
            >
              {!needsDepartment && <option value="">Fest-wide</option>}
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={busy}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
          </div>
        </form>
      )}

      {record && <button onClick={() => setRecord('')}>Show full roster</button>}
      {appointableRoles.length > 0 && (
        <details className="tk-panel">
          <summary>Bulk add staff</summary>
          <p>
            Choose role and department above. Paste a single email column or comma-separated addresses.
            Up to 50 per batch.
          </p>
          <textarea
            className="w-full p-3"
            aria-label="Staff emails"
            disabled={busy}
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
          />
          <p>
            {candidates.length} eligible · {addresses.length - candidates.length} invalid or already
            active · {selectedRole} ·{' '}
            {needsDepartment ? departments.find((d) => d.id === newDeptId)?.name : 'Fest-wide'}
          </p>
          {addresses.map((a) => (
            <p key={a}>
              {a} · {candidates.includes(a) ? 'Add' : 'Skip'}
            </p>
          ))}
          <button
            className="tk-outline"
            disabled={
              busy || !candidates.length || candidates.length > 50 || (needsDepartment && !newDeptId)
            }
            onClick={() => void importMembers()}
          >
            Confirm import
          </button>
        </details>
      )}
      {session && hasCap('staff.manage_dept') && (
        <details id="assignments" className="tk-panel">
          <summary>Event permissions and expiry</summary>
          <EventStaffManager festId={festId} departments={departments} events={session.events} />
        </details>
      )}
      {/* Role Filter Tabs */}
      <nav className="flex gap-1.5 overflow-x-auto pb-1">
        {ROLE_TABS.filter((rt) => rt === 'ALL' || (counts[rt] ?? 0) > 0).map((rt) => (
          <button
            key={rt}
            type="button"
            onClick={() => setRoleFilter(rt)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              roleFilter === rt
                ? 'border-emerald-500 bg-emerald-600 text-white'
                : 'border-zinc-700/70 bg-transparent text-zinc-400 hover:text-zinc-100'
            }`}
          >
            <span>{rt === 'ALL' ? 'All active' : rt.replaceAll('_', ' ')}</span>
            <span className="font-mono text-[10px] opacity-80">{counts[rt] ?? 0}</span>
          </button>
        ))}
      </nav>

      {/* Roster Table */}
      <section className="tk-panel overflow-hidden">
        <div className="flex items-center gap-2 border-b border-zinc-800/70 p-3">
          <select
            className="rounded bg-zinc-900 p-2 text-sm"
            aria-label="Membership status"
            value={activeFilter}
            onChange={(e) => setActiveFilter(e.target.value)}
          >
            <option value="all">All memberships</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="invited">Unlinked invitations</option>
          </select>
          <Search className="h-4 w-4 text-zinc-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, role, or campus…"
            className="w-full border-0 bg-transparent text-xs focus:outline-none"
          />
          <span className="font-mono text-[11px] text-zinc-500">{filtered.length} shown</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-800/70 text-[11px] uppercase tracking-wide text-zinc-400">
              <tr>
                <th className="px-4 py-3">Member</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Campus / Dept</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-6">
                    <StaffEmptyState
                      icon={UsersRound}
                      title="No matching staff members"
                      description="Try clearing your search or role filter, or add a new staff member using the form above."
                    />
                  </td>
                </tr>
              ) : (
                filtered.map((m) => {
                  const r = roleOf(m);
                  const active = m.active !== false;
                  return (
                    <tr key={m.id}>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{m.fullName || m.email}</p>
                        <p className="text-[11px] text-zinc-400">{m.email}</p>
                        <details>
                          <summary>Access details</summary>
                          <p>{m.phoneVisible && m.phone ? m.phone : 'Phone hidden'}</p>
                          {roster
                            .filter((row) => row.active && row.email === m.email)
                            .map((row) => (
                              <p key={row.id}>
                                {roleOf(row)} · {row.departmentName || 'Festival'}
                              </p>
                            ))}
                        </details>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${ROLE_BADGE[r] ?? 'bg-zinc-800 text-zinc-300 border-zinc-700'}`}
                        >
                          {r.replaceAll('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-zinc-400">{m.departmentName || 'Fest-wide'}</td>
                      <td className="px-4 py-3">
                        <StaffStatusBadge status={active ? 'ACTIVE' : 'INACTIVE'} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        {active &&
                          canRemove(r) &&
                          (editingMember?.id === m.id ? (
                            <span className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <select
                                aria-label="New role"
                                value={editRole}
                                onChange={(e) => setEditRole(e.target.value as FestRoleValue)}
                                className="rounded border px-2 py-1 text-[11px]"
                              >
                                {appointableRoles.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt.replaceAll('_', ' ')}
                                  </option>
                                ))}
                              </select>
                              {editNeedsDept && (
                                <select
                                  aria-label="New department"
                                  value={editDeptId}
                                  onChange={(e) => setEditDeptId(e.target.value)}
                                  className="rounded border px-2 py-1 text-[11px]"
                                >
                                  {departments.map((d) => (
                                    <option key={d.id} value={d.id}>
                                      {d.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                              <input
                                aria-label="Change reason"
                                value={reason}
                                maxLength={500}
                                placeholder="Reason for change"
                                onChange={(e) => setReason(e.target.value)}
                              />
                              <small>
                                {roleOf(m)} → {editRole} ·{' '}
                                {editNeedsDept
                                  ? departments.find((d) => d.id === editDeptId)?.name
                                  : 'Festival'}
                              </small>
                              {preview}
                              <button
                                type="button"
                                onClick={() => void change(m, 'REPLACE')}
                                disabled={
                                  busy ||
                                  !reviewed ||
                                  reason.trim().length < 3 ||
                                  (editNeedsDept && !editDeptId)
                                }
                                className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white"
                              >
                                <Check className="h-3 w-3" /> Save
                              </button>
                              <button
                                type="button"
                                aria-label="Cancel role change"
                                onClick={() => setEditingMember(null)}
                                className="inline-flex items-center rounded border border-zinc-700 px-2 py-1 text-[11px]"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ) : (
                            <span className="inline-flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => startEdit(m)}
                                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-800/60"
                              >
                                <Pencil className="h-3 w-3" /> Change role
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRevokeAll(false);
                                  setReason('');
                                  setConfirmId(m.id);
                                  setEditingMember(null);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 px-2.5 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/10"
                              >
                                <UserMinus className="h-3 w-3" /> Remove role
                              </button>
                              {m.userId && hasCap('staff.appoint_src') && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => {
                                    setRevokeAll(true);
                                    setReason('');
                                    setConfirmId(m.id);
                                    setEditingMember(null);
                                  }}
                                >
                                  Revoke all access
                                </button>
                              )}
                            </span>
                          ))}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
      {confirmMember && (
        <dialog
          ref={(dialog) => {
            if (dialog && !dialog.open) dialog.showModal?.();
          }}
          onCancel={(e) => {
            if (busy) e.preventDefault();
            else setConfirmId(null);
          }}
          className="tk-dialog"
          aria-label="Confirm membership change"
        >
          <h2>
            {revokeAll ? 'Revoke all Tekron staff access' : 'Remove ' + roleOf(confirmMember)} for{' '}
            {confirmMember.email}?
          </h2>

          {preview}
          <input
            aria-label="Removal reason"
            className="w-full p-3"
            placeholder="Reason for removal"
            value={reason}
            maxLength={500}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="tk-pager">
            <button disabled={busy} onClick={() => setConfirmId(null)}>
              Cancel
            </button>
            <button
              disabled={busy || !reviewed || reason.trim().length < 3}
              onClick={() => void change(confirmMember, revokeAll ? 'REVOKE_ALL' : 'REMOVE')}
            >
              Confirm
            </button>
          </div>
        </dialog>
      )}
    </main>
  );
}
