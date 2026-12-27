'use client';

import { use, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowLeftRight, Crown, LogOut, Users, UserPlus, Lock } from 'lucide-react';
import { useEventDetail, useMyRegistration } from '../../../../../../hooks/useEventDetail';
import { useTeamLookup, useLeaveTeam } from '../../../../../../hooks/useTeams';
import { useCurrentUser } from '../../../../../../hooks/useCurrentUser';
import s from '../../../../../../components/student/events/Events.module.css';
import {
  CopyButton,
  DateTile,
  EventCover,
  Notice,
  Status,
  dateLabel,
  timeLabel,
} from '../../../../../../components/student/events/EventUI';
import { Modal } from '../../../../../../components/ui/Modal';
import { TransferLeadershipModal } from './components/TransferLeadershipModal';
import { isAdministratorAccount } from '../../../../../../lib/auth-helpers';

export default function TeamHubPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: eventId } = use(params);
  const router = useRouter();

  const {
    data: event,
    isLoading: isLoadingEvent,
    isError: eventFailed,
    refetch: retryEvent,
  } = useEventDetail(eventId);
  const {
    data: registration,
    isLoading: isLoadingReg,
    isError: registrationFailed,
    refetch: retryRegistration,
  } = useMyRegistration(eventId);
  const { data: currentUser } = useCurrentUser();

  const effectiveTeamId = registration?.team_id;

  const {
    data: team,
    isLoading: isLoadingTeam,
    isError: teamFailed,
    refetch: retryTeam,
  } = useTeamLookup(effectiveTeamId, eventId);
  const { mutate: leaveTeam, isPending: isLeaving, error: leaveError, reset: resetLeave } = useLeaveTeam(eventId);

  const [isLeaveModalOpen, setIsLeaveModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  // Redirect to event detail if not a team event
  useEffect(() => {
    if (event && event.registrationType === 'INDIVIDUAL') {
      router.push(`/student/events/${eventId}`);
    }
  }, [event, eventId, router]);

  const eventPath = `/student/events/${eventId}`;
  const back = (
    <Link className={s.back} href={eventPath}>
      <ArrowLeft /> Return to event
    </Link>
  );
  if (isAdministratorAccount(currentUser))
    return (
      <main className={s.page}>
        <Notice title="Access restricted // Administrator account">
          <p>Administrator accounts cannot register for events or access a team hub.</p>
          {back}
        </Notice>
      </main>
    );
  if (event?.registrationType === 'INDIVIDUAL') return null;
  if (isLoadingEvent || isLoadingReg || isLoadingTeam)
    return (
      <main className={s.page}>
        <p role="status">Loading your team…</p>
      </main>
    );
  const owner = team?.event_id ?? team?.eventId;
  if (
    !event ||
    eventFailed ||
    registrationFailed ||
    teamFailed ||
    (owner && owner !== eventId) ||
    (effectiveTeamId && !team) ||
    (!effectiveTeamId && registration && !['NOT_REGISTERED', 'CANCELLED'].includes(registration.status))
  ) {
    return (
      <main className={s.page}>
        <Notice
          title="Could not load your team"
          retry={() => {
            void retryEvent();
            void retryRegistration();
            if (effectiveTeamId) void retryTeam();
          }}
        >
          <p>We couldn’t verify the latest roster. Retry before registering again.</p>
          {back}
        </Notice>
      </main>
    );
  }
  if (!team)
    return (
      <main className={s.page}>
        <Notice title="You are not enrolled in a team for this event.">{back}</Notice>
      </main>
    );

  // Locks and Status
  const lockState = event.lock_state ?? (event.isLocked ? 'MANUALLY_LOCKED' : 'UNLOCKED');
  const isLocked = lockState !== 'UNLOCKED' || ['CANCELLED', 'ARCHIVED', 'COMPLETED'].includes(event.state);

  const isLeader = team?.leader_id === currentUser?.id;
  const minTeamSize = team?.minimum_team_size ?? event.metadata?.minimum_team_size ?? 1;
  const maxTeamSize = team?.maximum_team_size ?? event.metadata?.maximum_team_size;
  const teamStatus = team?.status ?? registration?.status ?? 'UNKNOWN';
  const needed = Math.max(0, minTeamSize - (team?.member_count ?? 0));
  const isBelowMinimum = needed > 0 || team?.below_minimum === true;
  const leaderMustTransfer = isLeader && (team?.member_count ?? 0) > 1;

  const handleLeaveConfirm = () => {
    if (!team) return;
    leaveTeam(team.id, {
      onSuccess: () => {
        setIsLeaveModalOpen(false);
        router.push(`/student/events/${eventId}`);
      },
    });
  };

  const full = !!maxTeamSize && team.member_count >= maxTeamSize;
  const accepting =
    !full &&
    !isLocked &&
    teamStatus !== 'CANCELLED' &&
    event.registrationStatus !== 'CLOSED' &&
    event.registrationStatus !== 'UPCOMING' &&
    !(
      teamStatus === 'REGISTERED' &&
      event.maxParticipants != null &&
      event.participantCount >= event.maxParticipants
    );
  return (
    <main className={s.page}>
      <nav aria-label="Team navigation" className={s.bar}>
        {back}
        <Link className={s.textLink} href="/student/events">
          My events
        </Link>
      </nav>
      <header className={s.teamHero}>
        <EventCover metadata={event.metadata} seed={eventId} />
        <div>
          <div className={s.eyebrow}>
            <Users /> Team hub
          </div>
          <h1>{team.name}</h1>
          <Link href={eventPath}>{event.title}</Link>
        </div>
      </header>
      <div className={s.split}>
        <section className={s.stack}>
          <div className={s.bar} style={{ margin: 0 }}>
            <h2>Team roster</h2>
            <Status value={teamStatus} />
          </div>
          <div className={s.stack} aria-live="polite">
            <div className={s.row}>
              <strong>
                {team.member_count} {team.member_count === 1 ? 'member' : 'members'}
              </strong>
              <small>
                Minimum {minTeamSize}
                {maxTeamSize ? ` · Maximum ${maxTeamSize}` : ''}
              </small>
            </div>
            {maxTeamSize && (
              <div className={s.progress}>
                <span style={{ width: Math.min(100, (team.member_count / maxTeamSize) * 100) + '%' }} />
              </div>
            )}
            {teamStatus === 'WAITLISTED' && (
              <p>
                Your team is on the waitlist
                {registration?.waitlist_position ? ` at position #${registration.waitlist_position}` : ''}. Your
                entry is pending.
              </p>
            )}
            {isBelowMinimum && (
              <p className={s.muted}>
                {needed
                  ? `You need ${needed} more member${needed === 1 ? '' : 's'} to meet the minimum team size.`
                  : 'Your team is below the minimum size.'}
                {teamStatus === 'FORMING' && ' Your registration is pending.'}
              </p>
            )}
            {isLocked && (
              <p className={s.row}>
                <Lock /> The team roster is locked.
              </p>
            )}
          </div>
        </section>
        <aside className={s.side}>
          <div className={s.ticket}>
            <div className={s.ticketTop}>
              <strong>
                <UserPlus />
                {accepting ? 'Invite teammates' : 'Team ID'}
              </strong>
            </div>
            <div className={s.ticketBody}>
              <p className={s.muted}>
                {accepting
                  ? 'Share this ID with teammates. They can choose Join existing team on the event page.'
                  : full
                    ? 'Your team is full.'
                    : 'New members can’t join right now.'}
              </p>
              <code className={s.code}>{team.id}</code>
              <CopyButton teamId={team.id} />
              {accepting && event.registrationEndTime && (
                <small>
                  Join by {dateLabel(event.registrationEndTime)} · {timeLabel(event.registrationEndTime)}
                </small>
              )}
            </div>
          </div>
          <div className={s.fact}>
            <DateTile value={event.startTime} />
            <div>
              <strong>{dateLabel(event.startTime)}</strong>
              <small>
                {timeLabel(event.startTime)}
                {event.locationName && ' · ' + event.locationName}
              </small>
            </div>
          </div>
        </aside>
        <div className={s.content}>
          <ul className={s.panel} aria-label="Team members">
            {team.members?.map((member) => (
              <li className={s.item} key={member.user_id}>
                <span className={s.avatar}>
                  {(member.full_name || 'Member')
                    .split(' ')
                    .slice(0, 2)
                    .map((n) => n.charAt(0))
                    .join('')
                    .toUpperCase()}
                </span>
                <div>
                  <strong>{member.full_name || 'Member'}</strong>
                  {member.user_id === currentUser?.id && <small>You</small>}
                </div>
                {member.user_id === team.leader_id && (
                  <span className={s.row}>
                    <Crown /> Leader
                  </span>
                )}
              </li>
            ))}
            {!team.members?.length && (
              <li>
                Roster unavailable.{' '}
                <button className={s.textLink} onClick={() => void retryTeam()}>
                  Retry
                </button>
              </li>
            )}
          </ul>
          <section>
            <h2>Manage team</h2>
            {leaderMustTransfer && (
              <p className={s.muted}>Transfer leadership to another member before you leave.</p>
            )}
            <div className={s.actions}>
              {leaderMustTransfer && (
                <button className={s.button} onClick={() => setIsTransferModalOpen(true)} disabled={isLocked}>
                  <ArrowLeftRight /> Transfer leadership
                </button>
              )}
              <button
                className={s.danger}
                onClick={() => {
                  resetLeave();
                  setIsLeaveModalOpen(true);
                }}
                disabled={isLocked || leaderMustTransfer || !currentUser}
              >
                <LogOut />
                {isLeader && !leaderMustTransfer ? 'Disband team' : 'Leave team'}
              </button>
            </div>
          </section>
        </div>
      </div>
      {isTransferModalOpen && leaderMustTransfer && !isLocked && (
        <TransferLeadershipModal
          eventId={eventId}
          team={team}
          isOpen
          onClose={() => setIsTransferModalOpen(false)}
        />
      )}
      <Modal
        isOpen={isLeaveModalOpen}
        onClose={() => !isLeaving && setIsLeaveModalOpen(false)}
        title={isLeader ? 'Disband team?' : 'Leave team?'}
      >
        <div className={s.stack} style={{ padding: 24 }}>
          <p>
            {isLeader
              ? 'Leaving will disband your team and cancel your entry.'
              : `You’ll give up your place on ${team.name}.`}
          </p>
          {leaveError && <p role="alert">{leaveError.message}</p>}
          <div className={s.actions}>
            <button className={s.button} onClick={() => setIsLeaveModalOpen(false)} disabled={isLeaving}>
              Cancel
            </button>
            <button
              className={s.danger}
              onClick={handleLeaveConfirm}
              disabled={isLeaving || leaderMustTransfer || isLocked}
            >
              {isLeaving ? 'Processing…' : isLeader ? 'Disband team' : 'Leave team'}
            </button>
          </div>
        </div>
      </Modal>
    </main>
  );
}
