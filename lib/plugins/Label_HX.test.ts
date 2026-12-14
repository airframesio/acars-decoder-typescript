import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_HX } from './Label_HX';

describe('Label_HX', () => {
  let plugin: Label_HX;
  const message = { label: 'HX', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_HX(decoder);
  });

  test('matches Label HX qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-hx');
  });

  test('decodes Label HX variant 1', () => {
    // https://globe.adsbexchange.com/?icao=A41722&showTrace=2024-09-24&timestamp=1727202494
    message.text = 'RA FMT LOCATION N4009.6 W07540.8';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.decoder.name).toBe('label-hx');
    expect(decodeResult.formatted.description).toBe(
      'Undelivered Uplink Report',
    );
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.position.latitude).toBe(40.16);
    expect(decodeResult.raw.position.longitude).toBe(-75.68);
    expect(decodeResult.formatted.items.length).toBe(1);
    expect(decodeResult.formatted.items[0].type).toBe('aircraft_position');
    expect(decodeResult.formatted.items[0].code).toBe('POS');
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('40.160 N, 75.680 W');
  });

  test('decodes Label HX variant 2', () => {
    // https://globe.adsbexchange.com/?icao=A92EA0&showTrace=2024-09-22&timestamp=1727038330
    message.text = 'RA FMT 43 GSP B02';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-hx');
    expect(decodeResult.formatted.description).toBe(
      'Undelivered Uplink Report',
    );
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.departure_icao).toBe('GSP');
    expect(decodeResult.remaining.text).toBe('B02');
    expect(decodeResult.formatted.items.length).toBe(1);
    expect(decodeResult.formatted.items[0].type).toBe('icao');
    expect(decodeResult.formatted.items[0].code).toBe('ORG');
    expect(decodeResult.formatted.items[0].label).toBe('Origin');
    expect(decodeResult.formatted.items[0].value).toBe('GSP');
  });

  test('decodes Label HX <invalid>', () => {
    message.text = 'HX Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-hx');
    expect(decodeResult.formatted.description).toBe(
      'Undelivered Uplink Report',
    );
    expect(decodeResult.formatted.items.length).toBe(0);
  });

  test('does not throw on truncated preamble-only text', () => {
    for (const text of ['RA FMT LOCATION', 'RA FMT 43']) {
      const truncated = { label: 'HX', text };
      let decodeResult;
      expect(() => {
        decodeResult = plugin.decode(truncated);
      }).not.toThrow();
      expect(decodeResult?.decoded).toBe(false);
      expect(decodeResult?.decoder.decodeLevel).toBe('none');
    }
  });
});
