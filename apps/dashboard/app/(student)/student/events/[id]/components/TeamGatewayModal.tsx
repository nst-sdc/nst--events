'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, UserPlus, Users } from 'lucide-react';
import { useCreateTeam, useJoinTeam, type Team } from '../../../../../../hooks/useTeams';
import { useEventFormFields } from '../../../../../../hooks/useEventFormFields';
import { useProfileValues } from '../../../../../../hooks/useProfileValues';
import { validateFormResponses, toResponsePayload } from '../../../../../../lib/form-utils';
import { DynamicFieldInput } from '../../../../../../components/forms/DynamicFieldInput';
import { Modal } from '../../../../../../components/ui/Modal';
import { useCurrentUser } from '../../../../../../hooks/useCurrentUser';
import { isAdministratorAccount } from '../../../../../../lib/auth-helpers';
import { apiClient, type ApiError } from '../../../../../../lib/api';

interface TeamGatewayModalProps {
  eventId: string;
  isOpen: boolean;
  onClose: () => void;
  isTeamCapacityFull?: boolean;
  isParticipantCapacityFull?: boolean;
  minimumTeamSize?: number;
  maximumTeamSize?: number;
  registrationClosed?: boolean;
  alreadyRegistered?: boolean;
  statusUnavailable?: boolean;
}

const titles = {
  GATEWAY: 'Team registration',
  CREATE: 'Create team',
  JOIN: 'Join team',
  CONFIRM_JOIN: 'Join team',
};

const inputClass = 'w-full rounded-xl border border-slate-300 dark:border-white/20 bg-white dark:bg-[#0B101D] px-4 py-3 text-base focus-visible:outline-2 focus-visible:outline-blue-500';
const primary = 'flex-1 rounded-xl bg-[#0057FF] px-4 py-3 font-semibold text-sm text-white hover:bg-[#0042c7] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
const secondary = 'rounded-xl border border-slate-300 dark:border-white/20 px-5 py-3 font-semibold text-sm hover:bg-slate-100 dark:hover:bg-white/5 disabled:opacity-50 cursor-pointer';

export function TeamGatewayModal(props: TeamGatewayModalProps) {
  return props.isOpen ? <TeamRegistration key={props.eventId} {...props} /> : null;
}

function TeamRegistration({
  eventId, onClose, isTeamCapacityFull, isParticipantCapacityFull,
  minimumTeamSize = 1, maximumTeamSize, registrationClosed, alreadyRegistered, statusUnavailable,
}: TeamGatewayModalProps) {
  const router = useRouter();
  const [view, setView] = useState<keyof typeof titles>('GATEWAY');
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [selected, setSelected] = useState<Team | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fields = useEventFormFields(eventId);
  const { data: profile } = useProfileValues();
  const { data: user } = useCurrentUser();
  const create = useCreateTeam(eventId);
  const join = useJoinTeam(eventId);
  const busy = verifying || create.isPending || join.isPending;
  const restricted = isAdministratorAccount(user);
  const creating = view === 'CREATE';
  const confirming = view === 'CONFIRM_JOIN';
  const participantBlocked = isParticipantCapacityFull && selected?.status === 'REGISTERED';
  const unavailable = fields.isLoading || fields.isError || !fields.data;
  const values: Record<string, string> = {};
  for (const field of fields.data ?? []) {
    const id = field.fieldDefinitionId;
    values[id] = answers[id] ?? profile?.find(p => p.fieldDefinitionId === id)?.value ?? '';
  }

  function changeView(next: keyof typeof titles) {
    setError('');
    setErrors({});
    setView(next);
  }

  async function verify() {
    const id = identifier.trim();
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      setError('Invalid team ID. Paste the full ID from your team leader.');
      return;
    }
    setError('');
    setVerifying(true);
    try {
      const team = await apiClient<Team>(`/v1/teams/${id}?eventId=${eventId}`);
      if (!team?.id || team.id.toLowerCase() !== id.toLowerCase()) return setError('Team not found.');
      if ((team.event_id ?? team.eventId) !== eventId) return setError('This team does not belong to this event.');
      if (team.status === 'CANCELLED') return setError('This team is no longer accepting members.');
      const limit = team.maximum_team_size ?? maximumTeamSize;
      if (limit && team.member_count >= limit) return setError('This team is full.');
      setSelected(team);
      changeView('CONFIRM_JOIN');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify this team. Please try again.');
    } finally {
      setVerifying(false);
    }
  }

  function submit() {
    if (busy || restricted || registrationClosed) return;
    if (view === 'JOIN') return void verify();
    if (unavailable || (!creating && !selected) || (confirming && participantBlocked)) return;
    const length = Array.from(name.trim()).length;
    if (creating && (length < 3 || length > 50)) {
      return setError('Use 3 to 50 characters for the team name.');
    }
    const validation = validateFormResponses(fields.data, values);
    setErrors(validation.errors);
    if (!validation.isValid) return setError('Check the highlighted fields.');
    setError('');
    const responses = fields.data?.length ? toResponsePayload(values) : undefined;
    const callbacks = {
      onSuccess: () => {
        onClose();
        router.push(`/student/events/${eventId}/team`);
      },
      onError: (err: Error) => {
        const code = (err as ApiError).data?.code;
        setError(code === 'TEAM_NAME_TAKEN' ? 'This team name is already taken for this event.' :
          err.message || 'Could not save your registration. Please try again.');
      },
    };
    if (creating) create.mutate({ name: name.trim(), responses }, callbacks);
    else if (selected) join.mutate({ teamId: selected.id, eventId, responses }, callbacks);
  }

  return (
    <Modal isOpen onClose={() => { if (!busy) onClose(); }} title={restricted ? 'ACCESS RESTRICTED' : titles[view]}>
      <div className="space-y-5 px-5 py-5 sm:px-6 text-sm leading-relaxed">
        {alreadyRegistered ? (
          <p role="status">Your registration is saved. You can open the team hub from this event.</p>
        ) : statusUnavailable ? (
          <p role="alert">We couldn’t verify your registration. Close this dialog and retry the status check before submitting again.</p>
        ) : restricted || registrationClosed ? (
          <p role="alert">{restricted ? 'Administrator accounts cannot register for events or join teams.' : 'Registration has closed for this event.'}</p>
        ) : view === 'GATEWAY' ? (
          <>
            <p className="text-slate-600 dark:text-slate-300">
              {minimumTeamSize > 1
                ? `Your team needs at least ${minimumTeamSize} members, including the leader, to qualify for registration.`
                : 'Create a team or join one with a team ID.'}
              {maximumTeamSize && ` Each team can have up to ${maximumTeamSize} members.`}
            </p>
            {(isParticipantCapacityFull || isTeamCapacityFull) && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-400/10 text-amber-900 dark:text-amber-200">
                <strong>{isParticipantCapacityFull ? 'PARTICIPANT CAPACITY REACHED' : 'TEAM CAPACITY REACHED'}</strong>
                <p>New teams can still form. If capacity is full when they qualify, they join the waitlist.
                  {isParticipantCapacityFull && ' Registered teams cannot add more members right now.'}</p>
              </div>
            )}
            {(['CREATE', 'JOIN'] as const).map(action => (
              <button key={action} type="button" onClick={() => changeView(action)}
                className="flex w-full items-center gap-3 rounded-2xl border border-slate-200 dark:border-white/15 p-4 text-left hover:border-blue-500 dark:hover:border-blue-400 cursor-pointer">
                <span className="rounded-xl bg-blue-50 dark:bg-blue-500/15 p-3 text-blue-600 dark:text-blue-300">
                  {action === 'CREATE' ? <UserPlus size={20} /> : <Users size={20} />}
                </span>
                <span className="flex-1">
                  <strong className="block text-base">{action === 'CREATE' ? 'Create a team' : 'Join existing team'}</strong>
                  <span className="text-slate-600 dark:text-slate-400 text-xs">
                    {action === 'JOIN' ? 'Enter the team ID shared by your team leader' : 'You’ll lead the team and get an ID to share.'}
                  </span>
                </span>
                <ArrowRight size={17} />
              </button>
            ))}
          </>
        ) : (
          <form noValidate className="space-y-5" onSubmit={e => { e.preventDefault(); submit(); }} aria-busy={busy}>
            {creating ? (
              <label className="block space-y-2">
                <span className="block font-semibold">Team name</span>
                <input autoFocus required className={inputClass} placeholder="Enter a team name" value={name}
                  disabled={busy} onChange={e => { setName(e.target.value); setError(''); }} />
                <span className="block text-xs text-slate-600 dark:text-slate-400">Use 3 to 50 characters. You’ll get a separate team ID to share.</span>
              </label>
            ) : confirming && selected ? (
              <div className="rounded-xl bg-slate-100 dark:bg-white/5 p-4">
                <div className="text-xs text-blue-600 dark:text-blue-300 font-semibold">Verified team</div>
                <strong className="text-lg break-words">{selected.name}</strong>
                <p>{selected.leader_name} · {selected.member_count} {selected.member_count === 1 ? 'member' : 'members'} · {selected.status}</p>
                <code className="break-all text-xs">{selected.id}</code>
                {participantBlocked && <p role="alert">Participant capacity is full. Registered teams cannot add members.</p>}
              </div>
            ) : (
              <label className="block space-y-2">
                <span className="block font-semibold">Team ID</span>
                <input autoFocus required className={inputClass} placeholder="Paste your team ID" value={identifier}
                  disabled={busy} onChange={e => { setIdentifier(e.target.value); setError(''); }} />
              </label>
            )}
            {(creating || confirming) && (
              fields.isError ? (
                <div role="alert">Could not load registration questions. <button type="button" className="underline" onClick={() => void fields.refetch()}>Retry</button></div>
              ) : unavailable ? <p role="status">Loading registration questions…</p> :
              !!fields.data?.length && (
                <div className="space-y-4">
                  <h3 className="text-xs font-semibold">{creating ? 'Registration details' : 'Your registration details'}</h3>
                  {fields.data.map(field => {
                    const id = field.fieldDefinitionId;
                    return <DynamicFieldInput key={id} field={field} value={values[id]} disabled={busy}
                      isPrefilled={!!values[id] && answers[id] === undefined} error={errors[id]}
                      onChange={value => {
                        setAnswers(prev => ({ ...prev, [id]: value }));
                        setErrors(prev => ({ ...prev, [id]: '' }));
                        setError('');
                      }} />;
                  })}
                </div>
              )
            )}
            {error && <div role="alert" className="rounded-xl bg-red-50 dark:bg-red-400/10 text-red-700 dark:text-red-300 p-3">
              <strong className="block text-xs">{view === 'JOIN' ? 'Verification error' : 'Validation notice'}</strong>
              <span>{error}</span>
            </div>}
            <div className="flex flex-col-reverse sm:flex-row gap-3">
              <button type="button" className={secondary} disabled={busy} onClick={() => changeView(confirming ? 'JOIN' : 'GATEWAY')}>Back</button>
              <button type="submit" className={primary}
                disabled={busy || (view === 'JOIN' ? !identifier.trim() : unavailable || (creating ? !name.trim() : participantBlocked))}>
                {busy ? 'Please wait…' : creating ? 'Confirm and create' : confirming ? 'Confirm and join' : 'Verify team ID'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
