'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { OnboardingModal } from '../../../../../components/tekron/OnboardingModal';
import { PaymentCheckoutButton } from '../../../../../components/tekron/PaymentCheckoutButton';
import { tekronFetch } from '../../../../../lib/tekron-fetch';

interface IntentPayload {
  intent: {
    id: string;
    eventId: string;
    action: 'INDIVIDUAL' | 'CREATE_TEAM' | 'JOIN_TEAM';
    registrationType: 'INDIVIDUAL' | 'TEAM';
    status: string;
    teamName?: string | null;
    registrationId?: string | null;
    expiresAt: string;
  };
  event: {
    id: string;
    title: string;
    slug: string;
    startTime: string;
    endTime: string;
    locationName?: string | null;
    isPaid: boolean;
    pricePaise: number;
    maxCapacity?: number | null;
    maxParticipants?: number | null;
    seatsLeft?: number | null;
    participantsLeft?: number | null;
    waitlistEnabled?: boolean;
    registrationCount: number;
    registrationState: string;
    registrationType: 'INDIVIDUAL' | 'TEAM';
    teamMin?: number | null;
    teamMax?: number | null;
    visibility: string;
  };
  existingRegistration?: {
    registrationId: string;
    status: string;
    ticketCode?: string;
    joinCode?: string;
  } | null;
  profileCompleted: boolean;
  termsCurrent: boolean;
}

type PageState =
  | 'LOADING'
  | 'MISSING_INTENT'
  | 'EXPIRED'
  | 'ERROR'
  | 'ONBOARDING_REQUIRED'
  | 'REVIEW'
  | 'SUBMITTED';

function ContinueRegistrationContent() {
  const params = useSearchParams();
  const router = useRouter();
  const intentId = params?.get('intent') ?? '';
  const initialJoinParam = (params?.get('join') ?? '').trim().toUpperCase().slice(0, 12);

  const [state, setState] = useState<PageState>(intentId ? 'LOADING' : 'MISSING_INTENT');
  const [data, setData] = useState<IntentPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [teamName, setTeamName] = useState('');
  const [joinCode, setJoinCode] = useState(initialJoinParam);
  const [submitting, setSubmitting] = useState(false);
  const [resultInfo, setResultInfo] = useState<{
    registrationId: string;
    status: string;
    ticketCode?: string;
    joinCode?: string;
  } | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const reload = useCallback(() => {
    setState('LOADING');
    setReloadTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!intentId) return;
    let active = true;

    const run = async () => {
      try {
        const claimRes = await tekronFetch(`/v1/me/registration-intents/${encodeURIComponent(intentId)}/claim`, {
          method: 'POST',
        });
        if (!active) return;

        if (claimRes.status === 401) {
          const joinSuffix = initialJoinParam ? `&join=${encodeURIComponent(initialJoinParam)}` : '';
          const ret = `/tekron/register/continue?intent=${encodeURIComponent(intentId)}${joinSuffix}`;
          router.replace(`/tekron/sign-in?returnTo=${encodeURIComponent(ret)}`);
          return;
        }
        if (claimRes.status === 410) {
          setState('EXPIRED');
          return;
        }
        if (!claimRes.ok && claimRes.status !== 409) {
          const errJson = await claimRes.json().catch(() => ({}));
          setError(errJson?.detail || errJson?.title || 'Could not claim your registration intent.');
          setState('ERROR');
          return;
        }

        const getRes = await tekronFetch(`/v1/me/registration-intents/${encodeURIComponent(intentId)}`);
        if (!active) return;
        if (getRes.status === 410) {
          setState('EXPIRED');
          return;
        }
        const payload = await getRes.json().catch(() => ({}));
        if (!getRes.ok) {
          setError(payload?.detail || payload?.title || 'Could not load registration intent.');
          setState('ERROR');
          return;
        }
        setData(payload);
        setTeamName(payload?.intent?.teamName || '');
        setError(null);

        if (payload?.existingRegistration?.registrationId) {
          setResultInfo({
            registrationId: payload.existingRegistration.registrationId,
            status: payload.existingRegistration.status,
            ticketCode: payload.existingRegistration.ticketCode || undefined,
            joinCode: payload.existingRegistration.joinCode || undefined,
          });
          setState('SUBMITTED');
          return;
        }
        if (payload?.intent?.status === 'COMPLETED' && payload?.intent?.registrationId) {
          setError('This registration request was already submitted. Check My Tekron for its current status.');
          setState('ERROR');
          return;
        }
        if (!payload.profileCompleted || !payload.termsCurrent) {
          setState('ONBOARDING_REQUIRED');
          return;
        }
        setState('REVIEW');
      } catch {
        if (active) {
          setError('Network error while restoring your registration. Please retry.');
          setState('ERROR');
        }
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [intentId, initialJoinParam, reloadTick, router]);

  const handleConfirmRegistration = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const { intent, event } = data;
      let endpoint = `/v1/tekron/events/${event.id}/register`;
      let body: Record<string, string> | undefined;
      if (intent.action === 'CREATE_TEAM') {
        endpoint = `/v1/tekron/events/${event.id}/teams`;
        body = { teamName: teamName.trim() };
      } else if (intent.action === 'JOIN_TEAM') {
        endpoint = `/v1/tekron/events/${event.id}/teams/join-by-code`;
        body = { joinCode: joinCode.trim().toUpperCase() };
      }

      const res = await tekronFetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': `intent-${intent.id}`,
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json?.detail || json?.title || 'Registration failed.');
        return;
      }

      if (json.registrationId) {
        await tekronFetch(`/v1/me/registration-intents/${encodeURIComponent(intent.id)}/complete`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ registrationId: json.registrationId }),
        }).catch(() => {});
      }

      setResultInfo({
        registrationId: json.registrationId,
        status: json.status,
        ticketCode: json.ticketCode,
        joinCode: json.joinCode,
      });
      setState('SUBMITTED');
    } catch {
      setError('Network error while submitting registration. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (state === 'LOADING') {
    return (
      <main className="mx-auto max-w-xl px-6 py-16 text-center text-sm text-zinc-400">
        Restoring your registration context…
      </main>
    );
  }

  if (state === 'MISSING_INTENT' || state === 'EXPIRED') {
    return (
      <main className="mx-auto max-w-xl px-6 py-16 text-center">
        <div className="rounded-2xl border border-zinc-800 bg-[var(--tekron-surface)] p-8">
          <h1 className="text-xl font-bold text-white">
            {state === 'EXPIRED' ? 'Registration session expired' : 'No active registration intent'}
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Select an event from Tekron to start a fresh registration. No seat has been reserved.
          </p>
          <Link
            href="/tekron"
            className="mt-6 inline-block rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
          >
            Explore Events →
          </Link>
        </div>
      </main>
    );
  }

  if (state === 'ERROR') {
    return (
      <main className="mx-auto max-w-xl px-6 py-16 text-center">
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-8">
          <h1 className="text-xl font-bold text-white">Unable to resume registration</h1>
          <p className="mt-2 text-sm text-red-200">{error}</p>
          <button
            type="button"
            onClick={reload}
            className="mt-5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  if (state === 'ONBOARDING_REQUIRED' && data) {
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <div className="rounded-2xl border border-zinc-800 bg-[var(--tekron-surface)] p-6 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
            Step 2 of 3 · {data.event.title}
          </p>
          <h1 className="mt-2 text-xl font-bold text-white">
            Complete your participant profile to continue
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Your registration choice is saved. Finish onboarding and we will return you straight to review.
          </p>
        </div>
        <OnboardingModal
          open
          mode={data.profileCompleted ? 'terms' : 'profile'}
          onClose={() => router.push(`/tekron/${data.event.slug}`)}
          onComplete={reload}
        />
      </main>
    );
  }

  if (state === 'SUBMITTED' && data && resultInfo) {
    const priceINR = Math.round(data.event.pricePaise / 100);
    return (
      <main className="mx-auto max-w-xl px-6 py-16">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-8 text-zinc-100">
          <h1 className="text-2xl font-extrabold text-white">
            {resultInfo.status === 'PENDING_PAYMENT'
              ? 'Seat held — complete payment'
              : resultInfo.status === 'WAITLISTED'
                ? 'Added to waitlist'
                : 'Registration confirmed!'}
          </h1>
          <p className="mt-2 text-sm text-emerald-200">{data.event.title}</p>
          {resultInfo.ticketCode && (
            <p className="mt-3 font-mono text-xs text-zinc-200">
              Ticket Code: <strong>{resultInfo.ticketCode}</strong>
            </p>
          )}
          {resultInfo.joinCode && resultInfo.status === 'REGISTERED' && (
            <p className="mt-1 font-mono text-xs text-blue-300">
              Team Join Code: <strong>{resultInfo.joinCode}</strong>
            </p>
          )}

          {resultInfo.status === 'PENDING_PAYMENT' && (
            <div className="mt-5">
              <PaymentCheckoutButton
                registrationId={resultInfo.registrationId}
                eventTitle={data.event.title}
                buttonLabel={`Pay ₹${priceINR} Now`}
                onConfirmed={() =>
                  setResultInfo((prev) => (prev ? { ...prev, status: 'REGISTERED' } : prev))
                }
                onError={(msg) => setError(msg)}
              />
            </div>
          )}

          {error && <p className="mt-3 text-xs text-red-300">{error}</p>}

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/tekron/me"
              className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
            >
              Go to My Tekron →
            </Link>
            <Link
              href={`/tekron/${data.event.slug}`}
              className="rounded-lg border border-zinc-700 px-4 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-900"
            >
              Back to Event
            </Link>
          </div>
        </div>
      </main>
    );
  }

  if (!data) return null;
  const priceINR = Math.round(data.event.pricePaise / 100);

  return (
    <main className="mx-auto max-w-xl px-6 py-12">
      <form
        onSubmit={(e) => void handleConfirmRegistration(e)}
        className="rounded-2xl border border-zinc-800 bg-[var(--tekron-surface)] p-8 shadow-2xl"
      >
        <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
          Step 3 of 3 · Review &amp; Confirm
        </p>
        <h1 className="mt-2 text-2xl font-extrabold text-white">{data.event.title}</h1>
        <p className="mt-1 text-xs text-zinc-400">
          {data.event.locationName || 'NST Campus'} ·{' '}
          {new Date(data.event.startTime).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST
        </p>

        <dl className="mt-6 space-y-2 border-y border-zinc-800 py-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-zinc-400">Registration Mode</dt>
            <dd className="font-semibold text-white">{data.intent.action.replace('_', ' ')}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-zinc-400">Entry Fee</dt>
            <dd className="font-semibold text-blue-400">
              {data.event.isPaid ? `₹${priceINR}` : 'Free'}
            </dd>
          </div>
          {data.event.seatsLeft !== null && data.event.seatsLeft !== undefined && (
            <div className="flex justify-between">
              <dt className="text-zinc-400">
                {data.event.registrationType === 'TEAM' ? 'Team Slots Remaining' : 'Seats Remaining'}
              </dt>
              <dd className="font-semibold text-zinc-200">{data.event.seatsLeft}</dd>
            </div>
          )}
          {data.event.registrationType === 'TEAM' &&
            data.event.participantsLeft !== null &&
            data.event.participantsLeft !== undefined && (
              <div className="flex justify-between">
                <dt className="text-zinc-400">Participant Slots Remaining</dt>
                <dd className="font-semibold text-zinc-200">{data.event.participantsLeft}</dd>
              </div>
            )}
        </dl>

        {data.event.seatsLeft === 0 && (
          <div className="mt-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            {data.event.waitlistEnabled
              ? 'This event is currently full. Confirming will add you to the FIFO waitlist.'
              : 'This event is currently full and waitlisting is disabled.'}
          </div>
        )}

        {data.intent.action === 'CREATE_TEAM' && (
          <label className="mt-5 block text-xs font-semibold text-zinc-300">
            Team Name (3–40 chars)
            <input
              type="text"
              required
              minLength={3}
              maxLength={40}
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder="Enter team name"
              className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-white"
            />
          </label>
        )}

        {data.intent.action === 'JOIN_TEAM' && (
          <label className="mt-5 block text-xs font-semibold text-zinc-300">
            6-Character Team Join Code
            <input
              type="text"
              required
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="ABC123"
              className="mt-1.5 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-sm uppercase text-white"
            />
          </label>
        )}

        {error && (
          <div className="mt-4 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting || (data.event.seatsLeft === 0 && !data.event.waitlistEnabled)}
          className="mt-6 w-full rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
        >
          {submitting
            ? 'Submitting Registration…'
            : data.event.seatsLeft === 0 && data.event.waitlistEnabled
              ? 'Confirm & Join Waitlist'
              : data.event.isPaid
                ? `Confirm & Proceed to Payment (₹${priceINR})`
                : 'Confirm Registration'}
        </button>
      </form>
    </main>
  );
}

export default function TekronContinueRegistrationPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-xl px-6 py-16 text-center text-sm text-zinc-400">
          Loading…
        </main>
      }
    >
      <ContinueRegistrationContent />
    </Suspense>
  );
}
