'use client';
import { tekronSignInUrl } from '../../../../lib/tekron-sign-in';
import s from '../../../../components/tekron/participant.module.css';

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FeedbackButton } from '../../../../components/tekron/FeedbackButton';
import { OnboardingModal } from '../../../../components/tekron/OnboardingModal';
import {
  PermanentProfileEditor,
  type PermanentProfileData,
} from '../../../../components/tekron/PermanentProfileEditor';
import { PaymentCheckoutButton } from '../../../../components/tekron/PaymentCheckoutButton';
import { TicketQRModal } from '../../../../components/tekron/TicketQRModal';
import { refreshToken } from '../../../../lib/api';
import { getWebAuthStore } from '../../../../lib/auth-store';
import { tekronFetch } from '../../../../lib/tekron-fetch';
import {
  downloadEventICS,
  downloadScheduleICS,
  findScheduleConflicts,
} from '../../../../lib/tekron-ics';

interface TeamMemberItem {
  fullName: string;
  isLeader: boolean;
  status: string;
  joinedAt: string;
}

interface RegistrationItem {
  id: string;
  eventId: string;
  eventTitle: string;
  eventSlug: string;
  registrationType?: string;
  startTime: string;
  endTime?: string | null;
  locationName?: string | null;
  status: string;
  teamId?: string | null;
  teamName?: string | null;
  joinCode?: string | null;
  isLeader?: boolean;
  teamMin?: number | null;
  teamMax?: number | null;
  teamMembers?: TeamMemberItem[];
  ticketCode?: string | null;
  checkedInAt?: string | null;
}

interface PointEntry {
  eventId: string;
  eventTitle: string;
  source: string;
  points: number;
  reason?: string | null;
}

interface CertificateItem {
  id: string;
  event_id: string;
  event_title: string;
  kind: string;
  placement_label?: string | null;
  issued_at: string;
  revoked_at?: string | null;
}

interface ProfileResponse {
  completed: boolean;
  currentTermsVersion: number;
  profile?: PermanentProfileData & {
    email?: string;
    phone?: string;
    year_or_role?: string;
    terms_version?: number;
    terms_accepted_at?: string | null;
  };
}

type AuthViewState =
  | 'AUTHENTICATION_CHECKING'
  | 'UNAUTHENTICATED'
  | 'AUTHENTICATED_PROFILE_LOADING'
  | 'PROFILE_INCOMPLETE'
  | 'TERMS_OUTDATED'
  | 'PROFILE_COMPLETE'
  | 'SESSION_ERROR';

type DashboardTab = 'overview' | 'registrations' | 'tickets' | 'schedule' | 'achievements' | 'profile';

const TABS: Array<{ id: DashboardTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'registrations', label: 'Registrations & Teams' },
  { id: 'tickets', label: 'My Tickets' },
  { id: 'schedule', label: 'My Schedule' },
  { id: 'achievements', label: 'Points & Certificates' },
  { id: 'profile', label: 'Profile' },
];

const eventDate = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
});

function eventStart(iso: string) {
  const when = Date.parse(iso);
  return Number.isFinite(when) ? eventDate.format(when) + ' IST' : 'Time to be announced';
}

export default function TekronParticipantDashboardPage() {
  const [viewState, setViewState] = useState<AuthViewState>('AUTHENTICATION_CHECKING');
  const [activeTab, showTab] = useState<DashboardTab>('overview');
  const [unavailable, setUnavailable] = useState<string[]>([]);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [manualCopy, setManualCopy] = useState('');
  useEffect(() => {
    const sync = () => {
      const hash = window.location.hash.slice(1);
      const tab = TABS.find((t) => t.id === hash);
      if (hash && !tab) return;
      showTab(tab?.id ?? 'overview');
      setConfirmCancelId(null);
    };
    sync();
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);
  function setActiveTab(tab: DashboardTab) {
    showTab(tab);
    setConfirmCancelId(null);
    if (window.location.hash !== '#' + tab) window.history.pushState(null, '', '#' + tab);
    // Shortcuts can disappear or move quite far up the page when the overview collapses.
    const target = document.getElementById('tab-' + tab);
    target?.focus({ preventScroll: true });
    requestAnimationFrame(() => {
      const tabs = target?.parentElement;
      if (!tabs?.isConnected) return;
      const bounds = tabs.getBoundingClientRect();
      if (bounds.top < 84 || bounds.bottom > window.innerHeight - 140) {
        tabs.scrollIntoView?.({ block: 'start' });
      }
    });
  }

  const [error, setError] = useState<string | null>(null);

  const [profileState, setProfileState] = useState<ProfileResponse | null>(null);
  const [registrations, setRegistrations] = useState<RegistrationItem[]>([]);
  const [totalPoints, setTotalPoints] = useState(0);
  const [pointEntries, setPointEntries] = useState<PointEntry[]>([]);
  const [downloading, setDownloading] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState(false);
  async function downloadCertificate(id: string) {
    if (downloading) return;
    setDownloading(id);
    setDownloadError(false);
    try {
      const response = await tekronFetch(`/v1/me/certificates/${encodeURIComponent(id)}/download`, {
        cache: 'no-store',
      });
      if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== 'application/pdf') {
        throw new Error('Certificate unavailable');
      }
      const link = document.createElement('a');
      const url = URL.createObjectURL(await response.blob());
      try {
        link.href = url;
        link.download = `tekron-certificate-${id.slice(0, 8)}.pdf`;
        document.body.appendChild(link);
        link.click();
      } finally {
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch {
      setDownloadError(true);
    } finally {
      setDownloading(null);
    }
  }

  const [certificates, setCertificates] = useState<CertificateItem[]>([]);

  const [onboardingMode, setOnboardingMode] = useState<'profile' | 'terms' | null>(null);
  const [activeTicket, setActiveTicket] = useState<{ id: string; title: string } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelNotice, setCancelNotice] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [loadedAtMs, setLoadedAtMs] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const authStore = getWebAuthStore();

    const load = async () => {
      try {
        if (!authStore.accessToken) {
          const ref = await refreshToken();
          if (!active) return;
          if (ref.status === 'SESSION_DEAD') {
            setViewState('UNAUTHENTICATED');
            return;
          }
          if (ref.status === 'RATE_LIMITED' || ref.status === 'TRANSIENT_ERROR') {
            setError(
              ref.status === 'RATE_LIMITED'
                ? 'Too many requests while checking your session. Please retry shortly.'
                : 'Unable to reach the authentication server. Please retry.',
            );
            setViewState('SESSION_ERROR');
            return;
          }
          authStore.setAccessToken(ref.token);
        }

        if (!active) return;
        setViewState('AUTHENTICATED_PROFILE_LOADING');

        const [profRes, regRes, ptsRes, certRes] = await Promise.all([
          tekronFetch('/v1/me/profile'),
          tekronFetch('/v1/tekron/me/registrations').catch(() => null),
          tekronFetch('/v1/me/points').catch(() => null),
          tekronFetch('/v1/me/certificates').catch(() => null),
        ]);
        if (!active) return;

        if (profRes.status === 401 || regRes?.status === 401) {
          setViewState('UNAUTHENTICATED');
          return;
        }
        if (!profRes.ok) {
          setError('Unable to load your participant profile. Please try again.');
          setViewState('SESSION_ERROR');
          return;
        }

        const profJson: ProfileResponse = await profRes.json();
        if (!active) return;
        setProfileState(profJson);
        setError(null);

        const [regJson, ptsJson, certJson] = await Promise.all(
          [regRes, ptsRes, certRes].map((res) => (res?.ok ? res.json().catch(() => null) : null)),
        );
        if (!active) return;
        const failed = [];
        if (!Array.isArray(regJson?.registrations)) failed.push('registrations');
        if (!ptsJson) failed.push('points');
        if (!Array.isArray(certJson?.certificates)) failed.push('certificates');
        setUnavailable(failed);
        setRegistrations(Array.isArray(regJson?.registrations) ? regJson.registrations : []);
        setLoadedAtMs(Date.now());
        setTotalPoints(ptsJson?.totalPoints ?? 0);
        setPointEntries(Array.isArray(ptsJson?.entries) ? ptsJson.entries : []);
        setCertificates(Array.isArray(certJson?.certificates) ? certJson.certificates : []);
        if (!profJson.completed) {
          setOnboardingMode('profile');
          setViewState('PROFILE_INCOMPLETE');
        } else if (
          !profJson.profile?.terms_accepted_at ||
          (profJson.profile?.terms_version ?? 0) < profJson.currentTermsVersion
        ) {
          setOnboardingMode('terms');
          setViewState('TERMS_OUTDATED');
        } else {
          setOnboardingMode(null);
          setViewState('PROFILE_COMPLETE');
        }
      } catch {
        if (active) {
          setError('Network error while loading your Tekron dashboard. Please try again.');
          setViewState('SESSION_ERROR');
        }
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const loadDashboard = useCallback(() => {
    setViewState('AUTHENTICATION_CHECKING');
    setReloadTick((t) => t + 1);
  }, []);

  const copyJoinCode = async (code: string) => {
    try {
      setManualCopy('');
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      setManualCopy(code);
    }
  };

  const canCancelRegistration = (reg: RegistrationItem) =>
    !reg.checkedInAt &&
    (reg.status === 'REGISTERED' || reg.status === 'PENDING_PAYMENT' || reg.status === 'WAITLISTED');

  const handleCancelRegistration = async (reg: RegistrationItem) => {
    if (cancellingId) return;
    setCancellingId(reg.id);
    setCancelError(null);
    setCancelNotice(null);
    try {
      const res = await tekronFetch(`/v1/tekron/registrations/${encodeURIComponent(reg.id)}`, {
        method: 'DELETE',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCancelError(data.detail || data.title || 'Could not cancel registration.');
        return;
      }
      setConfirmCancelId(null);
      setCancelNotice(
        data.refundQueued
          ? `Cancelled ${reg.eventTitle}. Your refund has been queued for processing (not yet completed).`
          : `Cancelled ${reg.eventTitle}.`,
      );
      setRegistrations((prev) => prev.filter((item) => item.id !== reg.id));
      const updated = await tekronFetch('/v1/tekron/me/registrations')
        .then((res) => (res.ok ? res.json() : null))
        .catch(() => null);
      if (Array.isArray(updated?.registrations)) setRegistrations(updated.registrations);
    } catch {
      setCancelError('Network error while cancelling registration. Please try again.');
    } finally {
      setCancellingId(null);
    }
  };

  const pendingPayments = useMemo(
    () => registrations.filter((r) => r.status === 'PENDING_PAYMENT'),
    [registrations],
  );
  const waitlistedRegs = useMemo(
    () => registrations.filter((r) => r.status === 'WAITLISTED'),
    [registrations],
  );
  const confirmedRegs = useMemo(
    () => registrations.filter((r) => r.status === 'REGISTERED'),
    [registrations],
  );
  const upcomingConfirmed = useMemo(() => {
    return confirmedRegs
      .filter((r) => {
        const endMs = r.endTime ? Date.parse(r.endTime) : Date.parse(r.startTime);
        return Number.isFinite(endMs) && endMs >= loadedAtMs;
      })
      .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
  }, [confirmedRegs, loadedAtMs]);
  const activeScheduleRegs = useMemo(
    () =>
      registrations
        .filter((r) => r.status === 'REGISTERED' || r.status === 'PENDING_PAYMENT')
        .sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime)),
    [registrations],
  );
  const scheduleConflicts = useMemo(
    () =>
      findScheduleConflicts(
        activeScheduleRegs.map((r) => ({
          id: r.id,
          title: r.eventTitle,
          startTime: r.startTime,
          endTime: r.endTime,
          locationName: r.locationName,
        })),
      ),
    [activeScheduleRegs],
  );
  const scheduleByDay = useMemo(() => {
    const map = new Map<string, RegistrationItem[]>();
    for (const r of activeScheduleRegs) {
      const key = new Date(r.startTime).toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        timeZone: 'Asia/Kolkata',
      });
      const list = map.get(key) ?? [];
      list.push(r);
      map.set(key, list);
    }
    return map;
  }, [activeScheduleRegs]);

  const toICSEvent = (r: RegistrationItem) => ({
    id: r.eventId,
    title: r.eventTitle,
    startTime: r.startTime,
    endTime: r.endTime,
    locationName: r.locationName,
  });

  const nextUpcoming = upcomingConfirmed[0] ?? null;
  const needsProfile = viewState === 'PROFILE_INCOMPLETE';
  const needsTerms = viewState === 'TERMS_OUTDATED';
  const loading =
    viewState === 'AUTHENTICATION_CHECKING' || viewState === 'AUTHENTICATED_PROFILE_LOADING';
  const unauthenticated = viewState === 'UNAUTHENTICATED';
  const sessionError = viewState === 'SESSION_ERROR';

  return (
    <main>
      <div className="space-y-6">
        <div className={s.heading}>
          <div>
            <span className={s.kicker}>My Tekron</span>
            <h1>
              {!loading && !unauthenticated && !sessionError && profileState?.profile?.full_name
                ? `Welcome, ${profileState.profile.full_name}`
                : 'My Tekron Dashboard'}
            </h1>
            {!loading && !unauthenticated && !sessionError && profileState?.completed && (
              <p className={s.sub}>
                {profileState.profile?.organisation_name ||
                  profileState.profile?.organisation_raw ||
                  'Independent'}
              </p>
            )}
          </div>
          {!loading && !unauthenticated && !sessionError && (
            <div className="flex flex-wrap items-center gap-2">
              {needsTerms && (
                <button type="button" onClick={() => setOnboardingMode('terms')} className={s.primary}>
                  Accept Latest Terms
                </button>
              )}
              <button
                type="button"
                onClick={() => (needsProfile ? setOnboardingMode('profile') : setActiveTab('profile'))}
                className="rounded-lg border border-[var(--tekron-border-strong)] px-3.5 py-2 text-sm font-semibold text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
              >
                {needsProfile ? 'Complete Onboarding' : 'Edit Profile'}
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="rounded-xl border border-[var(--line)] bg-[var(--tekron-surface)] p-10 text-center text-sm text-[color:var(--muted)]">
            {viewState === 'AUTHENTICATION_CHECKING'
              ? 'Verifying your Google session…'
              : 'Loading your participant profile, registrations, tickets, points, and certificates…'}
          </div>
        ) : sessionError ? (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-8 text-center">
            <h2 className="text-xl font-bold text-white">Unable to verify your session</h2>
            <p className="mt-2 text-sm text-red-200">{error}</p>
            <button type="button" onClick={loadDashboard} className={s.primary + ' mt-5'}>
              Retry
            </button>
          </div>
        ) : unauthenticated ? (
          <div className={s.notice}>
            <h2 className="text-xl font-bold text-white">Sign in to view your Tekron pass</h2>
            <p className="mt-2 text-sm text-[color:var(--muted)]">
              Sign in with Google to access your profile, event QR passes, team join codes, points, and
              certificates.
            </p>
            <a
              href={tekronSignInUrl(activeTab === 'overview' ? '/tekron/me' : '/tekron/me#' + activeTab)}
              className={s.primary + ' mt-5'}
            >
              Sign in with Google
            </a>
          </div>
        ) : (
          <>
            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                {error}
              </div>
            )}

            {unavailable.length > 0 && (
              <div role="alert" className={s.row}>
                <span>Couldn’t load {unavailable.join(', ')}.</span>
                <button type="button" className={s.secondary} onClick={loadDashboard}>
                  Retry
                </button>
              </div>
            )}
            {activeTab === 'overview' && (
              <div className={s.stats}>
                <button onClick={() => setActiveTab('tickets')}>
                  <strong>{unavailable.includes('registrations') ? '—' : confirmedRegs.length}</strong>
                  Confirmed passes
                </button>
                <button onClick={() => setActiveTab('registrations')}>
                  <strong>{unavailable.includes('registrations') ? '—' : registrations.length}</strong>
                  Registrations
                </button>
                <button onClick={() => setActiveTab('achievements')}>
                  <strong>{unavailable.includes('points') ? '—' : totalPoints}</strong>Tekron points
                </button>
              </div>
            )}
            {/* Action Required Alerts */}
            {activeTab === 'overview' &&
              (needsProfile ||
                needsTerms ||
                pendingPayments.length > 0 ||
                waitlistedRegs.length > 0) && (
                <section className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 space-y-3">
                  <h2 className="text-sm font-bold text-amber-300">Action Required</h2>
                  {needsTerms && <p>Accept the updated terms to continue registering.</p>}
                  {needsProfile && (
                    <p className="text-sm text-amber-100">
                      Complete your participant profile and accept terms to register for events.
                    </p>
                  )}
                  {pendingPayments.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/20 bg-[var(--ink)] p-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-white">{r.eventTitle}</p>
                        <p className="text-xs text-amber-300">
                          Payment pending — seat hold expires shortly.
                        </p>
                      </div>
                      <div className="w-44">
                        <PaymentCheckoutButton
                          registrationId={r.id}
                          eventTitle={r.eventTitle}
                          buttonLabel="Complete Payment"
                          onConfirmed={loadDashboard}
                          onError={(msg) => setError(msg)}
                        />
                      </div>
                    </div>
                  ))}
                  {waitlistedRegs.map((r) => (
                    <p key={r.id} className="text-sm text-zinc-200">
                      <strong>{r.eventTitle}</strong> — Currently waitlisted (seat not yet confirmed).
                    </p>
                  ))}
                </section>
              )}

            <div role="tablist" aria-label="My Tekron sections" className={s.tabs}>
              {TABS.map((t, i) => (
                <button
                  key={t.id}
                  id={'tab-' + t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  aria-controls="tekron-panel"
                  tabIndex={activeTab === t.id ? 0 : -1}
                  onClick={() => setActiveTab(t.id)}
                  onKeyDown={(e) => {
                    const destination = (
                      {
                        ArrowRight: (i + 1) % TABS.length,
                        ArrowLeft: (i + TABS.length - 1) % TABS.length,
                        Home: 0,
                        End: TABS.length - 1,
                      } as Record<string, number>
                    )[e.key];
                    if (destination === undefined) return;
                    e.preventDefault();
                    const id = TABS[destination].id;
                    setActiveTab(id);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <div role="tabpanel" id="tekron-panel" aria-labelledby={'tab-' + activeTab}>
              {activeTab === 'overview' && (
                <div className={s.overview}>
                  <section className={s.panel}>
                    <h2 className="text-base font-bold text-white">Next Upcoming Event</h2>
                    {nextUpcoming ? (
                      <div className="mt-3 space-y-2 text-sm">
                        <p className="text-lg font-bold text-white">{nextUpcoming.eventTitle}</p>
                        <p className="text-sm text-[color:var(--muted)]">
                          {nextUpcoming.locationName || 'NST Campus'} •{' '}
                          {eventStart(nextUpcoming.startTime)}
                        </p>
                        <div className="flex flex-wrap gap-2 pt-2">
                          <button
                            type="button"
                            onClick={() =>
                              setActiveTicket({ id: nextUpcoming.id, title: nextUpcoming.eventTitle })
                            }
                            className={s.primary}
                          >
                            Show Entry Pass
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadEventICS(toICSEvent(nextUpcoming))}
                            className="rounded-lg border border-[var(--tekron-border-strong)] px-3.5 py-2 text-sm font-semibold text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
                          >
                            Add to Calendar (.ics)
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="mt-3 text-sm text-[color:var(--muted)]">
                        <p>
                          {unavailable.includes('registrations')
                            ? 'Your upcoming events are unavailable.'
                            : registrations.length
                              ? 'No upcoming confirmed events.'
                              : 'No registrations yet. Explore events to get started.'}
                        </p>
                        <Link href="/tekron#events" className={s.primary + ' mt-3'}>
                          Explore Events →
                        </Link>
                      </div>
                    )}
                  </section>

                  <section className={s.panel}>
                    <h2 className="text-base font-bold text-white">Quick Access</h2>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2 text-sm">
                      <button
                        type="button"
                        onClick={() => setActiveTab('tickets')}
                        className="rounded-lg border border-[var(--line)] bg-[var(--ink)] p-3 text-left font-semibold text-zinc-200 hover:border-[var(--edge)]"
                      >
                        My Tickets ({unavailable.includes('registrations') ? '—' : confirmedRegs.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('schedule')}
                        className="rounded-lg border border-[var(--line)] bg-[var(--ink)] p-3 text-left font-semibold text-zinc-200 hover:border-[var(--edge)]"
                      >
                        Personal Schedule
                      </button>
                      <button
                        type="button"
                        onClick={() => setActiveTab('achievements')}
                        className="rounded-lg border border-[var(--line)] bg-[var(--ink)] p-3 text-left font-semibold text-zinc-200 hover:border-[var(--edge)]"
                      >
                        Certificates ({unavailable.includes('certificates') ? '—' : certificates.length})
                      </button>
                      <Link
                        href="/tekron/leaderboards"
                        className="rounded-lg border border-[var(--line)] bg-[var(--ink)] p-3 text-left font-semibold text-[color:var(--accent)] hover:border-[var(--edge)]"
                      >
                        Leaderboards →
                      </Link>
                    </div>
                  </section>
                </div>
              )}

              {activeTab === 'registrations' && (
                <section className="space-y-4">
                  {manualCopy && (
                    <p role="status">
                      Copy manually <code className="select-all">{manualCopy}</code>
                    </p>
                  )}
                  {cancelNotice && (
                    <div
                      role="status"
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200"
                    >
                      {cancelNotice}
                    </div>
                  )}
                  {cancelError && (
                    <div
                      role="alert"
                      className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
                    >
                      {cancelError}
                    </div>
                  )}
                  {registrations.length === 0 ? (
                    <div className="rounded-xl border border-[var(--line)] bg-[var(--tekron-surface)] p-8 text-center text-sm text-[color:var(--muted)]">
                      {unavailable.includes('registrations')
                        ? 'Registration history unavailable.'
                        : 'No registrations yet.'}{' '}
                      <Link href="/tekron#events" className="text-[color:var(--accent)] hover:underline">
                        Explore Events →
                      </Link>
                    </div>
                  ) : (
                    <div className="grid gap-5 lg:grid-cols-2">
                      {registrations.map((reg) => (
                        <div key={reg.id} className={s.panel + ' flex flex-col justify-between'}>
                          <div>
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <Link
                                href={`/tekron/${reg.eventSlug}`}
                                className="text-lg font-bold text-white hover:text-[color:var(--accent)]"
                              >
                                {reg.eventTitle}
                              </Link>
                              <span className="rounded-full bg-[var(--tekron-surface-raised)] px-2.5 py-0.5 text-xs font-semibold text-zinc-200">
                                {reg.status.replaceAll('_', ' ')}
                              </span>
                            </div>
                            <p className="mt-1 text-sm text-[color:var(--muted)]">
                              {reg.locationName || 'NST Campus'} • {eventStart(reg.startTime)}
                            </p>
                            <div className="mt-3 space-y-1.5 text-sm text-zinc-300">
                              {reg.teamName && (
                                <div className="space-y-1.5 rounded-lg border border-[var(--line)] bg-[var(--ink)] p-2.5">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p>
                                      <span className="text-[color:var(--muted)]">Team:</span>{' '}
                                      <span className="font-semibold text-white">{reg.teamName}</span>
                                      {reg.isLeader && (
                                        <span className="ml-1.5 rounded bg-[var(--soft)] px-1.5 py-0.5 text-xs font-semibold text-[color:var(--accent)]">
                                          Leader
                                        </span>
                                      )}
                                    </p>
                                    {reg.teamMembers && reg.teamMembers.length > 0 && (
                                      <span className="text-xs text-[color:var(--muted)]">
                                        {reg.teamMembers.length}
                                        {reg.teamMax ? ` / ${reg.teamMax}` : ''}{' '}
                                        {reg.teamMembers.length === 1 && !reg.teamMax
                                          ? 'member'
                                          : 'members'}
                                      </span>
                                    )}
                                  </div>
                                  {reg.joinCode && reg.status === 'REGISTERED' && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-[color:var(--muted)]">Join Code:</span>
                                      <code className="rounded bg-[var(--panel)] px-2 py-0.5 font-mono font-bold text-[color:var(--accent)]">
                                        {reg.joinCode}
                                      </code>
                                      <button
                                        type="button"
                                        onClick={() => void copyJoinCode(reg.joinCode!)}
                                        className="text-sm text-[color:var(--accent)] hover:underline"
                                      >
                                        {copiedCode === reg.joinCode ? 'Copied!' : 'Copy'}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const url = `${window.location.origin}/tekron/${reg.eventSlug}?join=${encodeURIComponent(reg.joinCode!)}`;
                                          void copyJoinCode(url);
                                        }}
                                        className="text-sm text-emerald-400 hover:underline"
                                      >
                                        {copiedCode?.endsWith(`?join=${reg.joinCode}`)
                                          ? 'Link Copied!'
                                          : 'Copy Invite Link'}
                                      </button>
                                    </div>
                                  )}
                                  {reg.teamMembers && reg.teamMembers.length > 0 && (
                                    <ul className="space-y-1 border-t border-[var(--line)] pt-1.5 text-zinc-300">
                                      {reg.teamMembers.map((m, idx) => (
                                        <li
                                          key={`${m.fullName}-${idx}`}
                                          className="flex flex-wrap items-center justify-between gap-2"
                                        >
                                          <span className="flex items-center gap-1.5">
                                            <span>{m.fullName}</span>
                                            {m.isLeader && (
                                              <span className="rounded bg-[var(--soft)] px-1.5 py-0.5 text-xs font-semibold text-[color:var(--accent)]">
                                                Leader
                                              </span>
                                            )}
                                          </span>
                                          <span className="text-xs text-[color:var(--muted)]">
                                            {m.status}
                                          </span>
                                        </li>
                                      ))}
                                    </ul>
                                  )}
                                  {reg.teamMin &&
                                    reg.teamMembers &&
                                    reg.teamMembers.length < reg.teamMin && (
                                      <p className="text-xs text-amber-300">
                                        Need {reg.teamMin - reg.teamMembers.length} more teammate
                                        {reg.teamMin - reg.teamMembers.length === 1 ? '' : 's'} to meet
                                        minimum size ({reg.teamMin}).
                                      </p>
                                    )}
                                </div>
                              )}
                              {reg.ticketCode && (
                                <p>
                                  <span className="text-[color:var(--muted)]">Ticket Code:</span>{' '}
                                  <code className="font-mono font-semibold text-zinc-100">
                                    {reg.ticketCode}
                                  </code>
                                </p>
                              )}
                              {reg.checkedInAt && (
                                <p className="font-medium text-emerald-400">
                                  Checked in at{' '}
                                  {new Date(reg.checkedInAt).toLocaleTimeString('en-IN', {
                                    timeZone: 'Asia/Kolkata',
                                  })}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="mt-4 flex flex-wrap gap-2">
                            {reg.status === 'PENDING_PAYMENT' && (
                              <PaymentCheckoutButton
                                registrationId={reg.id}
                                eventTitle={reg.eventTitle}
                                buttonLabel="Complete Payment"
                                onConfirmed={loadDashboard}
                                onError={(msg) => setError(msg)}
                              />
                            )}
                            {reg.status === 'REGISTERED' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => setActiveTicket({ id: reg.id, title: reg.eventTitle })}
                                  className={s.primary + ' min-w-fit flex-1'}
                                >
                                  Show Entry Pass
                                </button>
                                <button
                                  type="button"
                                  onClick={() => downloadEventICS(toICSEvent(reg))}
                                  className="rounded-lg border border-[var(--tekron-border-strong)] px-3 py-2 text-sm font-semibold text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
                                >
                                  Add to Calendar
                                </button>
                                {reg.checkedInAt && (
                                  <FeedbackButton eventId={reg.eventId} eventTitle={reg.eventTitle} />
                                )}
                              </>
                            )}
                            {canCancelRegistration(reg) &&
                              (confirmCancelId === reg.id ? (
                                <div className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-2.5">
                                  <span className="flex-1 text-xs leading-relaxed text-red-200">
                                    {reg.teamName
                                      ? reg.isLeader
                                        ? (reg.teamMembers?.length ?? 0) > 1
                                          ? `Leave "${reg.teamName}"? Leadership will transfer to the earliest-joined remaining confirmed member.`
                                          : `You are the sole member. Leaving will cancel team "${reg.teamName}".`
                                        : `Leave team "${reg.teamName}"? Your slot will be released immediately.`
                                      : 'Cancel this registration?'}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={cancellingId === reg.id}
                                    onClick={() => void handleCancelRegistration(reg)}
                                    className="rounded bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                                  >
                                    {cancellingId === reg.id
                                      ? 'Processing…'
                                      : reg.teamName
                                        ? 'Confirm Leave'
                                        : 'Confirm Cancel'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={cancellingId === reg.id}
                                    onClick={() => setConfirmCancelId(null)}
                                    className="rounded border border-[var(--tekron-border-strong)] px-2.5 py-1.5 text-sm text-zinc-300 hover:bg-[var(--tekron-surface-raised)] disabled:opacity-50"
                                  >
                                    Keep
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={cancellingId !== null}
                                  onClick={() => {
                                    setCancelError(null);
                                    setConfirmCancelId(reg.id);
                                  }}
                                  className="rounded-lg border border-red-500/40 px-3 py-2 text-sm font-semibold text-red-300 hover:bg-red-950/60 disabled:opacity-50"
                                >
                                  {reg.teamName
                                    ? reg.isLeader && (reg.teamMembers?.length ?? 0) <= 1
                                      ? 'Leave & Cancel Team'
                                      : 'Leave Team'
                                    : 'Cancel Registration'}
                                </button>
                              ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {activeTab === 'tickets' && (
                <section>
                  {confirmedRegs.length === 0 ? (
                    <div className="rounded-xl border border-[var(--line)] bg-[var(--tekron-surface)] p-8 text-center text-sm text-[color:var(--muted)]">
                      {unavailable.includes('registrations')
                        ? 'Passes are unavailable. Retry above.'
                        : 'Your entry passes will appear here once registration is confirmed.'}
                    </div>
                  ) : (
                    <div className="grid gap-5 lg:grid-cols-2">
                      {confirmedRegs.map((reg) => (
                        <div key={reg.id} className={s.pass}>
                          <p className="text-sm font-semibold uppercase tracking-wider text-[color:var(--accent)]">
                            {reg.checkedInAt ? 'Attended' : 'Active Pass'}
                          </p>
                          <h3 className="mt-1 text-lg font-bold text-white">{reg.eventTitle}</h3>
                          <p className="mt-1 font-mono text-sm text-zinc-300">
                            Ticket: {reg.ticketCode || 'Issued'}
                          </p>
                          <p className="mt-1 text-sm text-[color:var(--muted)]">
                            {reg.locationName || 'NST Campus'} • {eventStart(reg.startTime)}
                          </p>
                          <button
                            type="button"
                            onClick={() => setActiveTicket({ id: reg.id, title: reg.eventTitle })}
                            className={s.primary + ' mt-4 w-full'}
                          >
                            Open QR Pass
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {activeTab === 'schedule' && (
                <section className="space-y-6">
                  {scheduleByDay.size === 0 ? (
                    <div className="rounded-xl border border-[var(--line)] bg-[var(--tekron-surface)] p-8 text-center text-sm text-[color:var(--muted)]">
                      {unavailable.includes('registrations')
                        ? 'Your schedule is unavailable. Retry above.'
                        : 'Your schedule will appear here after you register for events.'}
                    </div>
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm text-[color:var(--muted)]">
                          {Object.keys(scheduleConflicts).length > 0
                            ? 'Warning: Some of your registered events overlap in time.'
                            : 'No overlapping events detected.'}
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            downloadScheduleICS(
                              activeScheduleRegs.map(toICSEvent),
                              'my-tekron-schedule.ics',
                            )
                          }
                          className="rounded-lg border border-[var(--tekron-border-strong)] bg-[var(--panel)] px-3 py-1.5 text-sm font-semibold text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
                        >
                          Export Full Schedule (.ics)
                        </button>
                      </div>
                      {Array.from(scheduleByDay.entries()).map(([day, items]) => (
                        <div key={day}>
                          <h3 className="text-sm font-bold text-[color:var(--accent)]">{day}</h3>
                          <div className="mt-2 divide-y divide-zinc-800 rounded-xl border border-[var(--line)] bg-[var(--tekron-surface)]">
                            {items.map((item) => {
                              const overlaps = scheduleConflicts[item.id] ?? [];
                              return (
                                <div
                                  key={item.id}
                                  className="flex flex-wrap items-center justify-between gap-3 p-4"
                                >
                                  <div>
                                    <Link
                                      href={`/tekron/${item.eventSlug}`}
                                      className="text-sm font-semibold text-white hover:text-[color:var(--accent)] hover:underline"
                                    >
                                      {item.eventTitle}
                                    </Link>
                                    <p className="text-sm text-[color:var(--muted)]">
                                      {item.locationName || 'NST Campus'} •{' '}
                                      {item.status.replaceAll('_', ' ')}
                                    </p>
                                    {overlaps.length > 0 && (
                                      <p className="mt-1 text-sm font-medium text-amber-300">
                                        Schedule conflict with: {overlaps.join(', ')}
                                      </p>
                                    )}
                                  </div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="rounded bg-[var(--panel)] px-2.5 py-1 font-mono text-sm text-zinc-300">
                                      {new Date(item.startTime).toLocaleTimeString('en-IN', {
                                        hour: '2-digit',
                                        minute: '2-digit',
                                        timeZone: 'Asia/Kolkata',
                                      })}
                                      {item.endTime
                                        ? ` – ${new Date(item.endTime).toLocaleTimeString('en-IN', {
                                            hour: '2-digit',
                                            minute: '2-digit',
                                            timeZone: 'Asia/Kolkata',
                                          })}`
                                        : ''}{' '}
                                      IST
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => downloadEventICS(toICSEvent(item))}
                                      className="rounded border border-[var(--tekron-border-strong)] px-2.5 py-1 text-sm text-zinc-200 hover:bg-[var(--tekron-surface-raised)]"
                                    >
                                      Add to Calendar
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </>
                  )}
                </section>
              )}

              {activeTab === 'achievements' && (
                <div className={s.overview}>
                  <section className={s.panel}>
                    <div className="flex items-center justify-between border-b border-[var(--line)] pb-3">
                      <h2 className="text-lg font-bold text-white">My Points</h2>
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href="/tekron/leaderboards"
                          className="text-sm font-medium text-[color:var(--accent)] hover:underline"
                        >
                          Leaderboards →
                        </Link>
                        <span className="rounded-full bg-[var(--soft)] px-3 py-1 text-sm font-bold text-[color:var(--accent)]">
                          {unavailable.includes('points') ? '—' : totalPoints} pts
                        </span>
                      </div>
                    </div>
                    {pointEntries.length === 0 ? (
                      <p className="mt-4 text-sm text-[color:var(--muted)]">
                        {unavailable.includes('points')
                          ? 'Points are unavailable. Retry above.'
                          : 'Check in to events or place in finals to earn Tekron points.'}
                      </p>
                    ) : (
                      <ul className="mt-3 divide-y divide-zinc-800 text-sm">
                        {pointEntries.map((entry, idx) => (
                          <li
                            key={`${entry.eventId}-${entry.source}-${idx}`}
                            className="flex flex-wrap justify-between gap-2 py-2.5"
                          >
                            <div>
                              <p className="font-medium text-zinc-200">{entry.eventTitle}</p>
                              <p className="text-[color:var(--muted)]">
                                {entry.source}
                                {entry.reason ? ` • ${entry.reason}` : ''}
                              </p>
                            </div>
                            <span className="font-semibold text-[color:var(--accent)]">
                              {entry.points > 0 ? '+' : ''}
                              {entry.points}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>

                  <section className={s.panel}>
                    <h2 className="border-b border-[var(--line)] pb-3 text-lg font-bold text-white">
                      My Certificates ({unavailable.includes('certificates') ? '—' : certificates.length}
                      )
                    </h2>
                    {downloadError && (
                      <p role="alert" className="mt-3 text-sm text-red-200">
                        Certificate unavailable. Refresh your certificates and try again.
                      </p>
                    )}
                    {certificates.length === 0 ? (
                      <p className="mt-4 text-sm text-[color:var(--muted)]">
                        {unavailable.includes('certificates')
                          ? 'Certificates are unavailable. Retry above.'
                          : 'Certificates will appear here once issued after event check-in.'}
                      </p>
                    ) : (
                      <ul className="mt-3 divide-y divide-zinc-800 text-sm">
                        {certificates.map((cert) => (
                          <li
                            key={cert.id}
                            className="flex flex-wrap items-center justify-between gap-3 py-3"
                          >
                            <div>
                              <p className="font-semibold text-zinc-100">{cert.event_title}</p>
                              <p className="text-[color:var(--muted)]">
                                {cert.kind}
                                {cert.placement_label ? ` • ${cert.placement_label}` : ''}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <FeedbackButton eventId={cert.event_id} eventTitle={cert.event_title} />
                              <Link
                                href={`/verify/${cert.id}`}
                                className="rounded border border-[var(--tekron-border-strong)] px-2.5 py-1 text-zinc-300 hover:bg-[var(--tekron-surface-raised)]"
                              >
                                Verify
                              </Link>
                              {cert.revoked_at ? (
                                <span className="rounded bg-red-500/20 px-2 py-1 text-xs font-semibold text-red-300">
                                  Revoked
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={downloading !== null}
                                  onClick={() => void downloadCertificate(cert.id)}
                                  className={s.primary}
                                >
                                  {downloading === cert.id ? 'Downloading…' : 'Download PDF'}
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                </div>
              )}
              {activeTab === 'profile' &&
                (profileState?.completed && profileState.profile ? (
                  <PermanentProfileEditor
                    profile={profileState.profile}
                    onSaved={(updated) =>
                      setProfileState((prev) =>
                        prev ? { ...prev, profile: { ...prev.profile, ...updated } } : prev,
                      )
                    }
                  />
                ) : (
                  <section className="rounded-xl border border-[var(--line)] bg-[var(--tekron-surface)] p-6 text-center">
                    <p className="text-sm text-zinc-300">
                      Complete onboarding first to create your permanent Tekron profile.
                    </p>
                    <button
                      type="button"
                      onClick={() => setOnboardingMode('profile')}
                      className={s.primary + ' mt-4'}
                    >
                      Complete Onboarding
                    </button>
                  </section>
                ))}
            </div>
          </>
        )}
      </div>

      <OnboardingModal
        open={onboardingMode !== null}
        mode={onboardingMode ?? 'profile'}
        onClose={() => setOnboardingMode(null)}
        onComplete={() => {
          setOnboardingMode(null);
          void loadDashboard();
        }}
      />

      {activeTicket && (
        <TicketQRModal
          registrationId={activeTicket.id}
          eventTitle={activeTicket.title}
          onClose={() => setActiveTicket(null)}
        />
      )}
    </main>
  );
}
