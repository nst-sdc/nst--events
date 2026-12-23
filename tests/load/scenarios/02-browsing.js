import { limit } from '../lib/config.js';
import http from 'k6/http';
import { check } from 'k6';
import { getBaseUrl, loadTestUsers, pickUserForVu, authHeaders, thinkTime } from '../lib/config.js';

const BASE_URL = getBaseUrl();
const users = loadTestUsers();
const TEST_EVENT_ID = __ENV.TEST_EVENT_ID || '';
const TEST_CLUB_ID = __ENV.TEST_CLUB_ID || '';

export const options = {
  stages: [
    { duration: __ENV.RAMP_UP || '30s', target: Number(__ENV.BROWSING_VUS || 50) },
    { duration: __ENV.HOLD || '1m', target: Number(__ENV.BROWSING_VUS || 50) },
    { duration: __ENV.RAMP_DOWN || '15s', target: 0 },
  ],
  gracefulRampDown: '15s',
  thresholds: {
    http_req_failed: [`rate<${limit('MAX_ERROR_RATE', 0.02, 1)}`],
    http_req_duration: [`p(95)<${limit('P95_MS', 800)}`, `p(99)<${limit('P99_MS', 1500)}`],
  },
};

export function browsingStep() {
  const user = pickUserForVu(users, __VU);
  const headers = authHeaders(user.accessToken);

  const pubRes = http.get(`${BASE_URL}/v1/events/public`, {
    headers: {
      'X-Client-Platform': 'web',
      'X-App-Version': __ENV.APP_VERSION || '1.0.0',
    },
    tags: { name: 'GET /v1/events/public' },
  });
  check(pubRes, { 'public events 200': (r) => r.status === 200 });

  thinkTime('THINK_TIME_MIN_S', 'THINK_TIME_MAX_S', 1, 3);

  const eventsRes = http.get(`${BASE_URL}/v1/events`, {
    headers,
    tags: { name: 'GET /v1/events' },
  });
  check(eventsRes, { 'events list 200': (r) => r.status === 200 });

  let eventId = TEST_EVENT_ID;
  if (!eventId && eventsRes.status === 200) {
    try {
      const body = eventsRes.json();
      const items = Array.isArray(body) ? body : body.data || body.events || [];
      if (items.length > 0 && items[0].id) {
        eventId = items[0].id;
      }
    } catch (_) {
      // ignore parse errors
    }
  }

  if (eventId) {
    const detailRes = http.get(`${BASE_URL}/v1/events/${eventId}`, {
      headers,
      tags: { name: 'GET /v1/events/:id' },
    });
    check(detailRes, { 'event detail 200': (r) => r.status === 200 });
  }

  thinkTime('THINK_TIME_MIN_S', 'THINK_TIME_MAX_S', 2, 5);

  const clubsRes = http.get(`${BASE_URL}/clubs`, {
    headers,
    tags: { name: 'GET /clubs' },
  });
  check(clubsRes, { 'clubs list 200': (r) => r.status === 200 });

  let clubId = TEST_CLUB_ID;
  if (!clubId && clubsRes.status === 200) {
    try {
      const body = clubsRes.json();
      const items = Array.isArray(body) ? body : body.data || body.clubs || [];
      if (items.length > 0 && items[0].id) {
        clubId = items[0].id;
      }
    } catch (_) {
      // ignore
    }
  }

  if (clubId) {
    const clubDetailRes = http.get(`${BASE_URL}/clubs/${clubId}`, {
      headers,
      tags: { name: 'GET /clubs/:id' },
    });
    check(clubDetailRes, { 'club detail 200': (r) => r.status === 200 });
  }

  const myRegRes = http.get(`${BASE_URL}/v1/users/me/registrations`, {
    headers,
    tags: { name: 'GET /v1/users/me/registrations' },
  });
  check(myRegRes, { 'my registrations 200': (r) => r.status === 200 });

  const notifRes = http.get(`${BASE_URL}/v1/notifications`, {
    headers,
    tags: { name: 'GET /v1/notifications' },
  });
  check(notifRes, { 'notifications 200': (r) => r.status === 200 });

  thinkTime('THINK_TIME_MIN_S', 'THINK_TIME_MAX_S', 3, 7);
}

export default browsingStep;

