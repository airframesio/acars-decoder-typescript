import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_QS } from './Label_QS';

describe('Label QS', () => {
  let plugin: Label_QS;
  const message = { label: 'QS', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_QS(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-qs');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['QS'],
    });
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
    for (const text of ['KJFKKBOSABC', 'KJFKKBOSABCD']) {
      message.text = text;
      const result = plugin.decode(message);

      expect(result.decoded).toBe(true);
      expect(result.raw.departure_icao).toBe(text.substring(0, 4));
      expect(result.raw.arrival_icao).toBe(text.substring(4, 8));
      expect(result.raw.in_time).toBeUndefined();
    }
  });

  test('decodes a typical IN report fully', () => {
    message.text = 'KJFKKBOS1015';
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('IN Report');
    expect(result.raw.departure_icao).toBe('KJFK');
    expect(result.raw.arrival_icao).toBe('KBOS');
    expect(result.raw.in_time).toBe(10 * 3600 + 15 * 60);
    expect(result.remaining.text).toBeFalsy();
  });

  test('marks decode as partial when extra text remains', () => {
    message.text = 'KJFKKBOS1015 STATUS=OK';
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.remaining.text).toBe('STATUS=OK');
  });

  test('decodes the American IN report fields', () => {
    // https://app.airframes.io/messages/8366398143
    message.text =
      'KSEAKMSP00100195--OS KMSP /OPN0147/DO 0012/PB 0010/CO ----/PO 0012/MS 0011/APH 0170558';
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.raw.in_time).toBe(10 * 60);
    expect(result.raw.fuel_on_board).toBe(19500);
    expect(result.raw.ops_station).toBe('KMSP');
    expect(result.raw.door_open_time).toBe(12 * 60);
    expect(result.raw.parking_brake_time).toBe(10 * 60);
    expect(result.raw.engine_stop_time).toBe(11 * 60);
    expect(result.raw.apu_minutes).toBe(1705 * 60 + 58);
    expect(result.remaining.text).toBe('/OPN0147/PO 0012');
  });

  test('end-to-end via MessageDecoder routes by label', () => {
    const decoder = new MessageDecoder();
    const result = decoder.decode({ label: 'QS', text: 'KSFOKLAX2345' });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-qs');
    expect(result.raw.in_time).toBe(23 * 3600 + 45 * 60);
  });
});
