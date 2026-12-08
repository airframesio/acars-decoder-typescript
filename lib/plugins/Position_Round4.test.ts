import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import fixtures from '../utils/testdata/position-round4-fixtures.json';

// Shared with xng (crates/xng-acars/testdata) and microservice-event-digger
// (pkg/handlers/testdata).

function tod(clock: string): number {
  const s = clock.length === 6 ? Number(clock.substring(4, 6)) : 0;
  return (
    Number(clock.substring(0, 2)) * 3600 +
    Number(clock.substring(2, 4)) * 60 +
    s
  );
}

describe('Position report fixtures, round 4', () => {
  const decoder = new MessageDecoder();

  test.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const e = c.expected;
    const r = decoder.decode({ label: c.label, text: c.text });

    expect(r.decoded).toBe(true);
    expect(r.decoder.name).toBe(c.decoder);
    expect(r.decoder.decodeLevel).toBe(c.level);
    expect(r.raw.position?.latitude).toBeCloseTo(e.latitude!, 5);
    expect(r.raw.position?.longitude).toBeCloseTo(e.longitude!, 5);
    expect(r.remaining.text).toBe(e.remaining ?? undefined);

    if (e.time !== null) {
      const expected =
        e.date !== null
          ? Date.parse(`${e.date}T00:00:00Z`) / 1000 + tod(e.time)
          : tod(e.time);
      expect(r.raw.message_timestamp).toBe(expected);
    }
    const same: [unknown, unknown][] = [
      [e.altitude, r.raw.altitude],
      [e.eta === null ? null : tod(e.eta), r.raw.eta_time],
      [e.fuel, r.raw.fuel_on_board],
      [e.wind_direction, r.raw.wind_direction],
      [e.wind_speed, r.raw.wind_speed],
      [e.temperature, r.raw.outside_air_temperature],
      [e.total_air_temperature, r.raw.total_air_temperature],
      [e.heading, r.raw.heading],
      [e.calibrated_airspeed, r.raw.calibrated_airspeed],
      [e.mach, r.raw.mach],
      [e.flight, r.raw.flight_number],
      [e.departure, r.raw.departure_icao],
      [e.arrival, r.raw.arrival_icao],
      [e.waypoint, r.raw.waypoint],
      [e.next_waypoint, r.raw.next_waypoint],
    ];
    for (const [want, got] of same) {
      if (want !== null) {
        expect(got).toBe(want);
      }
    }
  });

  test('leaves other texts on these labels alone', () => {
    for (const [label, text] of [
      ['17', 'POS080556/N 23.014/E 57.020/22480/A30000'],
      ['18', 'FRE01MRJCCRJTT08080554 O ANHD CK OLIVE'],
      ['41', 'MSG01,080548,MESSAGE,V2 RELEASED FOR ZFW INCREASE'],
      ['2F', 'HELLO'],
      ['38', '/AY0123/OFF01/081226/EFHK/EPKK//'],
    ]) {
      const r = decoder.decode({ label, text });
      expect(r.decoder.name).not.toMatch(/-(pos|pox|pos01)$/);
    }
  });

  test('refuses 29 February in a non-leap year', () => {
    const text = (date: string) =>
      `061230,37995,0815, 18240,N 48.215,E 11.430,${date},29875, 61,- 63`;
    expect(
      decoder.decode({ label: '17', text: text('29FEB26') }).decoder.name,
    ).not.toBe('label-17-pos');
    const leap = decoder.decode({ label: '17', text: text('29FEB24') });
    expect(leap.decoder.name).toBe('label-17-pos');
    expect(leap.raw.message_timestamp).toBe(
      Date.parse('2024-02-29T06:12:30Z') / 1000,
    );
  });

  test('keeps a wind direction that is not in hundredths', () => {
    const r = decoder.decode({
      label: '17',
      text: '061230,37995,0815, 18240,N 48.215,E 11.430,08DEC26,265, 61,- 63',
    });
    expect(r.raw.wind_direction).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toContain('265');
  });

  test('keeps a label 22 position it cannot read', () => {
    const r = decoder.decode({
      label: '22',
      text: 'N 370860W 972407,-------,061105,36010, , , ,M 55,25812 94, 248,',
    });
    expect(r.raw.position).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toContain('N 370860W 972407');
  });

  test('keeps a label 21 position it cannot read', () => {
    const r = decoder.decode({
      label: '21',
      text: 'POSN 39.84W 75.790, 220,184218,17222,22051,  34,- 4,204748,KTPA',
    });
    expect(r.raw.position).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toContain('39.84W 75.790');
  });

  test('label 80 keeps one report time when /UTC is also sent', () => {
    const r = decoder.decode({
      label: '80',
      text: '3N01 POSRPT 0123/08 MROC/KJFK .N999AV/04H 11:02 /UTC 143605/POS N3110.4W07702.6/FL 370',
    });
    const stamps = r.formatted.items.filter(
      (i) => i.label === 'Message Timestamp',
    );
    expect(stamps.length).toBe(1);
    expect(r.raw.message_timestamp).toBe(14 * 3600 + 36 * 60 + 5);
    expect(r.remaining.text).toContain('04H 11:02');
  });

  test('label 16 without a position is partial', () => {
    const r = decoder.decode({ label: '16', text: '110122,,1206, 92, ' });
    expect(r.decoder.name).toBe('label-16-tod');
    expect(r.raw.position).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
  });
});
