'use client';
/* eslint-disable @typescript-eslint/no-explicit-any */

import React, { useState, useMemo } from 'react';
import { useCreateTeam, useJoinTeam, Team } from '../../../../../../hooks/useTeams';
import { useEventFormFields } from '../../../../../../hooks/useEventFormFields';
import { useProfileValues, ProfileValue } from '../../../../../../hooks/useProfileValues';
import { validateFormResponses, toResponsePayload, isFieldValueEmpty } from '../../../../../../lib/form-utils';
import { DynamicFieldInput } from '../../../../../../components/forms/DynamicFieldInput';
import { Modal } from '../../../../../../components/ui/Modal';
import { useRouter } from 'next/navigation';
import { Users, UserPlus, ArrowRight, AlertCircle } from 'lucide-react';
import { useCurrentUser } from '../../../../../../hooks/useCurrentUser';
import { isAdministratorAccount } from '../../../../../../lib/auth-helpers';
import { apiClient } from '../../../../../../lib/api';

interface TeamGatewayModalProps {
  eventId: string;
  isOpen: boolean;
  onClose: () => void;
  isTeamCapacityFull?: boolean;
  isParticipantCapacityFull?: boolean;
}

export function TeamGatewayModal({ 
  eventId, 
  isOpen, 
  onClose,
  isTeamCapacityFull = false,
  isParticipantCapacityFull = false
}: TeamGatewayModalProps) {
  const router = useRouter();
  const [view, setView] = useState<'GATEWAY' | 'CREATE' | 'JOIN' | 'CONFIRM_JOIN'>('GATEWAY');
  
  const [teamName, setTeamName] = useState('');
  const [teamNameError, setTeamNameError] = useState<string | null>(null);
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);

  // Squad Identifier Join state
  const [squadIdInput, setSquadIdInput] = useState('');
  const [squadIdError, setSquadIdError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  // Questionnaire state
  const { data: eventFormFields, isLoading: isLoadingFields, isError: isErrorFields } = useEventFormFields(eventId);
  const { data: profileValues } = useProfileValues();

  const [formResponses, setFormResponses] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [registrationError, setRegistrationError] = useState<string | null>(null);

  const { mutate: createTeam, isPending: isCreating } = useCreateTeam(eventId);
  const { mutate: joinTeam, isPending: isJoining } = useJoinTeam(eventId);
  
  const { data: currentUser } = useCurrentUser();
  const isAdmin = isAdministratorAccount(currentUser);

  // Pre-fill profile values derived synchronously via useMemo
  const preFilledFields = useMemo(() => {
    if (!isOpen || !eventFormFields || !profileValues) return {};
    const preFilled: Record<string, string> = {};
    eventFormFields.forEach((f) => {
      const profileMatch = profileValues.find((p: ProfileValue) => p.fieldDefinitionId === f.fieldDefinitionId);
      if (profileMatch && profileMatch.value) {
        preFilled[f.fieldDefinitionId] = profileMatch.value;
      }
    });
    return preFilled;
  }, [isOpen, eventFormFields, profileValues]);

  // Combined active responses: user-entered responses take precedence over pre-filled values
  const effectiveResponses = useMemo(() => {
    return { ...preFilledFields, ...formResponses };
  }, [preFilledFields, formResponses]);

  const handleVerifySquadId = async () => {
    if (isAdmin) {
      setSquadIdError('Administrator accounts cannot register for events or join squads.');
      return;
    }
    if (isParticipantCapacityFull) {
      setSquadIdError('Event participant capacity is full.');
      return;
    }

    const trimmed = squadIdInput.trim();
    if (!trimmed) {
      setSquadIdError('Squad Identifier is required.');
      return;
    }

    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(trimmed)) {
      setSquadIdError('Invalid Squad Identifier format (must be a valid UUID).');
      return;
    }

    setSquadIdError(null);
    setRegistrationError(null);
    setIsVerifying(true);

    try {
      const team = await apiClient<Team>(`/v1/teams/${trimmed}?eventId=${eventId}`);
      if (!team || !team.id) {
        setSquadIdError('Squad not found.');
        return;
      }
      if (team.event_id && team.event_id !== eventId) {
        setSquadIdError('This squad does not belong to this event.');
        return;
      }
      if (team.status === 'CANCELLED') {
        setSquadIdError('This squad is no longer accepting members.');
        return;
      }
      if (team.maximum_team_size && team.member_count >= team.maximum_team_size) {
        setSquadIdError('This squad is full.');
        return;
      }

      setSelectedTeam(team);
      setView('CONFIRM_JOIN');
    } catch (err: any) {
      const msg = err?.data?.detail || err?.data?.message || err?.message || 'Squad not found or invalid.';
      if (msg.includes('belong') || msg.includes('does not belong')) {
        setSquadIdError('This squad does not belong to this event.');
      } else if (msg.includes('full') || msg.includes('capacity')) {
        setSquadIdError('This squad is full.');
      } else if (msg.includes('cancelled') || msg.includes('CANCELLED')) {
        setSquadIdError('This squad is no longer accepting members.');
      } else if (msg.includes('already a member') || msg.includes('already part')) {
        setSquadIdError('You are already part of another squad for this event.');
      } else if (msg.includes('not found') || msg.includes('NotFoundError')) {
        setSquadIdError('Squad not found.');
      } else {
        setSquadIdError(msg);
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleFieldResponseChange = (fieldDefId: string, value: string) => {
    setFormResponses((prev) => ({ ...prev, [fieldDefId]: value }));
    if (fieldErrors[fieldDefId]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[fieldDefId];
        return next;
      });
    }
    if (registrationError) {
      setRegistrationError(null);
    }
  };

  const handleCreate = () => {
    if (isAdmin) {
      setRegistrationError('Administrator accounts cannot register for events or squads.');
      return;
    }
    if (isParticipantCapacityFull) {
      setRegistrationError('Event participant capacity is full.');
      return;
    }
    if (!teamName.trim()) {
      setTeamNameError('Squad name is required.');
      return;
    }

    // Validate registration questionnaire responses if configured
    if (eventFormFields && eventFormFields.length > 0) {
      const validation = validateFormResponses(eventFormFields, effectiveResponses);
      if (!validation.isValid) {
        setFieldErrors(validation.errors);
        const firstMissing = eventFormFields.find(
          (f) => f.isRequired && isFieldValueEmpty(effectiveResponses[f.fieldDefinitionId])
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

    const responses = eventFormFields && eventFormFields.length > 0 ? toResponsePayload(effectiveResponses) : undefined;

    createTeam({ name: teamName.trim(), responses }, {
      onSuccess: () => {
        onClose();
        router.push(`/student/events/${eventId}/team`);
      },
      onError: (err: any) => {
        if (err.status === 409 || err.message?.includes('TEAM_NAME_TAKEN') || err.message?.includes('taken')) {
          setTeamNameError('This team name is already taken for this event.');
        } else {
          setRegistrationError(err.message || 'Failed to create team. Please try again.');
        }
      }
    });
  };

  const handleJoin = () => {
    if (isAdmin) {
      setRegistrationError('Administrator accounts cannot register for events or squads.');
      return;
    }
    if (isParticipantCapacityFull) {
      setRegistrationError('Event participant capacity is full.');
      return;
    }
    if (!selectedTeam) return;

    // Validate registration questionnaire responses if configured
    if (eventFormFields && eventFormFields.length > 0) {
      const validation = validateFormResponses(eventFormFields, effectiveResponses);
      if (!validation.isValid) {
        setFieldErrors(validation.errors);
        const firstMissing = eventFormFields.find(
          (f) => f.isRequired && isFieldValueEmpty(effectiveResponses[f.fieldDefinitionId])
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

    const responses = eventFormFields && eventFormFields.length > 0 ? toResponsePayload(effectiveResponses) : undefined;

    joinTeam({ teamId: selectedTeam.id, eventId, responses }, {
      onSuccess: () => {
        onClose();
        router.push(`/student/events/${eventId}/team`);
      },
      onError: (err: any) => {
        setRegistrationError(err.message || 'Failed to join team. Please try again.');
      }
    });
  };

  const reset = () => {
    setView('GATEWAY');
    setTeamName('');
    setTeamNameError(null);
    setSelectedTeam(null);
    setSquadIdInput('');
    setSquadIdError(null);
    setIsVerifying(false);
    setFormResponses({});
    setFieldErrors({});
    setRegistrationError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  if (!isOpen) return null;

  if (isAdmin) {
    return (
      <Modal isOpen={isOpen} onClose={handleClose} title="ACCESS RESTRICTED">
        <div className="p-6 pt-2 font-mono text-center">
          <div className="text-[#FF3B30] font-bold text-sm tracking-wider mb-2">ADMINISTRATOR ACCOUNT</div>
          <p className="text-[#a0a4b8] text-xs leading-relaxed mb-6 font-sans">
            Administrator accounts cannot register for events or join squads. Please use an eligible student account.
          </p>
          <button onClick={handleClose} className="ed-cta-btn w-full">
            DISMISS
          </button>
        </div>
      </Modal>
    );
  }

  const hasQuestions = eventFormFields && eventFormFields.length > 0;

  return (
    <Modal 
      isOpen={isOpen} 
      onClose={handleClose} 
      title={view === 'CREATE' ? 'CREATE SQUAD' : view === 'JOIN' ? 'JOIN SQUAD' : view === 'CONFIRM_JOIN' ? 'ENLIST IN SQUAD' : 'TEAM REGISTRATION'}
      maxWidth={hasQuestions && (view === 'CREATE' || view === 'CONFIRM_JOIN') ? 'max-w-xl' : 'max-w-lg'}
    >
      <div className="p-6 pt-2 font-sans">
        
        {view === 'GATEWAY' && (
          <div className="space-y-4">
            {isParticipantCapacityFull && (
              <div className="p-4 bg-[#FF3B30]/10 border-2 border-[#FF3B30] shadow-[3px_3px_0px_#FF3B30] flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-[#FF3B30] shrink-0 mt-0.5" />
                <div>
                  <div className="font-mono text-[11px] font-bold text-[#FF3B30] uppercase tracking-wider mb-1">
                    PARTICIPANT CAPACITY REACHED
                  </div>
                  <div className="font-mono text-xs text-zinc-900 dark:text-white leading-relaxed">
                    This event has reached its maximum participant limit. Squad creation and joining are currently disabled.
                  </div>
                </div>
              </div>
            )}
            {isTeamCapacityFull && !isParticipantCapacityFull && (
              <div className="p-4 bg-[#0057FF]/10 border-2 border-[#0057FF] shadow-[3px_3px_0px_#0057FF] flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-[#0057FF] shrink-0 mt-0.5" />
                <div>
                  <div className="font-mono text-[11px] font-bold text-[#0057FF] uppercase tracking-wider mb-1">
                    TEAM CAPACITY REACHED
                  </div>
                  <div className="font-mono text-xs text-zinc-900 dark:text-white leading-relaxed">
                    Maximum registered teams reached. New squads will enter the waitlist queue, but you can still join existing squads with open spots.
                  </div>
                </div>
              </div>
            )}
            <p className="font-mono text-xs text-zinc-600 dark:text-[#a0a4b8] mb-6 leading-relaxed">
              This event operates under squad registration. Form a new team as leader or enlist in an existing roster.
            </p>
            
            <button
              disabled={isParticipantCapacityFull}
              onClick={() => {
                if (isParticipantCapacityFull) {
                  setRegistrationError('Event participant capacity is full.');
                  return;
                }
                setRegistrationError(null);
                setFieldErrors({});
                setView('CREATE');
              }}
              className={`w-full flex items-center justify-between p-5 bg-white dark:bg-[#0e1017] border-2 ${
                isParticipantCapacityFull ? 'border-zinc-200 dark:border-white/10 opacity-50 cursor-not-allowed' : 'border-black/15 dark:border-white/15 hover:border-[#0057FF] cursor-pointer'
              } transition-all shadow-[4px_4px_0px_#0A0D14] dark:shadow-[4px_4px_0px_#000000] group text-left`}
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-[#0057FF] text-white flex items-center justify-center border-2 border-black">
                  <UserPlus className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-black text-sm uppercase text-zinc-900 dark:text-[#F5F5F2] group-hover:text-[#0057FF] transition-colors" style={{ fontFamily: "'Syne', sans-serif" }}>
                    Create a Squad
                  </div>
                  <div className="font-mono text-[11px] text-zinc-500 dark:text-[#a0a4b8] uppercase tracking-wider mt-0.5">
                    {isTeamCapacityFull ? 'Waitlist only (Team capacity reached)' : 'You will be appointed team leader'}
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-zinc-400 dark:text-[#a0a4b8] group-hover:text-black dark:group-hover:text-white group-hover:translate-x-1 transition-all" />
            </button>

            <button
              disabled={isParticipantCapacityFull}
              onClick={() => {
                if (isParticipantCapacityFull) {
                  setRegistrationError('Event participant capacity is full.');
                  return;
                }
                setRegistrationError(null);
                setFieldErrors({});
                setView('JOIN');
              }}
              className={`w-full flex items-center justify-between p-5 bg-white dark:bg-[#0e1017] border-2 ${
                isParticipantCapacityFull ? 'border-zinc-200 dark:border-white/10 opacity-50 cursor-not-allowed' : 'border-black/15 dark:border-white/15 hover:border-[#0057FF] cursor-pointer'
              } transition-all shadow-[4px_4px_0px_#0A0D14] dark:shadow-[4px_4px_0px_#000000] group text-left`}
            >
              <div className="flex items-center gap-4">
                <div className="w-12 h-12 bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-white flex items-center justify-center border-2 border-zinc-300 dark:border-white/20">
                  <Users className="w-5 h-5" />
                </div>
                <div>
                  <div className="font-black text-sm uppercase text-zinc-900 dark:text-[#F5F5F2] group-hover:text-[#0057FF] transition-colors" style={{ fontFamily: "'Syne', sans-serif" }}>
                    Join Existing Squad
                  </div>
                  <div className="font-mono text-[11px] text-zinc-500 dark:text-[#a0a4b8] uppercase tracking-wider mt-0.5">
                    Enter the Squad Identifier shared by your team leader
                  </div>
                </div>
              </div>
              <ArrowRight className="w-4 h-4 text-zinc-400 dark:text-[#a0a4b8] group-hover:text-black dark:group-hover:text-white group-hover:translate-x-1 transition-all" />
            </button>
          </div>
        )}

        {view === 'CREATE' && (
          <div>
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

            <div className="mb-6">
              <label className="block text-xs font-mono font-bold tracking-widest uppercase text-zinc-900 dark:text-[#F5F5F2] mb-2">
                Squad Name *
              </label>
              <input
                type="text"
                value={teamName}
                onChange={(e) => {
                  setTeamName(e.target.value);
                  setTeamNameError(null);
                }}
                placeholder="Enter squad identifier..."
                className={`w-full p-3.5 border-2 text-sm font-mono bg-white dark:bg-[#0e1017] text-zinc-900 dark:text-[#F5F5F2] focus:outline-none transition-colors ${
                  teamNameError ? 'border-[#FF3B30] bg-[#FF3B30]/10' : 'border-black/20 dark:border-white/20 focus:border-[#0057FF]'
                }`}
                autoFocus
              />
              {teamNameError && (
                <div className="font-mono text-xs text-[#FF3B30] font-bold mt-2 uppercase tracking-wide">
                  {teamNameError}
                </div>
              )}
            </div>

            {/* QUESTIONNAIRE SECTION (if configured) */}
            {isLoadingFields && (
              <div className="mb-6 p-4 border border-dashed border-zinc-300 dark:border-white/20 flex items-center justify-center gap-3 text-xs font-mono text-zinc-600 dark:text-[#a0a4b8]">
                <div className="w-4 h-4 border-2 border-[#0057FF] border-t-transparent rounded-full animate-spin" />
                <span>Loading registration questionnaire...</span>
              </div>
            )}

            {isErrorFields && (
              <div className="mb-6 p-3 bg-[#FF3B30]/10 border border-[#FF3B30] font-mono text-xs text-[#FF3B30]">
                Failed to load registration questionnaire. You can still proceed with squad creation.
              </div>
            )}

            {hasQuestions && (
              <div className="mb-6 space-y-4">
                <div className="border-b-2 border-zinc-200 dark:border-white/20 pb-2">
                  <div className="font-mono text-xs font-bold text-[#0057FF] dark:text-[#00E5FF] tracking-wider uppercase">
                    REQUIRED REGISTRATION DETAILS
                  </div>
                  <div className="font-mono text-[11px] text-zinc-600 dark:text-[#a0a4b8] mt-0.5">
                    Please provide these details for your team leader registration pass.
                  </div>
                </div>
                <div className="space-y-4">
                  {eventFormFields.map((field) => (
                    <DynamicFieldInput
                      key={field.fieldDefinitionId}
                      field={field}
                      value={effectiveResponses[field.fieldDefinitionId] || ''}
                      onChange={(val) => handleFieldResponseChange(field.fieldDefinitionId, val)}
                      disabled={isCreating}
                      error={fieldErrors[field.fieldDefinitionId]}
                      isPrefilled={!!preFilledFields[field.fieldDefinitionId] && formResponses[field.fieldDefinitionId] === undefined}
                    />
                  ))}
                </div>
              </div>
            )}
            
            <div className="flex flex-col sm:flex-row gap-3">
              <button 
                onClick={() => {
                  setRegistrationError(null);
                  setFieldErrors({});
                  setView('GATEWAY');
                }}
                disabled={isCreating}
                className="w-full sm:w-auto px-5 py-3 border-2 border-black/20 dark:border-white/20 text-zinc-700 dark:text-[#a0a4b8] hover:text-black dark:hover:text-white hover:border-black dark:hover:border-white font-mono font-bold text-xs tracking-widest uppercase transition-all"
              >
                Back
              </button>
              <button 
                onClick={handleCreate}
                disabled={!teamName.trim() || isCreating}
                className="w-full sm:flex-1 px-6 py-3 bg-[#0057FF] text-white font-mono font-bold text-xs tracking-widest hover:bg-[#0042c7] border-2 border-[#0057FF] shadow-[4px_4px_0px_#0A0D14] dark:shadow-[4px_4px_0px_#000] uppercase disabled:opacity-50 transition-all"
              >
                {isCreating ? 'Creating Squad...' : 'Confirm & Create Squad ↗'}
              </button>
            </div>
          </div>
        )}

        {view === 'JOIN' && (
          <div className="space-y-6">
            {squadIdError && (
              <div className="p-4 bg-[#FF3B30]/10 border-2 border-[#FF3B30] shadow-[3px_3px_0px_#FF3B30] flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-[#FF3B30] shrink-0 mt-0.5" />
                <div>
                  <div className="font-mono text-[11px] font-bold text-[#FF3B30] uppercase tracking-wider mb-1">
                    VERIFICATION ERROR
                  </div>
                  <div className="font-mono text-xs text-zinc-900 dark:text-white leading-relaxed">
                    {squadIdError}
                  </div>
                </div>
              </div>
            )}

            <div>
              <div className="font-mono text-xs text-zinc-600 dark:text-[#a0a4b8] leading-relaxed mb-4">
                Enter the Squad Identifier shared by your team leader or squad mate to enlist in their roster.
              </div>

              <label className="block text-xs font-mono font-bold tracking-widest uppercase text-zinc-900 dark:text-[#F5F5F2] mb-2">
                Squad Identifier *
              </label>
              <input
                type="text"
                value={squadIdInput}
                onChange={(e) => {
                  setSquadIdInput(e.target.value);
                  setSquadIdError(null);
                }}
                placeholder="Paste your Team ID here"
                className={`w-full p-3.5 border-2 text-sm font-mono bg-white dark:bg-[#0e1017] text-zinc-900 dark:text-[#F5F5F2] focus:outline-none transition-colors ${
                  squadIdError ? 'border-[#FF3B30] bg-[#FF3B30]/10' : 'border-black/20 dark:border-white/20 focus:border-[#0057FF]'
                }`}
                disabled={isVerifying}
                autoFocus
              />
              <div className="font-mono text-[11px] text-zinc-500 dark:text-[#a0a4b8] mt-2">
                Format: 36-character Squad UUID (e.g. 12345678-abcd-1234-abcd-123456789abc)
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <button 
                onClick={() => {
                  setSquadIdError(null);
                  setView('GATEWAY');
                }}
                disabled={isVerifying}
                className="w-full sm:w-auto px-5 py-3 border-2 border-black/20 dark:border-white/20 text-zinc-700 dark:text-[#a0a4b8] hover:text-black dark:hover:text-white hover:border-black dark:hover:border-white font-mono font-bold text-xs tracking-widest uppercase transition-all"
              >
                Back
              </button>
              <button 
                onClick={handleVerifySquadId}
                disabled={!squadIdInput.trim() || isVerifying}
                className="w-full sm:flex-1 px-6 py-3 bg-[#0057FF] text-white font-mono font-bold text-xs tracking-widest hover:bg-[#0042c7] border-2 border-[#0057FF] shadow-[4px_4px_0px_#0A0D14] dark:shadow-[4px_4px_0px_#000] uppercase disabled:opacity-50 transition-all flex items-center justify-center gap-2"
              >
                {isVerifying ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Verifying Squad ID...</span>
                  </>
                ) : (
                  <span>VERIFY SQUAD ID ↗</span>
                )}
              </button>
            </div>
          </div>
        )}

        {view === 'CONFIRM_JOIN' && selectedTeam && (
          <div>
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

            <div className="p-4 bg-zinc-50 dark:bg-[#0e1017] border-2 border-black/15 dark:border-white/15 mb-6 shadow-[3px_3px_0px_#0A0D14] dark:shadow-[3px_3px_0px_#000] space-y-2">
              <div className="font-mono text-[10px] text-zinc-500 dark:text-[#a0a4b8] uppercase tracking-widest">
                VERIFIED SQUAD
              </div>
              <div className="text-xl font-black text-zinc-900 dark:text-[#F5F5F2] uppercase" style={{ fontFamily: "'Syne', sans-serif" }}>
                {selectedTeam.name}
              </div>
              <div className="flex flex-col gap-1.5 font-mono text-xs text-zinc-600 dark:text-[#a0a4b8] pt-2 border-t border-black/10 dark:border-white/10">
                <div>
                  <span className="text-[10px] uppercase text-zinc-400 dark:text-zinc-500">Squad ID: </span>
                  <span className="text-zinc-900 dark:text-zinc-200 font-bold select-all break-all">{selectedTeam.id}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-zinc-400 dark:text-zinc-500">Leader: </span>
                  <span className="text-[#0057FF] dark:text-[#00E5FF] font-semibold">{selectedTeam.leader_name}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-zinc-400 dark:text-zinc-500">Roster: </span>
                  <span className="text-zinc-900 dark:text-zinc-200 font-semibold">
                    {selectedTeam.member_count} {selectedTeam.maximum_team_size ? `/ ${selectedTeam.maximum_team_size}` : ''} Members
                  </span>
                </div>
              </div>
            </div>

            {/* QUESTIONNAIRE SECTION (if configured) */}
            {isLoadingFields && (
              <div className="mb-6 p-4 border border-dashed border-zinc-300 dark:border-white/20 flex items-center justify-center gap-3 text-xs font-mono text-zinc-600 dark:text-[#a0a4b8]">
                <div className="w-4 h-4 border-2 border-[#0057FF] border-t-transparent rounded-full animate-spin" />
                <span>Loading registration questionnaire...</span>
              </div>
            )}

            {isErrorFields && (
              <div className="mb-6 p-3 bg-[#FF3B30]/10 border border-[#FF3B30] font-mono text-xs text-[#FF3B30]">
                Failed to load registration questionnaire. You can still proceed with squad enlistment.
              </div>
            )}

            {hasQuestions && (
              <div className="mb-6 space-y-4">
                <div className="border-b-2 border-zinc-200 dark:border-white/20 pb-2">
                  <div className="font-mono text-xs font-bold text-[#0057FF] dark:text-[#00E5FF] tracking-wider uppercase">
                    YOUR REGISTRATION DETAILS
                  </div>
                  <div className="font-mono text-[11px] text-zinc-600 dark:text-[#a0a4b8] mt-0.5">
                    Please complete your questionnaire responses to join this squad.
                  </div>
                </div>
                <div className="space-y-4">
                  {eventFormFields.map((field) => (
                    <DynamicFieldInput
                      key={field.fieldDefinitionId}
                      field={field}
                      value={effectiveResponses[field.fieldDefinitionId] || ''}
                      onChange={(val) => handleFieldResponseChange(field.fieldDefinitionId, val)}
                      disabled={isJoining}
                      error={fieldErrors[field.fieldDefinitionId]}
                      isPrefilled={!!preFilledFields[field.fieldDefinitionId] && formResponses[field.fieldDefinitionId] === undefined}
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <button 
                onClick={() => {
                  setRegistrationError(null);
                  setFieldErrors({});
                  setView('JOIN');
                }}
                disabled={isJoining}
                className="w-full sm:w-auto px-5 py-3 border-2 border-black/20 dark:border-white/20 text-zinc-700 dark:text-[#a0a4b8] hover:text-black dark:hover:text-white hover:border-black dark:hover:border-white font-mono font-bold text-xs tracking-widest uppercase transition-all"
              >
                Back
              </button>
              <button 
                onClick={handleJoin}
                disabled={isJoining}
                className="w-full sm:flex-1 px-6 py-3 bg-[#0057FF] text-white font-mono font-bold text-xs tracking-widest hover:bg-[#0042c7] border-2 border-[#0057FF] shadow-[4px_4px_0px_#0A0D14] dark:shadow-[4px_4px_0px_#000] uppercase disabled:opacity-50 transition-all"
              >
                {isJoining ? 'Joining Squad...' : 'Confirm Squad Enlistment ↗'}
              </button>
            </div>
          </div>
        )}

      </div>
    </Modal>
  );
}
