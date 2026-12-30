'use client';

import Link from 'next/link';
import { useGateQueue } from '@/components/tekron/staff/gateQueue';
import { useWorkspace, type Workspace } from '@/components/tekron/staff/workspace';
import { staffVisibility, type StaffVisibility } from '@/lib/tekron-staff';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CheckInScanner } from '../../../../../components/tekron/CheckInScanner';
import { ProfileAvatar } from '../../../../../components/tekron/ProfileAvatar';
import { StaffConfirmModal } from '@/components/tekron/staff/ui';
import { tekronFetch } from '../../../../../lib/tekron-fetch';
import { safeExternalUrl } from '../../../../../lib/utils';

interface StaffEvent {
  id: string;
  title: string;
  start_time: string;
  fest_visibility?: StaffVisibility;
  registration_state?: string;
  canCheckin: boolean;
  canSwag: boolean;
  canUndo: boolean;
}

interface CheckInStats {
  confirmed_count: number;
  waitlisted_count: number;
  pending_payment_count: number;
  checked_in_count: number;
}

interface SearchParticipant {
  registrationId: string;
  name: string;
  email: string;
  organisation: string;
  status: string;
  ticketCode?: string | null;
  teamName?: string | null;
  checkedInAt?: string | null;
  swagClaimedAt?: string | null;
}

interface CheckInBanner {
  ok: boolean;
  title: string;
  message: string;
  participantName?: string;
  photoUrl?: string | null;
  eventName?: string;
  ticketCode?: string | null;
  method?: string;
  serverTime?: string;
}

const STATIC_TICKET_TOKEN_PATTERN = /^[a-z0-9]{32,64}$/;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'T';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface RecentCheckIn {
  checkInId: string;
  name: string;
  organisation: string;
  teamName?: string | null;
  method: string;
  serverTime: string;
  undone?: boolean;
}

function formatCheckInError(
  status: number,
  data: { code?: string; detail?: string; title?: string },
): string {
  const detail = data?.detail || data?.title || '';
  const code = data?.code || '';
  const combined = `${code} ${detail}`.toUpperCase();
  if (status === 401) return 'Session expired. Please sign in with Google.';
  if (status === 403 && combined.includes('SELF_CHECK_IN')) {
    return 'SELF_CHECK_IN: You cannot check yourself in. Another volunteer must scan your ticket.';
  }
  if (status === 403) return detail || 'You do not have check-in permission for this event.';
  if (combined.includes('ALREADY_CHECKED_IN')) return 'Already Checked In.';
  if (combined.includes('INVALID_TICKET')) return 'Invalid QR ticket token.';
  if (combined.includes('OUTSIDE_WINDOW')) return 'Check-in window is not active for this event.';
  if (combined.includes('NOT_REGISTERED')) return 'Ticket or registration was not found.';
  if (combined.includes('WRONG_EVENT')) return 'This ticket belongs to a different event.';
  if (combined.includes('TICKET_NOT_CONFIRMED')) return detail || 'Registration is not confirmed.';
  return detail || 'Check-in failed.';
}

export default function TekronStaffCheckInPage() {
  const data = useWorkspace();
  const [selected, select] = useState('');
  if (!data) return <p role="alert">Staff access required.</p>;
  const params = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
  const requested = params.get('eventId');
  const authorized = data.events.filter((e) => !requested || e.id === requested);
  const kit =
    params.get('mode') === 'swag' ||
    (!params.has('mode') && !authorized.some((e) => e.scan) && authorized.some((e) => e.kit));
  const events: StaffEvent[] = data.events
    .filter((e) => (kit ? e.kit : e.scan))
    .map((e) => ({
      id: e.id,
      title: e.title,
      start_time: e.start,
      fest_visibility: e.visibility,
      canCheckin: !kit && e.scan,
      canSwag: e.kit,
      canUndo: !kit && e.undo,
    }));
  const id = selected || params.get('eventId') || events[0]?.id;
  if (!id || !events.some((e) => e.id === id))
    return (
      <p role="alert">
        This event is unavailable for {kit ? 'kit pickup' : 'check-in'}. Check your assignment with
        your supervisor.
      </p>
    );
  return (
    <main className="tk-home-grid tk-gate">
      <header>
        <Link href="/tekron/staff">← Back to Staff Portal</Link>
        <h1>{kit ? 'Kit pickup' : 'Gate scanner'}</h1>
        <p>{events.find((e) => e.id === id)?.title}</p>
      </header>
      <GateSession
        access={data}
        key={data.userId + id + String(kit)}
        events={events}
        selectedEventId={id}
        setSelectedEventId={(id) => {
          select(id);
          const url = new URL(location.href);
          url.searchParams.set('eventId', id);
          history.replaceState(null, '', url);
        }}
      />
    </main>
  );
}
function GateSession({
  access,
  events,
  selectedEventId,
  setSelectedEventId,
}: {
  access: Workspace;
  events: StaffEvent[];
  selectedEventId: string;
  setSelectedEventId: (id: string) => void;
}) {
  const [vibrate, setVibrate] = useState(false);
  const [updated, setUpdated] = useState('');
  const [stats, setStats] = useState<CheckInStats | null>(null);
  const [processingScan, setProcessingScan] = useState(false);
  const [banner, setBanner] = useState<CheckInBanner | null>(null);
  const [recentCheckIns, setRecentCheckIns] = useState<RecentCheckIn[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchParticipant[]>([]);
  const [confirmRegId, setConfirmRegId] = useState<string | null>(null);
  const [claimedRegIds, setClaimedRegIds] = useState<Record<string, boolean>>({});
  const [undoTargetId, setUndoTargetId] = useState<string | null>(null);
  const [undoReason, setUndoReason] = useState('');

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;

  const canScan = selectedEvent?.canCheckin;
  const [kitId, setKitId] = useState('');
  const searchVersion = useRef(0);
  const statsVersion = useRef(0);
  const [searchRevision, setSearchRevision] = useState(0);
  const refreshSearch = () => {
    searchVersion.current += 1;
    setConfirmRegId(null);
    setSearchResults([]);
    setSearchRevision((value) => value + 1);
  };

  const refreshStats = useCallback(async (eventId: string) => {
    const version = ++statsVersion.current;
    try {
      const res = await tekronFetch(`/v1/events/${eventId}/check-in-stats`);
      if (!res.ok) throw new Error('Stats unavailable');
      const data = await res.json();
      if (version === statsVersion.current) {
        setStats(data);
        setUpdated(new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' }));
      }
    } catch {
      if (version === statsVersion.current) setStats(null);
    }
  }, []);

  useEffect(() => {
    if (!canScan) return;
    const timer = window.setTimeout(() => void refreshStats(selectedEventId), 0);
    const sync = () => {
      if (!document.hidden && navigator.onLine) void refreshStats(selectedEventId);
    };
    const poll = setInterval(sync, 30000);
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
    };
  }, [canScan, selectedEventId, refreshStats]);

  const runSearch = useCallback(
    async (q: string) => {
      if (!selectedEventId || q.trim().length < 2) {
        setSearchResults([]);
        return;
      }
      const version = ++searchVersion.current;
      setSearching(true);
      try {
        const res = await tekronFetch(
          `/v1/events/${selectedEventId}/check-ins/search?q=${encodeURIComponent(q.trim())}`,
        );
        if (res.ok) {
          const data = await res.json();
          if (version !== searchVersion.current) return;
          setSearchResults(Array.isArray(data?.results) ? data.results : []);
        } else {
          const err = await res.json().catch(() => ({}));
          if (version !== searchVersion.current) return;
          setSearchResults([]);
          setBanner({
            ok: false,
            title: res.status === 401 || res.status === 403 ? 'Unauthorized' : 'Search failed',
            message: formatCheckInError(res.status, err),
          });
        }
      } catch {
        if (version !== searchVersion.current) return;
        setSearchResults([]);
        setBanner({
          ok: false,
          title: 'Network Error',
          message: 'Failed to search participants.',
        });
      } finally {
        if (version === searchVersion.current) setSearching(false);
      }
    },
    [selectedEventId],
  );

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) return;
    const timer = setTimeout(() => void runSearch(trimmed), 250);
    return () => {
      clearTimeout(timer);
      searchVersion.current += 1;
    };
  }, [searchQuery, runSearch, searchRevision]);

  // Raw tickets stay in this event's memory only. Require an explicit retry
  // so the volunteer can match each response to the waiting participant.
  const { current, update } = useGateQueue(access, selectedEventId);
  const [gate, setGate] = useState(current.gate);
  const pending = current.tickets;
  const setPending = useCallback(
    (change: (tickets: string[]) => string[]) => update(gate, change),
    [gate, update],
  );
  const [pendingLeaveHref, setPendingLeaveHref] = useState<string | null>(null);
  const [discardToken, setDiscardToken] = useState<string | null>(null);
  useEffect(() => {
    if (!pending.length) return;
    const guard = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = e.target instanceof Element ? e.target.closest('a') : null;
      if (
        !link ||
        link.target === '_blank' ||
        link.origin !== location.origin ||
        (link.pathname === location.pathname && link.search === location.search)
      )
        return;
      e.preventDefault();
      e.stopPropagation();
      setPendingLeaveHref(link.href);
    };
    document.addEventListener('click', guard, true);
    return () => document.removeEventListener('click', guard, true);
  }, [pending.length]);

  const submitCheckIn = useCallback(
    async (
      payload:
        | { method: 'QR'; token: string }
        | { method: 'MANUAL'; registrationId: string; ticketCode?: string | null },
      retry = false,
    ) => {
      if (!selectedEventId || processingScan || discardToken || pendingLeaveHref) return;
      if (payload.method === 'QR' && !STATIC_TICKET_TOKEN_PATTERN.test(payload.token.trim())) {
        setBanner({
          ok: false,
          title: 'Invalid QR Token',
          message: 'Scanned QR code is not a valid Tekron ticket token.',
        });
        return;
      }

      const queue = () => {
        if (payload.method !== 'QR') return;
        setPending((previous) =>
          previous.includes(payload.token) || previous.length >= 50
            ? previous
            : [...previous, payload.token],
        );
        setBanner({
          ok: false,
          title: 'Unverified · Hold entry',
          message: 'Check the queue below. Do not admit anyone until the server confirms check-in.',
        });
      };
      if (
        payload.method === 'QR' &&
        (!navigator.onLine || (pending.length > 0 && (!retry || pending[0] !== payload.token)))
      ) {
        queue();
        return;
      }
      setProcessingScan(true);
      try {
        const res = await tekronFetch(`/v1/events/${selectedEventId}/check-ins`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            payload.method === 'QR'
              ? { method: 'QR', token: payload.token, deviceId: gate.trim() || undefined }
              : {
                  method: 'MANUAL',
                  registrationId: payload.registrationId,
                  deviceId: gate.trim() || undefined,
                },
          ),
        });
        const data = await res.json().catch(() => ({}));
        if (payload.method === 'QR') {
          if (res.status >= 500 || res.status === 429 || (res.ok && !data.checkInId)) {
            queue();
            return;
          }
          if (res.ok || res.status === 409 || res.status === 400 || res.status === 404)
            setPending((prev) => prev.filter((token) => token !== payload.token));
        }
        if (!res.ok) {
          setBanner({
            ok: false,
            title: data.code || 'Check-In Rejected',
            message: formatCheckInError(res.status, data),
          });
          return;
        }

        const item: RecentCheckIn = {
          checkInId: data.checkInId,
          name: data.name,
          organisation: data.organisation,
          teamName: data.teamName,
          method: data.method || payload.method,
          serverTime: data.serverTime || new Date().toISOString(),
        };
        if (vibrate) navigator.vibrate?.(80);
        setRecentCheckIns((prev) => [item, ...prev.slice(0, 19)]);
        setBanner({
          ok: true,
          title: 'Checked In',
          message: `${item.name} (${item.organisation}) checked in successfully.`,
          participantName: item.name,
          photoUrl: safeExternalUrl(data.photoUrl, true),
          eventName: selectedEvent?.title,
          ticketCode: payload.method === 'MANUAL' ? payload.ticketCode : undefined,
          method: item.method,
          serverTime: item.serverTime,
        });
        setConfirmRegId(null);
        await refreshStats(selectedEventId);
        refreshSearch();
      } catch {
        if (payload.method === 'QR') {
          queue();
          return;
        }
        setBanner({
          ok: false,
          title: 'Network Error',
          message: 'Unable to reach check-in server. Check connection and retry.',
        });
      } finally {
        setProcessingScan(false);
      }
    },
    [
      selectedEventId,
      selectedEvent,
      processingScan,
      refreshStats,
      gate,
      pending,
      vibrate,
      setPending,
      discardToken,
      pendingLeaveHref,
    ],
  );

  const handleClaimSwag = async (regId: string) => {
    if (processingScan) return;
    setProcessingScan(true);
    try {
      const res = await tekronFetch(`/v1/events/${selectedEventId}/swag-claim`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ registrationId: regId }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setKitId('');
        setClaimedRegIds((prev) => ({ ...prev, [regId]: true }));
        setBanner({
          ok: true,
          title: 'Swag / Kit Claimed',
          message: 'Participant kit marked as distributed.',
        });
        refreshSearch();
      } else {
        // A conflict can also mean the participant is ineligible.
        if (res.status === 409) refreshSearch();
        setBanner({
          ok: false,
          title: data.code || 'Swag Claim Failed',
          message: data.detail || 'Could not mark swag claim.',
        });
      }
    } catch {
      setBanner({ ok: false, title: 'Network Error', message: 'Failed to record swag claim.' });
    } finally {
      setProcessingScan(false);
    }
  };

  const handleUndoCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!undoTargetId || processingScan) return;
    const length = Array.from(undoReason.trim()).length;
    if (length < 3 || length > 500) {
      setBanner({ ok: false, title: 'Reason required', message: 'Enter 3–500 characters.' });
      return;
    }
    setProcessingScan(true);
    try {
      const res = await tekronFetch(
        `/v1/check-ins/${undoTargetId}?reason=${encodeURIComponent(undoReason.trim())}`,
        {
          method: 'DELETE',
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({
          ok: false,
          title: data.code || 'Undo Rejected',
          message: data.detail || 'Unable to undo check-in.',
        });
        return;
      }
      setRecentCheckIns((prev) =>
        prev.map((c) => (c.checkInId === undoTargetId ? { ...c, undone: true } : c)),
      );
      setUndoTargetId(null);
      setUndoReason('');
      setBanner({ ok: true, title: 'Check-In Undone', message: 'Check-in record removed.' });
      refreshSearch();
      await refreshStats(selectedEventId);
    } catch {
      setBanner({ ok: false, title: 'Network Error', message: 'Failed to undo check-in.' });
    } finally {
      setProcessingScan(false);
    }
  };

  const totalConfirmed = stats?.confirmed_count ?? 0;
  const totalCheckedIn = stats?.checked_in_count ?? 0;
  const remaining = Math.max(totalConfirmed - totalCheckedIn, 0);
  const pct = totalConfirmed > 0 ? Math.round((totalCheckedIn / totalConfirmed) * 100) : 0;

  return (
    <>
      {/* Event Selector & Live Stats */}
      <section className="grid gap-4 lg:grid-cols-5">
        <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4 lg:col-span-2">
          <label
            htmlFor="event-select"
            className="block text-xs font-semibold uppercase text-zinc-400"
          >
            Active Event
          </label>
          <select
            id="event-select"
            disabled={processingScan || pending.length > 0}
            value={selectedEventId}
            onChange={(e) => {
              setSelectedEventId(e.target.value);
            }}
            className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2.5 text-sm font-semibold text-white"
          >
            {events.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.title}
                {ev.fest_visibility ? ' (' + staffVisibility(ev.fest_visibility) + ')' : ''}
                {!ev.canCheckin && ' · Kits only'}
              </option>
            ))}
          </select>
          {selectedEvent && (
            <p className="mt-2 text-xs text-zinc-400">
              {new Date(selectedEvent.start_time).toLocaleString('en-IN', {
                timeZone: 'Asia/Kolkata',
              })}{' '}
              IST
              {selectedEvent.registration_state && ' • Status: ' + selectedEvent.registration_state}
            </p>
          )}
        </div>

        {canScan && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-3">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <p className="text-xs text-zinc-400">Registered</p>
              <p className="mt-1 text-2xl font-extrabold text-white">
                {stats ? totalConfirmed : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <p className="text-xs text-zinc-400">Checked In</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-400">
                {stats ? totalCheckedIn : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <p className="text-xs text-zinc-400">Remaining</p>
              <p className="mt-1 text-2xl font-extrabold text-amber-300">
                {stats ? remaining : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs text-zinc-400">Check-In %</p>
                <button
                  type="button"
                  onClick={() => void refreshStats(selectedEventId)}
                  className="text-xs text-blue-400 hover:underline"
                >
                  Refresh
                </button>
              </div>
              <p className="mt-1 text-2xl font-extrabold text-blue-400">
                {stats ? `${pct}%` : '—'}
              </p>
            </div>
          </div>
        )}
      </section>

      {canScan && (
        <section className="tk-scanner-toolbar">
          <strong>
            {selectedEvent?.title} · {gate || 'Gate not named'}
          </strong>
          <span>{stats ? 'Updated ' + updated + ' IST' : 'Attendance unavailable'}</span>
          <label>
            <input
              type="checkbox"
              checked={vibrate}
              onChange={(e) => setVibrate(e.target.checked)}
            />{' '}
            Vibrate on admission
          </label>
          <button
            className="tk-outline"
            type="button"
            onClick={async (e) => {
              const node = e.currentTarget.closest('main');
              try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else if (node?.requestFullscreen) await node.requestFullscreen();
                else node?.classList.toggle('tk-expanded');
              } catch {
                node?.classList.toggle('tk-expanded');
              }
            }}
          >
            Toggle full screen
          </button>
        </section>
      )}
      {canScan && (
        <label className="block text-sm">
          Gate name{' '}
          <input
            placeholder="e.g. North entrance"
            maxLength={48}
            disabled={pending.length > 0 || processingScan}
            className="rounded-lg border border-slate-700 bg-slate-900 p-2"
            value={gate}
            onChange={(e) => setGate(e.target.value)}
          />
        </label>
      )}
      {pending.length > 0 && (
        <section className="space-y-2 rounded-lg border border-amber-500 bg-amber-950 p-4 text-sm text-amber-100">
          <h2 className="font-bold">
            {pending.length} waiting for verification{' '}
            {pending.length >= 50 ? '· Queue full, stop scanning' : ''}
          </h2>
          <p>
            Verify one person at a time in scan order. Reloading or closing this tab clears pending
            scans.
          </p>
          <button
            disabled={processingScan}
            className="mr-3 rounded border p-2"
            onClick={() => void submitCheckIn({ method: 'QR', token: pending[0] }, true)}
          >
            Verify next ticket
          </button>
          <button disabled={processingScan} onClick={() => setDiscardToken(pending[0])}>
            Discard first
          </button>
        </section>
      )}
      {/* High-Contrast Result Banner */}
      {banner && (
        <div
          role="status"
          className={`rounded-xl border-2 p-4 ${
            banner.ok
              ? 'border-emerald-500 bg-emerald-950/60 text-emerald-100'
              : 'border-red-500 bg-red-950/60 text-red-100'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-base font-extrabold uppercase tracking-wide">{banner.title}</p>
            {banner.method && (
              <span className="rounded bg-black/40 px-2 py-0.5 text-xs font-mono">
                {banner.method}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm">{banner.message}</p>
          {banner.ok && banner.participantName && (
            <div className="mt-3 flex items-center gap-3">
              <ProfileAvatar
                src={banner.photoUrl ?? null}
                alt={banner.participantName}
                initials={getInitials(banner.participantName)}
              />
              <p className="text-xs opacity-90">
                {banner.participantName}
                {banner.eventName ? ` • ${banner.eventName}` : ''}
                {banner.ticketCode ? ` • Ticket ${banner.ticketCode}` : ''}
                {banner.serverTime
                  ? ` • ${new Date(banner.serverTime).toLocaleTimeString('en-IN', {
                      timeZone: 'Asia/Kolkata',
                    })}`
                  : ''}
              </p>
            </div>
          )}
        </div>
      )}

      {!canScan && selectedEvent?.canSwag && (
        <form
          className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void handleClaimSwag(kitId.trim());
          }}
        >
          <h2 className="text-base font-bold">Kit distribution</h2>
          <p className="text-sm text-zinc-300">
            Ask check-in staff for the registration ID shown after check-in for{' '}
            {selectedEvent.title}.
          </p>
          <label className="block text-sm" htmlFor="kit-registration">
            Registration ID
          </label>
          <input
            id="kit-registration"
            required
            disabled={processingScan}
            autoComplete="off"
            pattern="[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
            value={kitId}
            onChange={(e) => {
              setKitId(e.target.value.trim());
              setBanner(null);
            }}
            className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono"
          />
          <button
            type="submit"
            disabled={processingScan || !kitId}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold disabled:opacity-50"
          >
            Claim Kit
          </button>
        </form>
      )}
      {canScan && (
        <>
          {/* Scanner + Manual Lookup */}
          <div className="grid gap-6 lg:grid-cols-2">
            <CheckInScanner
              disabled={
                !selectedEventId || pending.length >= 50 || !!discardToken || !!pendingLeaveHref
              }
              processing={processingScan}
              onScanToken={(token) => submitCheckIn({ method: 'QR', token })}
            />

            <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
              <h2 className="text-base font-bold text-white">
                Manual Ticket Lookup{selectedEvent?.canSwag && ' & Swag'}
              </h2>
              <p className="text-xs text-zinc-400">
                Search by 8-char ticket code, participant name, email, or phone.
              </p>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchQuery(next);
                  searchVersion.current += 1;
                  setSearching(next.trim().length >= 2);
                  setConfirmRegId(null);
                  setSearchResults([]);
                }}
                placeholder="Type ticket code or name (min 2 chars)…"
                aria-label="Manual participant search"
                className="mt-3 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-4 py-3 text-sm text-white focus:border-blue-500 focus:outline-none"
              />

              <div className="mt-4 space-y-2">
                {searching && <p className="text-xs text-zinc-400">Searching…</p>}
                {!searching && searchQuery.trim().length >= 2 && searchResults.length === 0 && (
                  <p className="text-xs text-zinc-500">No matching registrations found.</p>
                )}
                {searchResults.map((p) => {
                  const isCheckedIn = Boolean(p.checkedInAt);
                  const isSwagClaimed =
                    Boolean(p.swagClaimedAt) || Boolean(claimedRegIds[p.registrationId]);
                  return (
                    <div
                      key={p.registrationId}
                      className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-white">{p.name}</p>
                          <p className="text-zinc-400">
                            {p.email} • {p.organisation}
                          </p>
                          <p className="mt-1 text-zinc-400">
                            Ticket:{' '}
                            <span className="font-mono font-semibold text-zinc-200">
                              {p.ticketCode || '—'}
                            </span>
                            {p.teamName ? ` • Team: ${p.teamName}` : ''} • Status: {p.status}
                          </p>
                          {isCheckedIn && !isSwagClaimed && (
                            <p className="mt-1 text-zinc-400">
                              Registration ID{' '}
                              <span className="select-all break-all font-mono">
                                {p.registrationId}
                              </span>
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {isCheckedIn ? (
                            <span className="rounded bg-emerald-500/20 px-2 py-1 font-semibold text-emerald-300">
                              Checked In
                            </span>
                          ) : p.status === 'REGISTERED' ? (
                            confirmRegId === p.registrationId ? (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={processingScan}
                                  onClick={() =>
                                    void submitCheckIn({
                                      method: 'MANUAL',
                                      registrationId: p.registrationId,
                                      ticketCode: p.ticketCode,
                                    })
                                  }
                                  className="rounded bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
                                >
                                  Confirm Check-In
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmRegId(null)}
                                  className="rounded border border-zinc-700 px-2 py-1.5 text-zinc-300"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmRegId(p.registrationId)}
                                className="rounded bg-blue-600 px-3 py-1.5 font-semibold text-white hover:bg-blue-500"
                              >
                                Manual Check-In
                              </button>
                            )
                          ) : null}

                          {selectedEvent?.canSwag && p.status === 'REGISTERED' && (
                            <button
                              type="button"
                              disabled={processingScan || isSwagClaimed || !isCheckedIn}
                              onClick={() => void handleClaimSwag(p.registrationId)}
                              className="rounded border border-zinc-700 px-2.5 py-1.5 font-semibold text-zinc-200 hover:bg-zinc-800 disabled:border-emerald-700 disabled:text-emerald-300"
                            >
                              {isSwagClaimed ? 'Kit Claimed' : 'Claim Kit'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Session Recent Check-Ins & Undo */}
          <section className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">Recent Check-Ins (This Session)</h2>
              <span className="text-xs text-zinc-500">
                Live connection required (offline bulk import API not yet available)
              </span>
            </div>
            {recentCheckIns.length === 0 ? (
              <p className="mt-3 text-xs text-zinc-500">No scans recorded in this session yet.</p>
            ) : (
              <ul className="mt-3 divide-y divide-zinc-800 text-xs">
                {recentCheckIns.map((c) => (
                  <li
                    key={c.checkInId}
                    className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                  >
                    <div>
                      <span className="font-semibold text-white">{c.name}</span>{' '}
                      <span className="text-zinc-400">({c.organisation})</span>
                      {c.teamName ? <span className="text-zinc-400"> • {c.teamName}</span> : null}
                      <span className="ml-2 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px]">
                        {c.method}
                      </span>
                      <span className="ml-2 text-zinc-500">
                        {new Date(c.serverTime).toLocaleTimeString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}
                      </span>
                    </div>
                    {c.undone ? (
                      <span className="text-amber-300">Undone</span>
                    ) : (
                      selectedEvent?.canUndo && (
                        <button
                          type="button"
                          onClick={() => setUndoTargetId(c.checkInId)}
                          className="rounded border border-red-500/40 px-2.5 py-1 text-red-300 hover:bg-red-950"
                        >
                          Undo
                        </button>
                      )
                    )}
                  </li>
                ))}
              </ul>
            )}

            {undoTargetId && (
              <form
                onSubmit={handleUndoCheckIn}
                className="mt-4 flex flex-wrap gap-2 border-t border-zinc-800 pt-3"
              >
                <input
                  type="text"
                  required
                  value={undoReason}
                  onChange={(e) => setUndoReason(e.target.value)}
                  placeholder="Required reason for undoing check-in"
                  className="flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={processingScan}
                  className="rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white"
                >
                  Confirm Undo
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUndoTargetId(null);
                    setUndoReason('');
                  }}
                  className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-300"
                >
                  Cancel
                </button>
              </form>
            )}
          </section>
        </>
      )}
      <StaffConfirmModal
        open={!!discardToken}
        title="Discard first unverified scan?"
        description="This removes the oldest unverified scan from this device's queue without submitting it."
        confirmLabel="Discard scan"
        danger
        onClose={() => setDiscardToken(null)}
        onConfirm={() => {
          setPending((prev) => (prev[0] === discardToken ? prev.slice(1) : prev));
          setDiscardToken(null);
        }}
      />
      <StaffConfirmModal
        open={Boolean(pendingLeaveHref)}
        title="Leave the gate?"
        description={`Leaving now will discard ${pending.length} unverified scan${pending.length === 1 ? '' : 's'} queued on this device.`}
        confirmLabel="Leave gate"
        danger
        onClose={() => setPendingLeaveHref(null)}
        onConfirm={() => {
          const href = pendingLeaveHref;
          setPendingLeaveHref(null);
          setPending(() => []);
          if (href) window.location.assign(href);
        }}
      />
    </>
  );
}
