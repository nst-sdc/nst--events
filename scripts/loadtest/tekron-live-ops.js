import http from 'k6/http';
import { check, sleep } from 'k6';

// Usage:
//   BASE_URL=https://staging-events.nstsdc.org FEST_SLUG=tekron k6 run scripts/loadtest/tekron-live-ops.js
const BASE_URL = (__ENV.BASE_URL || 'http://localhost:3001').replace(/\/$/, '');
const FEST_SLUG = __ENV.FEST_SLUG || 'tekron';

export const options = {
  stages: [
    { duration: '30s', target: 100 },
    { duration: '1m', target: 350 },
    { duration: '1m', target: 500 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<1000'],
  },
};

export default function () {
  const headers = {
    'X-Client-Platform': 'web',
    'X-App-Version': '1.0.0',
  };

  const ready = http.get(`${BASE_URL}/ready`, { headers });
  check(ready, { 'ready 200': (r) => r.status === 200 });

  const lb = http.get(`${BASE_URL}/v1/fests/${FEST_SLUG}/leaderboard/people`, { headers });
  check(lb, { 'leaderboard ok': (r) => r.status === 200 || r.status === 404 });

  const fest = http.get(`${BASE_URL}/v1/fests/${FEST_SLUG}`, { headers });
  check(fest, { 'fest ok': (r) => r.status === 200 || r.status === 404 });

  sleep(0.5);
}

