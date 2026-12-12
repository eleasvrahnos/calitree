/** Local calendar dates as 'YYYY-MM-DD' strings, so a workout belongs to the day it happened where you are. */

export function dateKey(d: Date = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Noon avoids daylight-saving edge cases when adding days. */
export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/** Days since Jan 1, 1970. Date math is done in UTC, which has no daylight saving, and it's quick: estimates do a lot of it. */
const DAY_NUMBERS = new Map<string, number>();
function dayNumber(key: string): number {
  let n = DAY_NUMBERS.get(key);
  if (n === undefined) {
    n = Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / 86_400_000;
    DAY_NUMBERS.set(key, n);
  }
  return n;
}

export function addDays(key: string, n: number): string {
  const d = new Date((dayNumber(key) + n) * 86_400_000);
  const m = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return `${d.getUTCFullYear()}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`;
}

/** 0 = Sunday … 6 = Saturday. Jan 1, 1970 was a Thursday. */
export function weekday(key: string): number {
  return (((dayNumber(key) + 4) % 7) + 7) % 7;
}

export function daysBetween(from: string, to: string): number {
  return dayNumber(to) - dayNumber(from);
}

export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function formatDay(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

export function formatLongDay(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

/** "Dec 31, 2027" */
export function formatDate(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** "Dec 31" */
export function formatMonthDay(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** "Mar 2028" */
export function formatMonth(key: string): string {
  return parseKey(key).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
