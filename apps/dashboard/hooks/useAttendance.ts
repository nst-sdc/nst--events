import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import type { 
  AttendanceRosterResponse, 
  AttendanceRosterFilter, 
  ManualMarkAttendancePayload,
  BulkManualMarkAttendancePayload,
  BulkManualMarkAttendanceResponse,
  AttendanceRosterItem
} from '@nst/shared';

export type { AttendanceRosterItem, AttendanceRosterResponse, AttendanceRosterFilter };

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  userId: string;
  markedBy: string | null;
  markedAt: string;
  method: 'QR' | 'MANUAL' | 'SYSTEM' | 'OFFLINE';
  status: 'PRESENT' | 'ABSENT' | 'EXCUSED';
  auditMetadata: Record<string, unknown> | null;
  user?: {
    id: string;
    fullName: string | null;
    email: string;
  };
}

export interface AttendanceResponse {
  data: AttendanceRecord[];
  nextCursor?: string | null;
}

export function useAttendance(eventId: string, sessionId?: string) {
  return useInfiniteQuery<AttendanceResponse>({
    queryKey: ['attendance', eventId, sessionId],
    queryFn: async ({ pageParam = undefined }) => {
      const cursorParam = pageParam ? `&cursor=${pageParam}` : '';
      const sessionParam = sessionId ? `&filter_session_id=${sessionId}` : '';
      return apiClient<AttendanceResponse>(`/v1/events/${eventId}/attendance?limit=20${cursorParam}${sessionParam}`);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
    initialPageParam: undefined,
  });
}

export function useMyAttendance(eventId?: string) {
  return useInfiniteQuery<AttendanceResponse>({
    queryKey: ['my-attendance', eventId],
    queryFn: async ({ pageParam = undefined }) => {
      const cursorParam = pageParam ? `&cursor=${pageParam}` : '';
      const eventParam = eventId ? `&filter_event_id=${eventId}` : '';
      return apiClient<AttendanceResponse>(`/v1/users/me/attendance?limit=20${cursorParam}${eventParam}`);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
    initialPageParam: undefined,
  });
}

export function useGenerateQr() {
  return useMutation({
    retry: false, // We handle retries manually with 429-aware backoff in the page
    mutationFn: async (sessionId: string) => {
      return apiClient<{ qr_payload: string; expires_at: string }>(`/v1/attendance/generate-qr`, {
        method: 'POST',
        body: JSON.stringify({ session_id: sessionId })
      });
    }
  });
}

export function useCreateSession(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { title: string; start_time: string; end_time: string; open_at: string; close_at: string; geofence_radius: number }) => {
      return apiClient(`/v1/events/${eventId}/sessions`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event', eventId] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
    }
  });
}

export function useUpdateSession(eventId: string, sessionId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { close_at: string }) => {
      return apiClient(`/v1/events/${eventId}/sessions/${sessionId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['event', eventId] });
      queryClient.invalidateQueries({ queryKey: ['events'] });
      queryClient.invalidateQueries({ queryKey: ['attendance', eventId, sessionId] });
    }
  });
}

export function useAttendanceRoster(
  eventId: string,
  sessionId?: string,
  search?: string,
  filterStatus?: AttendanceRosterFilter,
  options?: { refetchInterval?: number | false }
) {
  return useInfiniteQuery<AttendanceRosterResponse>({
    queryKey: ['attendance-roster', eventId, sessionId, search || '', filterStatus || 'ALL'],
    queryFn: async ({ pageParam = undefined }) => {
      if (!sessionId) {
        return {
          data: [],
          summary: { total: 0, present: 0, absent: 0, unmarked: 0, excused: 0 },
          pagination: { has_more: false }
        };
      }
      const cursorParam = pageParam ? `&cursor=${pageParam}` : '';
      const searchParam = search ? `&search=${encodeURIComponent(search)}` : '';
      const statusParam = filterStatus && filterStatus !== 'ALL' ? `&filter_status=${filterStatus}` : '';
      return apiClient<AttendanceRosterResponse>(
        `/v1/events/${eventId}/attendance/roster?session_id=${sessionId}&limit=50${cursorParam}${searchParam}${statusParam}`
      );
    },
    getNextPageParam: (lastPage) => lastPage.pagination.next_cursor || undefined,
    initialPageParam: undefined,
    enabled: !!sessionId,
    refetchInterval: options?.refetchInterval ?? false,
    refetchIntervalInBackground: false,
  });
}

export function useManualAttendance(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: ManualMarkAttendancePayload) => {
      return apiClient<AttendanceRecord>(`/v1/events/${eventId}/attendance/manual`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    },
    onMutate: async (newRecord) => {
      // Cancel any outgoing refetches so they don't overwrite optimistic update
      await queryClient.cancelQueries({ queryKey: ['attendance-roster', eventId, newRecord.session_id] });

      // Snapshot the previous state for all matching queries
      const queryFilter = { queryKey: ['attendance-roster', eventId, newRecord.session_id] };
      const previousData = queryClient.getQueriesData<any>(queryFilter);

      // Optimistically update matching queries in cache
      queryClient.setQueriesData<any>(queryFilter, (old: any) => {
        if (!old || !old.pages) return old;

        return {
          ...old,
          pages: old.pages.map((page: AttendanceRosterResponse) => {
            const currentItem = page.data.find(item => item.userId === newRecord.user_id);
            if (!currentItem) return page;

            const oldStatus = currentItem.attendanceRecord?.status || 'UNMARKED';
            const newStatus = newRecord.status || 'PRESENT';

            // Calculate delta for summary
            const summary = { ...page.summary };
            if (oldStatus === 'PRESENT') summary.present = Math.max(0, summary.present - 1);
            else if (oldStatus === 'ABSENT') summary.absent = Math.max(0, summary.absent - 1);
            else if (oldStatus === 'EXCUSED') summary.excused = Math.max(0, summary.excused - 1);
            else if (oldStatus === 'UNMARKED') summary.unmarked = Math.max(0, summary.unmarked - 1);

            if (newStatus === 'PRESENT') summary.present += 1;
            else if (newStatus === 'ABSENT') summary.absent += 1;

            return {
              ...page,
              summary,
              data: page.data.map(item => {
                if (item.userId !== newRecord.user_id) return item;
                return {
                  ...item,
                  attendanceRecord: {
                    id: item.attendanceRecord?.id || 'temp-id',
                    sessionId: newRecord.session_id,
                    userId: newRecord.user_id,
                    markedBy: 'me',
                    markedAt: new Date().toISOString(),
                    method: 'MANUAL',
                    status: newStatus,
                    auditMetadata: { method: 'MANUAL', reason: newRecord.reason },
                    marker: { id: 'me', fullName: 'You' }
                  }
                };
              })
            };
          })
        };
      });

      return { previousData };
    },
    onError: (_err, _newRecord, context: any) => {
      // Rollback to previous data on error
      if (context?.previousData) {
        context.previousData.forEach(([queryKey, data]: [any, any]) => {
          queryClient.setQueryData(queryKey, data);
        });
      }
    },
    onSettled: (_, __, variables) => {
      queryClient.invalidateQueries({ queryKey: ['attendance-roster', eventId, variables.session_id] });
      queryClient.invalidateQueries({ queryKey: ['attendance', eventId, variables.session_id] });
      queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    }
  });
}

export function useBulkManualAttendance(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: BulkManualMarkAttendancePayload) => {
      return apiClient<BulkManualMarkAttendanceResponse>(`/v1/events/${eventId}/attendance/manual/bulk`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['attendance-roster', eventId, variables.session_id] });
      queryClient.invalidateQueries({ queryKey: ['attendance', eventId, variables.session_id] });
      queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    }
  });
}


export interface AttendanceDispute {
  id: string;
  attendanceRecordId: string | null;
  sessionId: string;
  eventId: string;
  userId: string;
  reason: string;
  evidenceUrls: string[];
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  disputeWindowExpiresAt: string;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNotes: string | null;
  createdAt: string;
  user: {
    id: string;
    fullName: string | null;
  };
}

export interface AttendanceDisputesResponse {
  data: AttendanceDispute[];
  nextCursor?: string | null;
}

export function useAttendanceDisputes(eventId?: string, clubId?: string) {
  return useInfiniteQuery<AttendanceDisputesResponse>({
    queryKey: ['attendance-disputes', eventId, clubId],
    queryFn: async ({ pageParam = undefined }) => {
      const cursorParam = pageParam ? `&cursor=${pageParam}` : '';
      const eventParam = eventId ? `&filter_event_id=${eventId}` : '';
      const clubParam = clubId ? `&filter_club_id=${clubId}` : '';
      return apiClient<AttendanceDisputesResponse>(`/v1/attendance/disputes?limit=20${eventParam}${clubParam}${cursorParam}`);
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor || undefined,
    initialPageParam: undefined,
  });
}

export function useResolveAttendanceDispute(eventId?: string, clubId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, resolution, review_notes }: { id: string; resolution: 'APPROVED' | 'REJECTED'; review_notes?: string }) => {
      return apiClient(`/v1/attendance/disputes/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ resolution, review_notes })
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendance-disputes', eventId, clubId] });
      if (eventId) {
        queryClient.invalidateQueries({ queryKey: ['attendance', eventId] });
        queryClient.invalidateQueries({ queryKey: ['attendance-roster', eventId] });
        queryClient.invalidateQueries({ queryKey: ['event', eventId] });
      }
      if (clubId) {
        queryClient.invalidateQueries({ queryKey: ['club-analytics', clubId] });
      }
    }
  });
}

export function useSubmitAttendanceDispute(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { session_id: string; reason: string; evidence_urls?: string[] }) => {
      return apiClient(`/v1/attendance/disputes`, {
        method: 'POST',
        body: JSON.stringify(payload)
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendance-disputes', eventId] });
      queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    }
  });
}

export function useReviewFlaggedAttendance(eventId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (attendanceId: string) => {
      return apiClient<{
        id: string;
        session_id: string;
        user_id: string;
        status: string;
        method: string;
        audit_metadata: Record<string, unknown> | null;
      }>(`/v1/attendance/${attendanceId}/review`, {
        method: 'PATCH',
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['attendance-roster', eventId] });
      queryClient.invalidateQueries({ queryKey: ['attendance', eventId] });
      queryClient.invalidateQueries({ queryKey: ['event', eventId] });
    },
  });
}
