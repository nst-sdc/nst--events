import { useQuery } from '@tanstack/react-query';
import { apiClient } from '../infrastructure/api';

export interface AppConfig {
  tekronMode: boolean;
  festSlug: string;
  minAppVersion: string;
  paymentsMode: 'off' | 'test' | 'live';
  termsVersion: number;
  theme: {
    primary: string;
    background: string;
    surface: string;
  };
}

export const DEFAULT_TEKRON_APP_CONFIG: AppConfig = {
  tekronMode: false,
  festSlug: 'tekron',
  minAppVersion: '1.0.0',
  paymentsMode: 'off',
  termsVersion: 1,
  theme: {
    primary: '#2563EB',
    background: '#09090B',
    surface: '#18181B',
  },
};

export function useAppConfig() {
  return useQuery<AppConfig>({
    queryKey: ['app-config'],
    queryFn: async () => {
      try {
        const res = await apiClient('/v1/app-config');
        return { ...DEFAULT_TEKRON_APP_CONFIG, ...res };
      } catch {
        return DEFAULT_TEKRON_APP_CONFIG;
      }
    },
    staleTime: 5 * 60 * 1000,
    placeholderData: DEFAULT_TEKRON_APP_CONFIG,
  });
}
