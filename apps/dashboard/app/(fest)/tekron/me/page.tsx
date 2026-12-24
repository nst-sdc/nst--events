'use client';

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
import { API_BASE_URL, refreshToken } from '../../../../lib/api';
import { getWebAuthStore } from '../../../../lib/auth-store';
import { tekronFetch } from '../../../../lib/tekron-fetch';
import { downloadEventICS } from '../../../../lib/tekron-ics';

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

export default function TekronParticipantDashboardPage() {
  const [viewState, setViewState] = useState<AuthViewState>('AUTHENTICATION_CHECKING');
  const [activeTab, setActiveTab] = useState<DashboardTab>('overview');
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
      const response = await tekronFetch(`/v1/me/certificates/${encodeURIComponent(id)}/download`, { cache: 'no-store' });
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
  const [reloadTick, setReloadTick] = useState(0);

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
                : 'Unable to reach the authentication server. Please retry.'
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
          tekronFetch('/v1/tekron/me/registrations'),
          tekronFetch('/v1/me/points'),
          tekronFetch('/v1/me/certificates'),
        ]);
        if (!active) return;

        if (profRes.status === 401 || regRes.status === 401) {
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

        if (regRes.ok) {
          const regJson = await regRes.json();
          if (active) setRegistrations(Array.isArray(regJson?.registrations) ? regJson.registrations : []);
        }
        if (ptsRes.ok) {
          const ptsJson = await ptsRes.json();
          if (active) {
            setTotalPoints(ptsJson?.totalPoints ?? 0);
            setPointEntries(Array.isArray(ptsJson?.entries) ? ptsJson.entries : []);
          }
        }
        if (certRes.ok) {
          const certJson = await certRes.json();
          if (active) setCertificates(Array.isArray(certJson?.certificates) ? certJson.certificates : []);
        }

        if (!profJson.completed) {
          setOnboardingMode('profile');
          setViewState('PROFILE_INCOMPLETE');
        } else if ((profJson.profile?.terms_version ?? 0) < profJson.currentTermsVersion) {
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
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      // Clipboard blocked
    }
  };

  const pendingPayments = useMemo(
    () => registrations.filter((r) => r.status === 'PENDING_PAYMENT'),
    [registrations]
  );
  const waitlistedRegs = useMemo(
    () => registrations.filter((r) => r.status === 'WAITLISTED'),
    [registrations]
  );
  const confirmedRegs = useMemo(
    () => registrations.filter((r) => r.status === 'REGISTERED'),
    [registrations]
  );
  const scheduleByDay = useMemo(() => {
    const map = new Map<string, RegistrationItem[]>();
    const active = registrations.filter(
      (r) => r.status === 'REGISTERED' || r.status === 'PENDING_PAYMENT'
    );
    for (const r of active) {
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
  }, [registrations]);

  const toICSEvent = (r: RegistrationItem) => ({
    id: r.eventId,
    title: r.eventTitle,
    startTime: r.startTime,
    endTime: r.endTime,
    locationName: r.locationName,
  });

  const nextUpcoming = confirmedRegs[0] ?? null;
  const needsProfile = viewState === 'PROFILE_INCOMPLETE';
  const needsTerms = viewState === 'TERMS_OUTDATED';
  const loading =
    viewState === 'AUTHENTICATION_CHECKING' || viewState === 'AUTHENTICATED_PROFILE_LOADING';
  const unauthenticated = viewState === 'UNAUTHENTICATED';
  const sessionError = viewState === 'SESSION_ERROR';

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-zinc-800 pb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-400">
              My Tekron Control Centre
            </p>
            <h1 className="mt-1 text-3xl font-extrabold tracking-tight text-white">
              {profileState?.profile?.full_name
                ? `Welcome, ${profileState.profile.full_name}`
                : 'My Tekron Dashboard'}
            </h1>
            {!loading && !unauthenticated && !sessionError && profileState?.completed && (
              <p className="mt-1 text-xs text-zinc-400">
                {profileState.profile?.organisation_name ||
                  profileState.profile?.organisation_raw ||
                  'Independent'}{' '}
                {profileState.profile?.phone ? `• ${profileState.profile.phone}` : ''}
              </p>
            )}
          </div>
          {!loading && !unauthenticated && !sessionError && (
            <div className="flex items-center gap-2">
              {needsTerms && (
                <button
                  type="button"
                  onClick={() => setOnboardingMode('terms')}
                  className="rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-500"
                >
                  Accept Latest Terms
                </button>
              )}
              <button
                type="button"
                onClick={() => (needsProfile ? setOnboardingMode('profile') : setActiveTab('profile'))}
                className="rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
              >
                {needsProfile ? 'Complete Onboarding' : 'Edit Profile'}
              </button>
            </div>
          )}
        </div>

        {loading ? (
          <div className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-10 text-center text-sm text-zinc-400">
            {viewState === 'AUTHENTICATION_CHECKING'
              ? 'Verifying your Google session…'
              : 'Loading your participant profile, registrations, tickets, points, and certificates…'}
          </div>
        ) : sessionError ? (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-8 text-center">
            <h2 className="text-xl font-bold text-white">Unable to verify your session</h2>
            <p className="mt-2 text-sm text-red-200">{error}</p>
            <button
              type="button"
              onClick={loadDashboard}
              className="mt-5 inline-block rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
            >
              Retry
            </button>
          </div>
        ) : unauthenticated ? (
          <div className="rounded-2xl border border-zinc-800 bg-[#0b0f19] p-10 text-center">
            <h2 className="text-xl font-bold text-white">Sign in to view your Tekron pass</h2>
            <p className="mt-2 text-sm text-zinc-400">
              Sign in with Google to access your profile, rotating QR tickets, team join codes,
              points, and certificates.
            </p>
            <a
              href={`${API_BASE_URL}/auth/google?returnTo=${encodeURIComponent('/tekron/me')}`}
              className="mt-5 inline-block rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-500"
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

            {/* KPI Summary Row */}
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-4">
                <p className="text-xs text-zinc-400">Confirmed Passes</p>
                <p className="mt-1 text-2xl font-extrabold text-white">{confirmedRegs.length}</p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-4">
                <p className="text-xs text-zinc-400">Needs Attention</p>
                <p className="mt-1 text-2xl font-extrabold text-amber-400">
                  {pendingPayments.length + waitlistedRegs.length + (needsProfile ? 1 : 0) + (needsTerms ? 1 : 0)}
                </p>
              </div>
              <div className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-4">
                <p className="text-xs text-zinc-400">Total Tekron Points</p>
                <p className="mt-1 text-2xl font-extrabold text-blue-400">{totalPoints} pts</p>
              </div>
            </div>

            {/* Action Required Alerts */}
            {(needsProfile || needsTerms || pendingPayments.length > 0 || waitlistedRegs.length > 0) && (
              <section className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-5 space-y-3">
                <h2 className="text-sm font-bold text-amber-300">Action Required</h2>
                {needsProfile && (
                  <p className="text-xs text-amber-100">
                    Complete your participant profile and accept terms to register for events.
                  </p>
                )}
                {pendingPayments.map((r) => (
                  <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/20 bg-zinc-950/60 p-3">
                    <div>
                      <p className="text-xs font-semibold text-white">{r.eventTitle}</p>
                      <p className="text-[11px] text-amber-300">Payment pending — seat hold expires shortly.</p>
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
                  <p key={r.id} className="text-xs text-zinc-200">
                    <strong>{r.eventTitle}</strong> — Currently waitlisted (seat not yet confirmed).
                  </p>
                ))}
              </section>
            )}

            {/* Tabs */}
            <div role="tablist" aria-label="My Tekron sections" className="flex flex-wrap gap-2 border-b border-zinc-800 pb-3">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  onClick={() => setActiveTab(t.id)}
                  className={`rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
                    activeTab === t.id
                      ? 'bg-blue-600 text-white'
                      : 'text-zinc-400 hover:bg-zinc-900 hover:text-white'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            {activeTab === 'overview' && (
              <div className="grid gap-6 md:grid-cols-2">
                <section className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-5">
                  <h2 className="text-base font-bold text-white">Next Upcoming Event</h2>
                  {nextUpcoming ? (
                    <div className="mt-3 space-y-2 text-sm">
                      <p className="text-lg font-bold text-white">{nextUpcoming.eventTitle}</p>
                      <p className="text-xs text-zinc-400">
                        {nextUpcoming.locationName || 'NST Campus'} •{' '}
                        {new Date(nextUpcoming.startTime).toLocaleString('en-IN', {
                          timeZone: 'Asia/Kolkata',
                        })}{' '}
                        IST
                      </p>
                      <div className="flex flex-wrap gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveTicket({ id: nextUpcoming.id, title: nextUpcoming.eventTitle })
                          }
                          className="rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                        >
                          Show Rotating QR Ticket
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadEventICS(toICSEvent(nextUpcoming))}
                          className="rounded-lg border border-zinc-700 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                        >
                          Add to Calendar (.ics)
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 text-xs text-zinc-400">
                      <p>No registrations yet. Explore published Tekron events and find something worth competing in.</p>
                      <Link
                        href="/tekron"
                        className="mt-3 inline-block rounded-lg bg-blue-600 px-3.5 py-2 font-semibold text-white hover:bg-blue-500"
                      >
                        Explore Events →
                      </Link>
                    </div>
                  )}
                </section>

                <section className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-5">
                  <h2 className="text-base font-bold text-white">Quick Access</h2>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
                    <button
                      type="button"
                      onClick={() => setActiveTab('tickets')}
                      className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-left font-semibold text-zinc-200 hover:border-blue-500/40"
                    >
                      My Tickets ({confirmedRegs.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('schedule')}
                      className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-left font-semibold text-zinc-200 hover:border-blue-500/40"
                    >
                      Personal Schedule
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('achievements')}
                      className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-left font-semibold text-zinc-200 hover:border-blue-500/40"
                    >
                      Certificates ({certificates.length})
                    </button>
                    <Link
                      href="/tekron/leaderboards"
                      className="rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-left font-semibold text-blue-400 hover:border-blue-500/40"
                    >
                      Leaderboards →
                    </Link>
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'registrations' && (
              <section>
                {registrations.length === 0 ? (
                  <div className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-8 text-center text-sm text-zinc-400">
                    No registrations yet.{' '}
                    <Link href="/tekron" className="text-blue-400 hover:underline">
                      Explore Events →
                    </Link>
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {registrations.map((reg) => (
                      <div
                        key={reg.id}
                        className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-[#0b0f19] p-5"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <Link
                              href={`/tekron/${reg.eventSlug}`}
                              className="text-lg font-bold text-white hover:text-blue-400"
                            >
                              {reg.eventTitle}
                            </Link>
                            <span className="rounded-full bg-zinc-800 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-200">
                              {reg.status}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-zinc-400">
                            {reg.locationName || 'NST Campus'} •{' '}
                            {new Date(reg.startTime).toLocaleString('en-IN', {
                              timeZone: 'Asia/Kolkata',
                            })}{' '}
                            IST
                          </p>
                          <div className="mt-3 space-y-1.5 text-xs text-zinc-300">
                            {reg.teamName && (
                              <p>
                                <span className="text-zinc-500">Team:</span> {reg.teamName}
                              </p>
                            )}
                            {reg.joinCode && reg.status === 'REGISTERED' && (
                              <div className="flex items-center gap-2">
                                <span className="text-zinc-500">Join Code:</span>
                                <code className="rounded bg-zinc-950 px-2 py-0.5 font-mono font-bold text-blue-300">
                                  {reg.joinCode}
                                </code>
                                <button
                                  type="button"
                                  onClick={() => void copyJoinCode(reg.joinCode!)}
                                  className="text-xs text-blue-400 hover:underline"
                                >
                                  {copiedCode === reg.joinCode ? 'Copied!' : 'Copy'}
                                </button>
                              </div>
                            )}
                            {reg.ticketCode && (
                              <p>
                                <span className="text-zinc-500">Ticket Code:</span>{' '}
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
                                className="flex-1 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                              >
                                Show Rotating QR
                              </button>
                              <button
                                type="button"
                                onClick={() => downloadEventICS(toICSEvent(reg))}
                                className="rounded-lg border border-zinc-700 px-3 py-2 text-xs font-semibold text-zinc-200 hover:bg-zinc-800"
                              >
                                .ics
                              </button>
                            </>
                          )}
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
                  <div className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-8 text-center text-sm text-zinc-400">
                    Confirmed digital passes will appear here once your registration is confirmed.
                  </div>
                ) : (
                  <div className="grid gap-4 md:grid-cols-2">
                    {confirmedRegs.map((reg) => (
                      <div key={reg.id} className="rounded-xl border border-blue-500/30 bg-[#0b0f19] p-5">
                        <p className="text-xs font-semibold uppercase tracking-wider text-blue-400">
                          {reg.checkedInAt ? 'Attended' : 'Active Pass'}
                        </p>
                        <h3 className="mt-1 text-lg font-bold text-white">{reg.eventTitle}</h3>
                        <p className="mt-1 font-mono text-xs text-zinc-300">
                          Ticket: {reg.ticketCode || 'Issued'}
                        </p>
                        <p className="mt-1 text-xs text-zinc-400">
                          {reg.locationName || 'NST Campus'} •{' '}
                          {new Date(reg.startTime).toLocaleString('en-IN', {
                            timeZone: 'Asia/Kolkata',
                          })}{' '}
                          IST
                        </p>
                        <button
                          type="button"
                          onClick={() => setActiveTicket({ id: reg.id, title: reg.eventTitle })}
                          className="mt-4 w-full rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                        >
                          Open Rotating QR Pass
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
                  <div className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-8 text-center text-sm text-zinc-400">
                    Your personal event schedule will appear here after you register for events.
                  </div>
                ) : (
                  Array.from(scheduleByDay.entries()).map(([day, items]) => (
                    <div key={day}>
                      <h3 className="text-sm font-bold text-blue-400">{day}</h3>
                      <div className="mt-2 divide-y divide-zinc-800 rounded-xl border border-zinc-800 bg-[#0b0f19]">
                        {items.map((item) => (
                          <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                            <div>
                              <p className="text-sm font-semibold text-white">{item.eventTitle}</p>
                              <p className="text-xs text-zinc-400">
                                {item.locationName || 'NST Campus'} • {item.status}
                              </p>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="rounded bg-zinc-900 px-2.5 py-1 font-mono text-xs text-zinc-300">
                                {new Date(item.startTime).toLocaleTimeString('en-IN', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  timeZone: 'Asia/Kolkata',
                                })}{' '}
                                IST
                              </span>
                              <button
                                type="button"
                                onClick={() => downloadEventICS(toICSEvent(item))}
                                className="rounded border border-zinc-700 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-800"
                              >
                                Add to Calendar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </section>
            )}

            {activeTab === 'achievements' && (
              <div className="grid gap-6 md:grid-cols-2">
                <section className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-5">
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <h2 className="text-lg font-bold text-white">My Points</h2>
                    <div className="flex items-center gap-2">
                      <Link href="/tekron/leaderboards" className="text-xs font-medium text-blue-400 hover:underline">
                        Leaderboards →
                      </Link>
                      <span className="rounded-full bg-blue-500/20 px-3 py-1 text-sm font-bold text-blue-300">
                        {totalPoints} pts
                      </span>
                    </div>
                  </div>
                  {pointEntries.length === 0 ? (
                    <p className="mt-4 text-xs text-zinc-400">
                      Check in to events or place in finals to earn Tekron points.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-zinc-800 text-xs">
                      {pointEntries.map((entry, idx) => (
                        <li key={`${entry.eventId}-${entry.source}-${idx}`} className="flex justify-between py-2.5">
                          <div>
                            <p className="font-medium text-zinc-200">{entry.eventTitle}</p>
                            <p className="text-zinc-500">
                              {entry.source}
                              {entry.reason ? ` • ${entry.reason}` : ''}
                            </p>
                          </div>
                          <span className="font-semibold text-blue-400">+{entry.points}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>

                <section className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-5">
                  <h2 className="border-b border-zinc-800 pb-3 text-lg font-bold text-white">
                    My Certificates ({certificates.length})
                  </h2>
                  {downloadError && <p role="alert" className="mt-3 text-sm text-red-200">Certificate unavailable. Refresh your certificates and try again.</p>}
                  {certificates.length === 0 ? (
                    <p className="mt-4 text-xs text-zinc-400">
                      Certificates will appear here once issued after event check-in.
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-zinc-800 text-xs">
                      {certificates.map((cert) => (
                        <li key={cert.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                          <div>
                            <p className="font-semibold text-zinc-100">{cert.event_title}</p>
                            <p className="text-zinc-400">
                              {cert.kind}
                              {cert.placement_label ? ` • ${cert.placement_label}` : ''}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <FeedbackButton eventId={cert.event_id} eventTitle={cert.event_title} />
                            <Link
                              href={`/verify/${cert.id}`}
                              className="rounded border border-zinc-700 px-2.5 py-1 text-zinc-300 hover:bg-zinc-800"
                            >
                              Verify
                            </Link>
                            {cert.revoked_at ? (
                              <span className="rounded bg-red-500/20 px-2 py-1 text-[11px] font-semibold text-red-300">
                                Revoked
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={downloading !== null}
                                onClick={() => void downloadCertificate(cert.id)}
                                className="rounded bg-blue-600 px-2.5 py-1 font-semibold text-white hover:bg-blue-500"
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
            {activeTab === 'profile' && (
              profileState?.completed && profileState.profile ? (
                <PermanentProfileEditor
                  profile={profileState.profile}
                  onSaved={(updated) =>
                    setProfileState((prev) =>
                      prev
                        ? { ...prev, profile: { ...prev.profile, ...updated } }
                        : prev
                    )
                  }
                />
              ) : (
                <section className="rounded-xl border border-zinc-800 bg-[#0b0f19] p-6 text-center">
                  <p className="text-sm text-zinc-300">
                    Complete onboarding first to create your permanent Tekron profile.
                  </p>
                  <button
                    type="button"
                    onClick={() => setOnboardingMode('profile')}
                    className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-500"
                  >
                    Complete Onboarding
                  </button>
                </section>
              )
            )}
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
