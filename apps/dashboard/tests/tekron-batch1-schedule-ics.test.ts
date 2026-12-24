import { describe, expect, it } from 'vitest';
import {
  buildEventICS,
  buildScheduleICS,
  findScheduleConflicts,
} from '../lib/tekron-ics';

describe('tekron-ics schedule & conflict helpers', () => {
  it('builds single-event and full-schedule ICS exports cleanly', () => {
    const ev1 = {
      id: 'ev-1',
      title: 'Hackathon Kickoff',
      startTime: '2027-02-10T04:30:00Z',
      endTime: '2027-02-10T06:30:00Z',
      locationName: 'Main Audi',
    };
    const ev2 = {
      id: 'ev-2',
      title: 'RoboWars Finals',
      startTime: '2027-02-10T08:00:00Z',
      endTime: '2027-02-10T10:00:00Z',
      locationName: 'Arena',
    };

    const single = buildEventICS(ev1);
    expect(single).toContain('BEGIN:VCALENDAR');
    expect(single).toContain('SUMMARY:Hackathon Kickoff — Tekron 3.0');
    expect(single.match(/BEGIN:VEVENT/g)?.length).toBe(1);

    const full = buildScheduleICS([ev1, ev2]);
    expect(full).toContain('BEGIN:VCALENDAR');
    expect(full.match(/BEGIN:VEVENT/g)?.length).toBe(2);
    expect(full).toContain('SUMMARY:Hackathon Kickoff — Tekron 3.0');
    expect(full).toContain('SUMMARY:RoboWars Finals — Tekron 3.0');
    expect(full).toContain('END:VCALENDAR');
  });

  it('detects overlapping events and ignores back-to-back events', () => {
    const conflicts = findScheduleConflicts([
      {
        id: 'a',
        title: 'Event A',
        startTime: '2027-02-10T04:30:00Z',
        endTime: '2027-02-10T06:30:00Z',
      },
      {
        id: 'b',
        title: 'Event B',
        startTime: '2027-02-10T06:00:00Z',
        endTime: '2027-02-10T07:30:00Z',
      },
      {
        id: 'c',
        title: 'Event C',
        startTime: '2027-02-10T06:30:00Z',
        endTime: '2027-02-10T08:00:00Z',
      },
    ]);

    expect(conflicts.a).toEqual(['Event B']);
    expect(conflicts.b).toEqual(['Event A', 'Event C']);
    expect(conflicts.c).toEqual(['Event B']);
  });
});

