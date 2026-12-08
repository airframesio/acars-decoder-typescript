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
      [e.indicated_airspeed, r.raw.indicated_airspeed],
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
});
