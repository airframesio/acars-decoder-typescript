import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_10_POS } from './Label_10_POS';

describe('Label_10_POS', () => {
  let plugin: Label_10_POS;
  const message = { label: '10', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_10_POS(decoder);
  });

  test.each([
    ['', ''],
    ['', 'W12'],
    ['N12', ''],
    ['N', 'W'],
    ['N', 'W12'],
    ['N12', 'W'],
    ['N   ', 'W   '],
    ['   ', '   '],
    ['E12', 'N12'],
    ['Nbad', 'W12'],
    ['N12', 'WInfinity'],
  ])('omits incomplete or malformed position (%s, %s)', (lat, lon) => {
    message.text = `POS082150,${lat},${lon},---,308,26922,51,22290,529,19,-225,6`;
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.position).toBeUndefined();
    expect(result.formatted.items.some((item) => item.code === 'POS')).toBe(
      false,
    );
    expect(result.formatted.items.length).toBeGreaterThan(0);
  });

  test('preserves explicit zero coordinates', () => {
    const lat = 'N0';
    const lon = 'E0';
    message.text = `POS082150,${lat},${lon},---,308,26922,51,22290,529,19,-225,6`;
    const result = plugin.decode(message);

    expect(result.raw.position).toEqual({ latitude: 0, longitude: 0 });
    expect(result.formatted.items.some((item) => item.code === 'POS')).toBe(
      true,
    );
  });

  test('matches Label 10 Preamble pos qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-10-pos');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['10'],
      preambles: ['POS'],
    });
  });

  test('decodes Label 10 Preamble POS variant 1', () => {
    message.text =
      'POS082150, N 3885,W 7841,---,308,26922,  51,22290, 529,  19,-225,6';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.items.length).toBe(2);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('38.850 N, 78.410 W');
    expect(decodeResult.formatted.items[1].label).toBe('Altitude');
    expect(decodeResult.formatted.items[1].value).toBe('22290 feet');
    expect(decodeResult.remaining.text).toBe(
      'POS082150,---,308,26922,  51, 529,  19,-225,6',
    );
  });

  test('decodes Label 10 Preamble POS <invalid>', () => {
    message.text = 'POS Bogus Message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-10-pos');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
  });
});
