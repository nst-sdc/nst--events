'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { API_BASE_URL } from '../../lib/api';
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
  seatsLeft: number | null;
  isPaid: boolean;
  pricePaise: number;
  paymentsMode: string;
}

export function RegisterPanel({ event }: { event: TekronEventSummary }) {
  const [live, setLive] = useState<LiveStatus | null>(null);
  const [teamMode, setTeamMode] = useState<'create' | 'join'>('create');
  const [teamName, setTeamName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [onboardingMode, setOnboardingMode] = useState<'profile' | 'terms' | null>(null);
  const [pendingAction, setPendingAction] = useState<'solo' | 'team' | null>(null);
  const [ticketInfo, setTicketInfo] = useState<{
    registrationId: string;
    status: string;
    ticketCode?: string;
    joinCode?: string;
  } | null>(null);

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
          const cont = `/tekron/register/continue?intent=${encodeURIComponent(intent.intentId)}`;
          window.location.assign(`/tekron/sign-in?returnTo=${encodeURIComponent(cont)}`);
          return;
        }
      }
    } catch {
      // Fallback to direct event returnTo
    }
    const dest = `/tekron/${event.slug}`;
    window.location.assign(`/tekron/sign-in?returnTo=${encodeURIComponent(dest)}`);
  };

  const handleSoloRegister = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await tekronFetch(`/v1/tekron/events/${event.id}/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `reg-${event.id}-${Date.now()}`,
        },
      });
      if (res.status === 401) {
        await redirectViaIntent('INDIVIDUAL');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        handleApiError(data, 'solo', 'Registration failed');
        return;
      }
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
      setBusy(false);
    }
  };

  const submitTeamAction = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const endpoint =
        teamMode === 'create'
          ? `${API_BASE_URL}/v1/tekron/events/${event.id}/teams`
          : `${API_BASE_URL}/v1/tekron/events/${event.id}/teams/join-by-code`;
      const payload = teamMode === 'create' ? { teamName } : { joinCode };
      const res = await tekronFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        await redirectViaIntent(teamMode === 'create' ? 'CREATE_TEAM' : 'JOIN_TEAM');
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        handleApiError(data, 'team', 'Team action failed');
        return;
      }
      setTicketInfo(data);
      setStatusMsg(
        data.joinCode
          ? `Team created! Share code ${data.joinCode} with your teammates.`
          : `Joined team ${data.teamName}!`
      );
    } catch {
      setErrorMsg('Network error. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const handleTeamAction = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitTeamAction();
  };

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/90 p-5 text-zinc-100 shadow-lg">
      <div className="flex items-center justify-between gap-4 border-b border-zinc-800 pb-3">
        <div>
          <p className="text-xs uppercase tracking-wider text-zinc-400">Entry Fee</p>
          <p className="text-xl font-bold">
            {event.is_paid ? `₹${priceINR}${isTeamEvent ? ' / team' : ''}` : 'Free'}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs uppercase tracking-wider text-zinc-400">Seats Left</p>
          <p className="text-lg font-semibold text-blue-400">
            {live?.seatsLeft !== null && live?.seatsLeft !== undefined ? live.seatsLeft : 'Open'}
          </p>
        </div>
      </div>

      {registrationClosed && (
        <div className="mt-4 rounded-lg border border-zinc-700 bg-zinc-800/60 px-3 py-2 text-sm text-zinc-300">
          Registration is currently <strong>{effectiveRegState}</strong> for this event.
        </div>
      )}

      {!registrationClosed && paymentsOff && (
        <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
          Payments opening soon. Paid registrations will unlock once gateway keys are active.
        </div>
      )}

      {errorMsg && (
        <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
          <p className="font-medium">{statusMsg}</p>
          {ticketInfo?.ticketCode && (
            <p className="mt-1 font-mono text-xs">Ticket Code: {ticketInfo.ticketCode}</p>
          )}
          {ticketInfo?.joinCode && ticketInfo.status === 'REGISTERED' && (
            <p className="mt-1 font-mono text-xs">Team Join Code: {ticketInfo.joinCode}</p>
          )}
          {ticketInfo?.status === 'PENDING_PAYMENT' && ticketInfo.registrationId && (
            <div className="mt-3">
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
                          ticketCode: match.ticketCode ?? ticketInfo.ticketCode,
                          joinCode: match.joinCode ?? ticketInfo.joinCode,
                        });
                      }
                    }
                  } catch {
                    // Best-effort refresh
                  }
                }}
                onError={(msg) => setErrorMsg(msg)}
              />
            </div>
          )}
          <Link
            href="/tekron/me"
            className="mt-2 inline-block text-xs font-semibold text-emerald-300 underline hover:text-emerald-200"
          >
            View Ticket &amp; QR Pass →
          </Link>
        </div>
      )}

      {!ticketInfo && !registrationClosed && !paymentsOff && (
        <div className="mt-4">
          {!isTeamEvent ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleSoloRegister}
              className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {busy ? 'Processing...' : event.is_paid ? `Pay ₹${priceINR} & Register` : 'Register Now'}
            </button>
          ) : (
            <form onSubmit={handleTeamAction} className="space-y-3">
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-zinc-950 p-1">
                <button
                  type="button"
                  onClick={() => setTeamMode('create')}
                  className={`rounded-md py-1.5 text-xs font-semibold ${teamMode === 'create' ? 'bg-blue-600 text-white' : 'text-zinc-400'}`}
                >
                  Create Team
                </button>
                <button
                  type="button"
                  onClick={() => setTeamMode('join')}
                  className={`rounded-md py-1.5 text-xs font-semibold ${teamMode === 'join' ? 'bg-blue-600 text-white' : 'text-zinc-400'}`}
                >
                  Join with Code
                </button>
              </div>
              {teamMode === 'create' ? (
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={40}
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Enter team name (3–40 chars)"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
                />
              ) : (
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Enter 6-character team code"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm uppercase text-white"
                />
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                {busy ? 'Processing...' : teamMode === 'create' ? 'Create Team & Register' : 'Join Team'}
              </button>
            </form>
          )}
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
