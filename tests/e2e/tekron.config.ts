import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:43871';
export default defineConfig({
  testMatch: 'tekron.spec.ts',
  workers: 1,
  timeout: 60000,
  use: { baseURL: origin, timezoneId: 'America/New_York', serviceWorkers: 'block' },
  webServer: [
    { command: 'node tekron-fixture.mjs', url: 'http://127.0.0.1:43872/v1/fests/tekron' },
    {
      command: 'cd ../../apps/dashboard && pnpm exec next dev --webpack -H 127.0.0.1 -p 43871',
      url: origin + '/tekron',
      env: {
        API_INTERNAL_URL: 'http://127.0.0.1:43872',
        NEXT_PUBLIC_API_URL: origin,
        NEXT_TELEMETRY_DISABLED: '1',
      },
      timeout: 120000,
    },
  ],
});
