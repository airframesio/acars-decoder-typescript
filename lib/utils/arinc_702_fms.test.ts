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
