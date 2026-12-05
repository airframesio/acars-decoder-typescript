import { describe, expect, test } from '@jest/globals';
import { isDayMonth } from './report_checks';

describe('isDayMonth', () => {
  test('accepts days that exist in their month', () => {
    expect(isDayMonth(31, 1)).toBe(true);
    expect(isDayMonth(30, 4)).toBe(true);
    expect(isDayMonth(29, 2)).toBe(true);
    expect(isDayMonth(15)).toBe(true);
  });

  test('rejects days that do not exist in their month', () => {
    expect(isDayMonth(31, 2)).toBe(false);
    expect(isDayMonth(30, 2)).toBe(false);
    expect(isDayMonth(31, 4)).toBe(false);
    expect(isDayMonth(0, 1)).toBe(false);
    expect(isDayMonth(1, 13)).toBe(false);
    expect(isDayMonth(1, 0)).toBe(false);
    expect(isDayMonth(30.2, 1)).toBe(false);
  });
});
