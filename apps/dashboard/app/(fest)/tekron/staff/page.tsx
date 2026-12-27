'use client';

import { StaffDay } from '@/components/tekron/StaffDay';
import Link from 'next/link';
import { staffVisibility, type StaffVisibility } from '@/lib/tekron-staff';
import React, { useCallback, useEffect, useState } from 'react';
import { EventStaffManager } from '../../../../components/tekron/EventStaffManager';
import { TekronAuthButton } from '../../../../components/tekron/TekronAuthButton';
import { API_BASE_URL } from '../../../../lib/api';
import { tekronFetch } from '../../../../lib/tekron-fetch';

interface StaffEventRow {
  id: string;
  title: string;
  fest_visibility?: StaffVisibility;
  registration_count: number;
}

interface RosterMemberRow {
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

interface TicketMessageRow {
  id: string;
  senderType: 'PARTICIPANT' | 'STAFF';
  senderLabel: string;
  body: string;
  createdAt: string;
}

interface SupportTicketRow {
  id: string;
  subject: string;
  body?: string;
  status: string;
  category: string;
  email: string;
}

type FestRoleValue = 'SRC_2YR' | 'SRC_1YR' | 'HEAD' | 'SUBHEAD' | 'VOLUNTEER';
type CapabilityMap = Record<string, boolean>;

export default function TekronStaffPage() {
  const [festId, setFestId] = useState<string>('');
  const [capabilities, setCapabilities] = useState<CapabilityMap>({});
  const [authState, setAuthState] = useState<'loading' | 'unauthenticated' | 'forbidden' | 'ready' | 'error'>('loading');
  const [events, setEvents] = useState<StaffEventRow[]>([]);
  const [roster, setRoster] = useState<RosterMemberRow[]>([]);
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);
  const [rosterScope, setRosterScope] = useState<'FEST' | 'DEPARTMENT' | null>(null);
  const [rosterDepts, setRosterDepts] = useState<string[]>([]);
  const [departmentIds, setDepartmentIds] = useState<string[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterLoading, setRosterLoading] = useState(true);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [ticketsFailed, setTicketsFailed] = useState(false);
  const [eventsFailed, setEventsFailed] = useState(false);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<FestRoleValue>('VOLUNTEER');
  const [newDepartmentId, setNewDepartmentId] = useState('');
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptSlug, setNewDeptSlug] = useState('');
  const [deptBusy, setDeptBusy] = useState(false);
  const [confirmDeactivateId, setConfirmDeactivateId] = useState<string | null>(null);
  const [rosterBusyId, setRosterBusyId] = useState<string | null>(null);
  const [ticketBusyId, setTicketBusyId] = useState<string | null>(null);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  const [ticketMessages, setTicketMessages] = useState<Record<string, TicketMessageRow[]>>({});
  const [staffReplyDrafts, setStaffReplyDrafts] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);

  const hasCap = useCallback((cap: string) => Boolean(capabilities[cap]), [capabilities]);

  const appointableRoles: FestRoleValue[] = (
    [
      hasCap('staff.appoint_src') ? 'SRC_1YR' : null,
      hasCap('staff.appoint_head') ? 'HEAD' : null,
      hasCap('staff.appoint_subhead') ? 'SUBHEAD' : null,
      hasCap('staff.appoint_volunteer') ? 'VOLUNTEER' : null,
    ].filter(Boolean) as FestRoleValue[]
  );

  const selectedRole = appointableRoles.includes(newRole) ? newRole : appointableRoles[0];
  const needsDepartment = !hasCap('fest.ops') || selectedRole === 'HEAD' || selectedRole === 'SUBHEAD';
  const canRemove = (role?: string) =>
    role === 'SRC' || role === 'SRC_2YR' ? hasCap('staff.appoint_src') : appointableRoles.some((r) => r === role);

  const loadWorkspace = useCallback(async () => {
    setRosterLoading(true);
    setError(null);
    try {
      const headers = { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' };
      const festRes = await fetch(`${API_BASE_URL}/v1/fests/tekron`, { headers });
      if (!festRes.ok) {
        setAuthState('error');
        return;
      }
      const festJson = await festRes.json();
      const id = festJson?.fest?.id;
      if (!id) {
        setAuthState('error');
        return;
      }
      setFestId(id);

      const rolesRes = await tekronFetch(`/v1/staff/me/roles?festId=${encodeURIComponent(id)}`);
      if (rolesRes.status === 401) {
        setAuthState('unauthenticated');
        return;
      }
      if (rolesRes.status === 403) {
        setAuthState('forbidden');
        return;
      }
      if (!rolesRes.ok) {
        setAuthState('error');
        return;
      }
      const rolesJson = await rolesRes.json();
      const caps: CapabilityMap = rolesJson?.capabilities || {};
      setCapabilities(caps);
      const roleRows = Array.isArray(rolesJson?.roles) ? rolesJson.roles : [];
      if (roleRows.length === 0 && !Object.values(caps).some(Boolean)) {
        setAuthState('forbidden');
        return;
      }
      const requests: Promise<void>[] = [];
      requests.push(
        tekronFetch(`/v1/staff/events?festId=${id}`).then(async (evRes) => {
          if (!evRes.ok) throw new Error('Unable to load staff events.');
          setEvents((await evRes.json()).events || []);
          setEventsFailed(false);
        }).catch(() => {
          setEvents([]);
          setEventsFailed(true);
        }),
      );
      if (caps['staff.manage_dept'] || caps['dept.ops'] || caps['fest.ops']) {
        requests.push(
          tekronFetch(`/v1/staff/departments?festId=${id}`).then(async (deptRes) => {
            if (!deptRes.ok) throw new Error('Departments unavailable');
            const deptJson = await deptRes.json();
            setDepartments(Array.isArray(deptJson?.departments) ? deptJson.departments : []);
          }).catch(() => {
            setDepartments([]);
            setError('Unable to load all department names.');
          }),
        );
        requests.push(
          tekronFetch(`/v1/staff/roster?festId=${id}`).then(async (rosRes) => {
            if (rosRes.ok) {
              const rosJson = await rosRes.json();
              setRoster(Array.isArray(rosJson?.members) ? rosJson.members : []);
              setDepartmentIds(Array.isArray(rosJson?.departmentIds) ? rosJson.departmentIds : []);
              setRosterScope(rosJson?.scope === 'FEST' ? 'FEST' : 'DEPARTMENT');
              setRosterDepts(Array.isArray(rosJson?.departmentNames) ? rosJson.departmentNames : []);
              setRosterError(null);
            } else {
              setRoster([]);
              setRosterError(rosRes.status === 403 ? 'Roster view is restricted to authorised staff.' : 'Unable to load roster.');
            }
          }).catch(() => {
            setRoster([]);
            setRosterError('Unable to load roster.');
          }),
        );
      } else {
        setRoster([]);
        setRosterError(null);
      }
      if (caps['support.manage']) {
        requests.push(
          tekronFetch(`/v1/staff/support/tickets?festId=${id}`).then(async (supRes) => {
            if (!supRes.ok) throw new Error('Unable to load support tickets.');
            setTickets((await supRes.json()).tickets || []);
            setTicketsFailed(false);
          }).catch(() => {
            setTickets([]);
            setTicketsFailed(true);
          }),
        );
      } else {
        setTickets([]);
      }
      await Promise.all(requests);
      setAuthState('ready');
    } catch {
      setError('Unable to load staff workspace. Please retry.');
      setAuthState('error');
    } finally {
      setRosterLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      void loadWorkspace();
    }, 0);
    return () => window.clearTimeout(id);
  }, [loadWorkspace]);

  const departmentOptions = Array.from(
    [
      ...departments.map((d) => [d.id, d.name] as const),
      ...roster
        .filter((m): m is RosterMemberRow & { departmentId: string; departmentName: string } =>
          Boolean(m.departmentId && m.departmentName)
        )
        .map((m) => [m.departmentId, m.departmentName] as const),
    ].reduce((map, [id, name]) => {
      if (!map.has(id)) map.set(id, name);
      return map;
    }, new Map<string, string>()).entries()
  ).filter(([id]) => rosterScope === 'FEST' || departmentIds.includes(id))
    .map(([id, name]) => ({ id, name }));
  const selectedDepartmentId = departmentOptions.some((d) => d.id === newDepartmentId)
    ? newDepartmentId
    : needsDepartment && departmentOptions.length === 1 ? departmentOptions[0].id : '';

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!festId || !newDeptName.trim()) return;
    const slug = (newDeptSlug.trim() || newDeptName.trim())
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    if (!slug) {
      setError('Please enter a valid department name or slug.');
      return;
    }
    setDeptBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch('/v1/staff/departments', {
        method: 'POST',
        body: JSON.stringify({
          festId,
          name: newDeptName.trim(),
          slug,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.detail || json?.title || 'Failed to create department.');
        return;
      }
      setNewDeptName('');
      setNewDeptSlug('');
      setNotice(`Created department "${json?.name || slug}".`);
      await loadWorkspace();
    } catch {
      setError('Network error while creating department.');
    } finally {
      setDeptBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!festId || !selectedRole || rosterBusyId || (needsDepartment && !selectedDepartmentId)) return;
    if (roster.some((m) => m.active !== false && m.email.toLowerCase() === newEmail.trim().toLowerCase()
      && (m.festRole || m.fest_role) === selectedRole && (m.departmentId || '') === selectedDepartmentId)) {
      setError('This staff member already holds that role in the selected scope.');
      return;
    }
    setRosterBusyId('add');
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch('/v1/staff/roster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          festId,
          email: newEmail.trim(),
          festRole: selectedRole,
          ...(selectedDepartmentId ? { departmentId: selectedDepartmentId } : {}),
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.detail || 'Failed to add member');
        return;
      }
      setNewEmail('');
      setNewDepartmentId('');
      setNotice('Staff member added to roster.');
      await loadWorkspace();
    } catch {
      setError('Unable to add staff member. Check your connection and retry.');
    } finally {
      setRosterBusyId(null);
    }
  };

  const handleDeactivateMember = async (memberId: string) => {
    if (rosterBusyId) return;
    setRosterBusyId(memberId);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/roster/${encodeURIComponent(memberId)}?festId=${encodeURIComponent(festId)}`, {
        method: 'DELETE',
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.detail || 'Failed to deactivate staff member.');
        return;
      }
      setConfirmDeactivateId(null);
      setNotice('Staff member deactivated.');
      await loadWorkspace();
    } catch {
      setError('Unable to deactivate staff member. Check your connection and retry.');
    } finally {
      setRosterBusyId(null);
    }
  };

  const handleUpdateTicketStatus = async (ticketId: string, status: string) => {
    if (ticketBusyId) return;
    setTicketBusyId(ticketId);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/support/tickets/${encodeURIComponent(ticketId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setError(err.detail || 'Failed to update ticket status.');
        return;
      }
      setTickets((prev) => prev.map((t) => (t.id === ticketId ? { ...t, status } : t)));
      setNotice(`Ticket status updated to ${status}.`);
    } catch {
      setError('Unable to update ticket status. Check your connection and retry.');
    } finally {
      setTicketBusyId(null);
    }
  };

  const toggleTicketThread = async (ticketId: string) => {
    if (expandedTicketId === ticketId) {
      setExpandedTicketId(null);
      return;
    }
    setExpandedTicketId(ticketId);
    setError(null);
    setThreadLoading(true);
    try {
      const res = await tekronFetch(`/v1/staff/support/tickets/${encodeURIComponent(ticketId)}/messages`);
      if (!res.ok) throw new Error('Conversation unavailable');
      const json = await res.json();
      setTicketMessages((prev) => ({ ...prev, [ticketId]: Array.isArray(json?.messages) ? json.messages : [] }));
    } catch {
      setExpandedTicketId(null);
      setError('Unable to load ticket conversation.');
    } finally {
      setThreadLoading(false);
    }
  };

  const handleStaffReply = async (ticketId: string) => {
    const body = (staffReplyDrafts[ticketId] || '').trim();
    if (!body || body.length > 2000) {
      setError('Reply must be between 1 and 2000 characters.');
      return;
    }
    if (ticketBusyId) return;
    setTicketBusyId(ticketId);
    setError(null);
    setNotice(null);
    try {
      const res = await tekronFetch(`/v1/staff/support/tickets/${encodeURIComponent(ticketId)}/messages`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.detail || 'Failed to send staff reply.');
        return;
      }
      setTicketMessages((prev) => ({ ...prev, [ticketId]: [...(prev[ticketId] || []), data as TicketMessageRow] }));
      setStaffReplyDrafts((prev) => ({ ...prev, [ticketId]: '' }));
      setNotice('Reply sent.');
    } catch {
      setError('Unable to send reply. Check your connection and retry.');
    } finally {
      setTicketBusyId(null);
    }
  };

  if (authState === 'loading') {
    return (
      <main className="bg-zinc-950 px-6 py-10 text-zinc-100">
        <div className="mx-auto max-w-6xl">
          <p className="text-sm text-zinc-400">Checking staff authorisation…</p>
        </div>
      </main>
    );
  }

  if (authState === 'error') {
    return (
      <main className="bg-zinc-950 px-6 py-10 text-center text-zinc-100">
        <p role="alert">{error || 'Unable to verify staff access.'}</p>
        <button type="button" onClick={() => { setAuthState('loading'); void loadWorkspace(); }}
          className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold">Retry</button>
      </main>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <main className="bg-zinc-950 px-6 py-10 text-zinc-100">
        <div className="mx-auto max-w-xl space-y-4 rounded-xl border border-zinc-800 bg-zinc-900/60 p-8 text-center">
          <h1 className="text-2xl font-bold">Tekron Staff Portal</h1>
          <p className="text-sm text-zinc-400">Sign in with your Google account to access your authorised tools.</p>
          <TekronAuthButton />
        </div>
      </main>
    );
  }

  if (authState === 'forbidden') {
    return (
      <main className="bg-zinc-950 px-6 py-10 text-zinc-100">
        <div className="mx-auto max-w-xl space-y-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-8 text-center">
          <h1 className="text-xl font-bold text-amber-200">No Staff Access</h1>
          <p className="text-sm text-zinc-300">Your account does not hold an active Tekron organiser role.</p>
          <Link href="/tekron" className="inline-block text-sm text-blue-400 hover:underline">
            ← Return to Tekron
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-zinc-950 px-6 py-10 text-zinc-100">
      <div className="mx-auto max-w-6xl space-y-10">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
          <div>
            <Link href="/tekron" className="text-xs text-blue-400 hover:underline">
              ← Back to /tekron
            </Link>
            <h1 className="mt-1 text-3xl font-extrabold">Tekron 3.0 — Staff &amp; OC Portal</h1>
          </div>
          <TekronAuthButton />
        </div>

        {error && (
          <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
            {error}
          </div>
        )}

        {(ticketsFailed || eventsFailed || rosterError) && (
          <button type="button" disabled={rosterLoading} onClick={() => void loadWorkspace()}
            className="rounded-lg border border-zinc-700 px-3 py-2 text-sm">Retry loading staff data</button>
        )}

        <StaffDay manager={hasCap('fest.ops') || hasCap('dept.ops')} />
        <nav aria-label="Staff navigation" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Link href="/tekron/staff/operations" className="rounded-xl border border-cyan-500/40 bg-cyan-600/15 p-4 hover:border-cyan-400">
            <p className="text-sm font-bold text-white">Staff Operations →</p>
            <p className="mt-1 text-xs text-zinc-300">Announcements, handovers, requests and supplies</p>
          </Link>
          {hasCap('cms.manage')&&<Link href="/tekron/staff/desk" className="rounded-xl border border-cyan-500/40 bg-cyan-600/15 p-4 hover:border-cyan-400">
            <p className="text-sm font-bold text-white">Participant Desk →</p>
            <p className="mt-1 text-xs text-zinc-300">Walk-ins, teams, attendance and meal coupons</p>
          </Link>}
          {hasCap('fest.ops') && (
            <Link
              href="/tekron/staff/src"
              className="rounded-xl border border-cyan-500/40 bg-cyan-600/15 p-4 transition hover:border-cyan-400"
            >
              <p className="text-sm font-bold text-white">SRC Command Centre →</p>
              <p className="mt-1 text-xs text-zinc-300">Fest-wide operations, departments &amp; analytics</p>
            </Link>
          )}
          {hasCap('staff.appoint_subhead') && !hasCap('fest.ops') && (
            <Link
              href="/tekron/staff/head"
              className="rounded-xl border border-blue-500/40 bg-blue-600/15 p-4 transition hover:border-blue-400"
            >
              <p className="text-sm font-bold text-white">HEAD Department Console →</p>
              <p className="mt-1 text-xs text-zinc-300">Own-department ops, staff &amp; global tools</p>
            </Link>
          )}
          {hasCap('support.manage') && !hasCap('cms.manage') && (
            <Link
              href="/tekron/staff/subhead"
              className="rounded-xl border border-indigo-500/40 bg-indigo-600/15 p-4 transition hover:border-indigo-400"
            >
              <p className="text-sm font-bold text-white">SUBHEAD Workbench →</p>
              <p className="mt-1 text-xs text-zinc-300">Delegated ops &amp; global support/audit/refunds</p>
            </Link>
          )}
          {!hasCap('support.manage') && !hasCap('cms.manage') && !hasCap('fest.ops') && (
            <Link
              href="/tekron/staff/volunteer"
              className="rounded-xl border border-emerald-500/40 bg-emerald-600/15 p-4 transition hover:border-emerald-400"
            >
              <p className="text-sm font-bold text-white">Volunteer Workspace →</p>
              <p className="mt-1 text-xs text-zinc-300">My assigned events, scanner &amp; swag</p>
            </Link>
          )}
          {hasCap('checkin.perform') && (
            <Link
              href="/tekron/staff/checkin"
              className="rounded-xl border border-blue-500/40 bg-blue-600/15 p-4 transition hover:border-blue-400"
            >
              <p className="text-sm font-bold text-white">Check-In Scanner →</p>
              <p className="mt-1 text-xs text-zinc-300">Scan static QR passes at event gates</p>
            </Link>
          )}
          <Link
            href="/tekron/staff/tasks"
            className="rounded-xl border border-violet-500/40 bg-violet-600/15 p-4 transition hover:border-violet-400"
          >
            <p className="text-sm font-bold text-white">My Tasks →</p>
            <p className="mt-1 text-xs text-zinc-300">Shared task list, deadlines &amp; updates</p>
          </Link>
          <Link
            href="/tekron/staff/shifts"
            className="rounded-xl border border-cyan-500/40 bg-cyan-600/15 p-4 transition hover:border-cyan-400"
          >
            <p className="text-sm font-bold text-white">Shifts &amp; Attendance →</p>
            <p className="mt-1 text-xs text-zinc-300">Schedules, reporting times &amp; attendance</p>
          </Link>
          <Link
            href="/tekron/staff/incidents"
            className="rounded-xl border border-rose-500/40 bg-rose-600/15 p-4 transition hover:border-rose-400"
          >
            <p className="text-sm font-bold text-white">Incidents →</p>
            <p className="mt-1 text-xs text-zinc-300">Operational reporting, escalation &amp; timeline</p>
          </Link>
          {hasCap('cms.manage') && (
            <Link
              href="/tekron/staff/events"
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 transition hover:border-zinc-600"
            >
              <p className="text-sm font-bold text-white">Fest CMS →</p>
              <p className="mt-1 text-xs text-zinc-400">Manage sponsors, schedule, and FAQs</p>
            </Link>
          )}
          {hasCap('payment.view_status') && (
            <Link
              href="/tekron/staff/payments"
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 transition hover:border-zinc-600"
            >
              <p className="text-sm font-bold text-white">Payment Status →</p>
              <p className="mt-1 text-xs text-zinc-400">Read-only payment status within your scope</p>
            </Link>
          )}
          {hasCap('refund.view_history') && (
            <Link
              href="/tekron/staff/refunds"
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 transition hover:border-zinc-600"
            >
              <p className="text-sm font-bold text-white">Refund History →</p>
              <p className="mt-1 text-xs text-zinc-400">Global read-only refund history</p>
            </Link>
          )}
          {hasCap('results.publish') && (
            <Link
              href="/tekron/staff/results"
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 transition hover:border-zinc-600"
            >
              <p className="text-sm font-bold text-white">Results &amp; Certificates →</p>
              <p className="mt-1 text-xs text-zinc-400">Publish winners, issue certificates &amp; track prizes</p>
            </Link>
          )}
          {hasCap('audit.view') && (
            <Link
              href="/tekron/staff/audit"
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 transition hover:border-zinc-600"
            >
              <p className="text-sm font-bold text-white">Audit Logs →</p>
              <p className="mt-1 text-xs text-zinc-400">View scoped read-only audit history</p>
            </Link>
          )}
          {hasCap('support.manage') && (
            <a
              href="#support"
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 transition hover:border-zinc-600"
            >
              <p className="text-sm font-bold text-white">Support Tickets {ticketsFailed ? '' : `(${tickets.length})`}</p>
              <p className="mt-1 text-xs text-zinc-400">Review incoming participant queries</p>
            </a>
          )}
        </nav>

        <section id="events">
          <h2 className="text-lg font-bold">My Scoped Events</h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-zinc-800">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-900 text-xs uppercase text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Visibility</th>
                  <th className="px-4 py-3">Registrations</th>
                  <th className="px-4 py-3 text-right">Permissions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800">
                {events.length === 0 && (
                  <tr><td colSpan={4} className="px-4 py-3 text-zinc-400">
                    {eventsFailed ? 'Unable to load staff events.' : 'No events in your scope.'}
                  </td></tr>
                )}
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-3 font-medium">{ev.title}</td>
                    <td className="px-4 py-3 text-xs">{staffVisibility(ev.fest_visibility)}</td>
                    <td className="px-4 py-3">{ev.registration_count}</td>
                    <td className="px-4 py-3 text-right text-xs text-zinc-400">
                      {hasCap('event.change_timings') ? 'Timing edits permitted' : 'Read-only'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {(hasCap('staff.manage_dept') || hasCap('dept.ops') || hasCap('fest.ops')) && (
          <section id="roster" className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-white">
                  {rosterScope === 'FEST' ? 'Core Committee Roster' : 'Department Staff Roster'}
                </h2>
                {rosterScope === 'DEPARTMENT' && rosterDepts.length > 0 && (
                  <p className="text-xs text-blue-300">Department: {rosterDepts.join(', ')}</p>
                )}
              </div>
              <span className="text-xs text-zinc-400">
                {roster.length} {roster.length === 1 ? 'member' : 'members'}
              </span>
            </div>

            {notice && (
              <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
                {notice}
              </div>
            )}
            {appointableRoles.length > 0 && !rosterError && (
              <form onSubmit={handleAddMember} className="flex flex-wrap gap-3">
                <input
                  disabled={Boolean(rosterBusyId)}
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Google email address"
                  className="flex-1 min-w-[240px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
                <select
                  disabled={Boolean(rosterBusyId)}
                  aria-label="Role"
                  value={selectedRole}
                  onChange={(e) => setNewRole(e.target.value as FestRoleValue)}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                >
                  {appointableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                {needsDepartment && !departmentOptions.length && (
                  <p className="text-xs text-amber-300">No eligible department available for this role.</p>
                )}
                {departmentOptions.length > 0 && (
                  <select
                    disabled={Boolean(rosterBusyId)}
                    aria-label="Department"
                    value={selectedDepartmentId}
                    required={needsDepartment}
                    onChange={(e) => setNewDepartmentId(e.target.value)}
                    className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="">{needsDepartment ? 'Select department' : 'Fest-wide'}</option>
                    {departmentOptions.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="submit"
                  disabled={Boolean(rosterBusyId) || rosterLoading || (needsDepartment && !selectedDepartmentId)}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
                >
                  Add to Roster
                </button>
              </form>
            )}

            {hasCap('fest.ops') && (
              <form
                onSubmit={handleCreateDepartment}
                className="flex flex-wrap items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950/60 p-3"
              >
                <span className="text-xs font-semibold text-zinc-300 mr-1">Create Department:</span>
                <input
                  type="text"
                  required
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="Department name (e.g. Hospitality)"
                  aria-label="New department name"
                  className="flex-1 min-w-[180px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="text"
                  value={newDeptSlug}
                  onChange={(e) => setNewDeptSlug(e.target.value)}
                  placeholder="slug (optional)"
                  aria-label="New department slug"
                  className="w-40 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-xs text-white font-mono"
                />
                <button
                  type="submit"
                  disabled={deptBusy || !newDeptName.trim()}
                  className="rounded-lg border border-blue-500/40 bg-blue-600/20 px-3 py-1.5 text-xs font-semibold text-blue-200 hover:bg-blue-600/30 disabled:opacity-50"
                >
                  {deptBusy ? 'Creating…' : 'Add Department'}
                </button>
              </form>
            )}

            <input
              type="search"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder="Search roster by name, email, role, or department…"
              aria-label="Search staff roster"
              className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
            />

            {rosterLoading ? (
              <p className="text-xs text-zinc-400">Loading roster…</p>
            ) : rosterError ? (
              <p className="text-xs text-red-300">{rosterError}</p>
            ) : (
              (() => {
                const rq = rosterSearch.trim().toLowerCase();
                const visibleMembers = roster.filter((m) => {
                  if (!rq) return true;
                  const role = (m.festRole || m.fest_role || '').toLowerCase();
                  return (
                    (m.fullName || '').toLowerCase().includes(rq) ||
                    m.email.toLowerCase().includes(rq) ||
                    role.includes(rq) ||
                    (m.departmentName || '').toLowerCase().includes(rq)
                  );
                });
                if (visibleMembers.length === 0) {
                  return <p className="text-xs text-zinc-500">No matching staff members found.</p>;
                }
                return (
                  <div className="overflow-x-auto rounded-lg border border-zinc-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-zinc-900 uppercase text-zinc-400">
                        <tr>
                          <th className="px-3 py-2.5">Name / Email</th>
                          <th className="px-3 py-2.5">Role</th>
                          <th className="px-3 py-2.5">Department</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5">Contact</th>
                          {appointableRoles.length > 0 && <th className="px-3 py-2.5 text-right">Actions</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-800 bg-zinc-950">
                        {visibleMembers.map((m) => (
                          <tr key={m.id}>
                            <td className="px-3 py-2.5">
                              <p className="font-semibold text-white">{m.fullName || m.email}</p>
                              <p className="text-zinc-400">{m.email}</p>
                            </td>
                            <td className="px-3 py-2.5 font-semibold text-zinc-200">
                              {m.festRole || m.fest_role}
                            </td>
                            <td className="px-3 py-2.5 text-zinc-300">{m.departmentName || 'Fest-wide'}</td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`rounded px-2 py-0.5 font-semibold ${
                                  m.active === false
                                    ? 'bg-zinc-800 text-zinc-400'
                                    : 'bg-emerald-500/20 text-emerald-300'
                                }`}
                              >
                                {m.active === false ? 'INACTIVE' : 'ACTIVE'}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-zinc-400">
                              {m.phone ? m.phone : m.phoneVisible === false ? 'Hidden' : '—'}
                            </td>
                            {appointableRoles.length > 0 && (
                              <td className="px-3 py-2.5 text-right">
                                {m.active !== false && canRemove(m.festRole || m.fest_role) && (
                                  confirmDeactivateId === m.id ? (
                                    <span className="inline-flex gap-1.5">
                                      <button
                                        type="button"
                                        disabled={Boolean(rosterBusyId)}
                                        onClick={() => void handleDeactivateMember(m.id)}
                                        className="rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-50"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeactivateId(null)}
                                        className="rounded border border-zinc-700 px-2 py-1 text-[11px] text-zinc-300"
                                      >
                                        Cancel
                                      </button>
                                    </span>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={Boolean(rosterBusyId)}
                                      onClick={() => setConfirmDeactivateId(m.id)}
                                      className="rounded border border-red-500/40 px-2 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-950/60"
                                    >
                                      Deactivate
                                    </button>
                                  )
                                )}
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()
            )}
          </section>
        )}

        {!eventsFailed && (hasCap('staff.manage_dept') || hasCap('staff.appoint_volunteer')) && (
          <EventStaffManager festId={festId} events={events} departments={departments} />
        )}

        {hasCap('support.manage') && (
          <section id="support">
            <h2 className="text-lg font-bold">Support Inbox {ticketsFailed ? '' : `(${tickets.length})`}</h2>
            <div className="mt-3 space-y-2">
              {ticketsFailed ? (
                <p role="alert" className="text-sm text-red-300">Unable to load support tickets.</p>
              ) : tickets.length === 0 ? (
                <p className="text-xs text-zinc-500">No support tickets yet.</p>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 text-sm space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-white">{t.subject}</span>
                      <select
                        aria-label={`Status for ${t.subject}`}
                        value={t.status}
                        disabled={Boolean(ticketBusyId)}
                        onChange={(e) => void handleUpdateTicketStatus(t.id, e.target.value)}
                        className="rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs text-zinc-100 disabled:opacity-50"
                      >
                        <option value="OPEN">OPEN</option>
                        <option value="IN_PROGRESS">IN_PROGRESS</option>
                        <option value="RESOLVED">RESOLVED</option>
                        <option value="WAITING_USER">WAITING_USER</option>
                      </select>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {t.category} • {t.email}
                    </p>
                    {t.body && <p className="text-xs text-zinc-300">{t.body}</p>}
                    <button
                      type="button"
                      disabled={threadLoading || Boolean(ticketBusyId)}
                      onClick={() => void toggleTicketThread(t.id)}
                      className="text-xs font-medium text-blue-400 hover:underline"
                    >
                      {expandedTicketId === t.id ? 'Hide Conversation' : 'View / Reply Conversation'}
                    </button>
                    {expandedTicketId === t.id && threadLoading && <p>Loading conversation…</p>}
                    {expandedTicketId === t.id && !threadLoading && (
                      <div className="space-y-2 border-t border-zinc-800 pt-2 text-xs">
                        {(ticketMessages[t.id] || []).length === 0 ? (
                          <p className="text-zinc-500">No messages yet.</p>
                        ) : (
                          (ticketMessages[t.id] || []).map((m) => (
                            <div
                              key={m.id}
                              className={`rounded border p-2 ${
                                m.senderType === 'STAFF'
                                  ? 'border-blue-500/30 bg-blue-500/10 text-blue-100'
                                  : 'border-zinc-800 bg-zinc-950 text-zinc-200'
                              }`}
                            >
                              <div className="flex justify-between text-[10px] text-zinc-400">
                                <span className="font-semibold">{m.senderLabel}</span>
                                <span>{new Date(m.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</span>
                              </div>
                              <p className="mt-1">{m.body}</p>
                            </div>
                          ))
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <input
                            type="text"
                            maxLength={2000}
                            disabled={ticketBusyId === t.id}
                            aria-label={`Reply to ${t.subject}`}
                            placeholder="Write staff reply…"
                            value={staffReplyDrafts[t.id] || ''}
                            onChange={(e) => setStaffReplyDrafts((prev) => ({ ...prev, [t.id]: e.target.value }))}
                            className="flex-1 min-w-[200px] rounded border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                          />
                          <button
                            type="button"
                            disabled={Boolean(ticketBusyId)}
                            onClick={() => void handleStaffReply(t.id)}
                            className="rounded bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                          >
                            Send Reply
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
