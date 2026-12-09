import { describe, expect, test } from '@jest/globals';
import { base41Decode } from './base41';

describe('base41Decode', () => {
  test('three characters are one big-endian 16-bit word', () => {
    // 0*1681 + 0*41 + 0 = 0x0000; 1*1681 + 2*41 + 3 = 1766 = 0x06e6
    expect(Array.from(base41Decode('000123')!)).toEqual([0, 0, 0x06, 0xe6]);
  });

  test('uses the whole alphabet', () => {
    // ':' is 36, '+' is 40: 36*1681 + 40*41 + 40 = 62196 = 0xf2f4
    expect(Array.from(base41Decode(':++')!)).toEqual([0xf2, 0xf4]);
  });

  test('ignores characters after the last whole word', () => {
    expect(Array.from(base41Decode('00012')!)).toEqual([0, 0]);
  });

  test('rejects characters outside the alphabet and words over 16 bits', () => {
    expect(base41Decode('a00')).toBeNull();
    expect(base41Decode('+++')).toBeNull(); // 40*1681 + 40*41 + 40 = 68920
  });
});
