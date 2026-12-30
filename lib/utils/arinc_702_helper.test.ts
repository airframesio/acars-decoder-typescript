import { describe, expect, test } from '@jest/globals';
import { Arinc702Helper, parseWind } from './arinc_702_helper';
import { DecodeResult } from '../DecoderPluginInterface';

function makeDecodeResult(): DecodeResult {
  return {
    decoded: true,
    decoder: { name: 'test', type: 'pattern-match', decodeLevel: 'full' },
    formatted: { description: 'Test', items: [] },
    raw: {},
    remaining: {},
  };
}

// Full H1 messages through the production entry point. The trailing four hex
// digits are the CRC-16 of the body, so each message decodes as a real one.
describe('single-token TS and WD fields', () => {
  test('TS without a comma does not throw and is kept as unknown', () => {
    const decodeResult = makeDecodeResult();

    expect(() =>
      Arinc702Helper.decodeH1Message(decodeResult, 'REQPOS/TS1234564318'),
    ).not.toThrow();
    expect(decodeResult.remaining.text).toBe('123456');
  });

  test('WD token without a comma does not throw and is kept as unknown', () => {
    const decodeResult = makeDecodeResult();

    expect(() =>
      Arinc702Helper.decodeH1Message(
        decodeResult,
        'REQPOS/WD350,ABCD.WXYZ77B8',
      ),
    ).not.toThrow();
    expect(decodeResult.remaining.text).toBe('ABCD,WXYZ');
  });
});

describe('POS position field', () => {
  test('minutes of 60 or more give no position and are kept as unknown', () => {
    const decodeResult = makeDecodeResult();

    Arinc702Helper.decodeH1Message(
      decodeResult,
      'POSN33625W079428,SCOOB,232933,340,ENEME,235712,FETAL,M42,003051,158499B',
    );
    expect(decodeResult.raw.position).toBeUndefined();
    expect(decodeResult.raw.altitude).toBe(34000);
    expect(decodeResult.remaining.text).toBe('N33625W079428');
  });

  test.each([
    'POSN33625W079428/RP:ZZ:XE657',
    'POS/PSN33625W079428/RP:ZZ:X34AF',
  ])(
    'an unknown route field does not clear the kept position: %s',
    (message) => {
      const decodeResult = makeDecodeResult();

      Arinc702Helper.decodeH1Message(decodeResult, message);
      expect(decodeResult.remaining.text).toBe('N33625W079428:ZZ:X');
    },
  );
});

describe('DC date code field', () => {
  test('falls back to the MMDDYY reading when DDMMYY is not a valid date', () => {
    const decodeResult = makeDecodeResult();

    Arinc702Helper.decodeH1Message(decodeResult, 'REQPOS/DC121326,1234567250');

    // 12/13/26 is not a valid DDMMYY date (month 13), so it is read as
    // DDMMYY of the swapped digits: 13 Dec 2026 12:34:56 UTC.
    expect(decodeResult.raw.message_timestamp).toBe(
      Date.parse('2026-12-13T12:34:56.000Z') / 1000,
    );
  });
});

describe('single-token RW field', () => {
  test('RW without a colon decodes without throwing', () => {
    const decodeResult = makeDecodeResult();

    expect(() =>
      Arinc702Helper.decodeH1Message(decodeResult, 'REQPOS/RW09LF486'),
    ).not.toThrow();
    expect(decodeResult.raw.departure_runway).toBe('09L');
  });
});

describe('parseWind', () => {
  test('6-digit DDDSSS', () => {
    expect(parseWind('272100')).toEqual({ direction: 272, speed: 100 });
    expect(parseWind('060013')).toEqual({ direction: 60, speed: 13 });
  });

  test('5-digit with a dropped leading zero', () => {
    expect(parseWind('02216')).toEqual({ direction: 22, speed: 16 });
    expect(parseWind('26067')).toEqual({ direction: 260, speed: 67 });
  });

  test('boundaries', () => {
    expect(parseWind('000000')).toEqual({ direction: 0, speed: 0 });
    expect(parseWind('360200')).toEqual({ direction: 360, speed: 200 });
    expect(parseWind('361000')).toBeUndefined();
    expect(parseWind('120250')).toBeUndefined();
  });

  test('4-digit values are ambiguous and rejected', () => {
    expect(parseWind('1726')).toBeUndefined();
    expect(parseWind('1883')).toBeUndefined();
  });

  test('malformed values are rejected', () => {
    expect(parseWind('')).toBeUndefined();
    expect(parseWind('123')).toBeUndefined();
    expect(parseWind('ABCDE')).toBeUndefined();
    expect(parseWind('1234567')).toBeUndefined();
  });
});

describe('summary unavailable fuel', () => {
  test('omits unavailable start fuel () and preserves other fuel', () => {
    const result = makeDecodeResult();
    expect(
      Arinc702Helper.decodeH1Message(
        result,
        'REQPOS/SM011200,,011300,011210,42,011220,0,011250,30,011300,2915D6',
      ),
    ).toBe(true);
    expect(result.raw.start_fuel).toBeUndefined();
    expect(result.raw.out_fuel).toBe(4200);
    expect(result.raw.off_fuel).toBe(0);
    expect(result.raw.on_fuel).toBe(3000);
    expect(result.raw.in_fuel).toBe(2900);
    expect(
      result.formatted.items.some((item) => item.value.includes('NaN')),
    ).toBe(false);
  });
  test('omits unavailable start fuel (***) and preserves other fuel', () => {
    const result = makeDecodeResult();
    expect(
      Arinc702Helper.decodeH1Message(
        result,
        'REQPOS/SM011200,***,011300,011210,42,011220,0,011250,30,011300,29B360',
      ),
    ).toBe(true);
    expect(result.raw.start_fuel).toBeUndefined();
    expect(result.raw.out_fuel).toBe(4200);
    expect(result.raw.off_fuel).toBe(0);
    expect(result.raw.on_fuel).toBe(3000);
    expect(result.raw.in_fuel).toBe(2900);
    expect(
      result.formatted.items.some((item) => item.value.includes('NaN')),
    ).toBe(false);
  });
  test('omits unavailable start fuel (----) and preserves other fuel', () => {
    const result = makeDecodeResult();
    expect(
      Arinc702Helper.decodeH1Message(
        result,
        'REQPOS/SM011200,----,011300,011210,42,011220,0,011250,30,011300,29F2A2',
      ),
    ).toBe(true);
    expect(result.raw.start_fuel).toBeUndefined();
    expect(result.raw.out_fuel).toBe(4200);
    expect(result.raw.off_fuel).toBe(0);
    expect(result.raw.on_fuel).toBe(3000);
    expect(result.raw.in_fuel).toBe(2900);
    expect(
      result.formatted.items.some((item) => item.value.includes('NaN')),
    ).toBe(false);
  });
});
