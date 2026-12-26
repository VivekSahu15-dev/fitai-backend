import { z } from 'zod';
import { AppError } from './errors';

export const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
export type DayKey = (typeof DAYS)[number];

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const parse = (date: string) => new Date(`${date}T00:00:00Z`);
const format = (d: Date) => d.toISOString().slice(0, 10);

export const isValidDate = (s: string) => DATE_RE.test(s) && format(parse(s)) === s;

/** A calendar date as the user sees it (YYYY-MM-DD). The app sends its own local date. */
export const dateString = z.string().refine(isValidDate, 'Use the format YYYY-MM-DD');

export const addDays = (date: string, n: number) => format(new Date(parse(date).getTime() + n * 86_400_000));

export const dayKeyOf = (date: string): DayKey => DAYS[(parse(date).getUTCDay() + 6) % 7];

/** Monday to Sunday of the week containing `date`. */
export function weekDates(date: string): string[] {
  const monday = addDays(date, -((parse(date).getUTCDay() + 6) % 7));
  return DAYS.map((_, i) => addDays(monday, i));
}

/**
 * Uses the date the app sends (the user's local date). Without one, falls back to today in UTC.
 * Dates too far from today are rejected, which also guards against typos.
 */
export function resolveDate(input?: string, now = new Date()): string {
  const today = format(now);
  const date = input ?? today;
  if (!isValidDate(date)) throw new AppError(400, 'VALIDATION_ERROR', 'Use the date format YYYY-MM-DD');
  if (date > addDays(today, 1) || date < addDays(today, -60)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Date is out of range');
  }
  return date;
}

/** Consecutive active days ending today (or yesterday, so the streak isn't lost until the day is over). */
export function computeStreak(activeDates: Set<string>, today: string): { days: number; activeToday: boolean } {
  const activeToday = activeDates.has(today);
  let cursor = activeToday ? today : addDays(today, -1);
  let days = 0;
  while (activeDates.has(cursor)) {
    days++;
    cursor = addDays(cursor, -1);
  }
  return { days, activeToday };
}