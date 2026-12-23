import { limit } from '../lib/config.js';
import { requireOptIn10k } from '../lib/config.js';
import { browsingStep } from './02-browsing.js';
import { registrationStep } from './03-registration.js';
import { attendanceStep } from './04-attendance.js';
import { sseStep } from './05-sse.js';

// Safety gate: full 10k scenario is opt-in unless PROFILE=smoke or PROFILE=staged is selected.
const PROFILE = (__ENV.PROFILE || '10k').toLowerCase();
if (PROFILE === '10k') {
  requireOptIn10k();
}

const scale = PROFILE === 'smoke' ? 0.005 : PROFILE === 'staged' ? 0.1 : 1.0;

const BROWSING_VUS = Number(__ENV.MIXED_BROWSING_VUS || Math.max(1, Math.round(6000 * scale)));
const SSE_VUS = Number(__ENV.MIXED_SSE_VUS || Math.max(1, Math.round(2000 * scale)));
const REG_VUS = Number(__ENV.MIXED_REG_VUS || Math.max(1, Math.round(1000 * scale)));
const ATT_VUS = Number(__ENV.MIXED_ATT_VUS || Math.max(1, Math.round(1000 * scale)));

const RAMP_UP = __ENV.RAMP_UP || (PROFILE === 'smoke' ? '15s' : '3m');
const HOLD = __ENV.HOLD || (PROFILE === 'smoke' ? '30s' : '5m');
const RAMP_DOWN = __ENV.RAMP_DOWN || (PROFILE === 'smoke' ? '15s' : '1m');

export const options = {
  scenarios: {
    browsing_vus: {
      executor: 'ramping-vus',
      exec: 'browsing',
      startVUs: 0,
      stages: [
        { duration: RAMP_UP, target: BROWSING_VUS },
        { duration: HOLD, target: BROWSING_VUS },
        { duration: RAMP_DOWN, target: 0 },
      ],
      gracefulRampDown: '30s',
      gracefulStop: '30s',
    },
    sse_persistent_vus: {
      executor: 'ramping-vus',
      exec: 'sse',
      startVUs: 0,
      stages: [
        { duration: RAMP_UP, target: SSE_VUS },
        { duration: HOLD, target: SSE_VUS },
        { duration: RAMP_DOWN, target: 0 },
      ],
      gracefulRampDown: '30s',
      gracefulStop: '45s',
    },
    registration_vus: {
      executor: 'ramping-vus',
      exec: 'registration',
      startVUs: 0,
      stages: [
        { duration: RAMP_UP, target: REG_VUS },
        { duration: HOLD, target: REG_VUS },
        { duration: RAMP_DOWN, target: 0 },
      ],
      gracefulRampDown: '30s',
      gracefulStop: '30s',
    },
    attendance_vus: {
      executor: 'ramping-vus',
      exec: 'attendance',
      startVUs: 0,
      stages: [
        { duration: RAMP_UP, target: ATT_VUS },
        { duration: HOLD, target: ATT_VUS },
        { duration: RAMP_DOWN, target: 0 },
      ],
      gracefulRampDown: '30s',
      gracefulStop: '30s',
    },
  },
  thresholds: {
    'http_req_duration{scenario:browsing_vus}': [`p(95)<${limit('P95_MS', 1000)}`, `p(99)<${limit('P99_MS', 2500)}`],
    'http_req_duration{scenario:registration_vus}': [`p(95)<${limit('P95_MS', 1500)}`],
    'http_req_duration{scenario:attendance_vus}': [`p(95)<${limit('P95_MS', 1500)}`],
    nst_registration_unexpected_error: [`rate<${limit('MAX_ERROR_RATE', 0.02, 1)}`],
    nst_attendance_unexpected_error: [`rate<${limit('MAX_ERROR_RATE', 0.02, 1)}`],
    nst_sse_hold_healthy: [`rate>${limit('MIN_SUCCESS_RATE', 0.95, 1)}`],
  },
};

export function browsing() {
  browsingStep();
}

export function sse() {
  sseStep();
}

export function registration() {
  registrationStep();
}

export function attendance() {
  attendanceStep();
}

