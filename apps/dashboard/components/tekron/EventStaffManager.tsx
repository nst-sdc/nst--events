'use client';

import { toISOOrNull, toLocalInput } from '@/lib/tekron-time';
import type { StaffVisibility } from '@/lib/tekron-staff';
import React, { useEffect, useState } from 'react';
import { tekronFetch } from '../../lib/tekron-fetch';

interface EventOption {
  id: string;
  title: string;
  fest_visibility?: StaffVisibility;
}

interface DepartmentItem {
  id: string;
  name: string;
}

interface AssignedStaffRow {
  id: string;
  userId: string;
  fullName: string;
  email: string;
  festRole: string;
  departmentName?: string | null;
  canCheckin: boolean;
  canSwag?: boolean;
  expiresAt?: string | null;
  active: boolean;
}

interface EligibleMember {
  userId: string;
  fullName: string;
  email: string;
  festRole: string;
  departmentName?: string | null;
}

interface EventStaffManagerProps {
  festId: string;
  events: EventOption[];
  departments?: DepartmentItem[];
}

export function EventStaffManager({
  festId,
  events,
  departments: suppliedDepartments,
}: EventStaffManagerProps) {
  const [fetchedDepartments, setDepartments] = useState<DepartmentItem[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>('');
  const departments = suppliedDepartments ?? fetchedDepartments;
  const effectiveEventId =
    events.find((event) => event.id === selectedEventId)?.id ??
    events[0]?.id ??
    '';

  useEffect(() => {
    if (!festId || suppliedDepartments) return;
    let active = true;
    tekronFetch(`/v1/staff/departments?festId=${festId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.departments)) {
          setDepartments(data.departments);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [festId, suppliedDepartments]);

  return (
    <section
      id="volunteers"
      className="rounded-xl border border-zinc-800 bg-zinc-900/60 p-5 space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-white">
            Event Volunteer &amp; Check-In Assignments
          </h2>
          <p className="text-xs text-zinc-400">
            Departments:{' '}
            {departments.length > 0
              ? departments.map((d) => d.name).join(', ')
              : 'None yet'}
          </p>
        </div>
        <select
          aria-label="Select event for volunteer management"
          value={effectiveEventId}
          onChange={(e) => {
            setSelectedEventId(e.target.value);
          }}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
        >
          {events.length === 0 ? (
            <option value="">No scoped events</option>
          ) : (
            events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
              </option>
            ))
          )}
        </select>
      </div>

      {effectiveEventId && (
        <AssignmentPanel
          key={effectiveEventId}
          effectiveEventId={effectiveEventId}
        />
      )}
    </section>
  );
}

// Remount on event changes so member choices, confirmations and pending
// responses always belong to the event that initiated them.
function AssignmentPanel({ effectiveEventId }: { effectiveEventId: string }) {
  const [staff, setStaff] = useState<AssignedStaffRow[]>([]);
  const [eligible, setEligible] = useState<EligibleMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [grantSwag, setGrantSwag] = useState(false);
  const [expires, setExpires] = useState('');
  const [grantCheckin, setGrantCheckin] = useState(true);
  const [confirmRevokeUserId, setConfirmRevokeUserId] = useState<string | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const [revision, setRevision] = useState(0);
  const reload = () => {
    setLoading(true);
    setRevision((value) => value + 1);
  };

  useEffect(() => {
    if (!effectiveEventId) return;
    let active = true;
    const load = async () => {
      try {
        const res = await tekronFetch(
          `/v1/staff/events/${effectiveEventId}/staff`,
        );
        if (!active) return;
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          if (!active) return;
          setFeedback({
            ok: false,
            text:
              err.detail ||
              'You do not have permission to manage volunteers for this event.',
          });
          setStaff([]);
          setEligible([]);
          return;
        }
        const data = await res.json();
        if (!active) return;
        setStaff(Array.isArray(data?.staff) ? data.staff : []);
        setEligible(
          Array.isArray(data?.eligibleMembers) ? data.eligibleMembers : [],
        );
      } catch {
        if (active) {
          setEligible([]);
          setStaff([]);
          setFeedback({
            ok: false,
            text: 'Network error while loading event volunteers.',
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    const timer = window.setTimeout(() => void load(), 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [effectiveEventId, revision]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || loading || !eligible.some((m) => m.userId === selectedMemberId))
      return;
    const expiresAt = toISOOrNull(expires);
    if (expires && (!expiresAt || Date.parse(expiresAt) <= Date.now())) {
      setFeedback({ ok: false, text: 'Choose a future expiry in IST.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await tekronFetch(
        `/v1/staff/events/${effectiveEventId}/staff`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: selectedMemberId,
            canCheckin: grantCheckin,
            canSwag: grantSwag,
            expiresAt,
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          ok: false,
          text: data.detail || 'Failed to assign volunteer.',
        });
        return;
      }
      setSelectedMemberId('');
      setGrantSwag(false);
      setExpires('');
      setGrantCheckin(true);
      setFeedback({ ok: true, text: 'Event staff assignment saved.' });
      reload();
    } catch {
      setFeedback({
        ok: false,
        text: 'Network error while assigning volunteer.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleCheckin = async (row: AssignedStaffRow) => {
    if (!effectiveEventId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await tekronFetch(
        `/v1/staff/events/${effectiveEventId}/staff`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: row.userId,
            canCheckin: !row.canCheckin,
            canSwag: row.canSwag,
            expiresAt: row.expiresAt,
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          ok: false,
          text: data.detail || 'Failed to update check-in permission.',
        });
        return;
      }
      setFeedback({
        ok: true,
        text: `${row.fullName} check-in permission ${!row.canCheckin ? 'enabled' : 'disabled'}.`,
      });
      reload();
    } catch {
      setFeedback({
        ok: false,
        text: 'Network error while updating permission.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (userId: string) => {
    if (!effectiveEventId) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await tekronFetch(
        `/v1/staff/events/${effectiveEventId}/staff/${userId}`,
        {
          method: 'DELETE',
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({
          ok: false,
          text: data.detail || 'Failed to revoke assignment.',
        });
        return;
      }
      setConfirmRevokeUserId(null);
      setFeedback({ ok: true, text: 'Event staff assignment revoked.' });
      reload();
    } catch {
      setFeedback({
        ok: false,
        text: 'Network error while revoking assignment.',
      });
    } finally {
      setBusy(false);
    }
  };

  const q = search.trim().toLowerCase();
  const filteredStaff = staff.filter(
    (s) =>
      !q ||
      s.fullName.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      (s.departmentName || '').toLowerCase().includes(q),
  );

  return (
    <>
      {feedback && (
        <div
          role="status"
          className={`rounded-lg border px-3 py-2 text-xs ${
            feedback.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <form
        onSubmit={handleAssign}
        className="flex flex-wrap items-center gap-3"
      >
        <select
          aria-label="Select fest member"
          value={selectedMemberId}
          disabled={busy || loading}
          onChange={(e) => {
            const previous = staff.find(
              (row) => row.active && row.userId === e.target.value,
            );
            setSelectedMemberId(e.target.value);
            setGrantSwag(previous?.canSwag ?? false);
            setGrantCheckin(previous?.canCheckin ?? true);
            setExpires(toLocalInput(previous?.expiresAt));
          }}
          className="min-w-[240px] flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
        >
          <option value="">Select a fest member to assign…</option>
          {eligible.map((m) => (
            <option key={m.userId} value={m.userId}>
              {m.fullName} ({m.email}) — {m.festRole}
              {m.departmentName ? ` / ${m.departmentName}` : ''}
            </option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-xs text-zinc-300">
          <input
            type="checkbox"
            checked={grantCheckin}
            onChange={(e) => setGrantCheckin(e.target.checked)}
            className="h-4 w-4 rounded border-zinc-600 bg-zinc-900 text-blue-600"
          />
          Allow Check-In (`can_checkin`)
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={grantSwag}
            onChange={(e) => setGrantSwag(e.target.checked)}
          />
          Allow kit distribution
        </label>
        <label className="text-xs">
          Expiry (IST, optional)
          <input
            type="datetime-local"
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
            className="mt-1 block rounded-lg bg-zinc-950 p-2 text-white"
          />
        </label>
        <button
          type="submit"
          disabled={busy || loading || !selectedMemberId}
          className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
        >
          Assign Staff
        </button>
      </form>

      <div>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter assigned volunteers by name, email, or department…"
          aria-label="Filter assigned volunteers"
          className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
        />
      </div>

      {loading ? (
        <p className="text-xs text-zinc-400">Loading assigned volunteers…</p>
      ) : filteredStaff.length === 0 ? (
        <p className="text-xs text-zinc-500">
          No volunteers assigned to this event yet.
        </p>
      ) : (
        <div className="divide-y divide-zinc-800 rounded-lg border border-zinc-800 bg-zinc-950">
          {filteredStaff.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 p-3 text-xs"
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  {row.fullName}
                </p>
                <p className="text-zinc-400">
                  {row.email} • {row.festRole}
                  {row.departmentName ? ` • ${row.departmentName}` : ''}
                </p>
                {row.active && row.canSwag && (
                  <p className="text-cyan-300">Kit distribution enabled</p>
                )}
                {row.expiresAt && (
                  <p>
                    Access until {toLocalInput(row.expiresAt).replace('T', ' ')}{' '}
                    IST
                  </p>
                )}
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 font-semibold ${
                      row.active
                        ? 'bg-emerald-500/20 text-emerald-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {row.active ? 'ACTIVE' : 'REVOKED'}
                  </span>
                  <span
                    className={`rounded px-2 py-0.5 font-semibold ${
                      row.canCheckin && row.active
                        ? 'bg-blue-500/20 text-blue-300'
                        : 'bg-zinc-800 text-zinc-400'
                    }`}
                  >
                    {row.canCheckin && row.active
                      ? 'Check-In Enabled'
                      : 'Check-In Off'}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy || !row.active}
                  onClick={() => void handleToggleCheckin(row)}
                  className="rounded border border-zinc-700 px-3 py-1.5 font-semibold text-zinc-200 hover:bg-zinc-800"
                >
                  {!row.active
                    ? 'Revoked'
                    : row.canCheckin
                      ? 'Disable Check-In'
                      : 'Enable Check-In'}
                </button>
                {row.active &&
                  (confirmRevokeUserId === row.userId ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevoke(row.userId)}
                        className="rounded bg-red-600 px-3 py-1.5 font-semibold text-white hover:bg-red-500"
                      >
                        Confirm Revoke
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRevokeUserId(null)}
                        className="rounded border border-zinc-700 px-2 py-1.5 text-zinc-300"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeUserId(row.userId)}
                      className="rounded border border-red-500/40 px-3 py-1.5 font-semibold text-red-300 hover:bg-red-950"
                    >
                      Revoke
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
