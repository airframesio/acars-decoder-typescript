import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Arinc702 } from './ARINC_702';

describe('Label H1 Preamble RES', () => {
  let plugin: Arinc702;
  const message = { label: 'H1', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Arinc702(decoder);
  });

  test('decodes PWI', () => {
    message.text = 'RESPWI/AC,5B/TS140956,070226/DI140953,140956,140956128C';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.checksum).toBe(0x128c);
    expect(decodeResult.raw.response_code).toBe('AC');
    expect(decodeResult.raw.response_reference).toBe('5B');
    expect(decodeResult.raw.response_times).toEqual([
      14 * 3600 + 9 * 60 + 53,
      14 * 3600 + 9 * 60 + 56,
      14 * 3600 + 9 * 60 + 56,
    ]);
    expect(decodeResult.formatted.items[0].value).toBe('Accepted');
    expect(decodeResult.formatted.items[2].value).toBe(
      '14:09:53, 14:09:56, 14:09:56',
    );
    expect(decodeResult.remaining.text).toBe('');
  });

  test('decodes POS', () => {
    message.text = 'RESPOS/AK,0711909';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.checksum).toBe(0x1909);
    expect(decodeResult.raw.response_code).toBe('AK');
    expect(decodeResult.raw.response_reference).toBe('071');
    expect(decodeResult.formatted.items.length).toBe(3);
    expect(decodeResult.remaining.text).toBe('');
  });
});
