import { limit } from '../lib/config.js';
import http from 'k6/http';
import { check } from 'k6';
import { Counter, Rate } from 'k6/metrics';
import { getBaseUrl, loadTestUsers, pickUserForVu, authHeaders, thinkTime } from '../lib/config.js';

const BASE_URL = getBaseUrl();
const users = loadTestUsers();
const TEST_EVENT_ID = __ENV.TEST_EVENT_ID || '';
const TEST_CAPACITY_EVENT_ID = __ENV.TEST_CAPACITY_EVENT_ID || '';

const regCreated = new Counter('nst_registration_created');
const regDuplicateOrFull = new Counter('nst_registration_duplicate_or_full');
const regUnexpectedError = new Rate('nst_registration_unexpected_error');

export const options = {
  stages: [
    { duration: __ENV.RAMP_UP || '20s', target: Number(__ENV.REG_VUS || 20) },
    { duration: __ENV.HOLD || '40s', target: Number(__ENV.REG_VUS || 20) },
    { duration: __ENV.RAMP_DOWN || '10s', target: 0 },
  ],
  gracefulRampDown: '10s',
  thresholds: {
    nst_registration_unexpected_error: [`rate<${limit('MAX_ERROR_RATE', 0.02, 1)}`],
    http_req_duration: [`p(95)<${limit('P95_MS', 1000)}`],
  },
};

export function registrationStep() {
  if (!TEST_EVENT_ID) {
    throw new Error('TEST_EVENT_ID is required for registration scenario (dedicated test event only).');
  }

  const user = pickUserForVu(users, __VU);
  const headers = authHeaders(user.accessToken);
  const payload = JSON.stringify({ responses: [] });

  // 1. Register for the primary dedicated test event
  const res = http.post(`${BASE_URL}/v1/events/${TEST_EVENT_ID}/register`, payload, {
    headers,
    tags: { name: 'POST /v1/events/:id/register' },
    responseCallback: http.expectedStatuses(201, 400, 409, 422),
  });

  const isExpected = [201, 400, 409, 422].includes(res.status);
  check(res, {
    'register returns 201 or expected conflict/capacity (400/409/422)': () => isExpected,
  });

  if (res.status === 201) regCreated.add(1);
  else if (isExpected) regDuplicateOrFull.add(1);
  regUnexpectedError.add(!isExpected);

  // 2. Duplicate-registration check (same user re-submitting)
  if (__ENV.CHECK_DUPLICATE === 'true') {
    const dupRes = http.post(`${BASE_URL}/v1/events/${TEST_EVENT_ID}/register`, payload, {
      headers,
      tags: { name: 'POST /v1/events/:id/register (duplicate)' },
      responseCallback: http.expectedStatuses(400, 409, 422),
    });
    check(dupRes, {
      'duplicate registration rejected (400/409/422)': (r) => [400, 409, 422].includes(r.status),
    });
  }

  // 3. Capacity-limit contention check on dedicated low-capacity test event
  if (TEST_CAPACITY_EVENT_ID) {
    const capRes = http.post(`${BASE_URL}/v1/events/${TEST_CAPACITY_EVENT_ID}/register`, payload, {
      headers,
      tags: { name: 'POST /v1/events/:id/register (capacity)' },
      responseCallback: http.expectedStatuses(201, 400, 409, 422),
    });
    check(capRes, {
      'capacity event returns 201 or expected full/conflict': (r) =>
        [201, 400, 409, 422].includes(r.status),
    });
  }

  // 4. Verify registration list
  const listRes = http.get(`${BASE_URL}/v1/users/me/registrations`, {
    headers,
    tags: { name: 'GET /v1/users/me/registrations' },
  });
  check(listRes, { 'my registrations 200': (r) => r.status === 200 });

  thinkTime('THINK_TIME_MIN_S', 'THINK_TIME_MAX_S', 2, 5);
}

export default registrationStep;

