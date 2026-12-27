/* eslint-disable @typescript-eslint/no-explicit-any */
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../lib/api';

export interface MyRegistration {
  id: string;
  eventId: string;
  registrationStatus: 'REGISTERED' | 'FORMING' | 'WAITLISTED' | 'CANCELLED';
  participationRole: string;
  registeredAt: string;
  cancelledAt: string | null;
  event: any; // We can use the Event shape from DATA_CONTRACT
  team: {
    id: string;
    name: string;
    leaderId: string;
    status: string;
    memberCount: number;
  } | null;
}

export function useMyRegistrations() {
  return useQuery<MyRegistration[]>({
    queryKey: ['my-registrations'],
    queryFn: () => apiClient<MyRegistration[]>('/v1/users/me/registrations'),
  });
}
