/** Checks shared by the position report plugins, so a value out of range is
 * never published as a normal time or position. */

const CLOCK_HHMM = /^(?:[01]\d|2[0-3])[0-5]\d$/;
const CLOCK_HHMMSS = /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/;

/** A real `HHMM` or `HHMMSS` clock (no minute 60, no hour 24). */
export function isClock(value: string): boolean {
  return CLOCK_HHMM.test(value) || CLOCK_HHMMSS.test(value);
}

/** Latitude within ±90 and longitude within ±180. */
export function isValidPosition(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180
  );
}

/** Day of month 1-31 and month 1-12. */
export function isDayMonth(day: number, month = 1): boolean {
  return day >= 1 && day <= 31 && month >= 1 && month <= 12;
}

const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

/** Index (0-11) of a three-letter month name, or -1. */
export function monthIndex(name: string): number {
  return MONTHS.indexOf(name);
}

/**
 * Seconds since epoch for a UTC date and time, or NaN when any part is out
 * of range (Date.UTC would roll 31 Feb or hour 24 into the next day).
 */
export function utcEpoch(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
): number {
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return NaN;
  }
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  if (new Date(ms).getUTCDate() !== day) {
    return NaN;
  }
  return ms / 1000;
}
