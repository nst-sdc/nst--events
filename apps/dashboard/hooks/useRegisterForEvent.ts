import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../lib/api';
import { saveRegistration, refreshRegistration } from './registrationCache';

export function useRegisterForEvent(eventId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (data?: { responses: { fieldDefinitionId: string, value: string }[] }) => 
      apiClient<{ status: string }>(`/v1/events/${eventId}/register`, {
        method: 'POST',
        body: data ? JSON.stringify(data) : undefined,
      }),
    onSuccess: (result) => saveRegistration(queryClient, eventId, result.status),
    onError: () => refreshRegistration(queryClient, eventId),
  });
}

export function useCancelRegistration(eventId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => apiClient<void>(`/v1/events/${eventId}/register`, { method: 'DELETE' }),
    onSuccess: () => saveRegistration(queryClient, eventId, 'NOT_REGISTERED'),
    onError: () => refreshRegistration(queryClient, eventId),
  });
}
