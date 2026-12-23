import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('expo-constants', () => ({
  default: {
    expoConfig: { version: '1.0.0' },
  },
}));

vi.mock('react-native', () => ({
  Platform: { OS: 'android' },
}));

const session = vi.hoisted(() => ({ userId: 'original', accessToken: null as string | null, refreshAccessToken: vi.fn() }));

vi.mock('../src/store/auth', () => ({
  useAuthStore: {
    getState: () => ({ ...session }),
  },
}));

vi.mock('../src/store/app-version-store', () => ({
  useAppVersionStore: {
    getState: () => ({
      setUpdateRequired: vi.fn(),
    }),
  },
}));

vi.mock('../src/services/session', () => ({
  teardownSession: vi.fn(),
}));

vi.mock('../src/infrastructure/config', () => ({
  API_BASE_URL: 'https://events.nstsdc.org',
}));

import { apiClient } from '../src/infrastructure/api';

describe('apiClient transient fetch cancel retry', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('retries once on canceled fetch for /auth/mobile/login-id-token and succeeds', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('fetch failed: Fetch request has been canceled'))
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: { get: () => null },
        text: async () => JSON.stringify({ access_token: 'tok', refresh_token: 'ref' }),
      });

    globalThis.fetch = fetchMock as any;

    const res = await apiClient('/auth/mobile/login-id-token', {
      method: 'POST',
      body: JSON.stringify({ id_token: 'abc' }),
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ access_token: 'tok', refresh_token: 'ref' });
  });

  it('throws a user-friendly message if retry also fails with canceled fetch', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new Error('fetch failed: Fetch request has been canceled'));

    globalThis.fetch = fetchMock as any;

    await expect(
      apiClient('/auth/mobile/login-id-token', {
        method: 'POST',
        body: JSON.stringify({ id_token: 'abc' }),
      })
    ).rejects.toThrow(/Connection timed out or was interrupted/i);

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it.each(['request', 'refresh'])('never replays a registration across account changes during %s', async (step) => {
  const previous = globalThis.fetch;
  session.accessToken = 'first';
  session.userId = 'original';
  const switchAccount = () => Object.assign(session, { userId: 'other', accessToken: 'second' });
  session.refreshAccessToken.mockImplementationOnce(async () => {
    switchAccount();
    return { status: 'SUCCESS', token: 'second' };
  });
  globalThis.fetch = vi.fn(async () => {
    if (step === 'request') switchAccount();
    return new Response(null, { status: 401 });
  });
  try {
    await expect(apiClient('/v1/tekron/events/e/register', { method: 'POST' })).rejects.toThrow('Session changed');
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  } finally {
    globalThis.fetch = previous;
    session.accessToken = null;
  }
});
