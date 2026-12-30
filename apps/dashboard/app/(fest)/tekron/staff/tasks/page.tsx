'use client';

import { tekronFestId } from '@/lib/tekron-staff';
import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TekronAuthButton } from '../../../../../components/tekron/TekronAuthButton';
import { toISOOrNull, toLocalInput } from '../../../../../lib/tekron-time';
import { useWorkFilter, initialParam } from '@/components/tekron/staff/Pages';
import { useSavedViews } from '@/components/tekron/staff/useSavedViews';
import { useWorkspace } from '@/components/tekron/staff/workspace';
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
  checklist?: { text: string; done: boolean }[];
  dependsOn?: string | null;
  ready?: boolean;
  departmentId?: string | null;
  id: string;
  title: string;
  description: string;
  status: 'OPEN' | 'IN_PROGRESS' | 'BLOCKED' | 'COMPLETED' | 'CANCELLED';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  creatorName: string;
  assignedTo?: string;
  assigneeName: string;
  departmentName: string | null;
  eventTitle: string | null;
  location: string | null;
  dueAt: string | null;
  completionNote: string | null;
  version: number;
  isOverdue: boolean;
}

function Requirements({
  tasks,
  exclude,
  lines,
  setLines,
  dependency,
  setDependency,
}: {
  tasks: TaskRow[];
  exclude?: string;
  lines: string;
  setLines: (value: string) => void;
  dependency: string;
  setDependency: (value: string) => void;
}) {
  return (
    <fieldset className="grid gap-3 text-xs sm:col-span-2">
      <label>
        Checklist · one item per line
        <textarea
          className="block w-full rounded bg-slate-900 p-2"
          value={lines}
          onChange={(e) => setLines(e.target.value)}
          rows={3}
        />
      </label>
      <label>
        Prerequisite task
        <select
          className="block w-full rounded bg-slate-900 p-2"
          value={dependency}
          onChange={(e) => setDependency(e.target.value)}
        >
          <option value="">No prerequisite</option>
          {dependency && !tasks.some((t) => t.id === dependency) && (
            <option value={dependency}>Current prerequisite</option>
          )}
          {tasks
            .filter((t) => t.id !== exclude && t.status !== 'CANCELLED')
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.title} · {t.departmentName ?? 'Festival'}
              </option>
            ))}
        </select>
      </label>
    </fieldset>
  );
}
function checklistLines(value: string) {
  return value
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}
interface ActivityRow {
  id: string;
  actorRole: string;
  action: string;
  note: string | null;
  createdAt: string;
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

interface ActorRoleRow {
  festId?: string;
  fest_id?: string;
  festRole?: string;
  fest_role?: string;
  role?: string;
  departmentId?: string | null;
  department_id?: string | null;
}

function canAssignTaskTarget(
  actorRoles: ActorRoleRow[],
  festId: string,
  target: StaffRosterMember,
  canManageVolunteers: boolean,
): boolean {
  if (!target.active || !target.userId) return false;
  const targetRole = target.festRole === 'SRC' ? 'SRC_1YR' : target.festRole;
  const matching = actorRoles.filter((r) => {
    const rFest = r.festId ?? r.fest_id;
    return !rFest || !festId || rFest === festId;
  });
  for (const r of matching) {
    const rawRole = (r.festRole || r.fest_role || r.role || '').toUpperCase();
    const role = rawRole === 'SRC' ? 'SRC_1YR' : rawRole;
    const actorDept = r.departmentId ?? r.department_id ?? null;
    if (role === 'SRC_2YR' || role === 'SRC_1YR') {
      if (['SRC_1YR', 'HEAD', 'SUBHEAD', 'VOLUNTEER'].includes(targetRole)) return true;
      continue;
    }
    if (role === 'HEAD') {
      if (actorDept && target.departmentId && actorDept === target.departmentId) {
        if (targetRole === 'SUBHEAD' || targetRole === 'VOLUNTEER') return true;
      }
      continue;
    }
    if (role === 'SUBHEAD') {
      if (
        canManageVolunteers &&
        actorDept &&
        target.departmentId &&
        actorDept === target.departmentId
      ) {
        if (targetRole === 'VOLUNTEER') return true;
      }
    }
  }
  return false;
}

function formatStaffLabel(m: StaffRosterMember): string {
  const name = m.fullName?.trim() || m.email;
  const role = m.festRole.replace('_', ' ');
  return m.departmentName ? `${name} (${role} · ${m.departmentName})` : `${name} (${role})`;
}

function fmtDT(iso: string | null): string {
  if (!iso) return 'No deadline';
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

export default function StaffTasksPage() {
  const [state, setState] = useState<
    'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'
  >('loading');
  const [overview, setOverview] = useState<TaskOverview | null>(null);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [statusFilter, setStatusFilter] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [selectedTask, setSelectedTask] = useState<TaskRow | null>(null);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [newItems, setNewItems] = useState('');
  const [newParent, setNewParent] = useState('');
  const [editItems, setEditItems] = useState('');
  const [editParent, setEditParent] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [taskBusy, setTaskBusy] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editForm, setEditForm] = useState({
    title: '',
    description: '',
    priority: 'NORMAL' as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT',
    dueAt: '',
  });
  const [reassignTo, setReassignTo] = useState('');
  const [confirmCancelTask, setConfirmCancelTask] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [view, setView] = useState('List');
  const [savingView, setSavingView] = useState(false);
  const [viewName, setViewName] = useState('');
  const workspace = useWorkspace();
  const savedScopeKey = workspace ? `${workspace.userId}.${workspace.id}` : undefined;
  const savedViews = useSavedViews<{
    scope: 'mine' | 'all';
    statusFilter: string;
    overdueOnly: boolean;
    view: string;
    query: string;
    event: string;
  }>(savedScopeKey, 'tasks');
  const [source] = useState(() => initialParam('source').slice(0, 140));
  const [showCreate, setShowCreate] = useState(Boolean(source));
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);
  const [form, setForm] = useState({
    title: source ? 'Follow up on ' + source : '',
    description: '',
    priority: 'NORMAL' as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT',
    dueAt: '',
    assignedTo: '',
  });
  const [festId, setFestId] = useState('');
  const [actorRoles, setActorRoles] = useState<ActorRoleRow[]>([]);
  const [canManageVolunteers, setCanManageVolunteers] = useState(false);
  const [roster, setRoster] = useState<StaffRosterMember[]>([]);
  const [rosterState, setRosterState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [rosterError, setRosterError] = useState<string | null>(null);

  const loadVersion = useRef(0);
  const detailVersion = useRef(0);
  const { controls, filters, query, event, apply } = useWorkFilter(
    tasks.length,
    JSON.stringify([scope, statusFilter, overdueOnly]),
  );
  const loadTasks = useCallback(async () => {
    const version = ++loadVersion.current;
    setError(null);
    try {
      const ovRes = await tekronFetch('/v1/staff/tasks/overview?festSlug=tekron');
      if (version !== loadVersion.current) return;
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
      if (version !== loadVersion.current) return;
      setOverview(ov);

      const params = new URLSearchParams({ festSlug: 'tekron' });
      if (scope === 'mine') params.set('scope', 'mine');
      if (statusFilter) params.set('status', statusFilter);
      if (overdueOnly) params.set('overdue', 'true');

      for (const [key, value] of new URLSearchParams(filters)) params.set(key, value);
      if (params.has('record')) params.delete('scope');
      const listRes = await tekronFetch(`/v1/staff/tasks?${params.toString()}`);
      if (version !== loadVersion.current) return;
      if (!listRes.ok) {
        const problem = await listRes.json().catch(() => null);
        if (version !== loadVersion.current) return;
        setState(
          listRes.status === 401
            ? 'unauthenticated'
            : listRes.status === 403
              ? 'forbidden'
              : 'error',
        );
        setError(problem?.detail || 'Unable to load tasks.');
        return;
      }
      const list = await listRes.json();
      if (version !== loadVersion.current) return;
      setTasks(Array.isArray(list?.tasks) ? list.tasks : []);

      if (ov.canCreate) {
        setRosterState('loading');
        setRosterError(null);
        try {
          const resolvedFestId = await tekronFestId();
          const rolesRes = await tekronFetch(
            `/v1/staff/me/roles?festId=${encodeURIComponent(resolvedFestId)}`,
          );
          if (!rolesRes.ok) {
            setRoster([]);
            setRosterState('error');
            setRosterError('Unable to load eligible staff members.');
          } else {
            const rolesJson = await rolesRes.json();
            setFestId(resolvedFestId);
            setActorRoles(Array.isArray(rolesJson?.roles) ? rolesJson.roles : []);
            setCanManageVolunteers(Boolean(rolesJson?.capabilities?.['staff.appoint_volunteer']));
            const rosRes = await tekronFetch(
              `/v1/staff/roster?festId=${encodeURIComponent(resolvedFestId)}`,
            );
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
      }

      if (version !== loadVersion.current) return;
      setState('ready');
    } catch {
      if (version !== loadVersion.current) return;
      setState('error');
      setError('Network error while loading tasks.');
    }
  }, [scope, statusFilter, overdueOnly, filters]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadTasks();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadTasks]);

  const eligibleMembers = useMemo(
    () => roster.filter((m) => canAssignTaskTarget(actorRoles, festId, m, canManageVolunteers)),
    [roster, actorRoles, festId, canManageVolunteers],
  );

  const duplicateUsers = useMemo(() => {
    const seen = new Set<string>(),
      duplicates = new Set<string>();
    for (const row of eligibleMembers) {
      if (row.userId) {
        if (seen.has(row.userId)) duplicates.add(row.userId);
        seen.add(row.userId);
      }
    }
    return duplicates;
  }, [eligibleMembers]);
  const choice = (m: StaffRosterMember) =>
    m.userId && !duplicateUsers.has(m.userId) ? m.userId : m.id;
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingRef.current) return;
    setError(null);
    setNotice(null);

    const title = form.title.trim();
    if (title.length < 3 || title.length > 160) {
      setError('Task title must be between 3 and 160 characters.');
      return;
    }
    if (!form.assignedTo) {
      setError('Please select an eligible staff member to assign this task.');
      return;
    }
    if (!eligibleMembers.some((m) => choice(m) === form.assignedTo)) {
      setError('Selected staff member is not authorized for task assignment.');
      return;
    }

    const dueAtIso = form.dueAt ? toISOOrNull(form.dueAt) : null;
    if (form.dueAt && !dueAtIso) {
      setError('Please enter a valid due date and time.');
      return;
    }

    creatingRef.current = true;
    setCreating(true);
    try {
      const res = await tekronFetch('/v1/staff/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          festSlug: 'tekron',
          title,
          eventId: event || undefined,
          checklist: checklistLines(newItems),
          dependsOn: newParent,
          description: form.description.trim(),
          priority: form.priority,
          assignedTo: eligibleMembers.find((m) => choice(m) === form.assignedTo)?.userId,
          membershipId: eligibleMembers.find((m) => choice(m) === form.assignedTo)?.id,
          dueAt: dueAtIso,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        setError(errBody?.detail || 'Failed to create task.');
        return;
      }
      setNotice('Task created and assigned.');
      setShowCreate(false);
      setNewItems('');
      setNewParent('');
      setForm({ title: '', description: '', priority: 'NORMAL', dueAt: '', assignedTo: '' });
      await loadTasks();
    } catch {
      setError('Network error while creating task.');
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const openTask = async (t: TaskRow) => {
    setSelectedTask(t);
    setEditItems(t.checklist?.map((item) => item.text).join('\n') ?? '');
    setEditParent(t.dependsOn ?? '');
    setStatusNote('');
    setEditMode(false);
    setConfirmCancelTask(false);
    setReassignTo(t.assignedTo || '');
    setEditForm({
      title: t.title,
      description: t.description || '',
      priority: t.priority,
      dueAt: t.dueAt ? toLocalInput(t.dueAt) : '',
    });
    setActivity([]);
    const version = ++detailVersion.current;
    try {
      const res = await tekronFetch(`/v1/staff/tasks/${t.id}/activity`);
      if (!res.ok) throw new Error('History unavailable');
      const data = await res.json();
      if (version === detailVersion.current)
        setActivity(Array.isArray(data?.activity) ? data.activity : []);
    } catch {
      if (version === detailVersion.current) setError('Unable to load task history.');
    }
  };

  const handleEditTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTask || taskBusy) return;
    setError(null);
    setNotice(null);
    const title = editForm.title.trim();
    if (title.length < 3 || title.length > 160) {
      setError('Task title must be between 3 and 160 characters.');
      return;
    }
    const dueAtIso = editForm.dueAt ? toISOOrNull(editForm.dueAt) : null;
    if (editForm.dueAt && !dueAtIso) {
      setError('Please enter a valid due date and time.');
      return;
    }
    setTaskBusy(true);
    try {
      const res = await tekronFetch(`/v1/staff/tasks/${selectedTask.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          description: editForm.description.trim(),
          checklist: checklistLines(editItems),
          dependsOn: editParent,
          priority: editForm.priority,
          dueAt: dueAtIso,
          version: selectedTask.version,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 409) {
          setSelectedTask(null);
          await loadTasks();
        }
        setError(errBody?.detail || 'Failed to update task.');
        return;
      }
      const updated: TaskRow = await res.json();
      setSelectedTask(updated);
      setEditMode(false);
      setNotice('Task updated.');
      await loadTasks();
      const actRes = await tekronFetch(`/v1/staff/tasks/${selectedTask.id}/activity`);
      if (actRes.ok) setActivity((await actRes.json()).activity || []);
    } catch {
      setError('Network error while updating task.');
    } finally {
      setTaskBusy(false);
    }
  };

  const handleReassignTask = async () => {
    if (!selectedTask || taskBusy) return;
    setError(null);
    setNotice(null);
    if (!reassignTo || !eligibleMembers.some((m) => choice(m) === reassignTo)) {
      setError('Please select an eligible staff member to reassign this task.');
      return;
    }
    setTaskBusy(true);
    try {
      const res = await tekronFetch(`/v1/staff/tasks/${selectedTask.id}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assignedTo: eligibleMembers.find((m) => choice(m) === reassignTo)?.userId,
          membershipId: eligibleMembers.find((m) => choice(m) === reassignTo)?.id,
          version: selectedTask.version,
          note: statusNote.trim() || null,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        if (res.status === 409) {
          setSelectedTask(null);
          await loadTasks();
        }
        setError(errBody?.detail || 'Failed to reassign task.');
        return;
      }
      const updated: TaskRow = await res.json();
      setSelectedTask(updated);
      setStatusNote('');
      setNotice('Task reassigned.');
      await loadTasks();
      const actRes = await tekronFetch(`/v1/staff/tasks/${selectedTask.id}/activity`);
      if (actRes.ok) setActivity((await actRes.json()).activity || []);
    } catch {
      setError('Network error while reassigning task.');
    } finally {
      setTaskBusy(false);
    }
  };

  const handleStatusChange = async (taskId: string, newStatus: string, toggle?: number) => {
    if (taskBusy) return;
    setError(null);
    setNotice(null);
    setTaskBusy(true);
    try {
      const res = await tekronFetch(`/v1/staff/tasks/${taskId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status: newStatus,
          toggle,
          version: selectedTask?.version,
          note: statusNote.trim() || null,
        }),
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
      setConfirmCancelTask(false);
      setNotice(toggle != null ? 'Checklist saved.' : `Task marked ${newStatus}.`);
      await loadTasks();
      const actRes = await tekronFetch(`/v1/staff/tasks/${taskId}/activity`);
      if (actRes.ok) setActivity((await actRes.json()).activity || []);
    } catch {
      setError('Network error while updating task status.');
    } finally {
      setTaskBusy(false);
    }
  };

  if (state === 'loading') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-12 text-slate-100">
        <div className="mx-auto max-w-5xl space-y-4">
          <div className="h-9 w-56 animate-pulse rounded bg-slate-800/80" />
          <div className="h-28 animate-pulse rounded-xl border border-slate-800 bg-slate-900/70" />
        </div>
      </main>
    );
  }

  if (state === 'unauthenticated') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-4 rounded-2xl border border-slate-800 bg-slate-900/70 p-8 text-center">
          <h1 className="text-2xl font-bold">Staff Tasks</h1>
          <p className="text-sm text-slate-400">
            Sign in with your Google account to view your assigned tasks.
          </p>
          <TekronAuthButton />
        </div>
      </main>
    );
  }

  if (state === 'forbidden') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-amber-200">Staff Access Required</h1>
          <p className="text-sm text-slate-300">
            Active Tekron staff role required to access tasks.
          </p>
          <Link href="/tekron" className="inline-block text-sm text-blue-400 hover:underline">
            ← Return to Tekron
          </Link>
        </div>
      </main>
    );
  }

  if (state === 'error' || !overview) {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-16 text-slate-100">
        <div className="mx-auto max-w-md space-y-3 rounded-2xl border border-red-500/40 bg-red-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-red-200">Unable to Load Tasks</h1>
          <p className="text-sm text-slate-300">{error || 'Unexpected error.'}</p>
          <button
            type="button"
            onClick={() => void loadTasks()}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-[var(--tekron-canvas)] px-4 py-8 text-slate-100 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <Link
              href="/tekron/staff"
              className="text-xs font-medium text-blue-400 hover:underline"
            >
              ← Back to Staff Portal
            </Link>
            <h1 className="mt-1 text-3xl font-extrabold text-white">Shared Staff Tasks</h1>
          </div>
          <div className="flex items-center gap-3">
            {overview.canCreate && (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setNotice(null);
                  setShowCreate((v) => !v);
                }}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-bold text-white hover:bg-blue-500"
              >
                {showCreate ? 'Close Form' : '+ Create Task'}
              </button>
            )}
            <TekronAuthButton />
          </div>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-200"
          >
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-200">
            {notice}
          </div>
        )}

        {showCreate && overview.canCreate && (
          <form
            onSubmit={handleCreateTask}
            className="grid gap-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-5 sm:grid-cols-2"
          >
            <h2 className="sm:col-span-2 text-base font-bold text-white">
              Create &amp; Assign Staff Task
            </h2>
            <label className="sm:col-span-2 text-xs text-slate-400">
              Title
              <input
                type="text"
                required
                minLength={3}
                maxLength={160}
                placeholder="Task title (3–160 chars)"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="sm:col-span-2 text-xs text-slate-400">
              Description
              <textarea
                rows={3}
                placeholder="Clear action items and context"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <Requirements
              tasks={tasks}
              dependency={newParent}
              setDependency={setNewParent}
              lines={newItems}
              setLines={setNewItems}
            />
            <label className="text-xs text-slate-400">
              Priority
              <select
                aria-label="Priority"
                value={form.priority}
                onChange={(e) =>
                  setForm({
                    ...form,
                    priority: e.target.value as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT',
                  })
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="LOW">LOW</option>
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Due date (IST, optional)
              <input
                type="datetime-local"
                aria-label="Due date"
                value={form.dueAt}
                onChange={(e) => setForm({ ...form, dueAt: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="sm:col-span-2 text-xs text-slate-400">
              Assign staff member
              <select
                required
                aria-label="Assign staff member"
                value={form.assignedTo}
                disabled={
                  rosterState === 'loading' ||
                  rosterState === 'error' ||
                  eligibleMembers.length === 0
                }
                onChange={(e) => setForm({ ...form, assignedTo: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
              >
                <option value="">
                  {rosterState === 'loading'
                    ? 'Loading staff members…'
                    : rosterState === 'error'
                      ? 'Unable to load staff members'
                      : eligibleMembers.length === 0
                        ? 'No eligible staff members'
                        : 'Select staff member…'}
                </option>
                {eligibleMembers.map((m) => (
                  <option key={choice(m)} value={choice(m)}>
                    {formatStaffLabel(m)}
                  </option>
                ))}
              </select>
            </label>
            {rosterError && (
              <div className="sm:col-span-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                {rosterError}
              </div>
            )}
            {rosterState === 'ready' && eligibleMembers.length === 0 && (
              <div className="sm:col-span-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                No eligible active staff members are available for you to assign tasks to.
              </div>
            )}
            <div className="sm:col-span-2 flex justify-end gap-2">
              <button
                type="button"
                disabled={creating}
                onClick={() => setShowCreate(false)}
                className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || rosterState !== 'ready' || eligibleMembers.length === 0}
                className="rounded-lg bg-blue-600 px-5 py-2 text-xs font-bold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {creating ? 'Creating…' : 'Create Task'}
              </button>
            </div>
          </form>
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
            onClick={() => {
              apply(query, event);
              setScope('mine');
            }}
            className={`rounded-lg px-3.5 py-2 text-xs font-semibold ${scope === 'mine' ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-300 border border-slate-700'}`}
          >
            My Tasks ({overview.mineOpen})
          </button>
          {overview.canCreate && (
            <button
              type="button"
              onClick={() => {
                apply(query, event);
                setScope('all');
              }}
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
            <input
              type="checkbox"
              checked={overdueOnly}
              onChange={(e) => setOverdueOnly(e.target.checked)}
            />
            Overdue only
          </label>
        </div>

        {/* Task List */}
        {controls}
        <div className="flex flex-wrap items-center gap-2">
          {['List', 'Board', 'Deadlines'].map((v) => (
            <button
              key={v}
              aria-pressed={v === view}
              className="rounded border px-3 py-2 aria-pressed:bg-blue-700"
              onClick={() => setView(v)}
            >
              {v}
            </button>
          ))}
          {savedScopeKey && !savingView && (
            <button
              type="button"
              className="ml-auto rounded border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-200 hover:border-emerald-500/60"
              onClick={() => {
                setViewName('');
                setSavingView(true);
              }}
            >
              Save view
            </button>
          )}
          {savedScopeKey && savingView && (
            <form
              className="ml-auto flex items-center gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                if (viewName.trim()) {
                  if (
                    !savedViews.saveView(viewName, {
                      scope,
                      statusFilter,
                      overdueOnly,
                      view,
                      query,
                      event,
                    })
                  ) {
                    setError('Could not save this view. Check browser storage.');
                    return;
                  }
                  setSavingView(false);
                  setViewName('');
                }
              }}
            >
              <input
                aria-label="Saved view name"
                autoFocus
                maxLength={40}
                placeholder="View name…"
                className="rounded border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-100"
                value={viewName}
                onChange={(e) => setViewName(e.target.value)}
              />
              <button
                type="submit"
                disabled={!viewName.trim()}
                className="rounded bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white disabled:opacity-50"
              >
                Save
              </button>
              <button
                type="button"
                className="rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300"
                onClick={() => setSavingView(false)}
              >
                Cancel
              </button>
            </form>
          )}
        </div>
        {savedViews.views.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 text-xs" aria-label="Saved views">
            <span className="text-zinc-400">Saved:</span>
            {savedViews.views.map((sv) => (
              <span
                key={sv.id}
                className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-900 px-2.5 py-1"
              >
                <button
                  type="button"
                  className="text-zinc-100 hover:text-emerald-300"
                  onClick={() => {
                    const saved = sv.filters;
                    if (
                      !['mine', 'all'].includes(saved.scope) ||
                      (saved.scope === 'all' && !overview.canCreate) ||
                      !['List', 'Board', 'Deadlines'].includes(saved.view) ||
                      typeof saved.overdueOnly !== 'boolean' ||
                      !['', 'OPEN', 'IN_PROGRESS', 'BLOCKED', 'COMPLETED', 'CANCELLED'].includes(
                        saved.statusFilter,
                      ) ||
                      (saved.query != null && typeof saved.query !== 'string') ||
                      (saved.event && !workspace?.events.some((e) => e.id === saved.event))
                    ) {
                      setError(
                        'This saved view is no longer available. Check your access or recreate it.',
                      );
                      return;
                    }
                    apply(saved.query ?? '', saved.event ?? '');
                    setSelectedTask(null);
                    setNewParent('');
                    setScope(saved.scope);
                    setStatusFilter(sv.filters.statusFilter);
                    setOverdueOnly(sv.filters.overdueOnly);
                    setView(sv.filters.view);
                  }}
                >
                  {sv.name}
                </button>
                <button
                  type="button"
                  aria-label={`Remove saved view ${sv.name}`}
                  className="text-zinc-400 hover:text-rose-300"
                  onClick={() => {
                    if (!savedViews.removeView(sv.id))
                      setError('Could not remove this view. Check browser storage.');
                  }}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {tasks.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-8 text-center text-sm text-slate-400">
            No tasks match the current view.
          </div>
        ) : view !== 'List' ? (
          <div className="grid gap-3 md:grid-cols-3">
            {Object.entries(
              tasks.reduce<Record<string, TaskRow[]>>((groups, t) => {
                const key =
                  view === 'Board'
                    ? t.status
                    : t.dueAt
                      ? new Date(t.dueAt).toLocaleDateString('sv-SE', { timeZone: 'Asia/Kolkata' })
                      : 'No deadline';
                (groups[key] ??= []).push(t);
                return groups;
              }, {}),
            )
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([title, items]) => (
                <section key={title} className="space-y-2 rounded-xl bg-slate-900 p-3">
                  <h2>
                    {title} · {items.length}
                  </h2>
                  {items.map((t) => (
                    <button
                      key={t.id}
                      className="block w-full rounded-lg border border-slate-700 p-3 text-left"
                      onClick={() => void openTask(t)}
                    >
                      <strong>{t.title}</strong>
                      <span className="block text-sm">
                        {t.assigneeName} · {t.priority} · {t.status}
                      </span>
                      <small>
                        {t.isOverdue ? 'Overdue · ' : ''}
                        {fmtDT(t.dueAt)}
                      </small>
                    </button>
                  ))}
                </section>
              ))}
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
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300">
                      {t.priority}
                    </span>
                    {t.isOverdue && (
                      <span className="rounded bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-300">
                        OVERDUE
                      </span>
                    )}
                  </div>
                  <span className="rounded bg-blue-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-300">
                    {t.status}
                  </span>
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
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedTask.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto space-y-4 rounded-2xl border border-slate-700 bg-slate-900 p-6">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold text-white">{selectedTask.title}</h2>
                <p className="text-xs text-slate-400">
                  {selectedTask.priority} • {selectedTask.status} • Due {fmtDT(selectedTask.dueAt)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTask(null)}
                className="text-xs text-slate-400 hover:text-white"
              >
                Close
              </button>
            </div>
            {selectedTask.dependsOn && (
              <p role="status">
                {selectedTask.ready ? 'Prerequisite completed' : 'Waiting for prerequisite'} ·{' '}
                {tasks.find((t) => t.id === selectedTask.dependsOn)?.title ??
                  'Contact your coordinator for details'}
              </p>
            )}
            {selectedTask.checklist?.map((step, i) => (
              <label key={step.text} className="flex gap-2">
                <input
                  type="checkbox"
                  disabled={
                    taskBusy || editMode || ['CANCELLED', 'COMPLETED'].includes(selectedTask.status)
                  }
                  checked={step.done}
                  onChange={() => void handleStatusChange(selectedTask.id, selectedTask.status, i)}
                />
                {step.text}
              </label>
            ))}
            {selectedTask.description && (
              <p className="text-sm text-slate-200">{selectedTask.description}</p>
            )}
            <p className="text-xs text-slate-400">
              Assigned to: <span className="text-slate-200">{selectedTask.assigneeName}</span> •
              Created by: <span className="text-slate-200">{selectedTask.creatorName}</span>
            </p>
            <input
              type="text"
              value={statusNote}
              onChange={(e) => setStatusNote(e.target.value)}
              placeholder="Optional note / blocked reason…"
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
            <div className="flex flex-wrap gap-2">
              <button
                disabled={taskBusy || selectedTask.ready === false}
                type="button"
                onClick={() => void handleStatusChange(selectedTask.id, 'IN_PROGRESS')}
                className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Mark In Progress
              </button>
              <button
                disabled={taskBusy}
                type="button"
                onClick={() => void handleStatusChange(selectedTask.id, 'BLOCKED')}
                className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Mark Blocked
              </button>
              <button
                disabled={
                  taskBusy ||
                  selectedTask.ready === false ||
                  selectedTask.checklist?.some((step) => !step.done)
                }
                type="button"
                onClick={() => void handleStatusChange(selectedTask.id, 'COMPLETED')}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              >
                Mark Completed
              </button>
              {overview.canCreate &&
                selectedTask.status !== 'CANCELLED' &&
                selectedTask.status !== 'COMPLETED' && (
                  <>
                    <button
                      disabled={taskBusy}
                      type="button"
                      onClick={() => setEditMode((v) => !v)}
                      className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
                    >
                      {editMode ? 'Cancel Edit' : 'Edit Task'}
                    </button>
                    {confirmCancelTask ? (
                      <button
                        disabled={taskBusy}
                        type="button"
                        onClick={() => void handleStatusChange(selectedTask.id, 'CANCELLED')}
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                      >
                        Confirm Cancel
                      </button>
                    ) : (
                      <button
                        disabled={taskBusy}
                        type="button"
                        onClick={() => setConfirmCancelTask(true)}
                        className="rounded-lg border border-red-500/40 px-3 py-1.5 text-xs font-semibold text-red-300 hover:bg-red-950/60 disabled:opacity-50"
                      >
                        Cancel Task
                      </button>
                    )}
                  </>
                )}
            </div>
            {overview.canCreate && editMode && (
              <form
                onSubmit={handleEditTask}
                className="space-y-2.5 rounded-xl border border-slate-700 bg-slate-950/70 p-3"
              >
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={160}
                  aria-label="Edit task title"
                  value={editForm.title}
                  onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                />
                <Requirements
                  tasks={tasks.filter((t) => t.departmentId === selectedTask.departmentId)}
                  exclude={selectedTask.id}
                  dependency={editParent}
                  setDependency={setEditParent}
                  lines={editItems}
                  setLines={setEditItems}
                />
                <textarea
                  rows={2}
                  aria-label="Edit task description"
                  value={editForm.description}
                  onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Edit task priority"
                    value={editForm.priority}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        priority: e.target.value as 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT',
                      })
                    }
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="LOW">LOW</option>
                    <option value="NORMAL">NORMAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="URGENT">URGENT</option>
                  </select>
                  <input
                    type="datetime-local"
                    aria-label="Edit task due date"
                    value={editForm.dueAt}
                    onChange={(e) => setEditForm({ ...editForm, dueAt: e.target.value })}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={taskBusy}
                  className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  Save Changes
                </button>
              </form>
            )}
            {overview.canCreate &&
              selectedTask.status !== 'CANCELLED' &&
              selectedTask.status !== 'COMPLETED' &&
              eligibleMembers.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3">
                  <select
                    aria-label="Reassign task to"
                    value={reassignTo}
                    onChange={(e) => setReassignTo(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="">Select new assignee…</option>
                    {eligibleMembers.map((m) => (
                      <option key={choice(m)} value={choice(m)}>
                        {formatStaffLabel(m)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={taskBusy || !reassignTo}
                    onClick={() => void handleReassignTask()}
                    className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-200 disabled:opacity-50"
                  >
                    Reassign
                  </button>
                </div>
              )}
            <div className="border-t border-slate-800 pt-3">
              <h3 className="text-xs font-bold uppercase text-slate-400">Activity History</h3>
              <ul className="mt-2 space-y-1.5 text-xs text-slate-300">
                {activity.length === 0 ? (
                  <li className="text-slate-500">No activity recorded yet.</li>
                ) : (
                  activity.map((a) => (
                    <li key={a.id}>
                      <span className="font-semibold text-blue-300">{a.action}</span> ({a.actorRole}
                      ) • {fmtDT(a.createdAt)}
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
