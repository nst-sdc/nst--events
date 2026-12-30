'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { toISOOrNull, toLocalInput } from '../../../../../lib/tekron-time';
import { useWorkFilter } from '@/components/tekron/staff/Pages';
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

interface EventOption {
  id: string;
  title: string;
  department_id?: string | null;
}

function canAssignRole(actorRole: string, targetRole: string): boolean {
  if (actorRole === 'SRC_2YR' || actorRole === 'SRC_1YR' || actorRole === 'SRC') return true;
  if (actorRole === 'HEAD') return targetRole === 'SUBHEAD' || targetRole === 'VOLUNTEER';
  if (actorRole === 'SUBHEAD') return targetRole === 'VOLUNTEER';
  return false;
}

function canAssignShiftTarget(
  actorRoles: ActorRoleRow[],
  festId: string,
  canManageVolunteers: boolean,
  overviewRole: string,
  target: StaffRosterMember,
): boolean {
  if (!target.active || !target.userId || !target.departmentId) return false;
  if (actorRoles.length === 0) {
    return canAssignRole(overviewRole, target.festRole);
  }
  const matching = actorRoles.filter((r) => {
    const rFest = r.festId ?? r.fest_id;
    return !rFest || !festId || rFest === festId;
  });
  for (const r of matching) {
    const rawRole = (r.festRole || r.fest_role || r.role || '').toUpperCase();
    const role = rawRole === 'SRC' ? 'SRC_1YR' : rawRole;
    const actorDept = r.departmentId ?? r.department_id ?? null;
    if (role === 'SRC_2YR' || role === 'SRC_1YR') return true;
    if (role === 'HEAD' && actorDept && actorDept === target.departmentId) {
      if (target.festRole === 'SUBHEAD' || target.festRole === 'VOLUNTEER') return true;
    }
    if (role === 'SUBHEAD' && canManageVolunteers && actorDept && actorDept === target.departmentId) {
      if (target.festRole === 'VOLUNTEER') return true;
    }
  }
  return false;
}

function formatStaffLabel(m: StaffRosterMember, includeDept: boolean): string {
  const name = m.fullName?.trim() || m.email;
  const role = m.festRole.replace('_', ' ');
  if (includeDept && m.departmentName) {
    return `${name} (${role} · ${m.departmentName})`;
  }
  return `${name} (${role})`;
}

function fmtDT(iso: string | null): string {
  if (!iso) return '—';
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

function fmtDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: '2-digit',
    month: 'short',
  });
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
  const [state, setState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>(
    'loading',
  );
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
  const [creating, setCreating] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [attNotes, setAttNotes] = useState<Record<string, string>>({});
  const [reassignDrafts, setReassignDrafts] = useState<Record<string, string>>({});
  const [editShiftMode, setEditShiftMode] = useState(false);
  const [editShiftForm, setEditShiftForm] = useState({
    title: '',
    venue: '',
    instructions: '',
    startsAt: '',
    endsAt: '',
  });
  const [confirmCancelShift, setConfirmCancelShift] = useState(false);
  const [roster, setRoster] = useState<StaffRosterMember[]>([]);
  const [actorRoles, setActorRoles] = useState<ActorRoleRow[]>([]);
  const [canManageVolunteers, setCanManageVolunteers] = useState(false);
  const [eventOptions, setEventOptions] = useState<EventOption[]>([]);
  const [rosterState, setRosterState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [rosterError, setRosterError] = useState<string | null>(null);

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

  const loadVersion = useRef(0);
  const detailVersion = useRef(0);
  const { controls, filters } = useWorkFilter(shifts.length, JSON.stringify([statusFilter, deptFilter]));
  const loadData = useCallback(
    async (nextTab: 'mine' | 'manage'): Promise<StaffShift[]> => {
      const version = ++loadVersion.current;
      setError(null);
      let nextShifts: StaffShift[] = [];
      try {
        const ovRes = await tekronFetch('/v1/staff/shifts/overview?festSlug=tekron');
        if (version !== loadVersion.current) return nextShifts;
        if (ovRes.status === 401) {
          setState('unauthenticated');
          return nextShifts;
        }
        if (ovRes.status === 403) {
          setState('forbidden');
          return nextShifts;
        }
        if (!ovRes.ok) {
          setState('error');
          setError('Unable to load shift overview.');
          return nextShifts;
        }
        const ov: ShiftOverview = await ovRes.json();
        if (version !== loadVersion.current) return nextShifts;
        setOverview(ov);

        const params = new URLSearchParams({ festSlug: 'tekron' });
        if (nextTab === 'mine') params.set('scope', 'mine');
        if (statusFilter !== 'ALL') params.set('status', statusFilter);
        if (deptFilter.trim()) params.set('departmentId', deptFilter.trim());

        for (const [key, value] of new URLSearchParams(filters)) params.set(key, value);
        if (params.has('record')) params.delete('scope');
        const listRes = await tekronFetch(`/v1/staff/shifts?${params.toString()}`);
        if (version !== loadVersion.current) return nextShifts;
        if (!listRes.ok) {
          const problem = await listRes.json().catch(() => null);
          if (version !== loadVersion.current) return nextShifts;
          setState(
            listRes.status === 401 ? 'unauthenticated' : listRes.status === 403 ? 'forbidden' : 'error',
          );
          setError(problem?.detail || 'Unable to load shifts.');
          return nextShifts;
        }
        const list = await listRes.json();
        if (version !== loadVersion.current) return nextShifts;
        nextShifts = Array.isArray(list?.shifts) ? list.shifts : [];
        setShifts(nextShifts);

        if (ov.canManageShifts && ov.festId) {
          setRosterState('loading');
          setRosterError(null);
          try {
            const [rosRes, rolesRes, evRes] = await Promise.all([
              tekronFetch(`/v1/staff/roster?festId=${encodeURIComponent(ov.festId)}`),
              tekronFetch(`/v1/staff/me/roles?festId=${encodeURIComponent(ov.festId)}`).catch(
                () => null,
              ),
              tekronFetch(`/v1/staff/events?festId=${encodeURIComponent(ov.festId)}`).catch(() => null),
            ]);
            if (rolesRes && rolesRes.ok) {
              const rolesJson = await rolesRes.json().catch(() => null);
              setActorRoles(Array.isArray(rolesJson?.roles) ? rolesJson.roles : []);
              setCanManageVolunteers(Boolean(rolesJson?.capabilities?.['staff.appoint_volunteer']));
            }
            if (evRes && evRes.ok) {
              const evJson = await evRes.json().catch(() => null);
              setEventOptions(Array.isArray(evJson?.events) ? evJson.events : []);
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
        }

        if (version !== loadVersion.current) return nextShifts;
        setState('ready');
      } catch {
        if (version !== loadVersion.current) return nextShifts;
        setState('error');
        setError('Network error while loading shifts.');
      }
      return nextShifts;
    },
    [statusFilter, deptFilter, filters],
  );

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadData(tab);
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadData, tab]);

  const openDetail = async (s: StaffShift, moveTo?: string) => {
    setSelected(s);
    setEditShiftMode(!!moveTo);
    const movedStart = moveTo ? moveTo + 'T' + toLocalInput(s.startsAt).split('T')[1] : '';
    const movedISO = toISOOrNull(movedStart);
    const end = movedISO
      ? new Date(Date.parse(movedISO) + Date.parse(s.endsAt) - Date.parse(s.startsAt)).toISOString()
      : s.endsAt;
    setConfirmCancelShift(false);
    setEditShiftForm({
      title: s.title,
      venue: s.venue || '',
      instructions: s.instructions || '',
      startsAt: movedStart || toLocalInput(s.startsAt),
      endsAt: toLocalInput(end),
    });
    setAudit([]);
    const version = ++detailVersion.current;
    try {
      const res = await tekronFetch(`/v1/staff/shifts/${s.id}/audit`);
      if (!res.ok) throw new Error('History unavailable');
      const data = await res.json();
      if (version === detailVersion.current) setAudit(Array.isArray(data?.audit) ? data.audit : []);
    } catch {
      if (version === detailVersion.current) setError('Unable to load shift history.');
    }
  };

  const handleAttendance = async (
    s: StaffShift,
    action: 'CHECK_IN' | 'CHECK_OUT' | 'RECORD',
    status?: string,
  ) => {
    setBusyId(s.id);
    setError(null);
    setNotice(null);
    try {
      const note = (attNotes[s.id] || '').trim();
      const res = await tekronFetch(`/v1/staff/shifts/${s.id}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, status, ...(note ? { notes: note } : {}) }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.detail || 'Attendance update failed.');
        return;
      }
      setNotice(`Attendance updated (${status || action.replace('_', ' ')}).`);
      setAttNotes((prev) => ({ ...prev, [s.id]: '' }));
      const refreshed = await loadData(tab);
      if (selected?.id === s.id) {
        const fresh = refreshed.find((item) => item.id === s.id);
        await openDetail(fresh ?? s);
      }
    } catch {
      setError('Network error while updating the shift. Please refresh before retrying.');
    } finally {
      setBusyId(null);
    }
  };

  const handleUpdateShift = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || busyId) return;
    setBusyId(selected.id);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/shifts/${selected.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: editShiftForm.title.trim(),
          venue: editShiftForm.venue.trim() || null,
          instructions: editShiftForm.instructions.trim(),
          startsAt: editShiftForm.startsAt ? toISOOrNull(editShiftForm.startsAt) : '',
          endsAt: editShiftForm.endsAt ? toISOOrNull(editShiftForm.endsAt) : '',
          version: selected.version,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.detail || 'Failed to update shift.');
        return;
      }
      setNotice('Shift updated.');
      setEditShiftMode(false);
      const refreshed = await loadData(tab);
      const fresh = refreshed.find((item) => item.id === selected.id);
      await openDetail(fresh ?? selected);
    } catch {
      setError('Network error while updating the shift. Please refresh before retrying.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelShift = async (s: StaffShift) => {
    if (busyId) return;
    setBusyId(s.id);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/shifts/${s.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'CANCELLED', version: s.version }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(body?.detail || 'Failed to cancel shift.');
        return;
      }
      setConfirmCancelShift(false);
      setNotice('Shift cancelled.');
      const refreshed = await loadData(tab);
      const fresh = refreshed.find((item) => item.id === s.id);
      await openDetail(fresh ?? { ...s, status: 'CANCELLED' });
    } catch {
      setError('Network error while updating the shift. Please refresh before retrying.');
    } finally {
      setBusyId(null);
    }
  };

  const eligibleMembers = useMemo(() => {
    const actorRole = overview?.role ?? '';
    const fId = overview?.festId ?? '';
    return roster.filter((m) =>
      canAssignShiftTarget(actorRoles, fId, canManageVolunteers, actorRole, m),
    );
  }, [roster, actorRoles, overview?.festId, overview?.role, canManageVolunteers]);

  const handleReassignShift = async (s: StaffShift) => {
    const nextUser = reassignDrafts[s.id] || '';
    if (
      !nextUser ||
      !eligibleMembers.some((m) => m.userId === nextUser && m.departmentId === s.departmentId)
    ) {
      setError('Select an eligible staff member in this shift department.');
      return;
    }
    setBusyId(s.id);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/shifts/${s.id}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ assignedTo: nextUser, version: s.version }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        if (res.status === 409 && body?.code === 'VERSION_CONFLICT') {
          setSelected(null);
          await loadData(tab);
          setReassignDrafts((prev) => {
            const next = { ...prev };
            delete next[s.id];
            return next;
          });
        }
        setError(body?.detail || 'Failed to reassign shift.');
        return;
      }
      setNotice('Shift reassigned.');
      const refreshed = await loadData(tab);
      if (selected?.id === s.id) {
        const fresh = refreshed.find((item) => item.id === s.id);
        await openDetail(fresh ?? s);
      }
    } catch {
      setError('Network error while updating the shift. Please refresh before retrying.');
    } finally {
      setBusyId(null);
    }
  };

  const departments = useMemo(() => {
    const byId = new Map<string, string>();
    for (const m of eligibleMembers) {
      if (m.departmentId && !byId.has(m.departmentId)) {
        byId.set(m.departmentId, m.departmentName?.trim() || 'Department');
      }
    }
    return Array.from(byId.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [eligibleMembers]);

  const assignableMembers = useMemo(() => {
    if (!form.departmentId) return eligibleMembers;
    return eligibleMembers.filter((m) => m.departmentId === form.departmentId);
  }, [eligibleMembers, form.departmentId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!form.departmentId) {
      setError('Please select a department before saving the shift.');
      return;
    }
    if (!form.assignedTo) {
      setError('Please select an eligible staff member to assign.');
      return;
    }
    const chosen = eligibleMembers.find(
      (m) => m.userId === form.assignedTo && m.departmentId === form.departmentId,
    );
    if (!chosen) {
      setError('Selected staff member is not eligible for this department.');
      return;
    }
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
    if (creating) return;
    setCreating(true);
    try {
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
      await loadData(tab);
    } catch {
      setError('Network error. Check the list before submitting again.');
    } finally {
      setCreating(false);
    }
  };

  const [week, setWeek] = useState('');
  const firstDay = week || toLocalInput(shifts[0]?.startsAt).slice(0, 10);
  const groupedByDay = useMemo(() => {
    if (!firstDay) return [];
    const start = Date.parse(firstDay + 'T00:00:00Z');
    return Array.from({ length: 7 }, (_, n) => {
      const date = new Date(start + n * 86400000).toISOString().slice(0, 10);
      return { date, items: shifts.filter((shift) => toLocalInput(shift.startsAt).startsWith(date)) };
    });
  }, [firstDay, shifts]);
  function moveWeek(delta: number) {
    setWeek(
      new Date(Date.parse(firstDay + 'T00:00:00Z') + delta * 7 * 86400000).toISOString().slice(0, 10),
    );
  }
  async function sendRequest(form: HTMLFormElement, shift: StaffShift) {
    if (busyId) return;
    const fields = new FormData(form);
    const kind = String(fields.get('kind'));
    const note = String(fields.get('note')).trim();
    if (!note) return;
    setBusyId(shift.id);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch('/v1/staff/operations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          departmentId: shift.departmentId,
          quantity: 0,
          title: (kind + ' · ' + shift.title).slice(0, 160),
          detail: note + ' · ' + fmtDT(shift.startsAt) + ' · /tekron/staff/shifts?record=' + shift.id,
        }),
      });
      if (!res.ok) {
        setError('Unable to post this shift request. Check your department access.');
        return;
      }
      setNotice('Posted to Operations. The shift remains assigned until a manager changes it.');
      setSelected(null);
    } catch {
      setError('Update unconfirmed. Check Operations before retrying.');
    } finally {
      setBusyId(null);
    }
  }
  if (state === 'loading') {
    return (
      <main className="bg-[var(--tekron-canvas)] px-6 py-12 text-slate-100">
        <div className="mx-auto max-w-6xl space-y-4">
          <div className="h-9 w-64 animate-pulse rounded bg-slate-800/80" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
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
          <p className="text-sm text-slate-400">
            Sign in with your Tekron staff account to view shifts and attendance.
          </p>
          <Link
            href="/tekron/sign-in?returnTo=/tekron/staff/shifts"
            className="inline-block rounded-lg bg-cyan-500 px-5 py-2.5 text-sm font-bold text-slate-950"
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
          <Link
            href="/tekron"
            className="inline-block rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-200"
          >
            Back to Tekron
          </Link>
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
      <div className="mx-auto max-w-6xl space-y-6">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <Link href="/tekron/staff" className="text-xs font-medium text-cyan-400 hover:text-cyan-300">
              ← Staff Portal
            </Link>
            <h1 className="mt-1 text-2xl font-black tracking-tight text-white">
              Shift Scheduling & Attendance
            </h1>
            <p className="text-sm text-slate-400">
              Role: <span className="font-semibold text-cyan-300">{overview?.role || 'STAFF'}</span> ·
              Staff attendance is strictly separate from participant check-in.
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
            ['My Upcoming', overview?.myUpcoming ?? 0, 'text-cyan-300'],
            ['Scheduled', overview?.scheduled ?? 0, 'text-white'],
            ['Present', overview?.presentCount ?? 0, 'text-emerald-300'],
            ['Late', overview?.lateCount ?? 0, 'text-amber-300'],
            ['Absent', overview?.absentCount ?? 0, 'text-rose-300'],
            ['Excused', overview?.excusedCount ?? 0, 'text-sky-300'],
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

        {showCreate && overview?.canManageShifts && (
          <form
            onSubmit={handleCreate}
            className="grid gap-3 rounded-2xl border border-slate-700 bg-slate-900/90 p-5 sm:grid-cols-2"
          >
            <h2 className="sm:col-span-2 text-base font-bold text-white">New Staff Shift</h2>
            <input
              required
              placeholder="Shift title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <input
              placeholder="Reporting venue / gate"
              value={form.venue}
              onChange={(e) => setForm({ ...form, venue: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            <label className="text-xs text-slate-400">
              Department
              <select
                required
                aria-label="Department"
                value={form.departmentId}
                disabled={
                  rosterState === 'loading' || rosterState === 'error' || departments.length === 0
                }
                onChange={(e) => {
                  const nextDept = e.target.value;
                  const currentValid = eligibleMembers.some(
                    (m) => m.userId === form.assignedTo && m.departmentId === nextDept,
                  );
                  setForm({
                    ...form,
                    departmentId: nextDept,
                    eventId: '',
                    assignedTo: currentValid ? form.assignedTo : '',
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
              >
                <option value="">
                  {rosterState === 'loading'
                    ? 'Loading departments…'
                    : rosterState === 'error'
                      ? 'Unable to load departments'
                      : departments.length === 0
                        ? 'No eligible departments'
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
              Assign staff member
              <select
                required
                aria-label="Assign staff member"
                value={form.assignedTo}
                disabled={
                  rosterState === 'loading' || rosterState === 'error' || assignableMembers.length === 0
                }
                onChange={(e) => {
                  const nextUserId = e.target.value;
                  const member = eligibleMembers.find((m) => m.userId === nextUserId);
                  setForm({
                    ...form,
                    assignedTo: nextUserId,
                    departmentId: form.departmentId || member?.departmentId || '',
                  });
                }}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white disabled:opacity-60"
              >
                <option value="">
                  {rosterState === 'loading'
                    ? 'Loading staff members…'
                    : rosterState === 'error'
                      ? 'Unable to load staff members'
                      : assignableMembers.length === 0
                        ? 'No eligible staff members'
                        : 'Select staff member…'}
                </option>
                {assignableMembers.map((m) => (
                  <option key={m.userId!} value={m.userId!}>
                    {formatStaffLabel(m, !form.departmentId)}
                  </option>
                ))}
              </select>
            </label>
            {rosterError && (
              <div
                role="alert"
                className="sm:col-span-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200"
              >
                {rosterError}
              </div>
            )}
            {rosterState === 'ready' && eligibleMembers.length === 0 && (
              <div className="sm:col-span-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                No eligible active staff members found. Staff must sign in once and belong to a
                department before they can be assigned shifts.
              </div>
            )}
            <label className="text-xs text-slate-400">
              Start time
              <input
                required
                type="datetime-local"
                title="India Standard Time (IST)"
                value={form.startsAt}
                onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="text-xs text-slate-400">
              End time
              <input
                required
                type="datetime-local"
                title="India Standard Time (IST)"
                value={form.endsAt}
                onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <select
              aria-label="Optional event"
              value={form.eventId}
              onChange={(e) => setForm({ ...form, eventId: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            >
              <option value="">No specific event (optional)</option>
              {eventOptions
                .filter((ev) => !form.departmentId || ev.department_id === form.departmentId)
                .map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title}
                  </option>
                ))}
            </select>
            <input
              placeholder="Reporting instructions"
              value={form.instructions}
              onChange={(e) => setForm({ ...form, instructions: e.target.value })}
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
            />
            {overview.canOverrideOverlap && (
              <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
                <label className="flex items-center gap-2 text-xs text-amber-300">
                  <input
                    type="checkbox"
                    checked={form.overrideOverlap}
                    onChange={(e) => setForm({ ...form, overrideOverlap: e.target.checked })}
                  />
                  Override overlap (SRC audited)
                </label>
                {form.overrideOverlap && (
                  <input
                    required
                    placeholder="Mandatory override reason"
                    value={form.overrideReason}
                    onChange={(e) => setForm({ ...form, overrideReason: e.target.value })}
                    className="flex-1 rounded-lg border border-amber-500/40 bg-slate-950 px-3 py-1.5 text-sm text-white"
                  />
                )}
              </div>
            )}
            <div className="sm:col-span-2 flex justify-end">
              <button
                type="submit"
                disabled={creating}
                className="rounded-lg bg-cyan-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-cyan-400"
              >
                Save Shift
              </button>
            </div>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('mine')}
              className={`rounded-lg px-3.5 py-2 text-sm font-semibold ${tab === 'mine' ? 'bg-cyan-500 text-slate-950' : 'border border-slate-700 text-slate-300'}`}
            >
              My Shifts
            </button>
            {overview?.canManageShifts && (
              <button
                type="button"
                onClick={() => setTab('manage')}
                className={`rounded-lg px-3.5 py-2 text-sm font-semibold ${tab === 'manage' ? 'bg-cyan-500 text-slate-950' : 'border border-slate-700 text-slate-300'}`}
              >
                Manage Shifts
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter shift status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200"
            >
              <option value="ALL">All statuses</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="COMPLETED">Completed</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            {tab === 'manage' && (
              <select
                aria-label="Filter by department"
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                disabled={rosterState === 'loading' || departments.length === 0}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-200 disabled:opacity-60"
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={() => setView((v) => (v === 'list' ? 'calendar' : 'list'))}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200"
            >
              {view === 'list' ? 'Calendar View' : 'List View'}
            </button>
          </div>
        </div>

        {controls}
        {shifts.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
            No shifts found for the selected filters.
          </div>
        ) : view === 'calendar' ? (
          <div className="space-y-5">
            <div className="tk-filters">
              <button onClick={() => moveWeek(-1)}>Previous week</button>
              <label>
                Week starting{' '}
                <input type="date" value={firstDay} onChange={(e) => setWeek(e.target.value)} />
              </label>
              <button onClick={() => moveWeek(1)}>Next week</button>
            </div>
            {overview?.canManageShifts && tab === 'manage' && (
              <p>
                Drop a shift on another day to review the time, or select Edit Shift. Changes require
                saving.
              </p>
            )}
            {groupedByDay.map(({ date, items }) => (
              <section
                key={date}
                className="min-h-20 space-y-2.5 rounded-xl border border-slate-800 p-3"
                onDragOver={(e) => {
                  if (overview?.canManageShifts && tab === 'manage') e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const id = e.dataTransfer.getData('application/x-staff-shift');
                  const item = shifts.find((s) => s.id === id && s.status === 'SCHEDULED');
                  if (item && overview?.canManageShifts && tab === 'manage') void openDetail(item, date);
                }}
              >
                <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
                  {fmtDay(date + 'T00:00:00Z')}
                </h2>
                {!items.length && <p className="text-sm text-slate-400">No shifts on this page</p>}
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      draggable={
                        !!overview?.canManageShifts && tab === 'manage' && s.status === 'SCHEDULED'
                      }
                      onDragStart={(e) => e.dataTransfer.setData('application/x-staff-shift', s.id)}
                      onClick={() => void openDetail(s)}
                      className="rounded-xl border border-slate-800 bg-slate-900/70 p-4 text-left transition hover:border-cyan-500/50"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="font-bold text-white">{s.title}</div>
                        <span
                          className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${SHIFT_BADGE[s.status] || ''}`}
                        >
                          {s.status}
                        </span>
                      </div>
                      <div className="mt-1 text-xs text-slate-400">
                        {fmtDT(s.startsAt)} → {fmtDT(s.endsAt)}
                      </div>
                      <div className="mt-1 text-xs text-slate-300">
                        {s.venue || 'Location TBA'} · {s.assignedName}
                      </div>
                      {s.attendance && (
                        <span
                          className={`mt-2 inline-block rounded border px-2 py-0.5 text-[10px] font-bold ${ATT_BADGE[s.attendance.status] || ''}`}
                        >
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
                      <button
                        type="button"
                        onClick={() => void openDetail(s)}
                        className="text-base font-bold text-white hover:text-cyan-300"
                      >
                        {s.title}
                      </button>
                      <span
                        className={`rounded border px-2 py-0.5 text-[10px] font-bold ${SHIFT_BADGE[s.status] || ''}`}
                      >
                        {s.status}
                      </span>
                      {s.attendance && (
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-bold ${ATT_BADGE[s.attendance.status] || ''}`}
                        >
                          {s.attendance.status}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-300">
                      {fmtDT(s.startsAt)} → {fmtDT(s.endsAt)} · {s.venue || 'Venue TBA'}
                    </div>
                    <div className="text-xs text-slate-400">
                      Assigned: <span className="text-slate-200">{s.assignedName}</span> · Dept:{' '}
                      {s.departmentName}
                      {s.eventTitle ? ` · Event: ${s.eventTitle}` : ''} · Supervisor: {s.supervisorName}
                    </div>
                    {s.instructions && <p className="text-xs text-slate-400">{s.instructions}</p>}
                  </div>
                  {overview?.canManageShifts && tab === 'manage' && (
                    <div className="flex flex-col items-end gap-2">
                      <div className="flex flex-wrap gap-2">
                        <button
                          disabled={Boolean(busyId)}
                          type="button"
                          onClick={() => void handleAttendance(s, 'CHECK_IN')}
                          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 disabled:opacity-50"
                        >
                          Check In
                        </button>
                        <button
                          disabled={Boolean(busyId)}
                          type="button"
                          onClick={() => void handleAttendance(s, 'CHECK_OUT')}
                          className="rounded-lg border border-cyan-500/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-bold text-cyan-200 disabled:opacity-50"
                        >
                          Check Out
                        </button>
                        <button
                          disabled={Boolean(busyId)}
                          type="button"
                          onClick={() => void handleAttendance(s, 'RECORD', 'LATE')}
                          className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-200 disabled:opacity-50"
                        >
                          Mark Late
                        </button>
                        <button
                          disabled={Boolean(busyId)}
                          type="button"
                          onClick={() => void handleAttendance(s, 'RECORD', 'EXCUSED')}
                          className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 disabled:opacity-50"
                        >
                          Mark Excused
                        </button>
                        <button
                          disabled={Boolean(busyId)}
                          type="button"
                          onClick={() => void handleAttendance(s, 'RECORD', 'ABSENT')}
                          className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200 disabled:opacity-50"
                        >
                          Mark Absent
                        </button>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label={`Attendance note for ${s.title}`}
                          placeholder="Attendance note (optional)"
                          value={attNotes[s.id] || ''}
                          onChange={(e) => setAttNotes((prev) => ({ ...prev, [s.id]: e.target.value }))}
                          className="w-44 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-xs text-slate-100"
                        />
                        <select
                          aria-label={`Reassign ${s.title}`}
                          value={reassignDrafts[s.id] || ''}
                          onChange={(e) =>
                            setReassignDrafts((prev) => ({ ...prev, [s.id]: e.target.value }))
                          }
                          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                        >
                          <option value="">Reassign…</option>
                          {eligibleMembers
                            .filter(
                              (m) =>
                                m.departmentId === s.departmentId &&
                                m.userId !== s.assignedTo &&
                                !shifts.some(
                                  (other) =>
                                    other.assignedTo === m.userId &&
                                    other.status === 'SCHEDULED' &&
                                    Date.parse(other.startsAt) < Date.parse(s.endsAt) &&
                                    Date.parse(other.endsAt) > Date.parse(s.startsAt),
                                ),
                            )
                            .map((m) => (
                              <option key={m.userId!} value={m.userId!}>
                                {formatStaffLabel(m, false)}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          disabled={Boolean(busyId) || !reassignDrafts[s.id]}
                          onClick={() => void handleReassignShift(s)}
                          className="rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-xs font-bold text-violet-200 disabled:opacity-50"
                        >
                          Move
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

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
                    {selected.departmentName} · {selected.assignedName}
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
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs space-y-1 text-slate-300">
                <div>
                  Time: {fmtDT(selected.startsAt)} → {fmtDT(selected.endsAt)}
                </div>
                <div>Venue: {selected.venue || 'TBA'}</div>
                <div>Supervisor: {selected.supervisorName}</div>
                <div>Check-in: {fmtDT(selected.attendance?.checkInAt ?? null)}</div>
                <div>Check-out: {fmtDT(selected.attendance?.checkOutAt ?? null)}</div>
                {selected.attendance?.notes && <div>Note: {selected.attendance.notes}</div>}
              </div>
              {error && <p role="alert">{error}</p>}
              {selected.status === 'SCHEDULED' && (
                <details>
                  <summary>Request help or hand over this shift</summary>
                  <form
                    className="grid gap-3 py-3"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void sendRequest(e.currentTarget, selected);
                    }}
                  >
                    <select className="rounded bg-slate-900 p-2" aria-label="Request type" name="kind">
                      <option value="BREAK">Break</option>
                      <option value="REPLACEMENT">Replacement</option>
                      <option value="HANDOVER">Handover</option>
                    </select>
                    <textarea
                      required
                      maxLength={900}
                      className="rounded bg-slate-900 p-2"
                      name="note"
                      aria-label="Instructions"
                      placeholder="Reason, timing and instructions"
                    />
                    <button disabled={!!busyId} className="tk-outline">
                      Post to Operations
                    </button>
                  </form>
                </details>
              )}
              {overview?.canManageShifts && selected.status !== 'CANCELLED' && (
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditShiftMode((v) => !v)}
                      className="rounded-lg border border-slate-600 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      {editShiftMode ? 'Close Edit' : 'Edit Shift'}
                    </button>
                    {confirmCancelShift ? (
                      <button
                        type="button"
                        disabled={busyId === selected.id}
                        onClick={() => void handleCancelShift(selected)}
                        className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        Confirm Cancel
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelShift(true)}
                        className="rounded-lg border border-rose-500/40 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-950/60"
                      >
                        Cancel Shift
                      </button>
                    )}
                  </div>
                  {editShiftMode && (
                    <form
                      onSubmit={handleUpdateShift}
                      className="space-y-2 rounded-xl border border-slate-700 bg-slate-900/70 p-3"
                    >
                      <input
                        required
                        aria-label="Edit shift title"
                        value={editShiftForm.title}
                        onChange={(e) => setEditShiftForm({ ...editShiftForm, title: e.target.value })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        aria-label="Edit shift venue"
                        placeholder="Venue"
                        value={editShiftForm.venue}
                        onChange={(e) => setEditShiftForm({ ...editShiftForm, venue: e.target.value })}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      />
                      <input
                        aria-label="Edit shift instructions"
                        placeholder="Instructions"
                        value={editShiftForm.instructions}
                        onChange={(e) =>
                          setEditShiftForm({ ...editShiftForm, instructions: e.target.value })
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          required
                          type="datetime-local"
                          aria-label="Edit shift start time"
                          value={editShiftForm.startsAt}
                          onChange={(e) =>
                            setEditShiftForm({ ...editShiftForm, startsAt: e.target.value })
                          }
                          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                        />
                        <input
                          required
                          type="datetime-local"
                          aria-label="Edit shift end time"
                          value={editShiftForm.endsAt}
                          onChange={(e) =>
                            setEditShiftForm({ ...editShiftForm, endsAt: e.target.value })
                          }
                          className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={busyId === selected.id}
                        className="rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-bold text-slate-950 disabled:opacity-50"
                      >
                        Save Shift Changes
                      </button>
                    </form>
                  )}
                </div>
              )}
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Audit History (Immutable)
                </h3>
                <div className="mt-2 space-y-2">
                  {audit.length === 0 ? (
                    <p className="text-xs text-slate-500">No audit entries yet.</p>
                  ) : (
                    audit.map((a) => (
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
          </div>
        )}
      </div>
    </main>
  );
}
