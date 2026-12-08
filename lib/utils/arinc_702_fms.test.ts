import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import fixtures from './testdata/arinc702-fms-fixtures.json';

// Shared with xng (crates/xng-acars/src/arinc702.rs) and
// microservice-event-digger (pkg/handlers/arinc702_fms.go).

function tod(clock: string): number {
  return (
    Number(clock.substring(0, 2)) * 3600 +
    Number(clock.substring(2, 4)) * 60 +
    Number(clock.substring(4, 6))
  );
}

const DESCRIPTION: Record<string, string> = {
  RESPWI: 'Response for Pilot Weather Information',
  RESREQ: 'Response for Request',
  REQPOS: 'Request for Position Report',
  PRG: 'Progress Report',
  POS: 'Position Report',
  PWI: 'Pilot Weather Information',
  LDI: 'Load Distribution Information',
};

describe('ARINC 702 FMS fixtures (shared with xng and event-digger)', () => {
  const decoder = new MessageDecoder();

  test.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const e = c.expected;
    const r = decoder.decode({ label: 'H1', text: c.text });

    expect(r.decoded).toBe(true);
    expect(r.decoder.name).toBe('arinc-702');
    expect(r.formatted.description).toBe(DESCRIPTION[e.imi]);
    expect(r.decoder.decodeLevel).toBe(e.full ? 'full' : 'partial');

    expect(r.raw.response_code).toBe(e.response?.code);
    expect(r.raw.response_reference).toBe(e.response?.reference);
    expect(r.raw.response_times).toEqual(
      e.response && e.response.times.length > 0
        ? e.response.times.map(tod)
        : undefined,
    );
    expect(r.raw.requested_elements).toEqual(e.requested ?? undefined);

    const d = e.destination;
    expect(r.raw.arrival_icao).toBe(d?.airport);
    expect(r.raw.arrival_runway).toBe(d?.runway);
    expect(r.raw.destination_fuel).toBe(d?.fuel_lb);
    expect(r.raw.eta_time).toBe(d ? tod(d.eta) : undefined);
    expect(r.raw.destination_distance).toBe(d?.distance_nm ?? undefined);
    expect(r.raw.report_stimulus).toBe(d?.report_stimulus ?? undefined);

    expect(r.raw.wind_data).toEqual(
      e.cruise_winds?.map((w) => ({
        waypoint: { name: w.waypoint },
        flightLevel: w.fl,
        windDirection: w.direction,
        windSpeed: w.speed,
        temperature: { flightLevel: w.fl, degreesC: w.temperature },
      })),
    );
    const level = (ws: { fl: number; direction: number; speed: number }[]) =>
      ws.map((w) => ({
        flightLevel: w.fl,
        windDirection: w.direction,
        windSpeed: w.speed,
      }));
    expect(r.raw.climb_winds).toEqual(
      e.climb_winds ? level(e.climb_winds) : undefined,
    );
    expect(r.raw.descent_winds).toEqual(
      e.descent_winds ? level(e.descent_winds) : undefined,
    );

    expect(r.raw.takeoff_runways).toEqual(
      e.takeoff_runways?.map((t) => ({
        runway: t.runway,
        outsideAirTemperature: t.oat,
        windDirection: t.wind_direction,
        windSpeed: t.wind_speed,
        v1: t.v1,
        vr: t.vr,
        v2: t.v2,
      })),
    );
    if (e.takeoff_runways) {
      expect(r.raw.departure_runway).toBe(e.takeoff_runways[0].runway);
      expect(r.raw.departure_icao).toBe(e.airport);
    }
    expect(r.raw.qnh).toEqual(e.qnh ?? undefined);
  });
});

describe('ARINC 702 FMS fields that do not check out stay in remaining', () => {
  const decoder = new MessageDecoder();
  const decode = (text: string) => decoder.decode({ label: 'H1', text });

  test('the value before the comma of an acknowledgement', () => {
    const r = decode('RESPWI/AK2612083500,710FA9');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.response_reference).toBe('71');
    expect(r.remaining.text).toBe('AK2612083500');
  });

  test('trailing blanks after the checksum (Iridium)', () => {
    const r = decode('RESPWI/AK,71/TS055921,0812265023   ');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.checksum).toBe(0x5023);
  });

  test('an impossible /DT clock', () => {
    const r = decode(
      'PRG/DTKLAX,25L,71,256099,042/FNTST710/TS055911,081226D5C0',
    );
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.eta_time).toBeUndefined();
    expect(r.raw.report_stimulus).toBe('042');
    expect(r.remaining.text).toBe('256099');
  });

  test('a /DI with two clocks', () => {
    const r = decode('RESPWI/AC,55/TS055917,081226/DI055915,0559178A97');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.response_times).toBeUndefined();
    expect(r.remaining.text).toBe('DI055915,055917');
  });

  test('a second colon on /DD', () => {
    const r = decode('PWI/DD300250067:,,,,:TAIL9A0A');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.descent_winds).toEqual([
      { flightLevel: 300, windDirection: 250, windSpeed: 67 },
    ]);
    expect(r.remaining.text).toContain(':TAIL');
  });

  test('a second colon on /RW', () => {
    const r = decode(
      'LDI/RW35R,S,P18,,0,,1774,,P6,U03,260017,2,01,0,,,158163168:CYYC,H1008:MOREC89E',
    );
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.qnh).toEqual({ value: 1008, unit: 'hPa' });
    expect(r.remaining.text).toContain('MORE');
  });

  test('an inHg QNH', () => {
    const r = decode(
      'LDI/RW35R,S,P18,,0,,1774,,P6,U03,260017,2,01,0,,,158163168:KDEN,A2992E949',
    );
    expect(r.raw.qnh).toEqual({ value: 29.92, unit: 'inHg' });
    expect(r.raw.takeoff_runways?.[0].outsideAirTemperature).toBe(6);
  });

  test('an out-of-range OAT and QNH', () => {
    const r = decode(
      'LDI/RW35R,S,P18,,0,,1774,,P99,U03,260017,2,01,0,,,158163168:CYYC,H0001EC46',
    );
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.qnh).toBeUndefined();
    expect(r.raw.takeoff_runways?.[0].outsideAirTemperature).toBeUndefined();
    expect(r.remaining.text).toContain('P99');
    expect(r.remaining.text).toContain('H0001');
  });
});
