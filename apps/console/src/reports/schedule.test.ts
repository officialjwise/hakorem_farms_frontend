import { describe, expect, it } from 'vitest';
import { clockOf, cronOf, timeOf } from './schedule';

const base = { hour: 6, minute: 30, dayOfWeek: 1, dayOfMonth: 1 };

describe('a schedule’s time as the API takes it (2.56.0)', () => {
  it('writes a daily, weekly or monthly cron, never both days', () => {
    expect(cronOf({ ...base, frequency: 'DAILY' })).toBe('30 6 * * *');
    expect(cronOf({ ...base, frequency: 'WEEKLY', hour: 18, minute: 0, dayOfWeek: 6 })).toBe(
      '0 18 * * 6',
    );
    expect(cronOf({ ...base, frequency: 'MONTHLY', hour: 7, minute: 0, dayOfMonth: 1 })).toBe(
      '0 7 1 * *',
    );
  });

  it('reads back the contract’s three examples', () => {
    expect(timeOf('30 6 * * *')).toEqual({ ...base, frequency: 'DAILY' });
    expect(timeOf('0 18 * * 6')).toEqual({
      ...base,
      hour: 18,
      minute: 0,
      frequency: 'WEEKLY',
      dayOfWeek: 6,
    });
    expect(timeOf('0 7 1 * *')).toEqual({
      ...base,
      hour: 7,
      minute: 0,
      frequency: 'MONTHLY',
      dayOfMonth: 1,
    });
  });

  it('round-trips every form it writes', () => {
    for (const frequency of ['DAILY', 'WEEKLY', 'MONTHLY'] as const) {
      const time = { ...base, frequency, dayOfWeek: 0, dayOfMonth: 28, hour: 23, minute: 59 };
      const back = timeOf(cronOf(time));
      expect(back === null ? null : cronOf(back)).toBe(cronOf(time));
    }
  });

  it('puts nothing else into words: both days, ranges, steps, a month, out of range', () => {
    for (const cron of [
      '0 7 1 * 1',
      '*/5 * * * *',
      '0 7 29 * *',
      '0 7 * 1 *',
      '0 24 * * *',
      '60 7 * * *',
      '0 7 * * 7',
      '0 7 1-5 * *',
      '07 7 * * *',
      '0 7 * *',
      '',
    ]) {
      expect(timeOf(cron)).toBeNull();
    }
  });

  it('shows and reads the clock time', () => {
    expect(clockOf({ hour: 6, minute: 5 })).toBe('06:05');
  });
});
