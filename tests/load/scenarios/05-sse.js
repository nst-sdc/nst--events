import { limit } from '../lib/config.js';
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Rate, Trend } from 'k6/metrics';
import { getBaseUrl, loadTestUsers, pickUserForVu } from '../lib/config.js';

const BASE_URL = getBaseUrl();
const users = loadTestUsers();
const TEST_EVENT_ID = __ENV.TEST_EVENT_ID || '';
const SSE_HOLD_SECONDS = Number(__ENV.SSE_HOLD_SECONDS || 35); // > 30s to span at least 1 server heartbeat
const SSE_STREAM_TYPE = __ENV.SSE_STREAM_TYPE || 'notifications'; // 'notifications' | 'event'

const sseHoldHealthy = new Rate('nst_sse_hold_healthy');
const sseUnexpectedClose = new Counter('nst_sse_unexpected_close');
const sseReconnects = new Counter('nst_sse_reconnects');
const sseConnectionDuration = new Trend('nst_sse_connection_duration_ms', true);

export const options = {
  stages: [
    { duration: __ENV.RAMP_UP || '20s', target: Number(__ENV.SSE_VUS || 50) },
    { duration: __ENV.HOLD || '1m15s', target: Number(__ENV.SSE_VUS || 50) },
    { duration: __ENV.RAMP_DOWN || '15s', target: 0 },
  ],
  gracefulRampDown: '15s',
  thresholds: {
    nst_sse_hold_healthy: [`rate>${limit('MIN_SUCCESS_RATE', 0.95, 1)}`],
  },
};

export function sseStep() {
  const user = pickUserForVu(users, __VU);

  let url = `${BASE_URL}/v1/notifications/live`;
  let tagName = 'GET /v1/notifications/live';
  if (SSE_STREAM_TYPE === 'event') {
    if (!TEST_EVENT_ID) {
      throw new Error('TEST_EVENT_ID is required when SSE_STREAM_TYPE=event');
    }
    url = `${BASE_URL}/v1/events/${TEST_EVENT_ID}/live`;
    tagName = 'GET /v1/events/:id/live';
  }

  // Standard k6/http holds the SSE connection open until timeout (error_code 1050)
  // or server-initiated close. A 1050 timeout after SSE_HOLD_SECONDS means the
  // stream remained open without premature server/proxy termination.
  const startMs = Date.now();
  const res = http.get(url, {
    headers: {
      Authorization: `Bearer ${user.accessToken}`,
      Accept: 'text/event-stream',
      'Cache-Control': 'no-cache',
    },
    timeout: `${SSE_HOLD_SECONDS}s`,
    tags: { name: tagName },
    responseCallback: http.expectedStatuses(200),
  });
  const elapsedMs = Date.now() - startMs;
  sseConnectionDuration.add(elapsedMs);

  const heldUntilTimeout = res.status === 0 && res.error_code === 1050 && elapsedMs >= (SSE_HOLD_SECONDS - 2) * 1000;
  const closedCleanly200 = res.status === 200;
  const healthy = heldUntilTimeout || closedCleanly200;

  check(res, {
    'SSE held open for hold window or returned 200': () => healthy,
  });

  sseHoldHealthy.add(healthy);
  if (!healthy) {
    sseUnexpectedClose.add(1);
  }

  // Simulate client EventSource reconnect backoff between iterations
  sseReconnects.add(1);
  sleep(1 + Math.random() * 2);
}

export default sseStep;

