import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_30_Slash_EA } from './Label_30_Slash_EA';

describe('Label 30 preamble /EA', () => {
  let plugin: Label_30_Slash_EA;
  const message = { label: '30', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_30_Slash_EA(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-30-slash-ea');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['30'],
      preambles: ['/EA'],
    });
  });
  test('decodes variant 1', () => {
    message.text = '/EA1719/DSKSFO/SK23';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-30-slash-ea');
    expect(decodeResult.formatted.description).toBe('ETA Report');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.arrival_icao).toBe('KSFO');
    expect(decodeResult.formatted.items.length).toBe(2);
    expect(decodeResult.formatted.items[0].type).toBe('time');
    expect(decodeResult.formatted.items[0].code).toBe('ETA');
    expect(decodeResult.formatted.items[0].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[0].value).toBe('17:19:00');
    expect(decodeResult.formatted.items[1].type).toBe('icao');
    expect(decodeResult.formatted.items[1].code).toBe('DST');
    expect(decodeResult.formatted.items[1].label).toBe('Destination');
    expect(decodeResult.formatted.items[1].value).toBe('KSFO');
  });

  test.each([
    { text: '/EA1830', arrival: undefined, remaining: undefined },
    { text: '/EA1830/DSKSFO', arrival: 'KSFO', remaining: undefined },
    { text: '/EA1830/DSKSFO/SK24', arrival: 'KSFO', remaining: '/SK24' },
    { text: '/EA1830/OTHER', arrival: undefined, remaining: '/OTHER' },
    {
      text: '/EA1830/DSKSFO/SK24/EXTRA',
      arrival: 'KSFO',
      remaining: '/SK24/EXTRA',
    },
    {
      text: '/EA1830/OTHER/SK24/EXTRA',
      arrival: undefined,
      remaining: '/OTHER/SK24/EXTRA',
    },
  ])('decodes available fields in $text', ({ text, arrival, remaining }) => {
    const input = { label: '30', text };
    const result = plugin.decode(input);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.message).toBe(input);
    expect(result.raw.eta_time).toBe(66600);
    expect(result.raw.arrival_icao).toBe(arrival);
    expect(result.remaining.text).toBe(remaining);
    expect(result.formatted.items).toHaveLength(arrival ? 2 : 1);
    expect(result.formatted.items[0].value).toBe('18:30:00');
  });

  test.each(['', '/', '//DSKSFO'])(
    'rejects missing initial content in %j',
    (text) => {
      const result = plugin.decode({ label: '30', text });

      expect(result.decoded).toBe(false);
      expect(result.decoder.decodeLevel).toBe('none');
      expect(result.remaining.text).toBe(text);
      expect(result.raw).toEqual({});
      expect(result.formatted.items).toEqual([]);
    },
  );

  test.each(['/EA1830', '/EA1830/DSKSFO'])(
    'decodes short report %j through MessageDecoder',
    (text) => {
      const result = new MessageDecoder().decode({ label: '30', text });

      expect(result.decoded).toBe(true);
      expect(result.decoder.name).toBe('label-30-slash-ea');
      expect(result.raw.eta_time).toBe(66600);
      expect(result.remaining.text).toBeUndefined();
      expect(result.error).toBeUndefined();
    },
  );
});
