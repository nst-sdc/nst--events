import { limit } from '../lib/config.js';
import http from 'k6/http';
import { check, sleep } from 'k6';
import { getBaseUrl, loadTestUsers, pickUserForVu, authHeaders } from '../lib/config.js';

const BASE_URL = getBaseUrl();
const users = loadTestUsers();

export const options = {
  vus: Number(__ENV.SMOKE_VUS || 2),
  duration: __ENV.SMOKE_DURATION || '15s',
  thresholds: {
    http_req_failed: [`rate<${limit('MAX_ERROR_RATE', 0.01, 1)}`],
    http_req_duration: [`p(95)<${limit('P95_MS', 500)}`],
  },
};

export default function () {
  const user = pickUserForVu(users, __VU);
  const headers = authHeaders(user.accessToken);

  const healthRes = http.get(`${BASE_URL}/health`, { tags: { name: 'GET /health' } });
  check(healthRes, { 'health 200': (r) => r.status === 200 });

  const readyRes = http.get(`${BASE_URL}/ready`, { tags: { name: 'GET /ready' } });
  check(readyRes, { 'ready 200': (r) => r.status === 200 });

  const meRes = http.get(`${BASE_URL}/v1/users/me`, { headers, tags: { name: 'GET /v1/users/me' } });
  check(meRes, { 'users/me 200': (r) => r.status === 200 });

  const eventsRes = http.get(`${BASE_URL}/v1/events`, { headers, tags: { name: 'GET /v1/events' } });
  check(eventsRes, { 'events 200': (r) => r.status === 200 });

  const clubsRes = http.get(`${BASE_URL}/clubs`, { headers, tags: { name: 'GET /clubs' } });
  check(clubsRes, { 'clubs 200': (r) => r.status === 200 });

  const unreadRes = http.get(`${BASE_URL}/v1/notifications/unread-count`, {
    headers,
    tags: { name: 'GET /v1/notifications/unread-count' },
  });
  check(unreadRes, { 'notifications/unread-count 200': (r) => r.status === 200 });

  if (__ENV.TEST_REFRESH === 'true' && user.refreshToken) {
    const refreshRes = http.post(
      `${BASE_URL}/auth/refresh`,
      JSON.stringify({ refresh_token: user.refreshToken }),
      { headers: authHeaders(user.accessToken), tags: { name: 'POST /auth/refresh' } }
    );
    check(refreshRes, { 'auth/refresh 200': (r) => r.status === 200 });
  }

  sleep(1);
}

