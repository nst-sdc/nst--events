import { useQuery, useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import { saveRegistration, refreshRegistration } from './registrationCache';

import type {
  TeamMemberItem as TeamMember,
  TeamDetail as Team,
  TeamsResponse,
  JoinTeamPayload,
  CreateTeamResponse,
  CreateTeamPayload,
} from '@nst/shared';

export type { TeamMember, Team, TeamsResponse, JoinTeamPayload, CreateTeamResponse, CreateTeamPayload };

export function useTeamsList(eventId: string) {
  return useInfiniteQuery<TeamsResponse, Error>({
    queryKey: ['event-teams', eventId],
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ limit: '20' });
      if (pageParam) params.append('cursor', pageParam as string);
      return apiClient<TeamsResponse>(`/v1/events/${eventId}/teams?${params.toString()}`);
    },
    initialPageParam: null,
    getNextPageParam: (lastPage) => lastPage.pagination?.nextCursor || undefined,
    enabled: !!eventId,
  });
}

export function useTeamLookup(teamId?: string | null, eventId?: string) {
  const client = useQueryClient();
  return useQuery<Team, Error>({
    queryKey: ['team', teamId],
    queryFn: async () => {
      const team = await apiClient<Team>(`/v1/teams/${teamId}`);
      const owner = team.event_id ?? team.eventId;
      if (team.id !== teamId || (eventId && owner && eventId !== owner)) throw new Error('Invalid squad details');
      const previous = client.getQueryData<Team>(['team', teamId]);
      if (eventId && previous && previous.status !== team.status) refreshRegistration(client, eventId);
      return team;
    },
    enabled: !!teamId,
    retry: false,
    refetchOnWindowFocus: 'always',
    refetchInterval: (query) => query.state.data && ['FORMING', 'WAITLISTED'].includes(query.state.data.status ?? '') ? 30_000 : false,
  });
}

export function useJoinTeam(eventId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (param: string | JoinTeamPayload) => {
      const teamId = typeof param === 'string' ? param : param.teamId;
      const responses = typeof param === 'string' ? undefined : param.responses;
      const payloadEventId = typeof param === 'string' ? eventId : (param.eventId || eventId);
      return apiClient<{ status: string }>(`/v1/teams/${teamId}/join`, {
        method: 'POST',
        body: JSON.stringify({ eventId: payloadEventId, responses }),
      });
    },
    onSuccess: (data, param) => {
      const teamId = typeof param === 'string' ? param : param.teamId;
      void queryClient.invalidateQueries({ queryKey: ['event-teams', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['team', teamId] });
      return saveRegistration(queryClient, eventId, data.status, teamId);
    },
    onError: () => refreshRegistration(queryClient, eventId),
  });
}

export function useLeaveTeam(eventId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (teamId: string) => apiClient(`/v1/teams/${teamId}/leave`, { method: 'DELETE' }),
    onSuccess: (_, teamId) => {
      void queryClient.invalidateQueries({ queryKey: ['event-teams', eventId] });
      queryClient.removeQueries({ queryKey: ['team', teamId] });
      return saveRegistration(queryClient, eventId, 'NOT_REGISTERED');
    },
    onError: () => refreshRegistration(queryClient, eventId),
  });
}

export function useCreateTeam(eventId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: CreateTeamPayload) =>
      apiClient<CreateTeamResponse>(`/v1/events/${eventId}/teams`, {
        method: 'POST',
        body: JSON.stringify({ team_name: data.name, responses: data.responses }),
      }),
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: ['event-teams', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['team', data.team_id] });
      return saveRegistration(queryClient, eventId, data.status, data.team_id);
    },
    onError: () => refreshRegistration(queryClient, eventId),
  });
}

export function useTransferLeadership(eventId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ teamId, newLeaderId }: { teamId: string; newLeaderId: string }) => 
      apiClient(`/v1/teams/${teamId}/transfer-leadership`, { method: 'POST', body: JSON.stringify({ new_leader_id: newLeaderId }) }),
    onSuccess: (_, { teamId }) => {
      queryClient.invalidateQueries({ queryKey: ['team', teamId] });
      queryClient.invalidateQueries({ queryKey: ['event-teams', eventId] });
      queryClient.invalidateQueries({ queryKey: ['my-registrations'] });
    },
  });
}
