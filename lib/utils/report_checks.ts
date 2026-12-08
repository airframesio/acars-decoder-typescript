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

// Reports carry no year, so February allows the 29th.
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** A day that exists in its month (1-12); the month defaults to January. */
export function isDayMonth(day: number, month = 1): boolean {
  return (
    Number.isInteger(month) &&
    month >= 1 &&
    month <= 12 &&
    Number.isInteger(day) &&
    day >= 1 &&
    day <= DAYS_IN_MONTH[month - 1]
  );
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

/**
 * Wind sent as the direction in hundredths of a degree and the speed in
 * knots, the pair several Airbus and Boeing position reports use
 * (`26525, 112` is 265.25 degrees at 112 knots). Undefined when either value
 * is missing or out of range.
 */
export function windHundredths(
  direction: string,
  speed: string,
): { direction: number; speed: number } | undefined {
  const d = direction.trim();
  const s = speed.trim();
  // Every sample sends four or five digits; a shorter field may be whole
  // degrees, so it is left to the caller's remaining text.
  if (!/^\d{4,5}$/.test(d) || !/^\d{1,3}$/.test(s)) {
    return undefined;
  }
  const degrees = Number(d) / 100;
  if (degrees > 360 || Number(s) >= 300) {
    return undefined;
  }
  return { direction: degrees, speed: Number(s) };
}

/** `- 61`, `-51`, `M 51`, `P05`, `+25`: whole degrees C, or NaN. */
export function signedTemperature(value: string): number {
  const m = /^\s*([-+MP]?)\s*(\d{1,3}(?:\.\d)?)\s*$/.exec(value);
  if (!m) {
    return NaN;
  }
  const t = Number(m[2]) * (m[1] === '-' || m[1] === 'M' ? -1 : 1);
  return Math.abs(t) <= 99 ? t : NaN;
}

/** `08DEC26` as [year, month, day], or undefined. */
export function dayMonthYear(
  value: string,
): [number, number, number] | undefined {
  const m = /^(\d{2})([A-Z]{3})(\d{2})$/.exec(value.trim());
  if (
    !m ||
    monthIndex(m[2]) < 0 ||
    !isDayMonth(Number(m[1]), monthIndex(m[2]) + 1)
  ) {
    return undefined;
  }
  const year = 2000 + Number(m[3]);
  const month = monthIndex(m[2]) + 1;
  const day = Number(m[1]);
  // isDayMonth allows 29 February in every year; with a year, ask utcEpoch.
  if (Number.isNaN(utcEpoch(year, month, day, 0, 0, 0))) {
    return undefined;
  }
  return [year, month, day];
}
