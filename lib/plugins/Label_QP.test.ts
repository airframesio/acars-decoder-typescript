import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_QP } from './Label_QP';

describe('Label QP', () => {
  let plugin: Label_QP;
  const message = { label: 'QP', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_QP(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-qp');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['QP'],
    });
  });

  test('decodes a typical OUT report fully', () => {
    message.text = 'KSFOKLAX1234';
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('OUT Report');
    expect(result.raw.departure_icao).toBe('KSFO');
    expect(result.raw.arrival_icao).toBe('KLAX');
    // 12:34:00 since midnight
    expect(result.raw.out_time).toBe(12 * 3600 + 34 * 60);
    expect(result.remaining.text).toBeFalsy();
  });

  test('marks decode as partial when extra text remains', () => {
    message.text = 'KSFOKLAX1234EXTRA';
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.remaining.text).toBe('EXTRA');
  });

  test('end-to-end via MessageDecoder routes by label', () => {
    const decoder = new MessageDecoder();
    const result = decoder.decode({ label: 'QP', text: 'KSFOKLAX0900' });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-qp');
    expect(result.raw.out_time).toBe(9 * 3600);
  });

  test('does not invent a time when none is reported', () => {
    // https://app.airframes.io/messages/8192986509
    message.text = 'KSEAKORD    0276     ';
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.raw.departure_icao).toBe('KSEA');
    expect(result.raw.arrival_icao).toBe('KORD');
    expect(result.raw.out_time).toBeUndefined();
    expect(result.raw.fuel_on_board).toBe(27600);
  });

  test('does not decode a message too short to hold two airport codes', () => {
    message.text = 'AA';
    const result = plugin.decode(message);

    expect(result.decoded).toBe(false);
    expect(result.decoder.decodeLevel).toBe('none');
    expect(result.raw.departure_icao).toBeUndefined();
    expect(result.raw.arrival_icao).toBeUndefined();
  });

  test('keeps airports and ignores a non-numeric time field without throwing', () => {
    for (const text of ['KSFOKLASABC', 'KSDLKLASABCD']) {
      message.text = text;
      const result = plugin.decode(message);

      expect(result.decoded).toBe(true);
      expect(result.raw.departure_icao).toBe(text.substring(0, 4));
      expect(result.raw.arrival_icao).toBe(text.substring(4, 8));
      expect(result.raw.out_time).toBeUndefined();
    }
  });

  test('decodes an OUT report with door times', () => {
    // https://app.airframes.io/messages/8187562743
    message.text = 'KMSNKDFW1304 205     /DC 1304/PB 1304/CC 1304/PC 1253';
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.raw.out_time).toBe(13 * 3600 + 4 * 60);
  });
});
