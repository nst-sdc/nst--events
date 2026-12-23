import { SharedArray } from 'k6/data';
import { sleep } from 'k6';

/**
 * Shared configuration & safety guardrails for NST Events k6 load tests.
 *
 * Safety rules:
 * - BASE_URL is mandatory (no implicit default).
 * - Production domains (nstsdc.org) are unconditionally blocked.
 * - Full 10k scenario requires explicit FULL_10K_OPT_IN=true.
 */

const BLOCKED_HOST_PATTERNS = [
  /nstsdc\.org/i,
  /\.nstsdc\./i,
];

export function getBaseUrl() {
  const raw = (__ENV.BASE_URL || '').trim().replace(/\/+$/, '');
  if (!raw) {
    throw new Error(
      'BASE_URL is required (e.g. -e BASE_URL=http://localhost:3001 or staging URL). Refusing to run without an explicit target.'
    );
  }
  for (const pattern of BLOCKED_HOST_PATTERNS) {
    if (pattern.test(raw)) {
      throw new Error(
        `SAFETY BLOCK: Refusing to run load test against production-like host "${raw}". Use an isolated local or staging environment.`
      );
    }
  }
  return raw;
}

export function loadTestUsers() {
  const usersFile = __ENV.LOADTEST_USERS_FILE || '../.generated/users.json';
  return new SharedArray('loadtest_users', () => {
    const raw = open(usersFile);
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      throw new Error(`LOADTEST_USERS_FILE (${usersFile}) must be a non-empty JSON array.`);
    }
    return parsed;
  });
}

export function pickUserForVu(users, vuId) {
  return users[(vuId - 1) % users.length];
}

export function authHeaders(token, extra = {}) {
  return Object.assign(
    {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'X-Client-Platform': __ENV.CLIENT_PLATFORM || 'mobile',
      'X-App-Version': __ENV.APP_VERSION || '1.0.0',
    },
    extra
  );
}

export function thinkTime(minEnv = 'THINK_TIME_MIN_S', maxEnv = 'THINK_TIME_MAX_S', defaultMin = 2, defaultMax = 6) {
  const min = Number(__ENV[minEnv] || defaultMin);
  const max = Number(__ENV[maxEnv] || defaultMax);
  const duration = min + Math.random() * Math.max(0, max - min);
  sleep(duration);
}

export function requireOptIn10k() {
  if (__ENV.FULL_10K_OPT_IN !== 'true') {
    throw new Error(
      'Full 10,000-VU mixed workload is opt-in. Pass -e FULL_10K_OPT_IN=true to run at full scale, or use -e PROFILE=smoke / -e PROFILE=staged.'
    );
  }
}


// Threshold inputs are numbers, never arbitrary k6 expressions.
export function limit(name, fallback, max = 600000) {
  const n = Number(__ENV[name] ?? fallback);
  if (!Number.isFinite(n) || n <= 0 || n > max) throw new Error('Invalid threshold ' + name);
  return n;
}
