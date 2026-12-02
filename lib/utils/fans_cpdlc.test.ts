import { describe, expect, test } from '@jest/globals';
import { decodeFansCpdlc, fansValue } from './fans_cpdlc';

describe('FANS CPDLC review cases', () => {
  test('free text values retain their original whitespace', () => {
    expect(fansValue('FANSFreeText', ' TEST ')).toBe(' TEST ');
  });

  test('nonzero bits after the decoded UPER message are not padding', () => {
    expect(
      decodeFansCpdlc(Uint8Array.from([0, 0, 1]), 'downlink')?.complete,
    ).toBe(false);
  });

  test('zero bits after the decoded UPER message remain valid padding', () => {
    expect(
      decodeFansCpdlc(Uint8Array.from([0, 0, 0]), 'downlink')?.complete,
    ).toBe(true);
  });
});
