'use client';
/* eslint-disable @next/next/no-img-element */

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEventDetail, useMyRegistration } from '../../../../../hooks/useEventDetail';
import { useRegisterForEvent, useCancelRegistration } from '../../../../../hooks/useRegisterForEvent';
import { useEventLiveUpdates } from '../../../../../hooks/useEventLiveUpdates';
import { isAdministratorAccount } from '../../../../../lib/auth-helpers';
import { useTeamLookup } from '../../../../../hooks/useTeams';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  Clock,
  MapPin,
  Ticket,
  Users,
} from 'lucide-react';
import {
  CopyButton,
  DateTile,
  EventCover,
  Notice,
  Status,
} from '../../../../../components/student/events/EventUI';
import s from '../../../../../components/student/events/Events.module.css';
import { EVENT_TYPE_LABELS } from '@nst/shared';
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

const dateFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});
const timeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});
const dateTimeFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Kolkata',
  dateStyle: 'medium',
  timeStyle: 'short',
});

function calendarFile(title: string, id: string, start: Date, end: Date, venue: string | null) {
  const stamp = (date: Date) =>
    date
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
  const escape = (text: string) => text.replace(/([\\;,])/g, '\\$1').replace(/\r\n|\n|\r/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//NST//Campus Events//EN',
    'BEGIN:VEVENT',
    'UID:' + escape(id) + '@events.nstsdc.org',
    'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(start),
    'DTEND:' + stamp(end),
    'SUMMARY:' + escape(title),
    'LOCATION:' + escape(venue ?? ''),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ];
  return 'data:text/calendar;charset=utf-8,' + encodeURIComponent(lines.join('\r\n'));
}

export default function StudentEventDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: eventId } = use(params);
  const router = useRouter();
  const { setClubAdminMode, setActiveClubId } = useClubAdmin();

  useEventLiveUpdates(eventId);
  const {
    data: event,
    isLoading: isLoadingEvent,
    isError: isErrorEvent,
    refetch: retryEvent,
  } = useEventDetail(eventId);
  const {
    data: registration,
    isLoading: isLoadingReg,
    isError: registrationFailed,
    refetch: retryRegistration,
  } = useMyRegistration(eventId);

  const { mutate: register, isPending: isRegistering } = useRegisterForEvent(eventId);
  const {
    mutate: cancel,
    isPending: isCanceling,
    error: cancelError,
    reset: resetCancel,
  } = useCancelRegistration(eventId);

  const {
    data: team,
    isLoading: isLoadingTeam,
    isError: isErrorTeam,
    refetch: retryTeam,
  } = useTeamLookup(registration?.team_id, eventId);

  const [isRegisterModalOpen, setIsRegisterModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isTeamGatewayOpen, setIsTeamGatewayOpen] = useState(false);
  const [disputeSessionId, setDisputeSessionId] = useState<string | null>(null);

  const {
    data: eventFormFields,
    isLoading: fieldsLoading,
    isError: fieldsFailed,
    refetch: retryFields,
  } = useEventFormFields(eventId);
  const { data: profileValues } = useProfileValues();
  const [formResponses, setFormResponses] = useState<Record<string, string>>({});
  const [preFilledFields, setPreFilledFields] = useState<Record<string, string>>({});
  const [registrationError, setRegistrationError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const { data: forms, isError: formsFailed, refetch: refetchEventForms } = useEventForms(eventId);
  const eventForms = forms?.filter((form) => form.publishedAt !== null);
  const [activeFormForModal, setActiveFormForModal] = useState<EventForm | null>(null);

  const disputes = useAttendanceDisputes(eventId);
  const { data: disputesData, isLoading: isLoadingDisputes } = disputes;
  const attendance = useMyAttendance(eventId);
  const { data: myAttendanceData, isLoading: isLoadingAttendance } = attendance;
  const myAttendanceRecords = myAttendanceData?.pages.flatMap((p) => p.data) || [];

  const { data: currentUser } = useCurrentUser();
  const { submitMutation } = useEventLifecycle();

  const isAdminRegistrationRestricted = isAdministratorAccount(currentUser);

  // Refresh the server's window status as a deadline passes, even on a tab left open.
  useEffect(() => {
    if (!event) return;
    const now = Date.now();
    const next = Math.min(
      ...[event.registrationStartTime, event.registrationEndTime, event.endTime]
        .map((time) => (time ? Date.parse(time) : NaN))
        .filter((time) => time > now)
    );
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(() => void retryEvent(), Math.min(next - now + 100, 2_147_483_647));
    return () => clearTimeout(timer);
  }, [event, retryEvent]);

  const isClubAdminForEvent = event?.eventClubs?.some(
    (ec) =>
      ec.isPrimary &&
      currentUser?.club_memberships?.some((m) => m.club_id === ec.club.id && m.role === 'CLUB_ADMIN')
  );

  if (!event)
    return (
      <main className={s.page}>
        {isLoadingEvent ? (
          <p role="status">Loading event details…</p>
        ) : (
          <Notice title="Could not load this event" retry={() => void retryEvent()}>
            <Link className={s.textLink} href="/student/campus/discover">
              Browse campus events
            </Link>
          </Notice>
        )}
      </main>
    );

  const primaryClub = event.eventClubs?.find((c) => c.isPrimary)?.club;
  const dbNow = new Date();
  const lockState = event.lock_state ?? (event.isLocked ? 'MANUALLY_LOCKED' : 'UNLOCKED');
  const isLocked = lockState !== 'UNLOCKED';
  const isEnded = new Date(event.endTime) <= dbNow;

  const registrationCount = event.registrationCount;
  const participantFull = event.maxParticipants != null && event.participantCount >= event.maxParticipants;
  const noRegistration = event.registrationMode === 'NOT_REQUIRED';
  const registrationClosed =
    isLocked ||
    isEnded ||
    noRegistration ||
    event.state !== 'PUBLISHED' ||
    event.registrationStatus === 'CLOSED' ||
    (!!event.registrationEndTime && new Date(event.registrationEndTime) <= dbNow);
  const upcoming =
    event.registrationStatus === 'UPCOMING' ||
    (!!event.registrationStartTime && new Date(event.registrationStartTime) > dbNow);
  const hasRegistration =
    !!registration && registration.status !== 'NOT_REGISTERED' && registration.status !== 'CANCELLED';
  const start = new Date(event.startTime);
  const end = new Date(event.endTime);
  const sessionWindow =
    dateFormatter.format(start) === dateFormatter.format(end)
      ? `${timeFormatter.format(start)} — ${timeFormatter.format(end)} IST`
      : `${dateTimeFormatter.format(start)} — ${dateTimeFormatter.format(end)} IST`;
  const isCapacityFull =
    event.maxCapacity !== null && typeof registrationCount === 'number' && registrationCount >= event.maxCapacity;

  const studentBatchId = currentUser?.academic_profile?.batch?.id ?? null;
  const isBatchRestricted = event.audience === 'SPECIFIC_BATCHES';
  const isBatchIneligible =
    isBatchRestricted && (!studentBatchId || !(event.audienceBatchIds ?? []).includes(studentBatchId));

  const handleOpenRegisterModal = () => {
    const initial: Record<string, string> = {};
    const preFilled: Record<string, string> = {};
    if (eventFormFields && profileValues) {
      eventFormFields.forEach((f) => {
        const profileMatch = profileValues.find((p) => p.fieldDefinitionId === f.fieldDefinitionId);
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
    if (fieldsLoading || fieldsFailed || isRegistering || registrationClosed || upcoming || registrationFailed)
      return;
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
        })),
    };

    register(payload, {
      onSuccess: () => {
        setRegistrationError(null);
        setFieldErrors({});
        setIsRegisterModalOpen(false);
      },
      onError: (err) => {
        setRegistrationError(err?.message || 'Failed to complete registration. Please try again.');
      },
    });
  };

  const handleCancelConfirm = () => {
    cancel(undefined, {
      onSuccess: () => {
        setIsCancelModalOpen(false);
      },
    });
  };

  const isTeam = event.registrationType === 'TEAM';
  const minimum = event.metadata?.minimum_team_size ?? 1;
  const maximum = event.metadata?.maximum_team_size;
  const missing = Math.max(0, minimum - (team?.member_count ?? 0));
  const format = !isTeam
    ? 'Individual'
    : maximum === minimum
      ? `Teams of ${minimum}`
      : maximum
        ? `Teams of ${minimum}–${maximum}`
        : minimum > 1
          ? `Teams of ${minimum}+`
          : 'Team event';
  const cancelled = event.state === 'CANCELLED';
  const unavailable = !event.registrationStatus && (!event.registrationStartTime || !event.registrationEndTime);
  const memberStatus = isTeam ? (team?.status ?? registration?.status) : registration?.status;
  const badge = cancelled
    ? 'CANCELLED'
    : isEnded
      ? 'ENDED'
      : hasRegistration
        ? memberStatus
        : noRegistration
          ? 'NOT_REQUIRED'
          : isLocked
            ? 'LOCKED'
            : registrationClosed
              ? 'CLOSED'
              : upcoming
                ? 'UPCOMING'
                : event.registrationStatus;
  const retryStatus = () => {
    void retryEvent();
    void retryRegistration();
  };
  const meetingTime = (value: string) =>
    Number.isFinite(Date.parse(value)) ? timeFormatter.format(new Date(value)) : value;
  const when = (value: string) => dateTimeFormatter.format(new Date(value)) + ' IST';
  const accepting = !registrationClosed && !upcoming && !unavailable;
  const attendanceBySession = new Map(myAttendanceRecords.map((record) => [record.sessionId, record]));
  const disputesBySession = new Map(
    disputesData?.pages.flatMap((page) => page.data).map((record) => [record.sessionId, record])
  );
  const canDispute = isEnded && !isLocked && dbNow.getTime() < end.getTime() + 86400000;

  function registrationPanel() {
    if (isClubAdminForEvent)
      return (
        <>
          <h2>You organize this event</h2>
          {event?.state === 'DRAFT' && (
            <button
              className={s.button}
              onClick={() => submitMutation.mutate(eventId)}
              disabled={submitMutation.isPending}
            >
              {submitMutation.isPending ? 'Submitting…' : 'Submit for approval'}
            </button>
          )}
          {submitMutation.isError && <p role="alert">Could not submit for approval. Please retry.</p>}
          <button
            className={s.primary}
            onClick={() => {
              setClubAdminMode(true);
              if (primaryClub) setActiveClubId(primaryClub.id);
              router.push(`/student/events/${eventId}/manage`);
            }}
          >
            Manage event <ArrowRight />
          </button>
        </>
      );
    if (cancelled) return <p>This event has been cancelled.</p>;
    if (isLoadingReg) return <p role="status">Checking your registration…</p>;
    if ((registrationFailed || isErrorEvent) && !hasRegistration)
      return (
        <>
          <p role="alert">Could not verify your registration.</p>
          <button className={s.button} onClick={retryStatus}>
            Retry
          </button>
        </>
      );
    if (hasRegistration && registration)
      return (
        <>
          {isTeam ? (
            <>
              <h2>{team?.name ?? 'Your team'}</h2>
              {team && (
                <div className={s.row}>
                  <Users />
                  <strong>
                    {team.member_count} {team.member_count === 1 ? 'member' : 'members'}
                  </strong>
                  {maximum && <small>of {maximum} allowed</small>}
                </div>
              )}
              {team && memberStatus === 'FORMING' && missing > 0 && !registrationClosed && (
                <p className={s.muted}>
                  Invite {missing} more {missing === 1 ? 'member' : 'members'} to reach the minimum team size.
                </p>
              )}
              {memberStatus === 'FORMING' && registrationClosed && (
                <p>Registration closed before your team reached the minimum size.</p>
              )}
              {team && memberStatus === 'FORMING' && accepting && <CopyButton teamId={team.id} />}
              {isLoadingTeam && <p role="status">Loading team details…</p>}
            </>
          ) : (
            registration.status === 'REGISTERED' && (
              <>
                <h2 className={s.row}>
                  <CheckCircle2 color="var(--success)" />
                  {isEnded ? 'Registered' : 'You’re registered'}
                </h2>
                {!isEnded && <p className={s.muted}>Your place at this event is confirmed.</p>}
              </>
            )
          )}
          {memberStatus === 'WAITLISTED' && (
            <p>
              You’re on the waitlist
              {registration.waitlist_position ? ` at position #${registration.waitlist_position}` : ''}. Your spot
              is still pending.
            </p>
          )}
          {(registrationFailed || isErrorEvent || (isTeam && (isErrorTeam || !registration.team_id))) && (
            <>
              <p role="alert">Could not refresh your registration.</p>
              <button
                className={s.button}
                onClick={() => {
                  retryStatus();
                  if (registration.team_id) void retryTeam();
                }}
              >
                Retry
              </button>
            </>
          )}
          {isTeam ? (
            <Link href={`/student/events/${eventId}/team`} className={s.primary}>
              Open team hub <ArrowRight />
            </Link>
          ) : (
            !isEnded &&
            !isLocked && (
              <button
                className={s.danger}
                onClick={() => {
                  resetCancel();
                  setIsCancelModalOpen(true);
                }}
              >
                {memberStatus === 'WAITLISTED' ? 'Leave waitlist' : 'Cancel registration'}
              </button>
            )
          )}
        </>
      );
    if (isEnded) return <p>This event has ended.</p>;
    if (noRegistration) return <p>You can attend without registering.</p>;
    if (isLocked) return <p>Registration is locked.</p>;
    if (isBatchIneligible) return <p>Registration is limited to selected batches. Your batch is ineligible.</p>;
    if (isAdminRegistrationRestricted)
      return (
        <>
          <strong>Access restricted // Administrator account</strong>
          <p>Administrator accounts cannot register for events.</p>
        </>
      );
    if (registrationClosed) return <p>Registration has closed for this event.</p>;
    if (upcoming)
      return (
        <p>Registration opens {event?.registrationStartTime ? when(event.registrationStartTime) : 'soon'}.</p>
      );
    if (unavailable)
      return (
        <button className={s.button} onClick={() => void retryEvent()}>
          Retry registration availability
        </button>
      );
    if (isTeam)
      return (
        <>
          <h2>{format}</h2>
          <p className={s.muted}>
            Create a team or join with a team ID.
            {(participantFull || isCapacityFull) && ' New teams may be waitlisted.'}
          </p>
          <button onClick={() => setIsTeamGatewayOpen(true)} className={s.primary}>
            Create or join a team <ArrowRight />
          </button>
        </>
      );
    return (
      <>
        <p className={s.muted}>
          {isCapacityFull
            ? 'All places are taken. Join the waitlist for a chance to attend.'
            : 'Register to reserve your place at this event.'}
        </p>
        <button className={s.primary} onClick={handleOpenRegisterModal} disabled={isRegistering}>
          {isCapacityFull ? 'Join waitlist' : 'Register for event'} <ArrowRight />
        </button>
      </>
    );
  }

  return (
    <main className={s.page}>
      <Modal
        isOpen={isRegisterModalOpen && !hasRegistration}
        onClose={() => {
          if (!isRegistering) setIsRegisterModalOpen(false);
        }}
        title={isCapacityFull ? 'Join waitlist' : 'Confirm registration'}
      >
        <div className={s.stack} style={{ padding: 24 }}>
          <h2>{event.title}</h2>
          <p>
            {dateFormatter.format(start)}
            <br />
            {sessionWindow}
          </p>
          {registrationError && (
            <div role="alert">
              <strong>Validation notice</strong>
              <p>{registrationError}</p>
            </div>
          )}
          {fieldsLoading && <p role="status">Loading registration questions…</p>}
          {fieldsFailed && (
            <button className={s.button} onClick={() => void retryFields()}>
              Retry loading questions
            </button>
          )}
          {eventFormFields?.map((field) => (
            <DynamicFieldInput
              key={field.fieldDefinitionId}
              field={field}
              value={formResponses[field.fieldDefinitionId] ?? ''}
              onChange={(val) => {
                setFormResponses((prev) => ({ ...prev, [field.fieldDefinitionId]: val }));
                setFieldErrors((prev) => ({ ...prev, [field.fieldDefinitionId]: '' }));
                setRegistrationError(null);
              }}
              disabled={isRegistering}
              error={fieldErrors[field.fieldDefinitionId]}
              isPrefilled={
                !!preFilledFields[field.fieldDefinitionId] && formResponses[field.fieldDefinitionId] !== undefined
              }
            />
          ))}
          {(registrationClosed || upcoming || registrationFailed || isErrorEvent) && (
            <p role="alert">Registration is currently unavailable.</p>
          )}
          <div className={s.actions}>
            <button className={s.button} onClick={() => setIsRegisterModalOpen(false)} disabled={isRegistering}>
              Back
            </button>
            <button
              className={s.primary}
              onClick={handleRegisterConfirm}
              disabled={
                isRegistering ||
                fieldsLoading ||
                fieldsFailed ||
                registrationClosed ||
                upcoming ||
                registrationFailed ||
                isErrorEvent
              }
            >
              {isRegistering ? 'Saving…' : isCapacityFull ? 'Join waitlist' : 'Confirm registration'}
            </button>
          </div>
        </div>
      </Modal>
      <Modal
        isOpen={isCancelModalOpen}
        onClose={() => !isCanceling && setIsCancelModalOpen(false)}
        title="Cancel registration?"
      >
        <div className={s.stack} style={{ padding: 24 }}>
          <p>
            You’ll give up your place for {event.title}. You may have to join the waitlist if you register again.
          </p>
          {cancelError && <p role="alert">{cancelError.message}</p>}
          <div className={s.actions}>
            <button className={s.button} onClick={() => setIsCancelModalOpen(false)} disabled={isCanceling}>
              Keep registration
            </button>
            <button className={s.danger} onClick={handleCancelConfirm} disabled={isCanceling}>
              {isCanceling ? 'Cancelling…' : 'Confirm cancellation'}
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

      <nav className={s.bar} aria-label="Event actions">
        <Link href="/student/campus/discover" className={s.back}>
          <ArrowLeft /> Discover
        </Link>
        <div className={s.actions}>
          {!cancelled && !isEnded && (
            <a
              download="campus-event.ics"
              href={calendarFile(event.title, eventId, start, end, event.locationName)}
              className={s.button}
            >
              <CalendarPlus /> Add to calendar
            </a>
          )}
          <CopyButton />
        </div>
      </nav>
      <header className={s.hero}>
        <EventCover metadata={event.metadata} seed={eventId} />
        <div className={s.row}>
          <span className={s.heroTag}>{EVENT_TYPE_LABELS[event.eventType] ?? 'Campus event'}</span>
          <span className={s.heroTag}>{format}</span>
        </div>
        <h1>{event.title}</h1>
        <div className={s.row}>
          {event.eventClubs?.map(({ club }) => (
            <Link className={s.host} key={club.id} href={`/student/campus/clubs/${club.id}`}>
              {club.bannerUrl ? <img src={club.bannerUrl} alt="" /> : <b>{club.name.charAt(0)}</b>}
              <span>Hosted by {club.name}</span>
              <ArrowUpRight />
            </Link>
          ))}
        </div>
      </header>

      <div className={s.split}>
        <section className={s.summary} aria-label="When and where">
          <div className={s.fact}>
            <DateTile value={event.startTime} />
            <div>
              <strong>{dateFormatter.format(start)}</strong>
              <small>{sessionWindow}</small>
            </div>
          </div>
          <div className={s.fact}>
            <span className={s.icon}>
              <MapPin />
            </span>
            <div>
              <div className={s.muted}>Location</div>
              <strong>{event.locationName || 'Venue to be announced'}</strong>
            </div>
          </div>
        </section>
        <aside className={s.side}>
          <section className={s.ticket} aria-label="Registration">
            <div className={s.ticketTop}>
              <strong>
                <Ticket />
                {isClubAdminForEvent
                  ? 'Organizer'
                  : isTeam && hasRegistration
                    ? 'Your team'
                    : hasRegistration
                      ? 'Your entry'
                      : 'Registration'}
              </strong>
              {!isLoadingReg &&
                !registrationFailed &&
                !isClubAdminForEvent &&
                !unavailable &&
                !isAdminRegistrationRestricted &&
                !isBatchIneligible && <Status value={badge} />}
            </div>
            <div className={s.ticketBody} aria-live="polite">
              {registrationPanel()}
            </div>
          </section>
          {!noRegistration &&
            (event.registrationStartTime ||
              event.registrationEndTime ||
              event.maxCapacity != null ||
              event.maxParticipants != null) && (
              <section className={s.stack} aria-label="Registration dates and capacity">
                {event.registrationEndTime && (
                  <div className={s.row}>
                    <Clock />
                    <div>
                      <strong>{accepting && !hasRegistration ? 'Register by' : 'Registration deadline'}</strong>
                      <p className={s.muted}>{when(event.registrationEndTime)}</p>
                      {event.registrationStartTime && (
                        <small>
                          {upcoming ? 'Opens' : 'Opened'} {when(event.registrationStartTime)}
                        </small>
                      )}
                    </div>
                  </div>
                )}
                {[
                  [isTeam ? 'Teams' : 'Seats', registrationCount, event.maxCapacity],
                  ['Participants', event.participantCount, isTeam ? event.maxParticipants : null],
                ].map(([label, count, limit]) =>
                  typeof count === 'number' && typeof limit === 'number' && limit > 0 ? (
                    <div key={label}>
                      <div className={s.bar} style={{ marginBottom: 8 }}>
                        <span>{label}</span>
                        <strong>
                          {count} / {limit}
                        </strong>
                      </div>
                      <div className={s.progress}>
                        <span style={{ width: Math.min(100, (count / limit) * 100) + '%' }} />
                      </div>
                    </div>
                  ) : null
                )}
              </section>
            )}
        </aside>
        <div className={s.content}>
          {event.description && (
            <section>
              <h2>About the event</h2>
              <p className={s.prose}>{event.description}</p>
            </section>
          )}
          {!!event.metadata?.agenda?.length && (
            <section>
              <h2>Agenda</h2>
              <div>
                {event.metadata.agenda.map((item, index) => (
                  <div className={s.item} key={index}>
                    <time>{meetingTime(item.time)}</time>
                    <div>
                      <strong>{item.title}</strong>
                      <small>{item.description}</small>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
          {formsFailed && registration?.status === 'REGISTERED' && (
            <button className={s.button} onClick={() => void refetchEventForms()}>
              Retry loading forms
            </button>
          )}
          {!!eventForms?.length && (
            <section>
              <h2>Forms and submissions</h2>
              <div>
                {eventForms.map((form) => {
                  const released = !form.releaseAt || new Date(form.releaseAt) <= dbNow;
                  const closed = form.closeAt && new Date(form.closeAt) <= dbNow;
                  return (
                    <div className={s.item} key={form.id}>
                      <div>
                        <strong>{form.title}</strong>
                        <small>
                          {closed
                            ? 'Closed'
                            : !released && form.releaseAt
                              ? 'Opens ' + when(form.releaseAt)
                              : form.closeAt
                                ? 'Due ' + when(form.closeAt)
                                : 'No deadline'}
                        </small>
                      </div>
                      {!closed &&
                        released &&
                        (registration?.status === 'REGISTERED' ? (
                          <button className={s.button} onClick={() => setActiveFormForModal(form)}>
                            Open form
                          </button>
                        ) : (
                          <small>Confirmed registration required</small>
                        ))}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
          {registration?.status === 'REGISTERED' && !!event.attendanceSessions?.length && (
            <section>
              <h2>Attendance</h2>
              {attendance.isError || disputes.isError ? (
                <button
                  className={s.button}
                  onClick={() => {
                    void attendance.refetch();
                    void disputes.refetch();
                  }}
                >
                  Retry loading attendance
                </button>
              ) : attendance.hasNextPage || disputes.hasNextPage ? (
                <button
                  className={s.button}
                  onClick={() => {
                    if (attendance.hasNextPage) void attendance.fetchNextPage();
                    if (disputes.hasNextPage) void disputes.fetchNextPage();
                  }}
                >
                  Load remaining attendance records
                </button>
              ) : isLoadingDisputes || isLoadingAttendance ? (
                <p role="status">Loading attendance…</p>
              ) : (
                <div>
                  {event.attendanceSessions.map((session) => {
                    const record = attendanceBySession.get(session.id);
                    const dispute = disputesBySession.get(session.id);
                    const absent = record?.status === 'ABSENT' || (!record && isEnded);
                    return (
                      <div className={s.item} key={session.id}>
                        <div>
                          <strong>{session.title ?? 'Session'}</strong>
                          <small>{when(session.startTime)}</small>
                        </div>
                        {absent && dispute ? (
                          <span>Dispute {dispute.status.toLowerCase()}</span>
                        ) : (
                          <>
                            <span>{absent ? 'Absent' : (record?.status ?? 'Pending')}</span>
                            {absent && canDispute && (
                              <button className={s.button} onClick={() => setDisputeSessionId(session.id)}>
                                Report issue
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          )}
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
    </main>
  );
}
