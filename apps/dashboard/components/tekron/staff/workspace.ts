'use client';
import { createContext, useContext } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getQueryClient } from '@/lib/query-client';
import { tekronFetch } from '@/lib/tekron-fetch';
import type { components } from '../../../../../packages/shared/src/generated/openapi';

export type Workspace = components['schemas']['TekronStaffWorkspace'];
export type RoleImpact = components['schemas']['TekronRoleImpact'];
export function useRoleImpact(member?: string, revision?: string) {
  const operator = useWorkspace()?.userId;
  return useQuery(
    {
      queryKey: ['tekron', 'staff', operator, 'review', member, revision],
      enabled: !!member && !!operator,
      staleTime: 0,
      gcTime: 0,
      retry: false,
      queryFn: async ({ signal }) => {
        const response = await tekronFetch('/v1/staff/roster/' + encodeURIComponent(member ?? ''), {
          signal,
        });
        if (!response.ok) throw Error('Could not check current access. Refresh before continuing.');
        const impact: RoleImpact = await response.json();
        if (impact.revision !== revision || !Array.isArray(impact.grants))
          throw Error('Staff access changed. Refresh the roster and review again.');
        return impact;
      },
    },
    getQueryClient(),
  );
}
export type DutyEvent = Workspace['events'][number];
export const StaffContext = createContext<Workspace | null>(null);
export function useWorkspace() {
  return useContext(StaffContext);
}
export function useStaffSession() {
  return useQuery(
    {
      queryKey: ['tekron', 'workspace'],
      queryFn: async ({ signal }) => {
        const response = await tekronFetch('/v1/staff/workspace', { signal });
        if (!response.ok) throw new Error(String(response.status));
        const data: Workspace = await response.json();
        if (!data.userId || !data.roles?.length || !Array.isArray(data.events)) throw new Error('403');
        return data;
      },
      staleTime: 0,
      gcTime: 0,
      retry: false,
      refetchOnWindowFocus: true,
      refetchInterval: 60000,
    },
    getQueryClient(),
  );
}
export function refreshWorkspace() {
  return getQueryClient().invalidateQueries({ queryKey: ['tekron', 'workspace'] });
}
export function primaryDuty(events: DutyEvent[], now: number) {
  return events
    .filter((e) => (e.scan || e.kit) && Date.parse(e.end) > now)
    .sort((a, b) => Date.parse(a.start) - Date.parse(b.start))[0];
}
export function gateLink(e: DutyEvent, kit = !e.scan) {
  return '/tekron/staff/checkin?eventId=' + encodeURIComponent(e.id) + (kit ? '&mode=swag' : '');
}
