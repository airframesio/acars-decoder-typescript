import { beforeEach, describe, expect, test } from '@jest/globals';
import { DecodeResult } from '../DecoderPluginInterface';
import { FlightPlanUtils } from './flight_plan_utils';

describe('FlightPlanUtils.processFlightPlan runways', () => {
  const makeDecodeResult = (): DecodeResult => ({
    decoded: true,
    decoder: {
      name: 'test',
      type: 'pattern-match',
      decodeLevel: 'full',
    },
    formatted: { description: 'Test', items: [] },
    raw: {},
    remaining: {},
  });

  test.each([
    { value: '9L(27R)', departure: '9L', arrival: '27R' },
    { value: '9(27R)', departure: '9', arrival: '27R' },
    { value: '27L(9R)', departure: '27L', arrival: '9R' },
    { value: '27L(26O)', departure: '27L', arrival: '26O' },
    { value: '11O', departure: '11O', arrival: undefined },
    { value: '9', departure: '9', arrival: undefined },
  ])('parses runway value $value', ({ value, departure, arrival }) => {
    const result = makeDecodeResult();

    FlightPlanUtils.processFlightPlan(result, ['RP', 'R', value]);

    expect(result.raw.departure_runway).toBe(departure);
    expect(result.raw.arrival_runway).toBe(arrival);

    const runwayItems = result.formatted.items
      .filter((item) => item.type === 'runway')
      .map((item) => ({ code: item.code, value: item.value }));

    // Preserve existing display order: arrival before departure.
    const expectedItems = [];

    if (arrival !== undefined) {
      expectedItems.push({ code: 'ARWY', value: arrival });
    }

    expectedItems.push({ code: 'DEPRWY', value: departure });

    expect(runwayItems).toEqual(expectedItems);
  });

  test.each(['', '9L(27R', '27L()', '27L((9R))'])(
    'does not emit runway fields for invalid value %j',
    (value) => {
      const result = makeDecodeResult();

      FlightPlanUtils.processFlightPlan(result, ['RP', 'R', value]);

      expect(result.raw.departure_runway).toBeUndefined();
      expect(result.raw.arrival_runway).toBeUndefined();

      expect(
        result.formatted.items.filter((item) => item.type === 'runway'),
      ).toEqual([]);
    },
  );
});

describe('FlightPlanUtils.parseHeader', () => {
  test('keeps RP as route_status while parsing embedded route content', () => {
    const decodeResult: DecodeResult = {
      decoded: true,
      decoder: { name: 'test', type: 'pattern-match', decodeLevel: 'full' },
      formatted: { description: 'Test', items: [] },
      raw: {},
      remaining: {},
    };

    const allKnownFields = FlightPlanUtils.parseHeader(
      decodeResult,
      'RPKSEA.BTG.KPDX',
    );

    expect(allKnownFields).toBe(true);
    expect(decodeResult.raw.route_status).toBe('RP');
    expect(
      decodeResult.raw.route?.waypoints.map((waypoint) => waypoint.name),
    ).toEqual(['KSEA', 'BTG', 'KPDX']);
    expect(decodeResult.formatted.items).toHaveLength(2);
    expect(decodeResult.formatted.items[0].value).toBe('Route Planned');
    expect(decodeResult.formatted.items[1].label).toBe('Aircraft Route');
  });
});

describe('FlightPlanUtils.processFlightPlan truncated input', () => {
  const makeDecodeResult = (): DecodeResult => ({
    decoded: true,
    decoder: { name: 'test', type: 'pattern-match', decodeLevel: 'full' },
    formatted: { description: 'Test', items: [] },
    raw: {},
    remaining: {},
  });

  test('does not throw when the final fpei has no value', () => {
    const decodeResult = makeDecodeResult();

    expect(() =>
      FlightPlanUtils.processFlightPlan(decodeResult, [
        'RP',
        'DA',
        'KPHL',
        'AA',
        'KTPA',
        'FP',
      ]),
    ).not.toThrow();
    expect(decodeResult.raw.departure_icao).toBe('KPHL');
    expect(decodeResult.raw.arrival_icao).toBe('KTPA');
    expect(decodeResult.remaining.text).toBe(':FP');
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
  });

  test('keeps remaining text written before the truncated fpei', () => {
    const decodeResult = makeDecodeResult();
    decodeResult.remaining.text = 'EARLIER';

    FlightPlanUtils.processFlightPlan(decodeResult, ['RP', 'DA', 'KPHL', 'FP']);

    expect(decodeResult.remaining.text).toBe('EARLIER:FP');
  });
});

describe('FlightPlanUtils.processFlightPlan company route', () => {
  const makeDecodeResult = (): DecodeResult => ({
    decoded: true,
    decoder: { name: 'test', type: 'pattern-match', decodeLevel: 'full' },
    formatted: { description: 'Test', items: [] },
    raw: {},
    remaining: {},
  });

  test('preserves full runway when closing paren is present', () => {
    const decodeResult = makeDecodeResult();

    FlightPlanUtils.processFlightPlan(decodeResult, [
      'RP',
      'CR',
      'ABC(RW26).WPT1.WPT2',
    ]);

    expect(decodeResult.raw.company_route.name).toBe('ABC');
    expect(decodeResult.raw.company_route.runway).toBe('RW26');
  });

  test('does not drop the last runway character when closing paren is missing', () => {
    const decodeResult = makeDecodeResult();

    // Malformed input: '(' without a matching ')' before the first '.'.
    FlightPlanUtils.processFlightPlan(decodeResult, [
      'RP',
      'CR',
      'ABC(RW26.WPT1.WPT2',
    ]);

    expect(decodeResult.raw.company_route.name).toBe('ABC');
    // Regression for issue: previously slice(4, -1) truncated to 'RW2'.
    expect(decodeResult.raw.company_route.runway).toBe('RW26');
  });
});
