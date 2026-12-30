import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getWebAuthStore } from '../lib/auth-store';
import { apiClient, API_BASE_URL } from '../lib/api';
import { EventDetail } from './useEventDetail';

export function useEventLiveUpdates(eventId: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const authStore = getWebAuthStore();
    const token = authStore.accessToken;

    if (!token || typeof EventSource === 'undefined') return;

    let cancelled = false;
    let eventSource: EventSource | null = null;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;

    const refreshMembership = () => {
      void queryClient.invalidateQueries({ queryKey: ['event-my-registration', eventId] });
      void queryClient.invalidateQueries({ queryKey: ['my-registrations'] });
      const membership = queryClient.getQueryData<{ team_id?: string }>(['event-my-registration', eventId]);
      if (membership?.team_id) void queryClient.invalidateQueries({ queryKey: ['team', membership.team_id] });
    };

    const connect = async () => {
      let ticket: string;
      try {
        const res = await apiClient<{ ticket: string }>('/v1/sse/ticket', {
          method: 'POST',
          body: JSON.stringify({ stream: 'event_live', event_id: eventId }),
        });
        ticket = res.ticket;
      } catch {
        return;
      }

      if (cancelled || !ticket) return;
      eventSource = new EventSource(`${API_BASE_URL}/v1/events/${eventId}/live?ticket=${encodeURIComponent(ticket)}`);
      eventSource.onopen = () => { failures = 0; };
      eventSource.onerror = () => {
        // Stream tickets are single-use. Native reconnect would reuse a consumed ticket.
        eventSource?.close();
        if (!cancelled && failures < 3) reconnect = setTimeout(connect, 1000 * 2 ** failures++);
      };
      eventSource.onmessage = (e) => {
        try {
          const data = JSON.parse(e.data);

          if (data.type === 'registration_count' && data.payload && typeof data.payload.count === 'number') {
            // Immutably update the query cache, preserving other fields
            queryClient.setQueryData<EventDetail>(['event', eventId], (oldEvent) => {
              if (!oldEvent) return oldEvent;
              return {
                ...oldEvent,
                registrationCount: data.payload.count,
              };
            });
          }
          if (data.type === 'waitlist_update' || data.type === 'RESYNC_REQUIRED' || data.resync) {
            refreshMembership();
            queryClient.invalidateQueries({ queryKey: ['event', eventId] });
          }
        } catch {
          // Silent catch for JSON parse errors
        }
      };
    };

    void connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnect);
      eventSource?.close();
    };
  }, [eventId, queryClient]);
}
