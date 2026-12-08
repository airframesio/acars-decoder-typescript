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

describe('Maintenance round 6 edge cases', () => {
  const decoder = new MessageDecoder();
  const byName = (n: string) =>
    (fixtures.cases as Case[]).find((c) => c.name === n)!.text;
  const remainingText = (r: { remaining: { text?: string } }) =>
    r.remaining.text ?? '';

  test('flight_phase keeps the phase code as sent', () => {
    const er = decoder.decode({
      label: 'H1',
      text: byName('engine_340_cruise'),
    });
    expect(er.raw.flight_phase).toBe('ER');
    const ti = decoder.decode({
      label: 'H1',
      text: byName('engine_202_takeoff'),
    });
    expect(ti.raw.flight_phase).toBe('TI');
  });

  test('doors page stores the year and is full when only empty slots are left', () => {
    const r = decoder.decode({
      label: 'H1',
      text: byName('emirates_doors_page'),
    });
    expect(r.raw.year).toBe(2026);
    expect(r.raw.month).toBe(12);
    expect(r.raw.day).toBe(8);
    expect(r.decoder.decodeLevel).toBe('full');
  });

  test('doors page keeps a bad clock in remaining', () => {
    const text =
      '<REP512B PRECESION PILOT REPORT - DOORS PAGE>\r\nDATE:08-12-26\r\n' +
      'L1 DOOR OPEN   :08,25:12:30 ..,..:..:..\r\nL1 DOOR CLOSED :08,05:40:02 ..,..:..:..\r\n';
    const r = decoder.decode({ label: 'H1', text });
    const m = r.raw.maintenance as { doors: unknown[] };
    expect(m.doors).toEqual([
      { door: 'L1', state: 'closed', day: 8, time: '054002' },
    ]);
    expect(remainingText(r)).toContain('08,25:12:30');
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('a DOOR title without door times is not a doors page', () => {
    const r = decoder.decode({
      label: 'H1',
      text: '<REP100 SOMETHING DOOR PAGE>\r\nTHIS BODY IS NOT DOOR TIMES 12345',
    });
    const m = r.raw.maintenance as { family?: string } | undefined;
    expect(m?.family).not.toBe('door_report');
  });

  test('doors page with an impossible date keeps it unread', () => {
    const text = byName('emirates_doors_page').replace('08-12-26', '99-99-26');
    const r = decoder.decode({ label: 'H1', text });
    expect(r.raw.month).toBeUndefined();
    expect(r.raw.year).toBeUndefined();
    expect(remainingText(r)).toContain('DATE:99-99-26');
  });

  test('DATAFUEL altitude outside -2000..60000 stays unread', () => {
    const r = decoder.decode({
      label: 'H1',
      text: 'OP DATAFUEL\r\n0558 99999 2.15 0.7',
    });
    expect(r.raw.altitude).toBeUndefined();
    expect(r.raw.message_timestamp).toBe(tod('055800'));
    expect(remainingText(r)).toContain('99999');
  });

  test('Qantas APU table with bare CR line breaks', () => {
    const text = byName('qantas_r86_apu_usage').replace(/\r\n/g, '\r');
    const r = decoder.decode({ label: 'H1', text });
    expect(r.decoded).toBe(true);
    expect(r.raw.tail).toBe('VH-XQA');
    expect(r.raw.message_timestamp).toBe(1796709549);
    const m = r.raw.maintenance as { apu: unknown };
    expect(m.apu).toEqual({ serial: '1234', cycles: 16000, hours: 22042 });
  });

  test('Qantas APU usage keeps minutes and seconds readable', () => {
    const r = decoder.decode({
      label: 'H1',
      text: byName('qantas_r86_apu_usage'),
    });
    expect(remainingText(r)).toContain('22042:43:55');
  });

  test('A220 position is only read on R715', () => {
    const text = byName('a220_r001').replace(/40050,00$/, '38.8533,-77.0425');
    const r = decoder.decode({ label: 'H1', text });
    expect(r.raw.position).toBeUndefined();
    expect(remainingText(r)).toContain('38.8533,-77.0425');
  });

  test('Embraer MM rejects 31 Feb and a 0,0 position', () => {
    const feb = decoder.decode({
      label: 'H1',
      text: 'MM1200000231ACB\r\n05065502 361 13\r\n',
    });
    expect(
      (feb.raw.maintenance as { family?: string } | undefined)?.family,
    ).not.toBe('embraer_mm');
    const zero = decoder.decode({
      label: 'H1',
      text: 'MM05584612080000.000000/0.000000\r\n055641152102 13\r\n',
    });
    expect(zero.raw.position).toBeUndefined();
  });
});
