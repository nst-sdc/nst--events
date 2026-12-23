import { describe, expect, it } from 'vitest';
import { toLocalInput, toISOOrNull } from '../lib/tekron-time';

describe('Tekron venue time', () => {
  it.each([
    ['2027-01-28T18:30:00.000Z', '2027-01-29T00:00'],
    ['2027-03-13T21:00:00.000Z', '2027-03-14T02:30'],
    ['2027-11-06T20:00:00.000Z', '2027-11-07T01:30'],
  ])('round trips %s independent of device DST', (iso, wall) => {
    expect(toLocalInput(iso)).toBe(wall);
    expect(toISOOrNull(wall)).toBe(iso);
  });
  it('rejects impossible calendar dates', () => {
    expect(toISOOrNull('2027-02-29T18:30')).toBeNull();
    expect(toISOOrNull('')).toBeNull();
  });
});
