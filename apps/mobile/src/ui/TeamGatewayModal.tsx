import React, { useState, useEffect, useMemo } from 'react';
import { View, Modal, ScrollView, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppTheme } from '../store/theme-store';
import { Title, Body, MonoLabel, Mono } from './core/Typography';
import { Button } from './Button';
import { TextField } from './core/TextField';
import { DynamicFieldInput } from './DynamicFieldInput';
import { StatusBadge } from './core/StatusBadge';
import { ActivityIndicator } from './core/ActivityIndicator';
import { useTeams, Team } from '../hooks/use-teams';
import { apiClient } from '../infrastructure/api';
import { useEventFormFields } from '../hooks/useEventFormFields';
import { useProfileValues, ProfileValue } from '../hooks/useProfileValues';
import {
  validateFormResponses,
  toResponsePayload,
  isFieldValueEmpty,
} from '../lib/form-utils';

interface TeamGatewayModalProps {
  eventId: string;
  isOpen: boolean;
  onClose: () => void;
  isTeamCapacityFull?: boolean;
  isParticipantCapacityFull?: boolean;
  onSuccess?: () => void;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function TeamGatewayModal({
  eventId,
  isOpen,
  onClose,
  isTeamCapacityFull = false,
  isParticipantCapacityFull = false,
  onSuccess,
}: TeamGatewayModalProps) {
  const router = useRouter();
  const theme = useAppTheme();

  const [view, setView] = useState<'GATEWAY' | 'CREATE' | 'JOIN' | 'CONFIRM_JOIN'>('GATEWAY');
  const [teamName, setTeamName] = useState('');
  const [teamNameError, setTeamNameError] = useState<string | null>(null);
  const [squadIdInput, setSquadIdInput] = useState('');
  const [squadIdError, setSquadIdError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [selectedTeam, setSelectedTeam] = useState<Team | null>(null);

  // Questionnaire state
  const { data: eventFormFields, isLoading: isLoadingFields } = useEventFormFields(eventId);
  const { data: profileValues } = useProfileValues();

  const [formResponses, setFormResponses] = useState<Record<string, string>>({});
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [registrationError, setRegistrationError] = useState<string | null>(null);

  const {
    createTeamAsync,
    isCreating,
    joinTeamAsync,
    isJoining,
  } = useTeams(eventId);

  // Pre-fill profile values when fields or profile values are loaded
  useEffect(() => {
    if (isOpen && eventFormFields && profileValues) {
      const initial: Record<string, string> = {};
      eventFormFields.forEach((f) => {
        const profileMatch = profileValues.find(
          (p: ProfileValue) => p.fieldDefinitionId === f.fieldDefinitionId
        );
        if (profileMatch && profileMatch.value) {
          initial[f.fieldDefinitionId] = profileMatch.value;
        }
      });
      setFormResponses((prev) => ({ ...initial, ...prev }));
    }
  }, [isOpen, eventFormFields, profileValues]);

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

  const reset = () => {
    setView('GATEWAY');
    setTeamName('');
    setTeamNameError(null);
    setSquadIdInput('');
    setSquadIdError(null);
    setIsVerifying(false);
    setSelectedTeam(null);
    setFieldErrors({});
    setRegistrationError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handleVerifySquadId = async () => {
    const trimmed = squadIdInput.trim();
    if (!trimmed) {
      setSquadIdError('Squad Identifier is required.');
      return;
    }
    if (!UUID_REGEX.test(trimmed)) {
      setSquadIdError('Invalid Squad Identifier format. Must be a valid UUID.');
      return;
    }

    setIsVerifying(true);
    setSquadIdError(null);
    setRegistrationError(null);

    try {
      const team = (await apiClient(`/v1/teams/${trimmed}?eventId=${eventId}`)) as Team;
      const teamEventId = team.event_id || team.eventId;
      if (teamEventId && teamEventId !== eventId) {
        setSquadIdError('This squad does not belong to this event.');
        return;
      }
      if (team.status === 'CANCELLED') {
        setSquadIdError('This squad is no longer accepting members.');
        return;
      }
      if (
        team.maximum_team_size &&
        team.member_count !== undefined &&
        team.member_count >= team.maximum_team_size
      ) {
        setSquadIdError('This squad is full.');
        return;
      }
      setSelectedTeam(team);
      setView('CONFIRM_JOIN');
    } catch (err: any) {
      const msg = err?.message || '';
      if (err?.status === 404 || msg.includes('TEAM_NOT_FOUND') || msg.includes('not found')) {
        setSquadIdError('Squad not found.');
      } else if (err?.status === 400 && msg.includes('belongs to another event')) {
        setSquadIdError('This squad does not belong to this event.');
      } else if (err?.status === 409 && (msg.includes('ALREADY_REGISTERED') || msg.includes('another squad'))) {
        setSquadIdError('You are already part of another squad for this event.');
      } else if (msg.includes('cancelled') || msg.includes('CANCELLED')) {
        setSquadIdError('This squad is no longer accepting members.');
      } else if (msg.includes('full') || msg.includes('maximum size')) {
        setSquadIdError('This squad is full.');
      } else {
        setSquadIdError(msg || 'Failed to verify Squad Identifier.');
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCreate = async () => {
    if (isParticipantCapacityFull) {
      setRegistrationError('Event participant capacity is full.');
      return;
    }
    if (!teamName.trim()) {
      setTeamNameError('Squad name is required.');
      return;
    }

    // Validate registration questionnaire responses
    if (eventFormFields && eventFormFields.length > 0) {
      const validation = validateFormResponses(eventFormFields, formResponses);
      if (!validation.isValid) {
        setFieldErrors(validation.errors);
        const firstMissing = eventFormFields.find(
          (f) => f.isRequired && isFieldValueEmpty(formResponses[f.fieldDefinitionId])
        );
        if (firstMissing) {
          setRegistrationError(`Please answer required question: "${firstMissing.fieldDefinition.label}"`);
        } else {
          setRegistrationError(validation.firstError || 'Please fill in all required fields.');
        }
        return;
      }
    }

    setFieldErrors({});
    setRegistrationError(null);

    const responses = eventFormFields && eventFormFields.length > 0 ? toResponsePayload(formResponses) : undefined;

    try {
      await createTeamAsync({ name: teamName.trim(), responses });
      handleClose();
      if (onSuccess) {
        onSuccess();
      } else {
        router.push(`/(app)/events/${eventId}/teams`);
      }
    } catch (err: any) {
      if (err?.status === 409 || err?.message?.includes('TEAM_NAME_TAKEN') || err?.message?.includes('taken')) {
        setTeamNameError('This team name is already taken for this event.');
      } else {
        setRegistrationError(err?.message || 'Failed to create team. Please try again.');
      }
    }
  };

  const handleJoin = async () => {
    if (isParticipantCapacityFull) {
      setRegistrationError('Event participant capacity is full.');
      return;
    }
    if (!selectedTeam) return;

    // Validate registration questionnaire responses
    if (eventFormFields && eventFormFields.length > 0) {
      const validation = validateFormResponses(eventFormFields, formResponses);
      if (!validation.isValid) {
        setFieldErrors(validation.errors);
        const firstMissing = eventFormFields.find(
          (f) => f.isRequired && isFieldValueEmpty(formResponses[f.fieldDefinitionId])
        );
        if (firstMissing) {
          setRegistrationError(`Please answer required question: "${firstMissing.fieldDefinition.label}"`);
        } else {
          setRegistrationError(validation.firstError || 'Please fill in all required fields.');
        }
        return;
      }
    }

    setFieldErrors({});
    setRegistrationError(null);

    const responses = eventFormFields && eventFormFields.length > 0 ? toResponsePayload(formResponses) : undefined;

    try {
      await joinTeamAsync({ teamId: selectedTeam.id, eventId, responses });
      handleClose();
      if (onSuccess) {
        onSuccess();
      } else {
        router.push(`/(app)/events/${eventId}/teams`);
      }
    } catch (err: any) {
      setRegistrationError(err?.message || 'Failed to join team. Please try again.');
    }
  };

  const styles = useMemo(
    () =>
      StyleSheet.create({
        backdrop: {
          flex: 1,
          backgroundColor: 'rgba(0, 0, 0, 0.85)',
          justifyContent: 'center',
          alignItems: 'center',
          padding: theme.spacing.base,
        },
        card: {
          backgroundColor: theme.colors.surface,
          borderWidth: 1,
          borderColor: theme.colors.outlineVariant,
          width: '100%',
          maxWidth: 480,
          maxHeight: '90%',
          padding: theme.spacing.lg,
          gap: theme.spacing.md,
        },
        headerRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.outlineVariant,
          paddingBottom: theme.spacing.sm,
        },
        alertBoxError: {
          padding: theme.spacing.sm,
          backgroundColor: theme.colors.errorContainer,
          borderWidth: 1,
          borderColor: theme.colors.error,
          gap: 4,
        },
        alertBoxWarning: {
          padding: theme.spacing.sm,
          backgroundColor: theme.colors.surfaceContainerHighest,
          borderWidth: 1,
          borderColor: theme.colors.primary,
          gap: 4,
        },
        choiceCard: {
          padding: theme.spacing.md,
          backgroundColor: theme.colors.surfaceContainerLow,
          borderWidth: 1,
          borderColor: theme.colors.outlineVariant,
          gap: 4,
        },
        choiceCardDisabled: {
          opacity: 0.45,
        },
        choiceTitle: {
          color: theme.colors.onSurface,
          fontSize: 14,
          fontFamily: theme.typography.monoBold,
        },
        choiceSubtitle: {
          color: theme.colors.onSurfaceVariant,
          fontSize: 12,
        },
        teamItem: {
          padding: theme.spacing.md,
          backgroundColor: theme.colors.surfaceContainerLow,
          borderWidth: 1,
          borderColor: theme.colors.outlineVariant,
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        },
        teamSelectedCard: {
          padding: theme.spacing.md,
          backgroundColor: theme.colors.surfaceContainerHighest,
          borderWidth: 1,
          borderColor: theme.colors.primary,
          gap: 4,
        },
      }),
    [theme]
  );

  if (!isOpen) return null;

  const hasQuestions = eventFormFields && eventFormFields.length > 0;

  return (
    <Modal visible={isOpen} transparent animationType="fade" onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View style={styles.card}>
          {/* Header */}
          <View style={styles.headerRow}>
            <Title style={{ fontSize: 18 }}>
              {view === 'CREATE'
                ? 'CREATE SQUAD'
                : view === 'JOIN'
                ? 'JOIN SQUAD'
                : view === 'CONFIRM_JOIN'
                ? 'ENLIST IN SQUAD'
                : 'SQUAD GATEWAY'}
            </Title>
            <TouchableOpacity onPress={handleClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
              <MonoLabel style={{ color: theme.colors.onSurfaceVariant }}>[CLOSE]</MonoLabel>
            </TouchableOpacity>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: theme.spacing.md }}
          >
            {/* GATEWAY VIEW */}
            {view === 'GATEWAY' && (
              <View style={{ gap: theme.spacing.md }}>
                {isParticipantCapacityFull && (
                  <View style={styles.alertBoxError}>
                    <MonoLabel style={{ color: theme.colors.error, fontFamily: theme.typography.monoBold }}>
                      PARTICIPANT CAPACITY REACHED
                    </MonoLabel>
                    <Body style={{ color: theme.colors.onErrorContainer, fontSize: 12 }}>
                      This event has reached its maximum participant limit. Squad creation and joining are currently disabled.
                    </Body>
                  </View>
                )}

                {isTeamCapacityFull && !isParticipantCapacityFull && (
                  <View style={styles.alertBoxWarning}>
                    <MonoLabel style={{ color: theme.colors.primary, fontFamily: theme.typography.monoBold }}>
                      TEAM CAPACITY REACHED
                    </MonoLabel>
                    <Body style={{ color: theme.colors.onSurface, fontSize: 12 }}>
                      Maximum registered teams reached. New squads will enter the waitlist queue, but you can still join existing squads with open spots.
                    </Body>
                  </View>
                )}

                <Body style={{ color: theme.colors.onSurfaceVariant, fontSize: 12 }}>
                  This event operates under squad registration. Form a new team as leader or enlist in an existing roster.
                </Body>

                <TouchableOpacity
                  disabled={isParticipantCapacityFull}
                  onPress={() => {
                    setRegistrationError(null);
                    setFieldErrors({});
                    setView('CREATE');
                  }}
                  style={[styles.choiceCard, isParticipantCapacityFull && styles.choiceCardDisabled]}
                  activeOpacity={0.7}
                  testID="btn-gateway-create"
                >
                  <Mono style={styles.choiceTitle}>+ CREATE A SQUAD</Mono>
                  <Body style={styles.choiceSubtitle}>
                    {isTeamCapacityFull
                      ? 'Waitlist only (Team capacity reached)'
                      : 'You will be appointed squad leader'}
                  </Body>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={isParticipantCapacityFull}
                  onPress={() => {
                    setRegistrationError(null);
                    setFieldErrors({});
                    setView('JOIN');
                  }}
                  style={[styles.choiceCard, isParticipantCapacityFull && styles.choiceCardDisabled]}
                  activeOpacity={0.7}
                  testID="btn-gateway-join"
                >
                  <Mono style={styles.choiceTitle}>→ JOIN EXISTING SQUAD</Mono>
                  <Body style={styles.choiceSubtitle}>
                    Enter a Squad Identifier to join
                  </Body>
                </TouchableOpacity>
              </View>
            )}

            {/* CREATE VIEW */}
            {view === 'CREATE' && (
              <View style={{ gap: theme.spacing.md }}>
                {registrationError && (
                  <View style={styles.alertBoxError}>
                    <MonoLabel style={{ color: theme.colors.error, fontFamily: theme.typography.monoBold }}>
                      VALIDATION NOTICE
                    </MonoLabel>
                    <Body style={{ color: theme.colors.onErrorContainer, fontSize: 12 }}>
                      {registrationError}
                    </Body>
                  </View>
                )}

                <TextField
                  label="Squad Name"
                  required
                  error={teamNameError}
                  editable={!isCreating}
                  value={teamName}
                  onChangeText={(val) => {
                    setTeamName(val);
                    setTeamNameError(null);
                  }}
                  placeholder="Enter squad identifier..."
                  autoCapitalize="words"
                />

                {isLoadingFields && (
                  <View style={{ paddingVertical: 12, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                    <MonoLabel style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>
                      Loading registration questionnaire...
                    </MonoLabel>
                  </View>
                )}

                {hasQuestions && (
                  <View style={{ gap: theme.spacing.sm, marginTop: 4 }}>
                    <View style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.outlineVariant, paddingBottom: 4 }}>
                      <MonoLabel style={{ color: theme.colors.primary, fontFamily: theme.typography.monoBold }}>
                        REQUIRED REGISTRATION DETAILS
                      </MonoLabel>
                    </View>
                    <View style={{ gap: theme.spacing.md }}>
                      {eventFormFields.map((field) => (
                        <DynamicFieldInput
                          key={field.fieldDefinitionId}
                          field={field}
                          value={formResponses[field.fieldDefinitionId] || ''}
                          onChange={(val) => handleFieldResponseChange(field.fieldDefinitionId, val)}
                          disabled={isCreating}
                          error={fieldErrors[field.fieldDefinitionId]}
                        />
                      ))}
                    </View>
                  </View>
                )}

                <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
                  <Button
                    title={isCreating ? '[ CREATING SQUAD... ]' : '[ CONFIRM & CREATE SQUAD ]'}
                    onPress={handleCreate}
                    disabled={!teamName.trim() || isCreating}
                    loading={isCreating}
                  />
                  <Button
                    title="[ BACK ]"
                    variant="secondary"
                    onPress={() => {
                      setRegistrationError(null);
                      setFieldErrors({});
                      setView('GATEWAY');
                    }}
                    disabled={isCreating}
                  />
                </View>
              </View>
            )}

            {/* JOIN VIEW */}
            {view === 'JOIN' && (
              <View style={{ gap: theme.spacing.md }}>
                <Body style={{ color: theme.colors.onSurfaceVariant, fontSize: 12 }}>
                  Enter the Squad Identifier shared by your team leader to verify and enlist in their squad.
                </Body>

                <TextField
                  label="Squad Identifier"
                  required
                  error={squadIdError}
                  editable={!isVerifying}
                  value={squadIdInput}
                  onChangeText={(val) => {
                    setSquadIdInput(val);
                    setSquadIdError(null);
                  }}
                  placeholder="Paste your Team ID here"
                  autoCapitalize="none"
                  autoCorrect={false}
                  testID="input-squad-id"
                />

                <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
                  <Button
                    title={isVerifying ? '[ VERIFYING SQUAD... ]' : '[ VERIFY SQUAD ID ]'}
                    onPress={handleVerifySquadId}
                    disabled={!squadIdInput.trim() || isVerifying}
                    loading={isVerifying}
                    testID="btn-verify-squad-id"
                  />
                  <Button
                    title="[ BACK ]"
                    variant="secondary"
                    onPress={() => {
                      reset();
                      setView('GATEWAY');
                    }}
                    disabled={isVerifying}
                  />
                </View>
              </View>
            )}

            {/* CONFIRM JOIN VIEW */}
            {view === 'CONFIRM_JOIN' && selectedTeam && (
              <View style={{ gap: theme.spacing.md }}>
                {registrationError && (
                  <View style={styles.alertBoxError}>
                    <MonoLabel style={{ color: theme.colors.error, fontFamily: theme.typography.monoBold }}>
                      VALIDATION NOTICE
                    </MonoLabel>
                    <Body style={{ color: theme.colors.onErrorContainer, fontSize: 12 }}>
                      {registrationError}
                    </Body>
                  </View>
                )}

                <View style={styles.teamSelectedCard}>
                  <MonoLabel style={{ color: theme.colors.primary, fontSize: 12 }}>VERIFIED SQUAD</MonoLabel>
                  <Title style={{ fontSize: 18 }}>{selectedTeam.name}</Title>
                  <MonoLabel style={{ color: theme.colors.onSurfaceVariant, fontSize: 11, marginTop: 2 }}>
                    Squad ID: {selectedTeam.id}
                  </MonoLabel>
                  <MonoLabel style={{ color: theme.colors.onSurfaceVariant, fontSize: 12, marginTop: 4 }}>
                    Leader: {selectedTeam.leader_name || 'Squad Leader'} • Members: {selectedTeam.member_count}
                    {selectedTeam.maximum_team_size ? ` / ${selectedTeam.maximum_team_size}` : ''}
                  </MonoLabel>
                </View>

                {isLoadingFields && (
                  <View style={{ paddingVertical: 12, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color={theme.colors.primary} />
                    <MonoLabel style={{ color: theme.colors.onSurfaceVariant, marginTop: 4 }}>
                      Loading registration questionnaire...
                    </MonoLabel>
                  </View>
                )}

                {hasQuestions && (
                  <View style={{ gap: theme.spacing.sm, marginTop: 4 }}>
                    <View style={{ borderBottomWidth: 1, borderBottomColor: theme.colors.outlineVariant, paddingBottom: 4 }}>
                      <MonoLabel style={{ color: theme.colors.primary, fontFamily: theme.typography.monoBold }}>
                        YOUR REGISTRATION DETAILS
                      </MonoLabel>
                    </View>
                    <View style={{ gap: theme.spacing.md }}>
                      {eventFormFields.map((field) => (
                        <DynamicFieldInput
                          key={field.fieldDefinitionId}
                          field={field}
                          value={formResponses[field.fieldDefinitionId] || ''}
                          onChange={(val) => handleFieldResponseChange(field.fieldDefinitionId, val)}
                          disabled={isJoining}
                          error={fieldErrors[field.fieldDefinitionId]}
                        />
                      ))}
                    </View>
                  </View>
                )}

                <View style={{ gap: theme.spacing.sm, marginTop: theme.spacing.sm }}>
                  <Button
                    title={isJoining ? '[ JOINING SQUAD... ]' : '[ CONFIRM SQUAD ENLISTMENT ]'}
                    onPress={handleJoin}
                    disabled={isJoining}
                    loading={isJoining}
                    testID="btn-confirm-join"
                  />
                  <Button
                    title="[ BACK ]"
                    variant="secondary"
                    onPress={() => {
                      setRegistrationError(null);
                      setFieldErrors({});
                      setView('JOIN');
                    }}
                    disabled={isJoining}
                  />
                </View>
              </View>
            )}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
