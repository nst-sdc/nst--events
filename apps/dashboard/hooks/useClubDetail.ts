import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api';

import type { ClubDetail, ClubDetailMember } from '@nst/shared';

export type ClubRole = 'CLUB_ADMIN' | 'MEMBER' | 'FACULTY_MENTOR' | 'CORE_MEMBER';
export type ClubMember = ClubDetailMember;
export type ClubDetailResponse = ClubDetail;

export const useClubDetail = (clubId: string) => {
  return useQuery<ClubDetailResponse>({
    queryKey: ['clubs', 'detail', clubId],
    queryFn: () => apiClient<ClubDetailResponse>(`/clubs/${clubId}`),
    enabled: !!clubId,
  });
};

export interface AddClubMemberRequest {
  user_id: string;
  role: ClubRole;
  title?: string | null;
  branch?: string | null;
}

export const useAddClubMember = (clubId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: AddClubMemberRequest) =>
      apiClient(`/clubs/${clubId}/members`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clubs', 'detail', clubId] });
      queryClient.invalidateQueries({ queryKey: ['clubs', 'list'] });
    },
  });
};

export interface UpdateClubMemberRoleRequest {
  role: ClubRole;
  title?: string | null;
  branch?: string | null;
}

export const useUpdateClubMemberRole = (clubId: string, userId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data: UpdateClubMemberRoleRequest) =>
      apiClient(`/clubs/${clubId}/members/${userId}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clubs', 'detail', clubId] });
      queryClient.invalidateQueries({ queryKey: ['clubs', 'list'] });
    },
  });
};

export const useRemoveClubMember = (clubId: string) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (userId: string) =>
      apiClient(`/clubs/${clubId}/members/${userId}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clubs', 'detail', clubId] });
      queryClient.invalidateQueries({ queryKey: ['clubs', 'list'] });
    },
  });
};
