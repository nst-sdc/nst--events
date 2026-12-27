'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Copy, Info, Link2, Ticket, UserPlus, Users } from 'lucide-react';
import { API_BASE_URL, refreshToken } from '../../lib/api';
import { getWebAuthStore } from '../../lib/auth-store';
import { tekronFetch } from '../../lib/tekron-fetch';
import { OnboardingModal } from './OnboardingModal';
import { PaymentCheckoutButton } from './PaymentCheckoutButton';

export interface TekronEventSummary {
  id: string;
  title: string;
  slug: string;
  start_time: string;
  end_time: string;
  location_name?: string | null;
  is_paid: boolean;
  price_paise: number;
  max_capacity?: number | null;
  max_participants?: number | null;
  registration_count: number;
  registration_state: string;
  registration_type: string;
  team_min?: number | null;
  team_max?: number | null;
}

interface LiveStatus {
  registrationState: string;
  registrationType?: string;
  seatsLeft: number | null;
  teamsLeft?: number | null;
  participantsLeft?: number | null;
  isPaid: boolean;
  pricePaise: number;
  paymentsMode: string;
}

interface TeamMember {
  fullName: string;
  isLeader: boolean;
  status: string;
  joinedAt: string;
}

interface TeamPreview {
  teamId: string;
  teamName: string;
  leaderName: string;
  memberCount: number;
  teamMax: number | null;
  leaderConfirmed: boolean;
}

export function RegisterPanel({ event }: { event: TekronEventSummary }) {
  const [live, setLive] = useState<LiveStatus | null>(null);
  const [teamMode, setTeamMode] = useState<'create' | 'join'>('create');
  const [teamName, setTeamName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [teamPreview, setTeamPreview] = useState<TeamPreview | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [onboardingMode, setOnboardingMode] = useState<'profile' | 'terms' | null>(null);
  const [pendingAction, setPendingAction] = useState<'solo' | 'team' | null>(null);
  const [authModalAction, setAuthModalAction] = useState<'INDIVIDUAL' | 'CREATE_TEAM' | 'JOIN_TEAM' | null>(null);
  const [ticketInfo, setTicketInfo] = useState<{
    registrationId: string;
    status: string;
    teamName?: string;
    isLeader?: boolean;
    ticketCode?: string;
    joinCode?: string;
    teamMembers?: TeamMember[];
    checkedInAt?: string | null;
  } | null>(null);
  const [checkingExisting, setCheckingExisting] = useState(true);
  const lookupSeqRef = useRef(0);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const submittingRef = useRef(false);
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);

  const getIdempotencyKey = (signature: string): string => {
    if (idempotencyRef.current?.signature === signature) {
      return idempotencyRef.current.key;
    }
    const key =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `reg-${event.id}-${crypto.randomUUID()}`
        : `reg-${event.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    idempotencyRef.current = { signature, key };
    return key;
  };

  useEffect(() => {
    let active = true;
    const loadExisting = async () => {
      try {
        const authStore = getWebAuthStore();
        if (!authStore.accessToken) {
          const ref = await refreshToken();
          if (!active) return;
          if (ref.status !== 'SUCCESS') return;
          authStore.setAccessToken(ref.token);
        }
        const res = await tekronFetch('/v1/tekron/me/registrations');
        if (!active || !res.ok) return;
        const data = await res.json();
        const match = Array.isArray(data?.registrations)
          ? data.registrations.find(
            (r: { eventId: string; status: string }) =>
              r.eventId === event.id &&
              (r.status === 'REGISTERED' ||
                r.status === 'PENDING_PAYMENT' ||
                r.status === 'WAITLISTED')
          )
          : null;
        if (active && match) {
          setTicketInfo({
            registrationId: match.id,
            status: match.status,
            teamName: match.teamName ?? undefined,
            isLeader: Boolean(match.isLeader),
            ticketCode: match.ticketCode ?? undefined,
            joinCode: match.joinCode ?? undefined,
            teamMembers: Array.isArray(match.teamMembers) ? match.teamMembers : [],
            checkedInAt: match.checkedInAt ?? null,
          });
        }
      } catch {
        // Ignore passive check errors; user can still browse and register.
      } finally {
        if (active) setCheckingExisting(false);
      }
    };
    void loadExisting();
    return () => {
      active = false;
    };
  }, [event.id]);

  useEffect(() => {
    if (event.registration_type !== 'TEAM' || typeof window === 'undefined') return;
    const code = new URLSearchParams(window.location.search).get('join')?.trim().toUpperCase();
    if (!code) return;
    // Defer state update to satisfy react-hooks/set-state-in-effect.
    const t = setTimeout(() => {
      setTeamMode('join');
      setJoinCode(code.slice(0, 12));
    }, 0);
    return () => clearTimeout(t);
  }, [event.registration_type]);

  const copyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  useEffect(() => {
    let active = true;
    const fetchLive = async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/v1/tekron/events/${event.id}/live`, {
          cache: 'no-store',
          headers: { 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
        });
        if (res.ok && active) {
          setLive(await res.json());
        }
      } catch {
        // Keep last known live state
      }
    };
    fetchLive();
    const timer = setInterval(fetchLive, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [event.id]);

  useEffect(() => {
    if (!authModalAction) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAuthModalAction(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authModalAction]);

  const isTeamEvent = event.registration_type === 'TEAM';
  const effectiveRegState = live?.registrationState ?? event.registration_state;
  const registrationClosed = Boolean(effectiveRegState && effectiveRegState !== 'OPEN');
  const paymentsOff = event.is_paid && live?.paymentsMode === 'off';
  const priceINR = Math.round((live?.pricePaise ?? event.price_paise) / 100);

  const handleApiError = (data: { code?: string; detail?: string; title?: string }, action: 'solo' | 'team', fallback: string) => {
    const code = data?.code || '';
    const detail = data?.detail || data?.title || fallback;
    if (code === 'PROFILE_INCOMPLETE' || detail.toLowerCase().includes('participant profile')) {
      setPendingAction(action);
      setOnboardingMode('profile');
      return;
    }
    if (code === 'TERMS_OUTDATED' || detail.toLowerCase().includes('latest terms')) {
      setPendingAction(action);
      setOnboardingMode('terms');
      return;
    }
    setErrorMsg(detail);
  };

  const redirectViaIntent = async (action: 'INDIVIDUAL' | 'CREATE_TEAM' | 'JOIN_TEAM') => {
    try {
      const res = await fetch(`${API_BASE_URL}/v1/registration-intents`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Platform': 'web', 'X-App-Version': '1.0.0' },
        body: JSON.stringify({
          eventId: event.id,
          action,
          ...(action === 'CREATE_TEAM' && teamName.trim() ? { teamName: teamName.trim() } : {}),
        }),
      });
      if (res.ok) {
        const intent = await res.json();
        if (intent?.intentId) {
          const joinParam =
            action === 'JOIN_TEAM' && joinCode.trim()
              ? `&join=${encodeURIComponent(joinCode.trim().toUpperCase().slice(0, 12))}`
              : '';
          const cont = `/tekron/register/continue?intent=${encodeURIComponent(intent.intentId)}${joinParam}`;
          window.location.assign(`${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent(cont)}`);
          return;
        }
      }
    } catch {
      // Fallback to direct event returnTo
    }
    const dest = `/tekron/${event.slug}`;
    window.location.assign(`${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent(dest)}`);
  };

  const handleSoloRegister = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const idempotencyKey = getIdempotencyKey(`solo:${event.id}`);
    try {
      const res = await tekronFetch(`/v1/tekron/events/${event.id}/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
      });
      if (res.status === 401) {
        setAuthModalAction('INDIVIDUAL');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        if (res.status < 500) {
          idempotencyRef.current = null;
        }
        handleApiError(data, 'solo', 'Registration failed');
        return;
      }
      idempotencyRef.current = null;
      setTicketInfo(data);
      setStatusMsg(
        data.status === 'PENDING_PAYMENT'
          ? 'Seat held for 10 minutes. Complete payment to confirm.'
          : data.status === 'WAITLISTED'
            ? 'Added to waitlist.'
            : 'Registration confirmed!'
      );
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const submitTeamAction = async () => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    const trimmedName = teamName.trim();
    const trimmedCode = joinCode.trim().toUpperCase();
    const signature =
      teamMode === 'create'
        ? `team-create:${event.id}:${trimmedName}`
        : `team-join:${event.id}:${trimmedCode}`;
    const idempotencyKey = getIdempotencyKey(signature);
    try {
      const endpoint =
        teamMode === 'create'
          ? `${API_BASE_URL}/v1/tekron/events/${event.id}/teams`
          : `${API_BASE_URL}/v1/tekron/events/${event.id}/teams/join-by-code`;
      const payload = teamMode === 'create' ? { teamName: trimmedName } : { joinCode: trimmedCode };
      const res = await tekronFetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        setAuthModalAction(teamMode === 'create' ? 'CREATE_TEAM' : 'JOIN_TEAM');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        if (res.status < 500) {
          idempotencyRef.current = null;
        }
        handleApiError(data, 'team', 'Team action failed');
        return;
      }
      idempotencyRef.current = null;
      setTicketInfo({
        ...data,
        isLeader: teamMode === 'create',
      });
      setStatusMsg(
        data.joinCode
          ? `Team created! Share code ${data.joinCode} with your teammates.`
          : `Joined team ${data.teamName}!`
      );
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      submittingRef.current = false;
      setBusy(false);
    }
  };

  const lookupTeam = async () => {
    const code = joinCode.trim().toUpperCase();
    if (!code) return;
    const seq = ++lookupSeqRef.current;
    setBusy(true);
    setErrorMsg(null);
    setTeamPreview(null);
    try {
      const res = await tekronFetch(
        `/v1/tekron/events/${event.id}/teams/lookup?code=${encodeURIComponent(code)}`
      );
      if (seq !== lookupSeqRef.current) return;
      if (res.status === 401) {
        setAuthModalAction('JOIN_TEAM');
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (seq !== lookupSeqRef.current) return;
      if (!res.ok) {
        setErrorMsg(data.detail || data.title || 'Invalid team code');
        return;
      }
      if (!data.leaderConfirmed) {
        setErrorMsg('Team leader must complete payment before teammates can join.');
        return;
      }
      if (data.teamMax && data.memberCount >= data.teamMax) {
        setErrorMsg('This team is already full.');
        return;
      }
      setTeamPreview(data as TeamPreview);
    } catch {
      if (seq !== lookupSeqRef.current) return;
      setErrorMsg('Network error. Please try again.');
    } finally {
      if (seq === lookupSeqRef.current) {
        setBusy(false);
      }
    }
  };

  const handleCancel = async () => {
    if (!ticketInfo || busy) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await tekronFetch(
        `/v1/tekron/registrations/${encodeURIComponent(ticketInfo.registrationId)}`,
        { method: 'DELETE' }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.detail || data.title || 'Could not cancel registration.');
        return;
      }
      setConfirmCancel(false);
      setTicketInfo(null);
      setTeamPreview(null);
      setJoinCode('');
      setTeamName('');
      setStatusMsg(
        data.refundQueued
          ? 'Registration cancelled. Your refund has been queued for processing (not yet completed).'
          : ticketInfo.teamName
            ? `You left team "${ticketInfo.teamName}".`
            : 'Registration cancelled.'
      );
    } catch {
      setErrorMsg('Network error while cancelling. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleTeamAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (teamMode === 'join' && !teamPreview) {
      await lookupTeam();
      return;
    }
    await submitTeamAction();
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-[#0f1629] to-[#0a0f1c] text-zinc-100 shadow-2xl">
      <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-4">
        <div>
          <p className="text-[11px] font-medium uppercase tracking-widest text-zinc-400">Entry Fee</p>
          <p className="mt-0.5 text-2xl font-extrabold tracking-tight text-white tabular-nums">
            {event.is_paid ? (
              <>
                ₹{priceINR}
                {isTeamEvent && <span className="ml-1 text-xs font-medium text-zinc-400">/ team</span>}
              </>
            ) : (
              'Free'
            )}
          </p>
        </div>
        <div className="text-right">
          {isTeamEvent ? (
            <div className="flex items-end justify-end gap-4">
              <div>
                <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-400">Teams Left</p>
                <p className="mt-0.5 text-lg font-bold text-blue-400 tabular-nums">
                  {live?.teamsLeft !== null && live?.teamsLeft !== undefined
                    ? live.teamsLeft
                    : live?.seatsLeft !== null && live?.seatsLeft !== undefined
                      ? live.seatsLeft
                      : 'Open'}
                </p>
              </div>
              <div>
                <p className="text-[10px] font-medium uppercase tracking-widest text-zinc-400">Participants Left</p>
                <p className="mt-0.5 text-lg font-bold text-cyan-300 tabular-nums">
                  {live?.participantsLeft !== null && live?.participantsLeft !== undefined
                    ? live.participantsLeft
                    : 'Open'}
                </p>
              </div>
            </div>
          ) : (
            <>
              <p className="text-[11px] font-medium uppercase tracking-widest text-zinc-400">Seats Left</p>
              <p className="mt-0.5 text-xl font-bold text-blue-400 tabular-nums">
                {live?.seatsLeft !== null && live?.seatsLeft !== undefined ? live.seatsLeft : 'Open'}
              </p>
            </>
          )}
        </div>
      </div>

      <div className="space-y-4 p-5">
        {registrationClosed && (
          <div className="rounded-xl border border-zinc-700/80 bg-zinc-900/70 px-3.5 py-2.5 text-xs text-zinc-300">
            Registration is currently <strong className="text-white">{effectiveRegState}</strong> for this event.
          </div>
        )}

        {!registrationClosed && paymentsOff && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
            Payments opening soon. Paid registrations will unlock once gateway keys are active.
          </div>
        )}

        {errorMsg && (
          <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {ticketInfo && (
          <div className="space-y-4">
            {/* Status Header */}
            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${ticketInfo.status === 'PENDING_PAYMENT'
                    ? 'border border-amber-400/30 bg-amber-500/15 text-amber-200'
                    : ticketInfo.status === 'WAITLISTED'
                      ? 'border border-blue-400/30 bg-blue-500/15 text-blue-200'
                      : 'border border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                  }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${ticketInfo.status === 'PENDING_PAYMENT'
                      ? 'bg-amber-400'
                      : ticketInfo.status === 'WAITLISTED'
                        ? 'bg-blue-400'
                        : 'bg-emerald-400'
                    }`}
                />
                {ticketInfo.status === 'PENDING_PAYMENT'
                  ? 'Payment Pending'
                  : ticketInfo.status === 'WAITLISTED'
                    ? 'Waitlisted'
                    : isTeamEvent
                      ? 'Team Confirmed'
                      : 'Registered'}
              </span>
              {ticketInfo.ticketCode && (
                <span className="inline-flex items-center gap-1 font-mono text-[11px] text-zinc-400">
                  <Ticket className="h-3.5 w-3.5 text-zinc-500" />
                  {ticketInfo.ticketCode}
                </span>
              )}
            </div>

            {statusMsg && <p className="text-xs text-emerald-200/90">{statusMsg}</p>}

            {ticketInfo.teamName && (
              <div className="space-y-3.5">
                {/* Team Header */}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                      Your Team
                    </p>
                    <p className="truncate text-lg font-extrabold tracking-tight text-white">
                      {ticketInfo.teamName}
                    </p>
                  </div>
                  {ticketInfo.teamMembers && ticketInfo.teamMembers.length > 0 && (
                    <span className="shrink-0 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 tabular-nums">
                      {ticketInfo.teamMembers.length}
                      {event.team_max ? ` / ${event.team_max}` : ''} members
                    </span>
                  )}
                </div>

                {/* Roster */}
                {ticketInfo.teamMembers && ticketInfo.teamMembers.length > 0 && (
                  <ul className="space-y-2">
                    {ticketInfo.teamMembers.map((m, idx) => (
                      <li
                        key={`${m.fullName}-${idx}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2.5"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-500/15 text-xs font-bold text-blue-300">
                            {(m.fullName || 'M').trim().charAt(0).toUpperCase()}
                          </span>
                          <span className="truncate text-sm font-semibold text-white">
                            {m.fullName}
                          </span>
                        </span>
                        {m.isLeader ? (
                          <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                            Leader
                          </span>
                        ) : (
                          <span className="shrink-0 text-[10px] font-medium text-emerald-400/80">
                            Joined
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}

                {/* Below-minimum notice */}
                {event.team_min &&
                  ticketInfo.teamMembers &&
                  ticketInfo.teamMembers.length < event.team_min && (
                    <div className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2.5 text-[11px] leading-relaxed text-amber-200">
                      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                      <span>
                        Invite {event.team_min - ticketInfo.teamMembers.length} more teammate
                        {event.team_min - ticketInfo.teamMembers.length === 1 ? '' : 's'} to meet the
                        minimum size of {event.team_min}.
                      </span>
                    </div>
                  )}

                {/* Share Join Code */}
                {ticketInfo.joinCode && ticketInfo.status === 'REGISTERED' && (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                    <p className="text-[10px] font-semibold uppercase tracking-widest text-zinc-400">
                      Invite Teammates
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <code className="flex-1 rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-center font-mono text-sm font-bold tracking-[0.2em] text-blue-300 select-all">
                        {ticketInfo.joinCode}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyText(ticketInfo.joinCode!, 'code')}
                        aria-label="Copy join code"
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200 transition-colors hover:bg-white/10"
                      >
                        {copiedKey === 'code' ? (
                          <Check className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const url = `${window.location.origin}/tekron/${event.slug}?join=${encodeURIComponent(ticketInfo.joinCode!)}`;
                        void copyText(url, 'link');
                      }}
                      className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-zinc-200 transition-colors hover:bg-white/10"
                    >
                      {copiedKey === 'link' ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-400" />
                          Invite Link Copied
                        </>
                      ) : (
                        <>
                          <Link2 className="h-3.5 w-3.5 text-blue-400" />
                          Copy Invite Link
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            {ticketInfo.status === 'PENDING_PAYMENT' && ticketInfo.registrationId && (
              <PaymentCheckoutButton
                registrationId={ticketInfo.registrationId}
                eventTitle={event.title}
                buttonLabel={`Pay ₹${priceINR} Now`}
                onConfirmed={async () => {
                  setErrorMsg(null);
                  setStatusMsg('Payment verified! Registration confirmed.');
                  setTicketInfo((prev) => (prev ? { ...prev, status: 'REGISTERED' } : prev));
                  try {
                    const res = await tekronFetch('/v1/tekron/me/registrations');
                    if (res.ok) {
                      const d = await res.json();
                      const match = Array.isArray(d?.registrations)
                        ? d.registrations.find(
                          (r: { id: string }) => r.id === ticketInfo.registrationId
                        )
                        : null;
                      if (match) {
                        setTicketInfo({
                          registrationId: match.id,
                          status: match.status,
                          teamName: match.teamName ?? ticketInfo.teamName,
                          isLeader: Boolean(match.isLeader),
                          ticketCode: match.ticketCode ?? ticketInfo.ticketCode,
                          joinCode: match.joinCode ?? ticketInfo.joinCode,
                          teamMembers: Array.isArray(match.teamMembers)
                            ? match.teamMembers
                            : ticketInfo.teamMembers,
                        });
                      }
                    }
                  } catch {
                    // Best-effort refresh
                  }
                }}
                onError={(msg) => setErrorMsg(msg)}
              />
            )}

            <Link
              href="/tekron/me"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
            >
              View Ticket &amp; QR Pass
              <ArrowRight className="h-4 w-4" />
            </Link>

            {!ticketInfo.checkedInAt &&
              (ticketInfo.status === 'REGISTERED' ||
                ticketInfo.status === 'PENDING_PAYMENT' ||
                ticketInfo.status === 'WAITLISTED') && (
                confirmCancel ? (
                  <div className="space-y-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">
                    <p className="leading-relaxed">
                      {ticketInfo.teamName
                        ? ticketInfo.isLeader
                          ? (ticketInfo.teamMembers?.length ?? 0) > 1
                            ? `Leave "${ticketInfo.teamName}"? Leadership will transfer to the earliest-joined remaining confirmed member.`
                            : `You are the sole member. Leaving will cancel team "${ticketInfo.teamName}".`
                          : `Leave team "${ticketInfo.teamName}"? Your slot will be released immediately.`
                        : 'Cancel this registration?'}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCancel()}
                        className="flex-1 rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-500 disabled:opacity-50"
                      >
                        {busy
                          ? 'Processing…'
                          : ticketInfo.teamName
                            ? 'Confirm Leave'
                            : 'Confirm Cancel'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmCancel(false)}
                        className="rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/10 disabled:opacity-50"
                      >
                        Keep
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setErrorMsg(null);
                      setConfirmCancel(true);
                    }}
                    className="w-full rounded-xl border border-red-500/30 bg-red-500/[0.06] px-4 py-2 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/15 disabled:opacity-50"
                  >
                    {ticketInfo.teamName
                      ? ticketInfo.isLeader && (ticketInfo.teamMembers?.length ?? 0) <= 1
                        ? 'Leave & Cancel Team'
                        : 'Leave Team'
                      : 'Cancel Registration'}
                  </button>
                )
              )}
          </div>
        )}

        {!ticketInfo && checkingExisting && !registrationClosed && !paymentsOff && (
          <div className="py-6 text-center text-xs text-zinc-400">Checking registration status…</div>
        )}

        {!ticketInfo && !checkingExisting && !registrationClosed && !paymentsOff && (
          <div>
            {!isTeamEvent ? (
              <button
                type="button"
                disabled={busy}
                onClick={handleSoloRegister}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition-colors hover:bg-blue-500 disabled:opacity-50"
              >
                {busy ? 'Processing…' : event.is_paid ? `Pay ₹${priceINR} & Register` : 'Register Now'}
              </button>
            ) : (
              <form onSubmit={handleTeamAction} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/40 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setTeamMode('create');
                      setTeamPreview(null);
                      setErrorMsg(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${teamMode === 'create'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Create Team
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTeamMode('join');
                      setErrorMsg(null);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-colors ${teamMode === 'join'
                        ? 'bg-blue-600 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Join with Code
                  </button>
                </div>

                {event.team_min && event.team_max && (
                  <p className="text-center text-[11px] text-zinc-400">
                    Teams of {event.team_min}–{event.team_max} members
                  </p>
                )}

                {teamMode === 'create' ? (
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={40}
                    value={teamName}
                    onChange={(e) => setTeamName(e.target.value)}
                    placeholder="Enter team name (3–40 chars)"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 transition-colors focus:border-blue-500 focus:outline-none"
                  />
                ) : teamPreview ? (
                  <div className="space-y-3 rounded-xl border border-blue-500/35 bg-blue-500/10 p-3.5">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/20 text-sm font-bold text-blue-300">
                        {(teamPreview.leaderName || 'L').trim().charAt(0).toUpperCase()}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-white">{teamPreview.teamName}</p>
                        <p className="text-xs text-zinc-300">
                          Led by <span className="font-semibold text-white">{teamPreview.leaderName}</span>
                        </p>
                      </div>
                      <span className="shrink-0 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-[11px] font-semibold text-zinc-200 tabular-nums">
                        {teamPreview.memberCount}
                        {teamPreview.teamMax ? ` / ${teamPreview.teamMax}` : ''}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTeamPreview(null)}
                      className="w-full rounded-lg border border-white/10 bg-black/30 py-1.5 text-xs font-medium text-zinc-300 transition-colors hover:bg-white/10"
                    >
                      Use a Different Code
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    required
                    value={joinCode}
                    onChange={(e) => {
                      lookupSeqRef.current += 1;
                      setJoinCode(e.target.value.toUpperCase());
                      setTeamPreview(null);
                      setErrorMsg(null);
                    }}
                    placeholder="Enter 6-character code"
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-center font-mono text-sm font-bold uppercase tracking-[0.2em] text-white placeholder-zinc-500 transition-colors focus:border-blue-500 focus:outline-none"
                  />
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-600/20 transition-colors hover:bg-blue-500 disabled:opacity-50"
                >
                  {busy
                    ? 'Processing…'
                    : teamMode === 'create'
                      ? 'Create Team & Register'
                      : teamPreview
                        ? `Confirm & Join ${teamPreview.teamName}`
                        : 'Verify Code'}
                </button>
              </form>
            )}
          </div>
        )}
      </div>

      {authModalAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Sign in to register"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setAuthModalAction(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-zinc-900 p-6 text-zinc-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                  Tekron 3.0
                </p>
                <h3 className="mt-1 text-lg font-bold text-white">Sign in to register</h3>
              </div>
              <button
                type="button"
                onClick={() => setAuthModalAction(null)}
                className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-300 hover:bg-zinc-800"
              >
                Close
              </button>
            </div>
            <p className="mt-4 text-sm text-zinc-300">
              Continue with Google to register for <strong>{event.title}</strong>. If it&apos;s
              your first time, a quick one-time onboarding step will finish your registration.
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const action = authModalAction;
                  setBusy(true);
                  void redirectViaIntent(action);
                }}
                className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {busy ? 'Redirecting…' : 'Continue with Google'}
              </button>
              <button
                type="button"
                onClick={() => setAuthModalAction(null)}
                className="w-full rounded-lg border border-zinc-700 px-4 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <OnboardingModal
        open={onboardingMode !== null}
        mode={onboardingMode ?? 'profile'}
        onClose={() => {
          setOnboardingMode(null);
          setPendingAction(null);
        }}
        onComplete={() => {
          const action = pendingAction;
          setOnboardingMode(null);
          setPendingAction(null);
          if (action === 'solo') void handleSoloRegister();
          if (action === 'team') void submitTeamAction();
        }}
      />
    </div>
  );
}
