import { useQuery, useInfiniteQuery } from '@tanstack/react-query';
import { apiClient } from '../infrastructure/api';

import type {
  EventListItem,
  EventLockState,
  AttendanceSessionItem,
} from '@nst/shared';

export type { AttendanceSessionItem, EventLockState };

export function resolveEventLockState(
  event?: { lock_state?: EventLockState; isLocked?: boolean; is_locked?: boolean } | null
): EventLockState {
  if (event?.lock_state) return event.lock_state;
  return event?.isLocked || event?.is_locked ? 'MANUALLY_LOCKED' : 'UNLOCKED';
}

export interface EventResponse extends Omit<Partial<EventListItem>, 'attendanceType' | 'eventType' | 'visibility' | 'registrationType' | 'audience'> {
  id: string;
  title: string;
  description: string;
  startTime: string;
  endTime: string;
  locationName: string;
  eventType: string;
  visibility: string;
  registrationType: string;
  attendanceType: string;
  state: string;
  maxCapacity: number | null;
  maxParticipants?: number | null;
  registrationCount: number;
  participantCount?: number;
  audience: string;
  registrationStartTime?: string | null;
  registrationEndTime?: string | null;
  metadata: any;
  isLocked?: boolean;
  lockDeadline?: string;
  eventClubs?: Array<{ eventId: string; clubId: string; isPrimary: boolean; club: { id: string; name: string } }>;
  audienceBatchIds?: string[];
}

export interface EventsResponse {
  data: EventResponse[];
  pagination: {
    next_cursor: string | null;
    has_more: boolean;
  };
}

export interface UseEventsParams {
  q?: string;
  category?: string;
  clubId?: string;
}

export function useEvents(params?: UseEventsParams) {
  const q = params?.q?.trim() || '';
  const category = params?.category && params.category !== 'ALL' ? params.category : '';
  const clubId = params?.clubId?.trim() || '';

  return useInfiniteQuery<EventsResponse, Error>({
    queryKey: ['events', { q, category, clubId }],
    queryFn: async ({ pageParam }) => {
      const searchParams = new URLSearchParams();
      if (pageParam) searchParams.append('cursor', pageParam as string);
      if (q) searchParams.append('q', q);
      if (category) searchParams.append('filter_event_type', category);
      if (clubId) searchParams.append('filter_club_id', clubId);

      const qs = searchParams.toString();
      const url = qs ? `/v1/events?${qs}` : '/v1/events';
      const response = await apiClient(url);
      return response as EventsResponse;
    },
    initialPageParam: undefined,
    getNextPageParam: (lastPage) => lastPage?.pagination?.next_cursor || undefined,
    staleTime: 5 * 60 * 1000,
  });
}

export function useEvent(id: string) {
  return useQuery<EventResponse, Error>({
    queryKey: ['events', id],
    queryFn: () => apiClient(`/v1/events/${id}`),
    enabled: !!id,
    staleTime: 5 * 60 * 1000,
  });
}

export function useEventSessions(eventId: string, options?: { enabled?: boolean }) {
  return useQuery<AttendanceSessionItem[], Error>({
    queryKey: ['events', eventId, 'sessions'],
    queryFn: () => apiClient(`/v1/events/${eventId}/sessions`),
    enabled: !!eventId && (options?.enabled ?? true),
    staleTime: 60 * 1000,
  });
}
