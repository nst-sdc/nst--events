'use client';

import Link from 'next/link';
import React, { useCallback, useEffect, useState } from 'react';
import { EventStaffManager } from '../../../../components/tekron/EventStaffManager';
import { TekronAuthButton } from '../../../../components/tekron/TekronAuthButton';
import { API_BASE_URL } from '../../../../lib/api';
import { tekronFetch } from '../../../../lib/tekron-fetch';

interface StaffEventRow {
  id: string;
  title: string;
  fest_visibility?: string | null;
  registration_count: number;
}

interface RosterMemberRow {
  id: string;
  email: string;
  fullName?: string | null;
  festRole?: string;
  fest_role?: string;
  departmentName?: string | null;
  phone?: string | null;
  phoneVisible?: boolean;
  active?: boolean;
}

interface SupportTicketRow {
  id: string;
  subject: string;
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
  const [rosterScope, setRosterScope] = useState<'FEST' | 'DEPARTMENT' | null>(null);
  const [rosterDepts, setRosterDepts] = useState<string[]>([]);
  const [rosterSearch, setRosterSearch] = useState('');
  const [rosterLoading, setRosterLoading] = useState(true);
  const [rosterError, setRosterError] = useState<string | null>(null);
  const [tickets, setTickets] = useState<SupportTicketRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [newEmail, setNewEmail] = useState('');
  const [newRole, setNewRole] = useState<FestRoleValue>('VOLUNTEER');

  const hasCap = useCallback((cap: string) => Boolean(capabilities[cap]), [capabilities]);

  const appointableRoles: FestRoleValue[] = (
    [
      hasCap('staff.appoint_src') ? 'SRC_1YR' : null,
      hasCap('staff.appoint_head') ? 'HEAD' : null,
      hasCap('staff.appoint_subhead') ? 'SUBHEAD' : null,
      hasCap('staff.appoint_volunteer') ? 'VOLUNTEER' : null,
    ].filter(Boolean) as FestRoleValue[]
  );

  const loadWorkspace = useCallback(async () => {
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

      const rolesRes = await tekronFetch('/v1/staff/me/roles');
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
      setAuthState('ready');

      const requests: Promise<void>[] = [];
      requests.push(
        tekronFetch(`/v1/staff/events?festId=${id}`).then(async (evRes) => {
          if (evRes.ok) setEvents((await evRes.json()).events || []);
        }),
      );
      if (caps['staff.manage_dept'] || caps['dept.ops'] || caps['fest.ops']) {
        requests.push(
          tekronFetch(`/v1/staff/roster?festId=${id}`).then(async (rosRes) => {
            if (rosRes.ok) {
              const rosJson = await rosRes.json();
              setRoster(Array.isArray(rosJson?.members) ? rosJson.members : []);
              setRosterScope(rosJson?.scope === 'FEST' ? 'FEST' : 'DEPARTMENT');
              setRosterDepts(Array.isArray(rosJson?.departmentNames) ? rosJson.departmentNames : []);
              setRosterError(null);
            } else if (rosRes.status === 403) {
              setRosterError('Roster view is restricted to authorised staff.');
            }
          }),
        );
      } else {
        setRoster([]);
        setRosterError(null);
      }
      if (caps['support.manage']) {
        requests.push(
          tekronFetch(`/v1/staff/support/tickets?festId=${id}`).then(async (supRes) => {
            if (supRes.ok) setTickets((await supRes.json()).tickets || []);
          }),
        );
      } else {
        setTickets([]);
      }
      await Promise.all(requests);
    } catch {
      setError('Unable to load staff workspace. Ensure you are signed in with a CC Google account.');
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

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!festId || !appointableRoles.includes(newRole)) return;
    setError(null);
    const res = await tekronFetch('/v1/staff/roster', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ festId, email: newEmail, festRole: newRole }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      setError(err.detail || 'Failed to add member');
      return;
    }
    setNewEmail('');
    await loadWorkspace();
  };

  if (authState === 'loading') {
    return (
      <main className="min-h-screen bg-zinc-950 px-6 py-10 text-zinc-100">
        <div className="mx-auto max-w-6xl">
          <p className="text-sm text-zinc-400">Checking staff authorisation…</p>
        </div>
      </main>
    );
  }

  if (authState === 'unauthenticated') {
    return (
      <main className="min-h-screen bg-zinc-950 px-6 py-10 text-zinc-100">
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
      <main className="min-h-screen bg-zinc-950 px-6 py-10 text-zinc-100">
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
    <main className="min-h-screen bg-zinc-950 px-6 py-10 text-zinc-100">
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

        <nav aria-label="Staff navigation" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
              <p className="mt-1 text-xs text-zinc-300">Scan rotating QR tickets at event gates</p>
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
              href="/tekron/staff/payments"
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
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <p className="text-sm font-bold text-white">Audit Logs</p>
              <p className="mt-1 text-xs text-zinc-400">Global read-only audit access enabled</p>
            </div>
          )}
          {hasCap('support.manage') && (
            <a
              href="#support"
              className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 transition hover:border-zinc-600"
            >
              <p className="text-sm font-bold text-white">Support Tickets ({tickets.length})</p>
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
                {events.map((ev) => (
                  <tr key={ev.id}>
                    <td className="px-4 py-3 font-medium">{ev.title}</td>
                    <td className="px-4 py-3 text-xs">{ev.fest_visibility || 'HIDDEN'}</td>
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
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-4">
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

            {appointableRoles.length > 0 && (
              <form onSubmit={handleAddMember} className="flex flex-wrap gap-3">
                <input
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Google email address"
                  className="flex-1 min-w-[240px] rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
                <select
                  value={appointableRoles.includes(newRole) ? newRole : appointableRoles[0]}
                  onChange={(e) => setNewRole(e.target.value as FestRoleValue)}
                  className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                >
                  {appointableRoles.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
                >
                  Add to Roster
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

        {(hasCap('staff.manage_dept') || hasCap('staff.appoint_volunteer')) && (
          <EventStaffManager festId={festId} events={events} />
        )}

        {hasCap('support.manage') && (
          <section id="support">
            <h2 className="text-lg font-bold">Support Inbox ({tickets.length})</h2>
            <div className="mt-3 space-y-2">
              {tickets.map((t) => (
                <div key={t.id} className="rounded-lg border border-zinc-800 bg-zinc-900/60 p-4 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold">{t.subject}</span>
                    <span className="rounded bg-zinc-800 px-2 py-0.5 text-xs">{t.status}</span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    {t.category} • {t.email}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
