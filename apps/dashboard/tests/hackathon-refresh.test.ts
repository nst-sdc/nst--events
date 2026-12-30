import { afterEach, expect, it, vi } from 'vitest';
import { publicRead, watchSchedule } from '../app/(fest)/tekron/hackathon/refresh';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('spreads requests, pauses in the background and resumes without duplicate timers', () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
  const poll = vi.fn();
  const stop = watchSchedule(poll);
  vi.advanceTimersByTime(54999);
  expect(poll).not.toHaveBeenCalled();
  vi.advanceTimersByTime(10002);
  expect(poll).toHaveBeenCalledTimes(1);
  hidden.mockReturnValue(true);
  document.dispatchEvent(new Event('visibilitychange'));
  vi.advanceTimersByTime(180000);
  expect(poll).toHaveBeenCalledTimes(1);
  hidden.mockReturnValue(false);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(poll).toHaveBeenCalledTimes(2);
  window.dispatchEvent(new Event('online'));
  vi.advanceTimersByTime(65000);
  expect(poll).toHaveBeenCalledTimes(4);
  stop();
  window.dispatchEvent(new Event('online'));
  vi.advanceTimersByTime(120000);
  expect(poll).toHaveBeenCalledTimes(4);
});

it('checks the server shortly after a phase boundary', () => {
  vi.useFakeTimers();
  const poll = vi.fn();
  const stop = watchSchedule(poll, Date.now() + 5000);
  vi.advanceTimersByTime(5000);
  expect(poll).not.toHaveBeenCalled();
  vi.advanceTimersByTime(3501);
  expect(poll).toHaveBeenCalledTimes(1);
  stop();
});

it('never attaches a session to shared public reads', async () => {
  const mock = vi.fn().mockResolvedValue(Response.json({}));
  vi.stubGlobal('fetch', mock);
  await publicRead('/v1/hackathons/current', new AbortController().signal);
  expect(mock.mock.calls[0][1].credentials).toBe('omit');
  expect(mock.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
});
