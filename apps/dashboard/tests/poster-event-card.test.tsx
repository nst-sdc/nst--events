import { describe, expect, it } from 'vitest';
import type { EventListItem } from '@nst/shared';
import {
  formatEventVenue,
  getEventStatusPill,
  sortEventsForFeed,
} from '../components/student/home/PosterEventCard';

const baseEvent = (overrides: Partial<EventListItem>): EventListItem =>
  ({
    id: 'evt-1',
    title: 'Sample Event',
    eventType: 'WORKSHOP',
    state: 'PUBLISHED',
    registrationStatus: 'UPCOMING',
    isLocked: false,
    startTime: '2026-12-30T10:00:00.000Z',
    endTime: '2026-12-30T12:00:00.000Z',
    locationName: 'Auditorium 2',
    ...overrides,
  }) as EventListItem;

describe('PosterEventCard helpers', () => {
  const nowMs = Date.parse('2026-12-26T04:00:00.000Z');

  it('marks past events as Ended instead of stale Upcoming', () => {
    const past = baseEvent({
      startTime: '2026-11-22T10:00:00.000Z',
      endTime: '2026-11-22T12:00:00.000Z',
      registrationStatus: undefined,
    });
    expect(getEventStatusPill(past, nowMs).label).toBe('Ended');
  });

  it('marks ongoing events as Live now and cancelled events as Cancelled', () => {
    const live = baseEvent({
      startTime: '2026-12-26T03:00:00.000Z',
      endTime: '2026-12-26T05:00:00.000Z',
    });
    const cancelled = baseEvent({ state: 'CANCELLED' });
    expect(getEventStatusPill(live, nowMs).label).toBe('Live now');
    expect(getEventStatusPill(cancelled, nowMs).label).toBe('Cancelled');
  });

  it('sorts live first, upcoming soonest-first, then ended most-recent-first', () => {
    const endedOld = baseEvent({ id: 'old', startTime: '2026-11-04T10:00:00.000Z', endTime: '2026-11-04T12:00:00.000Z' });
    const endedNew = baseEvent({ id: 'new-ended', startTime: '2026-12-01T10:00:00.000Z', endTime: '2026-12-01T12:00:00.000Z' });
    const upcomingLate = baseEvent({ id: 'late', startTime: '2027-01-20T10:00:00.000Z', endTime: '2027-01-20T12:00:00.000Z' });
    const upcomingSoon = baseEvent({ id: 'soon', startTime: '2026-12-28T10:00:00.000Z', endTime: '2026-12-28T12:00:00.000Z' });
    const live = baseEvent({ id: 'live', startTime: '2026-12-26T03:30:00.000Z', endTime: '2026-12-26T05:00:00.000Z' });

    const sorted = sortEventsForFeed([endedNew, upcomingLate, endedOld, upcomingSoon, live], nowMs);
    expect(sorted.map((e) => e.id)).toEqual(['live', 'soon', 'late', 'new-ended', 'old']);
  });

  it('normalizes bare room numbers and missing venues cleanly', () => {
    expect(formatEventVenue('501')).toBe('Room 501');
    expect(formatEventVenue('B-204')).toBe('Room B-204');
    expect(formatEventVenue('  Turing Innovation Hall & Cloud Lab  ')).toBe('Turing Innovation Hall & Cloud Lab');
    expect(formatEventVenue('')).toBe('Venue TBA');
    expect(formatEventVenue(null)).toBe('Venue TBA');
  });
});
