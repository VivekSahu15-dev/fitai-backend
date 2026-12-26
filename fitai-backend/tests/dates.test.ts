import { describe, expect, it } from 'vitest';
import { addDays, computeStreak, dayKeyOf, resolveDate, weekDates } from '../src/lib/dates';

describe('dates', () => {
  it('finds the weekday', () => {
    expect(dayKeyOf('2026-12-24')).toBe('thu');
    expect(dayKeyOf('2026-12-21')).toBe('mon');
    expect(dayKeyOf('2026-12-27')).toBe('sun');
  });

  it('builds Monday-to-Sunday weeks', () => {
    expect(weekDates('2026-12-24')).toEqual([
      '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27',
    ]);
    expect(weekDates('2026-12-27')[0]).toBe('2026-12-21'); // Sunday belongs to the week that started Monday
  });

  it('adds days across month ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('accepts sensible dates and rejects the rest', () => {
    const now = new Date('2026-12-24T10:00:00Z');
    expect(resolveDate(undefined, now)).toBe('2026-12-24');
    expect(resolveDate('2026-12-25', now)).toBe('2026-12-25'); // users ahead of UTC
    expect(() => resolveDate('2026-12-30', now)).toThrow(/out of range/);
    expect(() => resolveDate('2026-01-01', now)).toThrow(/out of range/);
    expect(() => resolveDate('24-12-2026', now)).toThrow();
    expect(() => resolveDate('2026-02-31', now)).toThrow();
  });
});

describe('streak', () => {
  const active = new Set(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']);

  it("counts back from yesterday when today isn't logged yet", () => {
    expect(computeStreak(active, '2026-12-24')).toEqual({ days: 4, activeToday: false });
  });

  it('includes today when active', () => {
    expect(computeStreak(new Set([...active, '2026-12-24']), '2026-12-24')).toEqual({ days: 5, activeToday: true });
  });

  it('breaks after a missed day', () => {
    expect(computeStreak(active, '2026-12-26')).toEqual({ days: 0, activeToday: false });
    expect(computeStreak(new Set(['2026-12-22', '2026-12-24']), '2026-12-24')).toEqual({ days: 1, activeToday: true });
  });
});