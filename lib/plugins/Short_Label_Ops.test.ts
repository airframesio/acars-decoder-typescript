import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import fixtures from '../utils/testdata/short-label-ops-fixtures.json';

type Expected = {
  decoder: string;
  event: string | null;
  time: string | null;
  flight?: string | null;
  callsign?: string;
  departure?: string | null;
  arrival?: string | null;
  day?: number | null;
  door?: string;
  door_state?: string;
  text?: string;
  date?: string;
  remaining: string;
};

const EVENT_KEY: Record<string, string> = {
  out: 'out_time',
  off: 'off_time',
  on: 'on_time',
  in: 'in_time',
  eta: 'eta_time',
  door: 'message_timestamp',
  apu_off: 'apu_stop_time',
  clock: 'message_timestamp',
};

function tod(clock: string): number {
  const s = clock.length === 6 ? Number(clock.substring(4, 6)) : 0;
  return (
    Number(clock.substring(0, 2)) * 3600 +
    Number(clock.substring(2, 4)) * 60 +
    s
  );
}

describe('Short label ops fixtures (shared with xng and event-digger)', () => {
  const decoder = new MessageDecoder();

  test.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const e = c.expected as Expected;
    const result = decoder.decode({ label: c.label, text: c.text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe(e.decoder);
    if (e.event) {
      expect(result.raw[EVENT_KEY[e.event]]).toBe(tod(e.time!));
    } else if (e.time) {
      expect(result.raw.message_timestamp).toBe(tod(e.time));
    }
    if (e.flight !== undefined) {
      expect(result.raw.flight_number).toBe(e.flight ?? undefined);
    }
    if (e.callsign !== undefined) {
      expect(result.raw.callsign).toBe(e.callsign);
    }
    if (e.departure !== undefined) {
      expect(result.raw.departure_icao ?? result.raw.departure_iata).toBe(
        e.departure ?? undefined,
      );
    }
    if (e.arrival !== undefined) {
      expect(result.raw.arrival_icao ?? result.raw.arrival_iata).toBe(
        e.arrival ?? undefined,
      );
    }
    if (e.day !== undefined) {
      expect(result.raw.day).toBe(e.day ?? undefined);
    }
    if (e.door !== undefined) {
      expect(result.raw.door_event).toEqual({
        door: e.door,
        state: e.door_state,
      });
    }
    if (e.text !== undefined) {
      expect(result.raw.text).toBe(e.text);
    }
    if (e.date !== undefined) {
      const [y, m, d] = e.date.split('-').map(Number);
      expect([result.raw.year, result.raw.month, result.raw.day]).toEqual([
        y,
        m,
        d,
      ]);
    }
    expect(result.remaining.text ?? '').toBe(e.remaining);
    expect(result.decoder.decodeLevel).toBe(e.remaining ? 'partial' : 'full');
  });

  const ours = new Set(fixtures.cases.map((c) => c.expected.decoder));
  test.each(fixtures.rejects.map((r) => [r.why, r] as const))(
    'rejects: %s',
    (_, r) => {
      const result = decoder.decode({ label: r.label, text: r.text });
      expect(result.decoded && ours.has(result.decoder.name)).toBe(false);
    },
  );

  test('a label 52 clock whose weekday does not match is not decoded', () => {
    const result = decoder.decode({ label: '52', text: '2612083055931' });
    expect(result.decoded).toBe(false);
  });

  test('the Delta header needs the message label in the text', () => {
    const result = decoder.decode({
      label: '24',
      text: '070539 KATL EDDF8 /FN 0028',
    });
    expect(result.decoder.name).not.toBe('label-delta-header');
  });

  test('a label 4J door body that does not fit is not decoded', () => {
    const result = decoder.decode({
      label: '4J',
      text: '08054J KLGA KDSM7 /FN 4410 SOMETHING ELSE',
    });
    expect(result.decoded).toBe(false);
  });

  test('formats a Delta door event', () => {
    const result = decoder.decode({
      label: '4J',
      text: '07054J KATL KMCO6 0412PO055611 PAX LEFT  ',
    });
    expect(result.formatted.description).toBe('Door Event');
    expect(result.formatted.items.map((i) => i.code)).toEqual([
      'MSG_DAY',
      'ORG',
      'DST',
      'FLIGHT',
      'DOOR',
      'TIMESTAMP',
    ]);
  });
});
