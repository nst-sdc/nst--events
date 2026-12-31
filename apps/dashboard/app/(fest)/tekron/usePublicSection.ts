'use client';

import { useQuery } from '@tanstack/react-query';
import { getQueryClient } from '../../../lib/query-client';
import { API_BASE_URL } from '../../../lib/api';
import {
  publicHeaders,
  publicPath,
  readPublicSection,
  type PublicSections,
} from './publicSections';

// A cached page can outlive an internal API outage. Recover only missing sections
// through the public ingress without fetching the same server-rendered page again.
export function usePublicSection<K extends keyof PublicSections>(
  path: K,
  initial: PublicSections[K] | null,
) {
  const query = useQuery<PublicSections[K]>(
    {
      queryKey: ['tekron', 'public-section', path],
      enabled: initial === null,
      retry: false,
      networkMode: 'always',
      staleTime: 15000,
      queryFn: async ({ signal }) => {
        const response = await fetch(API_BASE_URL + publicPath + path, {
          headers: publicHeaders,
          credentials: 'omit',
          cache: 'no-store',
          signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
        });
        return readPublicSection(path, response);
      },
    },
    getQueryClient(),
  );
  return {
    data: initial ?? query.data,
    isError: query.isError,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}
