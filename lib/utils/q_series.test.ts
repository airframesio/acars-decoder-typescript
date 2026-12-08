import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { parseQSeriesTail } from './q_series';
import fixtures from './testdata/qseries-fixtures.json';

const EVENT: Record<string, string> = {
  QP: 'out_time',
  QQ: 'off_time',
  QR: 'on_time',
  QS: 'in_time',
};

function tod(clock: string | null): number | undefined {
  if (clock === null) {
    return undefined;
  }
  const s = clock.length === 6 ? Number(clock.substring(4, 6)) : 0;
  return (
    Number(clock.substring(0, 2)) * 3600 +
    Number(clock.substring(2, 4)) * 60 +
    s
  );
}

describe('Q-series report fixtures (shared with xng and event-digger)', () => {
  const decoder = new MessageDecoder();

  test.each(fixtures.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const e = c.expected;
    const result = decoder.decode({ label: c.label, text: c.text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-' + c.label.toLowerCase());
    expect(result.raw.departure_icao).toBe(e.departure);
    expect(result.raw.arrival_icao).toBe(e.arrival);
    expect(result.raw[EVENT[c.label]]).toBe(tod(e.time));
    expect(result.raw.fuel_on_board).toBe(e.fuel ?? undefined);
    expect(result.raw.ops_station).toBe(e.station ?? undefined);
    expect(result.raw.door_closed_time).toBe(tod(e.door_closed));
    expect(result.raw.door_open_time).toBe(tod(e.door_open));
    expect(result.raw.parking_brake_time).toBe(tod(e.parking_brake));
    expect(result.raw.cargo_door_closed_time).toBe(tod(e.cargo_closed));
    expect(result.raw.cargo_door_open_time).toBe(tod(e.cargo_open));
    expect(result.raw.engine_start_time).toBe(tod(e.engine_start));
    expect(result.raw.engine_stop_time).toBe(tod(e.engine_stop));
    expect(result.raw.apu_minutes).toBe(e.apu_minutes ?? undefined);
    expect(result.raw.flight_number).toBe(e.flight ?? undefined);
    expect(result.remaining.text ?? '').toBe(e.remaining);
    expect(result.decoder.decodeLevel).toBe(e.remaining ? 'partial' : 'full');
  });

  test('the target message keeps only OPN and PO undecoded', () => {
    const t = parseQSeriesTail(
      '0195--OS KMSP /OPN0147/DO 0012/PB 0010/CO ----/PO 0012/MS 0011/APH 0170558',
    );
    expect(t.remaining).toBe('/OPN0147/PO 0012');
    expect(t.apuMinutes).toBe(1705 * 60 + 58);
  });

  test('formats the American IN report', () => {
    const result = decoder.decode({
      label: 'QS',
      text: 'KSEAKMSP00100195--OS KMSP /OPN0147/DO 0012/PB 0010/CO ----/PO 0012/MS 0011/APH 0170558',
    });
    const items = Object.fromEntries(
      result.formatted.items.map((i) => [i.label, i.value]),
    );
    expect(items['Fuel On Board']).toBe('19500');
    expect(items['Station']).toBe('KMSP');
    expect(items['Door Opened']).toBe('00:12:00');
    expect(items['Parking Brake Set']).toBe('00:10:00');
    expect(items['Engine Stop Time']).toBe('00:11:00');
    expect(items['APU Hours']).toBe('1705:58');
  });
});
