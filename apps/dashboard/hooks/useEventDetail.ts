import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import type { EventDetail, MyRegistrationResponse, MyRegistrationStatus } from '@nst/shared';

export type { EventDetail };
export type RegistrationStatus = MyRegistrationStatus;
export type MyRegistration = MyRegistrationResponse;

// During a rolling deployment the detail route can still return a Go summary.
type EventPayload = EventDetail & {
  registration_type?: EventDetail['registrationType'];
  start_time?: string;
  end_time?: string;
  event_type?: EventDetail['eventType'];
  location_name?: string;
  max_capacity?: number;
  registration_count?: number;
  registration_start_time?: string;
  registration_end_time?: string;
  is_locked?: boolean;
};

export function useEventDetail(eventId: string) {
  return useQuery<EventDetail>({
    queryKey: ['event', eventId],
    queryFn: async () => {
      const event = await apiClient<EventPayload>(`/v1/events/${eventId}`);
      const registrationType = event.registrationType ?? event.registration_type;
      const startTime = event.startTime ?? event.start_time;
      const endTime = event.endTime ?? event.end_time;
      if (!['TEAM', 'INDIVIDUAL'].includes(registrationType) ||
          !Number.isFinite(Date.parse(startTime)) || !Number.isFinite(Date.parse(endTime))) {
        throw new Error('Incomplete event details. Please try again.');
      }
      return {
        ...event, registrationType, startTime, endTime,
        eventType: event.eventType ?? event.event_type,
        locationName: event.locationName ?? event.location_name ?? null,
        maxCapacity: event.maxCapacity ?? event.max_capacity ?? null,
        registrationCount: event.registrationCount ?? event.registration_count,
        registrationStartTime: event.registrationStartTime ?? event.registration_start_time ?? null,
        registrationEndTime: event.registrationEndTime ?? event.registration_end_time ?? null,
        registrationMode: event.registrationMode ?? event.registration_mode,
        isLocked: event.isLocked ?? event.is_locked,
      };
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}

export function useMyRegistration(eventId: string) {
  return useQuery<MyRegistration>({
    queryKey: ['event-my-registration', eventId],
    queryFn: async () => {
      const result = await apiClient<MyRegistration & { teamId?: string; registration_status?: RegistrationStatus }>(
        `/v1/events/${eventId}/my-registration`
      );
      const status = result.status ?? result.registration_status;
      if (!['NOT_REGISTERED', 'CANCELLED', 'REGISTERED', 'WAITLISTED', 'FORMING'].includes(status)) {
        throw new Error('Registration status unavailable.');
      }
      return {
        ...result, status,
        team_id: status === 'CANCELLED' || status === 'NOT_REGISTERED' ? null : result.team_id ?? result.teamId ?? null,
      };
    },
    staleTime: 10_000,
    refetchOnWindowFocus: true,
    retry: false,
  });
}
