import type { QueryClient } from '@tanstack/react-query';
import type { MyRegistrationResponse } from '@nst/shared';

export function refreshRegistration(client: QueryClient, eventId: string) {
  for (const queryKey of [
    ['event-my-registration', eventId], ['event', eventId], ['events', 'list'], ['events', 'discover'],
    ['my-registrations'], ['event-forms', eventId], ['my-attendance', eventId], ['attendance-disputes', eventId], ['dashboard', 'summary'], ['profileValues'],
  ]) {
    void client.invalidateQueries({ queryKey });
  }
}

// A pre-submit GET must never overwrite the response from a committed write.
export async function saveRegistration(client: QueryClient, eventId: string, status: string, teamId?: string) {
  const queryKey = ['event-my-registration', eventId];
  await client.cancelQueries({ queryKey });
  if (status === 'REGISTERED' || status === 'WAITLISTED' || status === 'FORMING' || status === 'NOT_REGISTERED') {
    client.setQueryData<MyRegistrationResponse>(queryKey, { status, team_id: teamId ?? null });
  }
  refreshRegistration(client, eventId);
}
