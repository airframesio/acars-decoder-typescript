import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

describe('Label 4L engine run reports', () => {
  const decoder = new MessageDecoder();

  test('decodes both engines started', () => {
    const result = decoder.decode({
      label: '4L',
      text: '30154L KMSP KLAX7\r\n/FN 2102\r\n/ENG 1 RUN 150639/ENG 2 RUN 150543',
    });

    expect(result.decoder.name).toBe('label-4l-engine-run');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('Engine Run Report');
    expect(result.raw.departure_icao).toBe('KMSP');
    expect(result.raw.arrival_icao).toBe('KLAX');
    expect(result.raw.flight_number).toBe('2102');
    expect(result.raw.maintenance.engine_runs).toEqual([
      { engine: 1, start: '150639' },
      { engine: 2, start: '150543' },
    ]);
    expect(result.remaining.text).toBe('3015,7');
  });

  test('decodes a single-engine taxi with IATA airports', () => {
    const result = decoder.decode({
      label: '4L',
      text: '30004L  DCA  CVG7\r\n/FN 5134\r\n/ENG 1 RUN ------/ENG 2 RUN 000158',
    });

    expect(result.decoder.name).toBe('label-4l-engine-run');
    expect(result.raw.departure_iata).toBe('DCA');
    expect(result.raw.arrival_iata).toBe('CVG');
    expect(result.raw.maintenance.engine_runs).toEqual([
      { engine: 1 },
      { engine: 2, start: '000158' },
    ]);
    expect(
      result.formatted.items.filter((i) => i.type === 'engine_run'),
    ).toEqual([
      {
        type: 'engine_run',
        code: 'ENGRUN',
        label: 'Engine 1 Start',
        value: 'Not run',
      },
      {
        type: 'engine_run',
        code: 'ENGRUN',
        label: 'Engine 2 Start',
        value: '00:01:58',
      },
    ]);
  });

  test('does not decode other 4L text', () => {
    const result = decoder.decode({ label: '4L', text: 'SOMETHING ELSE' });
    expect(result.decoder.name).not.toBe('label-4l-engine-run');
  });
});
