import { describe, expect, it } from 'vitest';
import {
  MONTHS_AHEAD,
  PARTITIONED_TABLES,
  RETENTION_MONTHS,
  isExpired,
  monthRange,
  partitionName,
  plannedMonths,
  suffixOf,
} from '../partitions.js';

describe('monthRange', () => {
  it('spans exactly the UTC month containing the date', () => {
    expect(monthRange(new Date('2026-11-10T09:00:00Z'))).toEqual({
      suffix: '202611',
      from: '2026-11-01',
      to: '2026-12-01',
    });
  });

  it('rolls the year over at December', () => {
    expect(monthRange(new Date('2026-12-15T00:00:00Z'), 1)).toEqual({
      suffix: '202701',
      from: '2027-01-01',
      to: '2027-02-01',
    });
  });

  it('handles February in a leap year', () => {
    expect(monthRange(new Date('2028-02-29T23:59:59Z'))).toEqual({
      suffix: '202802',
      from: '2028-02-01',
      to: '2028-03-01',
    });
  });

  it('is computed in UTC, not in the local zone', () => {
    // Dhaka is UTC+6. An instant that is already the 1st locally but still the last
    // day of the previous month in UTC must land in the UTC month — partition bounds
    // are UTC, and a mismatch means an INSERT with no home.
    expect(monthRange(new Date('2026-11-30T20:00:00Z')).suffix).toBe('202611');
    expect(monthRange(new Date('2026-12-01T00:00:00Z')).suffix).toBe('202612');
  });

  it('produces contiguous, non-overlapping ranges', () => {
    const months = Array.from({ length: 14 }, (_, i) =>
      monthRange(new Date('2026-11-10T00:00:00Z'), i),
    );
    for (let i = 1; i < months.length; i++) {
      expect(months[i]!.from).toBe(months[i - 1]!.to);
    }
  });
});

describe('plannedMonths', () => {
  it('covers this month plus the configured lookahead', () => {
    const planned = plannedMonths(new Date('2026-11-10T00:00:00Z'));
    expect(planned).toHaveLength(MONTHS_AHEAD + 1);
    expect(planned[0]!.suffix).toBe('202611');
    expect(planned.at(-1)!.suffix).toBe('202702');
  });

  it('always includes today, because a table with no partition for today rejects every insert', () => {
    for (const iso of ['2026-01-01T00:00:00Z', '2026-06-15T12:00:00Z', '2026-12-31T23:59:59Z']) {
      const now = new Date(iso);
      expect(plannedMonths(now)[0]!.suffix).toBe(monthRange(now).suffix);
    }
  });
});

describe('isExpired', () => {
  const now = new Date('2026-11-10T00:00:00Z');

  it('keeps anything inside the retention window (06 §13)', () => {
    expect(RETENTION_MONTHS).toBe(25);
    expect(isExpired('202611', now)).toBe(false);
    // 25 months back from 2026-11 is 2024-10, which is the boundary and kept.
    expect(isExpired('202410', now)).toBe(false);
  });

  it('expires anything older than the window', () => {
    expect(isExpired('202409', now)).toBe(true);
    expect(isExpired('202301', now)).toBe(true);
  });

  it('keeps a full year-on-year comparison available', () => {
    // 25 months is chosen so last year's same month is always still there.
    expect(isExpired('202511', now)).toBe(false);
  });

  it('never expires a suffix it cannot parse, rather than dropping the wrong table', () => {
    expect(isExpired('garbage', now)).toBe(false);
    expect(isExpired('', now)).toBe(false);
  });
});

describe('isExpired input validation', () => {
  const now = new Date('2026-11-10T00:00:00Z');

  // `Number('')` is 0, not NaN. A `Number.isFinite` guard alone reads an empty or
  // malformed suffix as year 0 month 0, which is older than any cutoff — so it
  // reports "expired" and the script DROPs a partition it could not identify.
  it.each(['', 'garbage', '2026', '20261', '2026113', '202600', '202613', 'abcdef', '20-611'])(
    'refuses to expire the unparseable suffix %p',
    (suffix) => {
      expect(isExpired(suffix, now)).toBe(false);
    },
  );

  it('accepts every valid month number and no invalid one', () => {
    for (let m = 1; m <= 12; m++) {
      const suffix = `2024${String(m).padStart(2, '0')}`;
      expect(typeof isExpired(suffix, now), suffix).toBe('boolean');
    }
    expect(isExpired('202400', now)).toBe(false);
    expect(isExpired('202499', now)).toBe(false);
  });
});

describe('partition naming', () => {
  it('builds the name the migration and the cron both expect', () => {
    expect(partitionName('exercise_attempts', monthRange(new Date('2026-11-10T00:00:00Z')))).toBe(
      'exercise_attempts_202611',
    );
  });

  it('round-trips the suffix out of a partition name', () => {
    for (const table of PARTITIONED_TABLES) {
      const month = monthRange(new Date('2026-11-10T00:00:00Z'));
      expect(suffixOf(table, partitionName(table, month))).toBe(month.suffix);
    }
  });

  it('refuses a partition belonging to a different table', () => {
    // Without this the prune step could detach a partition from the wrong parent.
    expect(suffixOf('analytics_events', 'exercise_attempts_202611')).toBeNull();
    expect(suffixOf('exercise_attempts', 'unrelated_table')).toBeNull();
  });

  it('names exactly the three tables docs/06 §0 partitions', () => {
    expect([...PARTITIONED_TABLES].sort()).toEqual([
      'analytics_events',
      'exercise_attempts',
      'notification_sends',
    ]);
  });
});
