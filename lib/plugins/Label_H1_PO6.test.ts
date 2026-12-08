import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_PO6 } from './Label_H1_PO6';

describe('Label H1 PO6 position weather report', () => {
  let decoder: MessageDecoder;
  let plugin: Label_H1_PO6;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_PO6(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-po6');
    expect(plugin.qualifiers()).toEqual({ labels: ['H1'], preambles: ['PO6'] });
  });

  test('decodes a climb report', () => {
    const text =
      "PO60000123456 412YSSYYBBN081221301104 2.1-21.6 214500.712 70212' '''1CLMB7 19 0 0 0 0S 3301.2E15210.4 12044251 47";
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-po6');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.departure_icao).toBe('YSSY');
    expect(result.raw.arrival_icao).toBe('YBBN');
    expect(result.raw.day).toBe(8);
    expect(result.raw.month).toBe(12);
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: -33.02,
        longitude: 152.17333,
        day: 8,
        time: 77400, // 21:30
        altitude: 21450,
        temperature: -21.6,
        phase: 'Climb',
      },
    ]);
    expect(result.remaining.text).toBe(
      "0000123456,412,1104,2.1,0.712,70212,' ''',19 0 0 0 0,12044251 47",
    );
  });

  test('does not decode a day that is not in its month', () => {
    const text =
      "PO60000123456 412YSSYYBBN310421301104 2.1-21.6 214500.712 70212' '''1CLMB7 19 0 0 0 0S 3301.2E15210.4 12044251 47";
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoder.name).not.toBe('label-h1-po6');
  });

  test('does not decode an impossible position', () => {
    const result = plugin.decode({
      label: 'H1',
      text: "PO60000123456 412YSSYYBBN081221301104 2.1-21.6 214500.712 70212' '''1CLMB7 19 0 0 0 0S 3371.2E15210.4 12044251 47",
    });
    expect(result.decoded).toBe(false);
  });
});
