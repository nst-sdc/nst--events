import http from 'k6/http';
import { check } from 'k6';
import { Counter, Rate } from 'k6/metrics';
import { getBaseUrl, loadTestUsers, pickUserForVu, authHeaders, thinkTime } from '../lib/config.js';
import { generateTotpToken } from '../lib/totp.js';

const BASE_URL = getBaseUrl();
const users = loadTestUsers();
const TEST_SESSION_ID = __ENV.TEST_SESSION_ID || '';
const TEST_QR_SECRET = __ENV.TEST_QR_SECRET || '';
const TEST_VENUE_LAT = Number(__ENV.TEST_VENUE_LAT || 18.6298);
const TEST_VENUE_LNG = Number(__ENV.TEST_VENUE_LNG || 73.7997);

const attMarked = new Counter('nst_attendance_marked');
const attIdempotent = new Counter('nst_attendance_idempotent');
const attUnexpectedError = new Rate('nst_attendance_unexpected_error');

export const options = {
  stages: [
    { duration: __ENV.RAMP_UP || '20s', target: Number(__ENV.ATT_VUS || 20) },
    { duration: __ENV.HOLD || '40s', target: Number(__ENV.ATT_VUS || 20) },
    { duration: __ENV.RAMP_DOWN || '10s', target: 0 },
  ],
  gracefulRampDown: '10s',
  thresholds: {
    nst_attendance_unexpected_error: ['rate<0.02'],
    http_req_duration: ['p(95)<1000'],
  },
};

export function attendanceStep() {
  if (!TEST_SESSION_ID || !TEST_QR_SECRET) {
    throw new Error(
      'TEST_SESSION_ID and TEST_QR_SECRET are required for attendance scenario (dedicated test session only).'
    );
  }

  const user = pickUserForVu(users, __VU);
  const headers = authHeaders(user.accessToken);
  const totpToken = generateTotpToken(TEST_SESSION_ID, TEST_QR_SECRET);

  const body = JSON.stringify({
    session_id: TEST_SESSION_ID,
    totp_token: totpToken,
    latitude: TEST_VENUE_LAT,
    longitude: TEST_VENUE_LNG,
    device_id: `loadtest-device-${user.userId}`,
    device_os: 'android',
    gps_accuracy: 10.5,
    mock_location_detected: false,
    app_version: __ENV.APP_VERSION || '1.0.0',
  });

  const markRes = http.post(`${BASE_URL}/v1/attendance/mark`, body, {
    headers,
    tags: { name: 'POST /v1/attendance/mark' },
    responseCallback: http.expectedStatuses(200, 201, 409, 422),
  });

  // 201 = newly marked, 200 = idempotent repeat, 409 = already marked on subsequent VU iteration
  const isExpected = [200, 201, 409].includes(markRes.status);
  check(markRes, {
    'attendance/mark 200, 201, or expected 409 already-marked': () => isExpected,
  });

  if (markRes.status === 201) attMarked.add(1);
  else if (markRes.status === 200 || markRes.status === 409) attIdempotent.add(1);
  attUnexpectedError.add(!isExpected);

  const meAttRes = http.get(`${BASE_URL}/v1/users/me/attendance`, {
    headers,
    tags: { name: 'GET /v1/users/me/attendance' },
  });
  check(meAttRes, { 'users/me/attendance 200': (r) => r.status === 200 });

  thinkTime('THINK_TIME_MIN_S', 'THINK_TIME_MAX_S', 3, 7);
}

export default attendanceStep;

