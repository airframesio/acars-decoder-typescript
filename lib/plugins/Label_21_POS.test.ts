import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_21_POS } from './Label_21_POS';

describe('Label_21_POS', () => {
  let plugin: Label_21_POS;
  const message = { label: '21', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_21_POS(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-21-pos');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['21'],
      preambles: ['POS'],
    });
  });

  test('decodes valid', () => {
    message.text =
      'POSN 39.841W 75.791, 220,184218,17222,22051,  34,- 4,204748,KTPA';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.items.length).toBe(8);
    expect(decodeResult.formatted.items[0].type).toBe('aircraft_position');
    expect(decodeResult.formatted.items[0].code).toBe('POS');
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('39.841 N, 75.791 W');
    expect(decodeResult.formatted.items[1].type).toBe('time');
    expect(decodeResult.formatted.items[1].code).toBe('TIMESTAMP');
    expect(decodeResult.formatted.items[1].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[1].value).toBe('18:42:18');
    expect(decodeResult.formatted.items[2].type).toBe('altitude');
    expect(decodeResult.formatted.items[2].code).toBe('ALT');
    expect(decodeResult.formatted.items[2].label).toBe('Altitude');
    expect(decodeResult.formatted.items[2].value).toBe('17222 feet');
    expect(decodeResult.formatted.items[3].type).toBe(
      'outside_air_temperature',
    );
    expect(decodeResult.formatted.items[3].code).toBe('OATEMP');
    expect(decodeResult.formatted.items[3].label).toBe(
      'Outside Air Temperature (C)',
    );
    expect(decodeResult.formatted.items[3].value).toBe('-4 degrees');
    expect(decodeResult.formatted.items[4].type).toBe('time');
    expect(decodeResult.formatted.items[4].code).toBe('ETA');
    expect(decodeResult.formatted.items[4].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[4].value).toBe('20:47:48');
    expect(decodeResult.formatted.items[5].type).toBe('icao');
    expect(decodeResult.formatted.items[5].code).toBe('DST');
    expect(decodeResult.formatted.items[5].label).toBe('Destination');
    expect(decodeResult.formatted.items[5].value).toBe('KTPA');
    expect(decodeResult.raw.heading).toBe(220);
    expect(decodeResult.raw.wind_direction).toBe(220.51);
    expect(decodeResult.raw.wind_speed).toBe(34);
    expect(decodeResult.remaining.text).toBeUndefined();
  });

  test('does not decode invalid', () => {
    message.text = 'POS Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-21-pos');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
  });
});
