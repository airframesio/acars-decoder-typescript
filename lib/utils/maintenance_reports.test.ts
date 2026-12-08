import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import fixtures from './testdata/maintenance-round6-fixtures.json';

type Expect = Record<string, unknown> | null;

interface Case {
  name: string;
  ports: string[];
  text: string;
  expect: Expect;
}

const cases = (fixtures.cases as Case[]).filter((c) => c.ports.includes('ts'));

function tod(hhmmss: string): number {
  return (
    Number(hhmmss.substring(0, 2)) * 3600 +
    Number(hhmmss.substring(2, 4)) * 60 +
    Number(hhmmss.substring(4, 6))
  );
}

describe('Maintenance round 6 fixtures (shared with xng and event-digger)', () => {
  const decoder = new MessageDecoder();

  test.each(cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const result = decoder.decode({ label: 'H1', text: c.text });
    const e = c.expect;
    const m = result.raw.maintenance as Record<string, unknown> | undefined;
    if (e === null) {
      expect(m === undefined || m.family !== 'engine_report').toBe(true);
      return;
    }
    expect(result.decoded).toBe(true);
    expect(m).toBeDefined();
    const fields: Record<string, unknown> = {
      family: m!.family,
      report: m!.report,
      name: m!.name,
      aircraft_type: m!.aircraft_type,
      part: m!.part,
      parts: m!.parts,
      phase: m!.phase,
      tail: result.raw.tail,
      flight: result.raw.flight_number,
      departure: result.raw.departure_icao,
      arrival: result.raw.arrival_icao,
      latitude: (result.raw.position as { latitude?: number } | undefined)
        ?.latitude,
      longitude: (result.raw.position as { longitude?: number } | undefined)
        ?.longitude,
      altitude_ft: result.raw.altitude,
      month: result.raw.month,
      day: result.raw.day,
      apu: m!.apu,
      doors: m!.doors,
    };
    for (const [key, want] of Object.entries(e)) {
      if (key === 'timestamp') {
        if (want === null) {
          // No full date: never a date-sized timestamp.
          const ts = result.raw.message_timestamp as number | undefined;
          expect(ts === undefined || ts < 86400).toBe(true);
        } else {
          expect(result.raw.message_timestamp).toBe(want);
        }
      } else if (key === 'time') {
        expect(result.raw.message_timestamp).toBe(tod(want as string));
      } else {
        expect([key, fields[key]]).toEqual([key, want]);
      }
    }
  });
});
