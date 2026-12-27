'use client';
/* eslint-disable @typescript-eslint/no-explicit-any, @next/next/no-img-element */

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEventDetail, useMyRegistration } from '../../../../../hooks/useEventDetail';
import { useRegisterForEvent, useCancelRegistration } from '../../../../../hooks/useRegisterForEvent';
import { useEventLiveUpdates } from '../../../../../hooks/useEventLiveUpdates';
import { isAdministratorAccount } from '../../../../../lib/auth-helpers';
import { useTeamLookup } from '../../../../../hooks/useTeams';
import { ArrowLeft, Clock, MapPin, Users, Info, Calendar, Lock, AlertCircle } from 'lucide-react';
import { Modal } from '../../../../../components/ui/Modal';
import { TeamGatewayModal } from './components/TeamGatewayModal';
import { AttendanceDisputeModal } from './components/AttendanceDisputeModal';
import { StudentEventFormModal } from '../../../../../components/student/StudentEventFormModal';
import { DynamicFieldInput } from '../../../../../components/forms/DynamicFieldInput';
import { validateFormResponses, isFieldValueEmpty } from '../../../../../lib/form-utils';
import { useEventForms, EventForm } from '../../../../../hooks/useEventForms';
import { useAttendanceDisputes, useMyAttendance } from '../../../../../hooks/useAttendance';
import { useCurrentUser } from '../../../../../hooks/useCurrentUser';
import { useEventLifecycle } from '../../../../../hooks/useEventLifecycle';
import { useClubAdmin } from '../../../../../components/layout/ClubAdminProvider';
import { useEventFormFields } from '../../../../../hooks/useEventFormFields';
import { useProfileValues } from '../../../../../hooks/useProfileValues';

const dateFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const timeFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true });
const dateTimeFormatter = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

const eventDetailStyles = `

  .ed-page {
    --bg-black: #070B14;
    --bg-paper-white: #F8FAFC;
    --bg-dark-card: #111625;
    --electric-blue: #0057FF;
    --electric-blue-dark: #0042c7;
    --acid-green: #10B981;
    --warm-red: #EF4444;
    --warm-amber: #F59E0B;
    --font-body: var(--font-sans, 'Inter', sans-serif);
  }

  .ed-page {
    width: 100%;
    min-height: 100vh;
    background-color: #070B14;
    color: #F8FAFC;
    font-family: var(--font-body);
    position: relative;
    overflow-wrap: anywhere;
  }

  .ed-inner {
    max-width: 1320px;
    margin: 0 auto;
    padding: 32px 24px 100px 24px;
  }

  /* ── Texture & Watermark (hidden in modern theme) ── */
  .collage-noise-overlay,
  .ed-watermark,
  .ed-tape-strip {
    display: none;
  }

  /* ── Micro Annotations ── */
  .ed-micro {
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #94A3B8;
  }
  .ed-micro-blue { color: #60A5FA; }
  .ed-micro-green { color: #34D399; }

  /* ── Back Button ── */
  .ed-back-btn {
    background: rgba(255, 255, 255, 0.06);
    color: #E2E8F0;
    border: 1px solid rgba(255, 255, 255, 0.14);
    font-family: var(--font-body);
    font-size: 13px;
    font-weight: 600;
    padding: 8px 16px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    transition: all 0.15s ease;
    margin-bottom: 24px;
    border-radius: 12px !important;
  }
  .ed-back-btn:hover {
    border-color: rgba(255, 255, 255, 0.3);
    background: rgba(255, 255, 255, 0.12);
    color: #FFFFFF;
  }

  /* ── Banner Frame ── */
  .ed-banner-card {
    width: 100%;
    height: 340px;
    background: #0B101D;
    border: 1px solid rgba(255, 255, 255, 0.1);
    box-shadow: 0 20px 44px -16px rgba(2, 6, 23, 0.65);
    margin-bottom: 28px;
    position: relative;
    overflow: hidden;
    border-radius: 24px !important;
  }
  .ed-banner-card img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  /* ── Header Headline Area ── */
  .ed-header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    padding-bottom: 24px;
    margin-bottom: 32px;
    position: relative;
  }

  .ed-title {
    font-family: var(--font-display);
    font-size: clamp(32px, 5vw, 56px);
    font-weight: 800;
    line-height: 1.08;
    letter-spacing: -0.03em;
    color: #FFFFFF;
    margin-top: 8px;
    margin-bottom: 16px;
    word-break: break-word;
  }

  .ed-host-badge {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.14);
    padding: 6px 14px;
    text-decoration: none;
    color: inherit;
    transition: all 0.15s ease;
    border-radius: 9999px !important;
  }
  .ed-host-badge:hover {
    border-color: #3B82F6;
    background: rgba(59, 130, 246, 0.14);
  }

  /* ── Main Two Column Layout ── */
  .ed-grid-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 380px;
    gap: 32px;
    align-items: start;
  }

  /* ── Section Box ── */
  .ed-box {
    border: 1px solid rgba(255, 255, 255, 0.08);
    background: #111625;
    padding: 28px;
    box-shadow: 0 14px 36px -14px rgba(2, 6, 23, 0.6);
    margin-bottom: 28px;
    border-radius: 20px !important;
  }

  .ed-box-blue {
    border-color: rgba(59, 130, 246, 0.3);
    box-shadow: 0 18px 40px -16px rgba(0, 87, 255, 0.3);
  }

  .ed-box-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    padding-bottom: 12px;
    margin-bottom: 20px;
  }

  .ed-box-title {
    font-family: var(--font-display);
    font-size: 18px;
    font-weight: 700;
    letter-spacing: -0.01em;
    color: #FFFFFF;
  }

  /* ── Primary CTA Button ── */
  .ed-cta-btn {
    width: 100%;
    background: var(--electric-blue);
    color: #ffffff;
    border: none;
    font-family: var(--font-body);
    font-size: 13px;
    font-weight: 600;
    padding: 13px 22px;
    cursor: pointer;
    box-shadow: 0 10px 24px -10px rgba(0, 87, 255, 0.65);
    transition: background 0.15s ease, transform 0.15s ease;
    display: flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
    border-radius: 12px !important;
  }
  .ed-cta-btn:hover:not(:disabled) {
    background: var(--electric-blue-dark);
    transform: translateY(-1px);
  }
  .ed-cta-btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }

  .ed-status-badge {
    font-family: var(--font-mono);
    font-size: 11px;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    padding: 10px 14px;
    text-align: center;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 12px;
    background: #0B101D;
    color: #94A3B8;
    width: 100%;
    display: block;
  }

  .ed-status-badge.confirmed {
    background: rgba(16, 185, 129, 0.14);
    color: #34D399;
    border-color: rgba(52, 211, 153, 0.35);
  }

  .ed-status-badge.waitlisted {
    background: rgba(245, 158, 11, 0.14);
    color: #FBBF24;
    border-color: rgba(251, 191, 36, 0.35);
  }

  /* ── Logistic Items ── */
  .ed-spec-item {
    display: flex;
    gap: 14px;
    padding: 14px 0;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
  }
  .ed-spec-item:last-child {
    border-bottom: none;
  }

  @media (max-width: 992px) {
    .ed-grid-layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 24px;
    }
    .ed-box { padding: 20px; margin-bottom: 18px; }
    .ed-box-header { flex-wrap: wrap; gap: 8px; }
    .ed-inner {
      padding: 24px 16px 80px 16px;
    }
  }

  /* ==========================================================================
     LIGHT THEME OVERRIDES (Scoped to html.light)
     ========================================================================== */
  html.light .ed-page {
    background-color: #F8FAFC;
    color: #0F172A;
  }

  html.light .ed-micro {
    color: #475467;
  }
  html.light .ed-micro-blue {
    color: #0057FF;
  }
  html.light .ed-micro-green {
    color: #059669;
  }

  html.light .ed-back-btn {
    background: #FFFFFF;
    color: #334155;
    border: 1px solid #E2E8F0;
    box-shadow: 0 2px 6px rgba(15, 23, 42, 0.05);
  }
  html.light .ed-back-btn:hover {
    background: #F1F5F9;
    color: #0F172A;
  }

  html.light .ed-banner-card {
    border: 1px solid rgba(15, 23, 42, 0.08);
    box-shadow: 0 18px 40px -16px rgba(15, 23, 42, 0.14);
  }

  html.light .ed-header {
    border-bottom: 1px solid #E2E8F0;
  }

  html.light .ed-title {
    color: #0F172A;
  }

  html.light .ed-host-badge {
    background: #FFFFFF;
    border: 1px solid #E2E8F0;
    color: #0F172A;
  }

  html.light .ed-box {
    background: #FFFFFF;
    border: 1px solid rgba(15, 23, 42, 0.08);
    box-shadow: 0 12px 30px -14px rgba(15, 23, 42, 0.08);
    color: #0F172A;
  }

  html.light .ed-box-blue {
    border-color: rgba(0, 87, 255, 0.25);
    box-shadow: 0 16px 36px -14px rgba(0, 87, 255, 0.14) !important;
  }

  html.light .ed-box-header {
    border-bottom: 1px solid #F1F5F9;
  }

  html.light .ed-box-title {
    color: #0F172A;
  }

  html.light .ed-status-badge {
    background: #F8FAFC;
    border-color: #E2E8F0;
    color: #475467;
  }

  html.light .ed-status-badge.confirmed {
    background: #ECFDF5;
    color: #047857;
    border-color: #A7F3D0;
  }

  html.light .ed-status-badge.waitlisted {
    background: #FFFBEB;
    color: #B45309;
    border-color: #FDE68A;
  }

  html.light .ed-spec-item {
    border-bottom-color: #F1F5F9;
  }
`;

export default function StudentEventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: eventId } = use(params);
  const router = useRouter();
  const { setClubAdminMode, setActiveClubId } = useClubAdmin();

  useEventLiveUpdates(eventId);
  const { data: event, isLoading: isLoadingEvent, isError: isErrorEvent, refetch: retryEvent } = useEventDetail(eventId);
  const { data: registration, isLoading: isLoadingReg, isError: registrationFailed, refetch: retryRegistration } = useMyRegistration(eventId);

  const { mutate: register, isPending: isRegistering } = useRegisterForEvent(eventId);
  const { mutate: cancel, isPending: isCanceling, error: cancelError, reset: resetCancel } = useCancelRegistration(eventId);

  const { data: team, isLoading: isLoadingTeam, isError: isErrorTeam, refetch: retryTeam } = useTeamLookup(registration?.team_id, eventId);

  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isTeamGatewayOpen, setIsTeamGatewayOpen] = useState(false);
  const [disputeSessionId, setDisputeSessionId] = useState<string | null>(null);

  const { data: eventFormFields, isLoading: fieldsLoading, isError: fieldsFailed, refetch: retryFields } = useEventFormFields(eventId);
  const { data: profileValues } = useProfileValues();
  const [formResponses, setFormResponses] = useState<Record<string, string>>({});
  const [preFilledFields, setPreFilledFields] = useState<Record<string, string>>({});
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const { data: forms, refetch: refetchEventForms } = useEventForms(eventId);
  const eventForms = forms?.filter(form => form.publishedAt !== null);
  const [activeFormForModal, setActiveFormForModal] = useState<EventForm | null>(null);
  const [failedBannerUrl, setFailedBannerUrl] = useState<string | null>(null);

  const disputes = useAttendanceDisputes(eventId);
  const { data: disputesData, isLoading: isLoadingDisputes } = disputes;
  const attendance = useMyAttendance(eventId);
  const { data: myAttendanceData, isLoading: isLoadingAttendance } = attendance;
  const myAttendanceRecords = myAttendanceData?.pages.flatMap(p => p.data) || [];

  const { data: currentUser } = useCurrentUser();
  const { submitMutation } = useEventLifecycle();

  const isAdminRegistrationRestricted = isAdministratorAccount(currentUser);

  // Refresh the server's window status as a deadline passes, even on a tab left open.
  useEffect(() => {
    if (!event) return;
    const now = Date.now();
    const next = Math.min(...[event.registrationStartTime, event.registrationEndTime, event.endTime]
      .map(time => time ? Date.parse(time) : NaN).filter(time => time > now));
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => void retryEvent(), Math.min(next - now + 100, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [event, retryEvent]);

  const isClubAdminForEvent = event?.eventClubs?.some((ec: any) => 
    ec.isPrimary && currentUser?.club_memberships?.some(m => m.club_id === ec.club.id && m.role === 'CLUB_ADMIN')
  );

  // Grouped Loading state
  if (isLoadingEvent && !event) {
    return (
      <>
        <style href="student-event-detail-styles" precedence="high">
          {eventDetailStyles}
        </style>
        <div className="ed-page">
          <div className="ed-inner" style={{ paddingTop: '80px', textAlign: 'center' }}>
            <div className="ed-micro ed-micro-blue" style={{ marginBottom: '16px' }}>
              Loading event details…
            </div>
            <div style={{ height: '48px', background: 'rgba(255,255,255,0.1)', width: '60%', margin: '0 auto 20px auto' }} />
            <div style={{ height: '24px', background: 'rgba(255,255,255,0.06)', width: '40%', margin: '0 auto' }} />
          </div>
        </div>
      </>
    );
  }

  if (!event) {
    return (
      <>
        <style href="student-event-detail-styles" precedence="high">
          {eventDetailStyles}
        </style>
        <div className="ed-page">
          <div className="ed-inner" style={{ paddingTop: '100px', textAlign: 'center', maxWidth: '640px' }}>
            <div className="ed-micro" style={{ color: 'var(--warm-red)', marginBottom: '16px' }}>
              EVENT DETAILS UNAVAILABLE
            </div>
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: '48px', fontWeight: 900, textTransform: 'uppercase', marginBottom: '16px' }}>
              EVENT COULD NOT BE LOADED
            </h1>
            <p style={{ fontFamily: 'var(--font-body)', fontSize: '16px', color: 'var(--text-secondary)', marginBottom: '32px', lineHeight: 1.6 }}>
              This campus event may have been removed or is temporarily unavailable.
            </p>
            <button className="ed-cta-btn mb-4" onClick={() => void retryEvent()}>Retry</button>
            <button onClick={() => router.back()} className="ed-cta-btn" style={{ display: 'inline-flex', width: 'auto' }}>
              ← RETURN TO PREVIOUS VIEW
            </button>
          </div>
        </div>
      </>
    );
  }

  const primaryClub = event.eventClubs?.find((c) => c.isPrimary)?.club;
  const dbNow = new Date();
  const lockState = event.lock_state ?? (event.isLocked ? 'MANUALLY_LOCKED' : 'UNLOCKED');
  const isLocked = lockState !== 'UNLOCKED';
  const isEnded = new Date(event.endTime) <= dbNow;

  const registrationCount = event.registrationCount;
  const participantFull = event.maxParticipants != null && event.participantCount >= event.maxParticipants;
  const noRegistration = event.registrationMode === 'NOT_REQUIRED';
  const registrationClosed = isLocked || isEnded || noRegistration || event.state !== 'PUBLISHED' ||
    event.registrationStatus === 'CLOSED' || (!!event.registrationEndTime && new Date(event.registrationEndTime) <= dbNow);
  const upcoming = event.registrationStatus === 'UPCOMING' || (!!event.registrationStartTime && new Date(event.registrationStartTime) > dbNow);
  const hasRegistration = !!registration && registration.status !== 'NOT_REGISTERED' && registration.status !== 'CANCELLED';
  const start = new Date(event.startTime);
  const end = new Date(event.endTime);
  const sessionWindow = dateFormatter.format(start) === dateFormatter.format(end)
    ? `${timeFormatter.format(start)} — ${timeFormatter.format(end)} IST`
    : `${dateTimeFormatter.format(start)} — ${dateTimeFormatter.format(end)} IST`;
  const isCapacityFull = event.maxCapacity !== null && typeof registrationCount === 'number' && registrationCount >= event.maxCapacity;

  const studentBatchId = currentUser?.academic_profile?.batch?.id ?? null;
  const isBatchRestricted = event.audience === 'SPECIFIC_BATCHES';
  const isBatchIneligible =
    isBatchRestricted &&
    (!studentBatchId || !(event.audienceBatchIds ?? []).includes(studentBatchId));

  const handleOpenRegisterModal = () => {
    const initial: Record<string, string> = {};
    const preFilled: Record<string, string> = {};
    if (eventFormFields && profileValues) {
      eventFormFields.forEach(f => {
        const profileMatch = profileValues.find(p => p.fieldDefinitionId === f.fieldDefinitionId);
        if (profileMatch) {
          initial[f.fieldDefinitionId] = profileMatch.value;
          preFilled[f.fieldDefinitionId] = profileMatch.value;
        }
      });
    }
    setFormResponses(initial);
    setPreFilledFields(preFilled);
    setRegistrationError(null);
    setFieldErrors({});
    setIsRegisterModalOpen(true);
  };

  const handleRegisterConfirm = () => {
    if (fieldsLoading || fieldsFailed || isRegistering || registrationClosed || upcoming || registrationFailed) return;
    // Validate registration required fields
    if (eventFormFields && eventFormFields.length > 0) {
      const validation = validateFormResponses(eventFormFields, formResponses);
      if (!validation.isValid) {
        setFieldErrors(validation.errors);
        const firstMissing = eventFormFields.find(
          (f) => f.isRequired && isFieldValueEmpty(formResponses[f.fieldDefinitionId])
        );
        if (firstMissing) {
          setRegistrationError(`Please fill in required field: ${firstMissing.fieldDefinition.label}`);
        } else {
          setRegistrationError(validation.firstError || 'Please fill in all required fields.');
        }
        return;
      }
    }

    setFieldErrors({});
    setRegistrationError(null);

    const payload = {
      responses: Object.entries(formResponses)
        .filter(([, value]) => value !== undefined && value !== '')
        .map(([fieldDefinitionId, value]) => ({
          fieldDefinitionId,
          value,
        }))
    };

    register(payload, {
      onSuccess: () => {
        setRegistrationError(null);
        setFieldErrors({});
        setIsRegisterModalOpen(false);
      },
      onError: (err: any) => {
        setRegistrationError(err?.message || err?.data?.detail || 'Failed to complete registration. Please try again.');
      }
    });
  };

  const handleCancelConfirm = () => {
    cancel(undefined, {
      onSuccess: () => {
        setIsCancelModalOpen(false);
      }
    });
  };

  const renderRegistrationAction = () => {
    if (event.state === 'CANCELLED') return <div className="ed-status-badge">Event cancelled</div>;
    if (isEnded) {
      return (
        <div className="ed-status-badge">
          SESSION CONCLUDED // EVENT ENDED
        </div>
      );
    }

    if (isLocked) {
      return (
        <div className="ed-status-badge">
          SYSTEM NOTICE // REGISTRATION LOCKED
        </div>
      );
    }

    if (noRegistration) return <div className="ed-status-badge">No registration required</div>;
    if (isBatchIneligible) {
      return (
        <div>
          <div className="ed-status-badge" style={{ color: 'var(--warm-red)', borderColor: 'var(--warm-red)' }}>
            ACADEMIC ELIGIBILITY // RESTRICTED
          </div>
          <p style={{ fontFamily: 'var(--font-body)', fontSize: '13px', color: 'var(--text-secondary)', margin: '14px 0 0 0', lineHeight: 1.5 }}>
            Your batch cannot register for this event. It is limited to selected batches only.
          </p>
        </div>
      );
    }

    if (isAdminRegistrationRestricted) {
      return (
        <div>
          <div className="ed-status-badge" style={{ color: 'var(--warm-red)', borderColor: 'var(--warm-red)' }}>
            ACCESS RESTRICTED // ADMINISTRATOR ACCOUNT
          </div>
          <p style={{ fontFamily: 'var(--font-body)', fontSize: '13px', color: 'var(--text-secondary)', margin: '14px 0 0 0', lineHeight: 1.5 }}>
            Administrator accounts cannot register for events.
          </p>
        </div>
      );
    }

    if (registrationClosed) return <div className="ed-status-badge">Registration closed</div>;
    if (upcoming) {
      return <div className="ed-status-badge">Registration opens {event.registrationStartTime
        ? dateTimeFormatter.format(new Date(event.registrationStartTime)) + ' IST' : 'soon'}</div>;
    }
    if (!event.registrationStatus && (!event.registrationStartTime || !event.registrationEndTime)) {
      return <button className="ed-cta-btn" onClick={() => void retryEvent()}>Retry registration availability</button>;
    }

    // Unregistered State for Team Event
    if (event.registrationType === 'TEAM') {
      return (
        <div>
          <p style={{ fontFamily: 'var(--font-body)', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '14px', lineHeight: 1.5 }}>
            Create a squad or join one with an ID.
            {event.metadata?.minimum_team_size && ` Minimum size is ${event.metadata.minimum_team_size}, including the leader.`}
            {(participantFull || isCapacityFull) && ' New qualifying squads may be waitlisted.'}
          </p>
          <button 
            onClick={() => setIsTeamGatewayOpen(true)}
            className="ed-cta-btn"
          >
            REGISTER / JOIN SQUAD ↗
          </button>
        </div>
      );
    }

    // Unregistered State for Individual Event
    if (!hasRegistration) {
      return (
        <button
          onClick={handleOpenRegisterModal}
          disabled={isRegistering}
          className="ed-cta-btn"
        >
          {isCapacityFull ? 'JOIN WAITLIST QUEUE ↗' : 'CONFIRM REGISTRATION PASS ↗'}
        </button>
      );
    }

    return null;
  };

  const renderCancellation = () => {
    if (isEnded || isLocked || !registration || registration.status === 'NOT_REGISTERED' || registration.status === 'CANCELLED') return null;
    if (event.registrationType === 'TEAM') return null;

    return (
      <div style={{ marginTop: '16px', textAlign: 'center' }}>
        <button 
          onClick={() => { resetCancel(); setIsCancelModalOpen(true); }}
          style={{
            background: 'transparent',
            border: 'none',
            fontFamily: 'var(--font-mono)',
            fontSize: '11px',
            fontWeight: 700,
            letterSpacing: '1.5px',
            textTransform: 'uppercase',
            color: 'var(--warm-red)',
            textDecoration: 'underline',
            cursor: 'pointer'
          }}
        >
          DISMISS / CANCEL REGISTRATION ✕
        </button>
      </div>
    );
  };

  const formatModalDate = (dateString: string) => {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'long', month: 'long', day: 'numeric' }).format(new Date(dateString));
  };

  const formatModalTime = (dateString: string) => {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(dateString));
  };

  const renderDisputeSection = () => {
    if (registration?.status !== 'REGISTERED' || !event.attendanceSessions?.length) return null;

    if (attendance.isError || disputes.isError) {
      return <div role="alert" className="mt-4 text-sm">Could not verify attendance. <button className="underline" onClick={() => {
        void attendance.refetch();
        void disputes.refetch();
      }}>Retry</button></div>;
    }
    if (attendance.hasNextPage || disputes.hasNextPage) {
      return <button className="ed-cta-btn mt-4" disabled={attendance.isFetchingNextPage || disputes.isFetchingNextPage} onClick={() => {
        if (attendance.hasNextPage) void attendance.fetchNextPage();
        if (disputes.hasNextPage) void disputes.fetchNextPage();
      }}>Load remaining attendance records</button>;
    }
    if (isLoadingDisputes || isLoadingAttendance) {
      return (
        <div style={{ marginTop: '20px', padding: '16px', border: '1px solid var(--border-subtle)', textAlign: 'center' }}>
          <span className="ed-micro">CHECKING ATTENDANCE LEDGER...</span>
        </div>
      );
    }

    return (
      <div style={{ marginTop: '24px' }}>
        <div className="ed-micro ed-micro-blue" style={{ borderBottom: '1px dashed var(--border-subtle)', paddingBottom: '8px', marginBottom: '12px' }}>
          VERIFIED CHECK-IN LEDGER
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {event.attendanceSessions.map((session: any) => {
            const attendanceRecord = myAttendanceRecords.find(r => r.sessionId === session.id);
            const sessionDispute = disputesData?.pages?.flatMap(p => p.data)?.find(d => d.sessionId === session.id);
            const disputeWindowEnd = new Date(event.endTime).getTime() + 24 * 60 * 60 * 1000;
            const isWindowOpen = isEnded && !isLocked && dbNow.getTime() < disputeWindowEnd;

            return (
              <div key={session.id} style={{ padding: '12px 14px', border: '1px solid var(--border-subtle)', background: 'var(--surface-sunken)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {session.title}
                  </div>
                  <div style={{ fontFamily: 'var(--font-mono)', fontSize: '9px', color: 'var(--text-muted)', marginTop: '2px' }}>
                    {formatModalDate(session.startTime)} • {formatModalTime(session.startTime)}
                  </div>
                </div>

                <div>
                  {attendanceRecord && attendanceRecord.status !== 'ABSENT' ? (
                    <span 
                      className="ed-micro" 
                      style={{ 
                        color: attendanceRecord.status === 'PRESENT' ? 'var(--acid-green)' : attendanceRecord.status === 'EXCUSED' ? 'var(--electric-blue)' : 'var(--warm-red)' 
                      }}
                    >
                      {attendanceRecord.status}
                    </span>
                  ) : sessionDispute ? (
                    <span className="ed-micro" style={{ color: 'var(--warm-amber)' }}>
                      DISPUTE {sessionDispute.status}
                    </span>
                  ) : (
                    <div>
                      {!isEnded && !attendanceRecord ? (
                        <span className="ed-micro" style={{ color: 'var(--text-muted)' }}>PENDING</span>
                      ) : (
                        <>
                          <span className="ed-micro" style={{ color: 'var(--warm-red)', display: 'block', textAlign: 'right' }}>ABSENT</span>
                          {isWindowOpen ? (
                            <button 
                              onClick={() => setDisputeSessionId(session.id)}
                              style={{ background: 'none', border: 'none', color: 'var(--text-primary)', textDecoration: 'underline', cursor: 'pointer', fontFamily: 'var(--font-mono)', fontSize: '9px', fontWeight: 700 }}
                            >
                              REPORT ISSUE ↗
                            </button>
                          ) : (
                            <span className="ed-micro" style={{ fontSize: '8px', color: 'var(--text-muted)' }}>LOCKED</span>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const bannerUrl = (event.metadata as any)?.banner_url as string | undefined;

  return (
    <>
      <style href="student-event-detail-styles" precedence="high">
        {eventDetailStyles}
      </style>
      <div className="collage-noise-overlay" />

      {/* REGISTRATION MODAL */}
      <Modal 
        isOpen={isRegisterModalOpen && !hasRegistration}
        onClose={() => {
          if (!isRegistering) {
            setRegistrationError(null);
            setFieldErrors({});
            setIsRegisterModalOpen(false);
          }
        }} 
        title={isCapacityFull ? "JOIN WAITLIST QUEUE" : "CONFIRM EVENT PASS"}
      >
        <div style={{ padding: '24px', paddingTop: 0, fontFamily: 'var(--font-body)' }}>
          <h3 style={{ fontFamily: 'var(--font-display)', fontSize: '24px', fontWeight: 900, textTransform: 'uppercase', color: 'var(--text-primary)', marginBottom: '20px' }}>
            {event.title}
          </h3>
          
          <div style={{ borderTop: '2px solid var(--border-strong)', borderBottom: '2px solid var(--border-strong)', padding: '16px 0', marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <div className="ed-micro">DATE SPECIFICATION</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                {formatModalDate(event.startTime)}
              </div>
            </div>
            <div>
              <div className="ed-micro">SESSION WINDOW</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                {sessionWindow}
              </div>
            </div>
            <div>
              <div className="ed-micro">ADMISSION FORMAT</div>
              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--electric-blue)', marginTop: '2px' }}>
                Individual Registration Pass
              </div>
            </div>
          </div>

          {/* IN-UI VALIDATION ALERT */}
          {registrationError && (
            <div
              className="mb-6 p-4 bg-[#FF3B30]/10 border-2 border-[#FF3B30] shadow-[3px_3px_0px_#FF3B30] flex items-start gap-3"
            >
              <AlertCircle className="w-5 h-5 text-[#FF3B30] shrink-0 mt-0.5" />
              <div>
                <div className="font-mono text-[11px] font-bold text-[#FF3B30] uppercase tracking-wider mb-1">
                  VALIDATION NOTICE
                </div>
                <div className="font-mono text-xs text-zinc-900 dark:text-white leading-relaxed">
                  {registrationError}
                </div>
              </div>
            </div>
          )}

          {fieldsLoading && <p role="status">Loading registration questions…</p>}
          {fieldsFailed && <p role="alert">Could not load registration questions. <button className="underline" onClick={() => void retryFields()}>Retry</button></p>}
          {/* DYNAMIC FORM FIELDS */}
          {eventFormFields && eventFormFields.length > 0 && (
            <div style={{ marginBottom: '24px', display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div className="ed-micro" style={{ borderBottom: '1px dashed rgba(255,255,255,0.2)', paddingBottom: '8px' }}>
                REQUIRED REGISTRATION DETAILS
              </div>
              <div className="space-y-4">
                {eventFormFields.map((field) => (
                  <DynamicFieldInput
                    key={field.fieldDefinitionId}
                    field={field}
                    value={formResponses[field.fieldDefinitionId] || ''}
                    onChange={(val) => {
                      setFormResponses(prev => ({ ...prev, [field.fieldDefinitionId]: val }));
                      if (fieldErrors[field.fieldDefinitionId]) {
                        setFieldErrors(prev => {
                          const next = { ...prev };
                          delete next[field.fieldDefinitionId];
                          return next;
                        });
                      }
                      if (registrationError) {
                        setRegistrationError(null);
                      }
                    }}
                    disabled={isRegistering}
                    error={fieldErrors[field.fieldDefinitionId]}
                    isPrefilled={!!preFilledFields[field.fieldDefinitionId] && formResponses[field.fieldDefinitionId] !== undefined}
                  />
                ))}
              </div>
            </div>
          )}

          {isCapacityFull && (
            <p style={{ fontFamily: 'var(--font-body)', fontSize: '13px', color: 'var(--text-secondary)', marginBottom: '24px', lineHeight: 1.5 }}>
              This session has reached maximum designated capacity. Joining the waitlist queues your ticket for automatic confirmation if a spot is freed.
            </p>
          )}

          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <button 
              onClick={() => setIsRegisterModalOpen(false)}
              disabled={isRegistering}
              style={{
                flex: 1,
                background: 'transparent',
                border: '2px solid var(--border-default)',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 700,
                letterSpacing: '1.5px',
                textTransform: 'uppercase',
                padding: '12px 20px',
                cursor: 'pointer'
              }}
            >
              DISMISS
            </button>
            <button 
              onClick={handleRegisterConfirm}
              disabled={isRegistering || fieldsLoading || fieldsFailed || registrationClosed || upcoming || registrationFailed}
              className="ed-cta-btn"
              style={{ flex: 2 }}
            >
              {isRegistering ? 'PROCESSING...' : isCapacityFull ? 'CONFIRM WAITLIST ↗' : 'AUTHORIZE PASS ↗'}
            </button>
          </div>
        </div>
      </Modal>

      {/* CANCELLATION MODAL */}
      <Modal 
        isOpen={isCancelModalOpen} 
        onClose={() => !isCanceling && setIsCancelModalOpen(false)} 
        title="DISMISS REGISTRATION"
      >
        <div style={{ padding: '24px', paddingTop: 0, fontFamily: 'var(--font-body)' }}>
          <p style={{ fontFamily: 'var(--font-body)', fontSize: '14px', color: 'var(--text-secondary)', marginBottom: '24px', lineHeight: 1.6 }}>
            Cancel your registration for <strong style={{ color: 'var(--text-primary)' }}>{event.title}</strong>?
          </p>
          {cancelError && <p role="alert" className="text-red-500 mb-4">{cancelError.message}</p>}

          <div style={{ display: 'flex', gap: '16px', flexWrap: 'wrap' }}>
            <button 
              onClick={() => setIsCancelModalOpen(false)}
              disabled={isCanceling}
              style={{
                flex: 1,
                background: 'transparent',
                border: '2px solid var(--border-strong)',
                color: 'var(--text-primary)',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 700,
                letterSpacing: '1.5px',
                textTransform: 'uppercase',
                padding: '12px 20px',
                cursor: 'pointer'
              }}
            >
              KEEP PASS
            </button>
            <button 
              onClick={handleCancelConfirm}
              disabled={isCanceling}
              style={{
                flex: 1,
                background: 'var(--warm-red)',
                border: '2px solid #fff',
                color: '#fff',
                fontFamily: 'var(--font-mono)',
                fontSize: '12px',
                fontWeight: 700,
                letterSpacing: '1.5px',
                textTransform: 'uppercase',
                padding: '12px 20px',
                cursor: 'pointer'
              }}
            >
              {isCanceling ? 'RELEASING...' : 'CONFIRM CANCELLATION'}
            </button>
          </div>
        </div>
      </Modal>

      {/* TEAM GATEWAY MODAL */}
      <TeamGatewayModal 
        eventId={eventId}
        isOpen={isTeamGatewayOpen}
        alreadyRegistered={hasRegistration}
        minimumTeamSize={event.metadata?.minimum_team_size}
        maximumTeamSize={event.metadata?.maximum_team_size}
        isTeamCapacityFull={isCapacityFull}
        isParticipantCapacityFull={participantFull}
        registrationClosed={registrationClosed || upcoming}
        statusUnavailable={registrationFailed || isErrorEvent}
        onClose={() => setIsTeamGatewayOpen(false)}
      />

      <div className="ed-page">
        <div className="ed-inner">

          {/* Top Return Button */}
          <div>
            <button onClick={() => router.back()} className="ed-back-btn">
              <ArrowLeft size={14} /> RETURN TO PREVIOUS ARCHIVE
            </button>
          </div>

          {/* Hero Banner Frame */}
          <div className="ed-banner-card">
            <div className="ed-tape-strip">
              OFFICIAL DOSSIER // {event.eventType || 'CAMPUS EVENT'}
            </div>
            {bannerUrl && failedBannerUrl !== bannerUrl ? (
              <img
                src={bannerUrl}
                alt={event.title}
                onError={() => setFailedBannerUrl(bannerUrl)}
              />
            ) : (
              <div className="relative w-full h-full bg-gradient-to-br from-indigo-900 via-violet-800 to-purple-700 flex items-center justify-center p-8 text-white overflow-hidden">
                <div
                  aria-hidden="true"
                  className="absolute inset-0 pointer-events-none opacity-25 flex items-center justify-center"
                >
                  <div className="w-64 h-64 rounded-full border border-white/40" />
                  <div className="absolute w-96 h-96 rounded-full border border-white/25" />
                </div>
                <span className="relative z-10 text-center font-extrabold uppercase tracking-tight text-3xl sm:text-5xl drop-shadow-sm">
                  {event.title}
                </span>
              </div>
            )}
          </div>

          {/* Header Section */}
          <section className="ed-header">
            <div className="ed-watermark">ARCHIVE</div>
            
            <div className="ed-micro ed-micro-blue" style={{ marginBottom: '6px' }}>
              CAMPUS EVENT RECORD // {event.eventType ? event.eventType.replace(/_/g, ' ') : 'EVENT DOSSIER'}
            </div>

            <h1 className="ed-title">
              {event.title}
            </h1>

            {primaryClub && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <span className="ed-micro">HOSTED BY:</span>
                <Link href={`/student/campus/clubs/${primaryClub.id}`} className="ed-host-badge">
                  {primaryClub.bannerUrl ? (
                    <img 
                      src={primaryClub.bannerUrl} 
                      alt={primaryClub.name} 
                      style={{ width: '20px', height: '20px', objectFit: 'cover', border: '1px solid var(--border-subtle)' }}
                    />
                  ) : (
                    <div style={{ width: '20px', height: '20px', background: 'var(--electric-blue)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: 900 }}>
                      {primaryClub.name.charAt(0)}
                    </div>
                  )}
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: '13px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-primary)' }}>
                    {primaryClub.name} ↗
                  </span>
                </Link>
              </div>
            )}
          </section>

          {/* Main 2-Column Grid */}
          <div className="ed-grid-layout">
            
            {/* Left Column: Manifesto & Agenda */}
            <div>
              {/* About Section */}
              <div className="ed-box">
                <div className="ed-box-header">
                  <span className="ed-box-title">ABOUT THE EVENT</span>

                </div>

                <div style={{ fontFamily: 'var(--font-body)', fontSize: '15px', color: 'var(--text-primary)', lineHeight: 1.7 }}>
                  {event.description ? (
                    event.description.split('\n').map((para, i) => (
                      <p key={i} style={{ marginBottom: '16px' }}>{para}</p>
                    ))
                  ) : (
                    <p style={{ color: 'var(--text-muted)', fontStyle: 'italic' }}>No description provided.</p>
                  )}
                </div>
              </div>

              {/* Agenda Section */}
              {event.metadata?.agenda && event.metadata.agenda.length > 0 && (
                <div className="ed-box">
                  <div className="ed-box-header">
                    <span className="ed-box-title">TIMELINE &amp; AGENDA</span>
                    <span className="ed-micro ed-micro-green">{event.metadata.agenda.length} BLOCKS</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {event.metadata.agenda.map((item, idx) => {
                      let formattedTime = item.time;
                      try {
                        formattedTime = timeFormatter.format(new Date(item.time));
                      } catch {
                        // fallback
                      }

                      return (
                        <div key={idx} style={{ padding: '14px', border: '1px dashed var(--border-subtle)', background: 'var(--surface-sunken)', display: 'flex', gap: '16px', alignItems: 'baseline' }}>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '12px', fontWeight: 700, color: 'var(--electric-blue)', minWidth: '90px', flexShrink: 0 }}>
                            {formattedTime}
                          </span>
                          <div>
                            <h4 style={{ fontFamily: 'var(--font-display)', fontSize: '16px', fontWeight: 800, textTransform: 'uppercase', color: 'var(--text-primary)', marginBottom: '4px' }}>
                              {item.title}
                            </h4>
                            {item.description && (
                              <p style={{ fontFamily: 'var(--font-body)', fontSize: '13px', color: 'var(--text-secondary)', lineHeight: 1.5, margin: 0 }}>
                                {item.description}
                              </p>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Event Forms & Submissions Section */}
              {eventForms && eventForms.length > 0 && (
                <div className="ed-box">
                  <div className="ed-box-header">
                    <span className="ed-box-title">SUBMISSIONS &amp; CHECKPOINTS</span>
                    <span className="ed-micro ed-micro-blue">{eventForms.length} FORMS</span>
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                    {eventForms.map(form => {
                      const now = new Date();
                      const isReleased = !form.releaseAt || new Date(form.releaseAt) <= now;
                      const isClosed = form.closeAt && new Date(form.closeAt) <= now;
                      const isUserRegistered = registration && registration.status === 'REGISTERED';

                      return (
                        <div
                          key={form.id}
                          style={{
                            padding: '16px',
                            border: '1px solid var(--border-subtle)',
                            background: 'var(--surface-sunken)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '12px',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px', flexWrap: 'wrap' }}>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                                <span
                                  className="ed-micro"
                                  style={{
                                    color:
                                      form.purpose === 'SUBMISSION'
                                        ? 'var(--electric-blue)'
                                        : form.purpose === 'FEEDBACK'
                                        ? 'var(--acid-green)'
                                        : '#c084fc',
                                  }}
                                >
                                  [{form.purpose}]
                                </span>
                                <h4
                                  style={{
                                    fontFamily: 'var(--font-display)',
                                    fontSize: '16px',
                                    fontWeight: 800,
                                    color: 'var(--text-primary)',
                                    margin: 0,
                                    textTransform: 'uppercase',
                                  }}
                                >
                                  {form.title}
                                </h4>
                              </div>

                              <div style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)' }}>
                                {!isReleased ? (
                                  <span style={{ color: 'var(--warm-amber)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                    <Lock size={11} /> Unlocks {new Date(form.releaseAt!).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                                  </span>
                                ) : isClosed ? (
                                  <span style={{ color: 'var(--text-muted)' }}>
                                    Closed on {new Date(form.closeAt!).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                                  </span>
                                ) : form.closeAt ? (
                                  <span>
                                    Deadline: {new Date(form.closeAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
                                  </span>
                                ) : (
                                  <span>Available now (no deadline)</span>
                                )}
                              </div>
                            </div>

                            <div>
                              {!isUserRegistered ? (
                                <span
                                  style={{
                                    display: 'inline-block',
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    letterSpacing: '1px',
                                    padding: '4px 8px',
                                    background: 'var(--surface-sunken)',
                                    color: 'var(--text-secondary)',
                                    border: '1px solid var(--border-subtle)',
                                  }}
                                >
                                  REGISTER TO UNLOCK
                                </span>
                              ) : !isReleased ? (
                                <button
                                  disabled
                                  style={{
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    letterSpacing: '1px',
                                    padding: '6px 12px',
                                    background: 'rgba(255, 149, 0, 0.1)',
                                    color: 'var(--warm-amber)',
                                    border: '1px solid rgba(255, 149, 0, 0.3)',
                                    cursor: 'not-allowed',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '6px',
                                  }}
                                >
                                  <Lock size={11} /> LOCKED
                                </button>
                              ) : isClosed ? (
                                <span
                                  style={{
                                    display: 'inline-block',
                                    fontFamily: 'var(--font-mono)',
                                    fontSize: '10px',
                                    fontWeight: 700,
                                    letterSpacing: '1px',
                                    padding: '4px 8px',
                                    background: 'var(--surface-sunken)',
                                    color: 'var(--text-muted)',
                                    border: '1px solid var(--border-subtle)',
                                  }}
                                >
                                  CLOSED
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setActiveFormForModal(form)}
                                  className="ed-cta-btn"
                                  style={{
                                    padding: '6px 14px',
                                    fontSize: '11px',
                                    background: 'var(--electric-blue)',
                                    color: '#fff',
                                    border: 'none',
                                    cursor: 'pointer',
                                  }}
                                >
                                  OPEN FORM ↗
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Right Column: Status & Logistics */}
            <div>
              
              {/* Registration / Status Box */}
              <div className="ed-box ed-box-blue">
                <div className="ed-box-header">
                  <span className="ed-box-title">PASS STATUS</span>
                  <span className="ed-micro ed-micro-blue">ADMISSION</span>
                </div>

                {isClubAdminForEvent ? (
                  <div style={{ padding: '16px', border: '2px solid var(--electric-blue)', background: 'rgba(0,87,255,0.1)' }}>
                    <div className="ed-micro ed-micro-blue" style={{ marginBottom: '6px' }}>
                      SECURITY CLEARANCE // ORGANIZER
                    </div>
                    <h4 style={{ fontFamily: 'var(--font-display)', fontSize: '16px', fontWeight: 800, color: 'var(--text-primary)', marginBottom: '8px' }}>
                      You organize this event
                    </h4>
                    <p style={{ fontFamily: 'var(--font-mono)', fontSize: '11px', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: '18px' }}>
                      Participant passes are disabled for primary organizers. Access operations via Club Management.
                    </p>

                    {event.state === 'DRAFT' && (
                      <button 
                        onClick={() => submitMutation.mutate(eventId)}
                        disabled={submitMutation.isPending}
                        className="ed-cta-btn"
                        style={{ marginBottom: '10px' }}
                      >
                        {submitMutation.isPending ? 'SUBMITTING...' : 'SUBMIT FOR APPROVAL ↗'}
                      </button>
                    )}

                    <button 
                      onClick={() => {
                        setClubAdminMode(true);
                        if (primaryClub) setActiveClubId(primaryClub.id);
                        router.push(`/student/events/${eventId}/manage`);
                      }}
                      className="ed-cta-btn"
                    >
                      EVENT MANAGEMENT ↗
                    </button>
                  </div>
                ) : (
                  <>
                    {isLoadingReg ? (
                      <p role="status">Checking your registration…</p>
                    ) : (registrationFailed || isErrorEvent) && !hasRegistration ? (
                      <div role="alert">
                        <p className="mb-3">Could not verify your registration.</p>
                        <button className="ed-cta-btn" onClick={() => { void retryEvent(); void retryRegistration(); }}>Retry</button>
                      </div>
                    ) : !hasRegistration ? (
                      renderRegistrationAction()
                    ) : event.registrationType === 'TEAM' ? (
                      <div aria-live="polite">
                        <h3 className="font-bold text-lg mb-2">{team?.name ?? 'Your squad'}</h3>
                        <p className="ed-micro mb-3">
                          {team?.status ?? registration.status}
                          {team && ` · ${team.member_count} members`}
                          {registration.status === 'WAITLISTED' && registration.waitlist_position && ` · Position #${registration.waitlist_position}`}
                        </p>
                        {isLoadingTeam && <p role="status">Loading squad details…</p>}
                        {(isErrorTeam || !registration.team_id || registrationFailed) && (
                          <p role="alert" className="mb-3 text-sm">Could not refresh squad details. <button className="underline" onClick={() => {
                            void retryRegistration();
                            if (registration.team_id) void retryTeam();
                          }}>Retry</button></p>
                        )}
                        <Link href={`/student/events/${eventId}/team`} className="ed-cta-btn">Open team hub ↗</Link>
                      </div>
                    ) : (
                      <>
                        {registration.status === 'REGISTERED' && <div className="ed-status-badge confirmed">✓ ADMISSION PASS VERIFIED</div>}
                        {registration.status === 'WAITLISTED' && <div className="ed-status-badge waitlisted">
                          WAITLISTED {registration.waitlist_position && `· POSITION #${registration.waitlist_position}`}
                        </div>}
                        {renderCancellation()}
                      </>
                    )}
                  </>
                )}

                {renderDisputeSection()}
              </div>

              {/* Event Logistics Details Box */}
              <div className="ed-box">
                <div className="ed-box-header">
                  <span className="ed-box-title">LOGISTICS</span>
                  <span className="ed-micro">SPECIFICATIONS</span>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  {/* Date */}
                  <div className="ed-spec-item">
                    <Calendar size={18} style={{ color: 'var(--electric-blue)', flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <div className="ed-micro">SESSION DATE</div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                        {dateFormatter.format(new Date(event.startTime))}
                      </div>
                    </div>
                  </div>

                  {/* Time */}
                  <div className="ed-spec-item">
                    <Clock size={18} style={{ color: 'var(--electric-blue)', flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <div className="ed-micro">TIME WINDOW</div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                        {sessionWindow}
                      </div>
                    </div>
                  </div>

                  {/* Registration Window */}
                  <div className="ed-spec-item">
                    <Clock size={18} style={{ color: 'var(--electric-blue)', flexShrink: 0, marginTop: '2px' }} />
                    <div>
                      <div className="ed-micro">REGISTRATION WINDOW · IST</div>
                      <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                        {event.registrationStartTime ? dateTimeFormatter.format(new Date(event.registrationStartTime)) : 'Not set'}
                        {' '}&rarr;{' '}
                        {event.registrationEndTime ? dateTimeFormatter.format(new Date(event.registrationEndTime)) : 'Not set'}
                      </div>
                      <div
                        className="ed-micro"
                        style={{ marginTop: '4px', color: event.registrationStatus === 'CLOSED' ? 'var(--warm-red)' : event.registrationStatus === 'OPEN' ? '#16a34a' : 'var(--warm-amber)' }}
                      >
                        {noRegistration ? 'NOT REQUIRED' : registrationClosed ? 'REGISTRATION CLOSED' : upcoming ? 'OPENS SOON' : event.registrationStatus ?? 'UNAVAILABLE'}
                      </div>
                    </div>
                  </div>

                  {/* Location */}
                  {event.locationName && (
                    <div className="ed-spec-item">
                      <MapPin size={18} style={{ color: 'var(--electric-blue)', flexShrink: 0, marginTop: '2px' }} />
                      <div>
                        <div className="ed-micro">CAMPUS LOCATION</div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                          {event.locationName}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Format */}
                  {event.registrationType && (
                    <div className="ed-spec-item">
                      <Users size={18} style={{ color: 'var(--electric-blue)', flexShrink: 0, marginTop: '2px' }} />
                      <div>
                        <div className="ed-micro">PARTICIPATION FORMAT</div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                          {event.registrationType === 'TEAM' ? (
                            <>
                              TEAM COMPETITION 
                              {event.metadata?.minimum_team_size && (
                                <span style={{ color: 'var(--text-secondary)', fontSize: '12px', marginLeft: '6px' }}>
                                  ({event.metadata.minimum_team_size} - {event.metadata.maximum_team_size || '∞'} members)
                                </span>
                              )}
                            </>
                          ) : (
                            'INDIVIDUAL REGISTRATION'
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {event.registrationType === 'TEAM' && event.maxParticipants != null && typeof event.participantCount === 'number' && (
                    <div className="ed-spec-item">
                      <Users size={18} className="text-blue-500" />
                      <div><div className="ed-micro">Registered participants</div>{event.participantCount} / {event.maxParticipants}</div>
                    </div>
                  )}
                  {/* Capacity */}
                  {event.maxCapacity !== null && typeof registrationCount === 'number' && (
                    <div className="ed-spec-item">
                      <Info size={18} style={{ color: 'var(--electric-blue)', flexShrink: 0, marginTop: '2px' }} />
                      <div>
                        <div className="ed-micro">CAPACITY METRIC</div>
                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '14px', fontWeight: 700, color: 'var(--text-primary)', marginTop: '2px' }}>
                          {registrationCount} / {event.maxCapacity}{' '}
                          <span style={{ fontSize: '11px', color: 'var(--text-secondary)', fontWeight: 400 }}>
                            {event.registrationType === 'TEAM' ? 'TEAMS' : 'SEATS'}
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

              </div>

            </div>

          </div>

        </div>
      </div>

      {disputeSessionId && (
        <AttendanceDisputeModal
          isOpen={!!disputeSessionId}
          onClose={() => setDisputeSessionId(null)}
          eventId={eventId}
          sessionId={disputeSessionId}
        />
      )}

      {activeFormForModal && (
        <StudentEventFormModal
          eventId={eventId}
          formId={activeFormForModal.id}
          formTitle={activeFormForModal.title}
          purpose={activeFormForModal.purpose}
          onClose={() => setActiveFormForModal(null)}
          onSubmitted={() => refetchEventForms()}
        />
      )}
    </>
  );
}
