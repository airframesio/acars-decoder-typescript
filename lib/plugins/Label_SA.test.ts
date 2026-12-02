import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_SA } from './Label_SA';

// Shapes from production label SA downlinks (2026-11-30/12-01).
describe('Label_SA', () => {
  let plugin: Label_SA;
  const message = { label: 'SA', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_SA(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-sa');
    expect(plugin.qualifiers()).toEqual({ labels: ['SA'] });
  });

  test('decodes VHF established', () => {
    message.text = '0EV222518V';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('Media Advisory');
    expect(decodeResult.raw.link_state).toBe('established');
    expect(decodeResult.raw.link_type).toBe('V');
    expect(decodeResult.raw.link_time).toBe(22 * 3600 + 25 * 60 + 18);
    expect(decodeResult.raw.available_links).toEqual(['V']);
    expect(decodeResult.raw.text).toBeUndefined();
    expect(decodeResult.formatted.items.map((i) => [i.label, i.value])).toEqual(
      [
        ['Message Version', '0'],
        ['Link State', 'Established'],
        ['Link', 'VHF ACARS'],
        ['Link Change Time', '22:25:18 UTC'],
        ['Available Links', 'VHF ACARS'],
      ],
    );
  });

  test('decodes HF established with SATCOM and HF available', () => {
    message.text = '0EH0336242SH';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.link_state).toBe('established');
    expect(decodeResult.raw.link_type).toBe('H');
    expect(decodeResult.raw.link_time).toBe(3 * 3600 + 36 * 60 + 24);
    expect(decodeResult.raw.available_links).toEqual(['2', 'S', 'H']);
    expect(decodeResult.formatted.items[4].value).toBe(
      'VDL2, Default SATCOM, HF',
    );
  });

  test('decodes SATCOM lost with an empty text after the slash', () => {
    message.text = '0LS090353V/';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.link_state).toBe('lost');
    expect(decodeResult.raw.link_type).toBe('S');
    expect(decodeResult.formatted.items[1].value).toBe('Lost');
    expect(decodeResult.formatted.items[2].value).toBe('Default SATCOM');
    expect(decodeResult.raw.available_links).toEqual(['V']);
    expect(decodeResult.raw.text).toBeUndefined();
  });

  test('decodes VDL2 established', () => {
    message.text = '0E21337432';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.link_type).toBe('2');
    expect(decodeResult.formatted.items[2].value).toBe('VDL2');
    expect(decodeResult.raw.available_links).toEqual(['2']);
  });

  test('names the rarer links', () => {
    for (const [text, name] of [
      ['0EG120000G', 'Globalstar SATCOM'],
      ['0EC120000C', 'ICO SATCOM'],
      ['0EI120000I', 'Iridium SATCOM'],
      ['0EX120000X', 'Inmarsat Aero H/H+/I/L'],
    ]) {
      message.text = text;
      const decodeResult = plugin.decode(message);
      expect(decodeResult.decoded).toBe(true);
      expect(decodeResult.formatted.items[2].value).toBe(name);
    }
  });

  test('decodes a lost link with no links left', () => {
    message.text = '0LV120000';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.available_links).toEqual([]);
    expect(decodeResult.formatted.items[4].value).toBe('None');
  });

  test('keeps the free text after the slash', () => {
    message.text = '0LH201544VS//302R15PMMMMMMM';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.link_state).toBe('lost');
    expect(decodeResult.raw.available_links).toEqual(['V', 'S']);
    expect(decodeResult.raw.text).toBe('/302R15PMMMMMMM');
    expect(decodeResult.formatted.items[5].label).toBe('Text Message');
  });

  test('does not decode other text', () => {
    for (const text of [
      '1EV121314V', // version
      '0EQ121314V', // link type
      '0EV256060V', // time
      '0EV126000V', // minute 60
      '0EV120060V', // second 60
      '0EV1213V',
      '0EV121314VQ',
      'SOME FREE TEXT',
    ]) {
      message.text = text;
      const decodeResult = plugin.decode(message);
      expect(decodeResult.decoded).toBe(false);
      expect(decodeResult.decoder.decodeLevel).toBe('none');
    }
  });

  test('decodes through MessageDecoder, and behind a C-Band header', () => {
    const decoder = new MessageDecoder();
    const plain = decoder.decode({ label: 'SA', text: '0EV210040V' });
    expect(plain.decoded).toBe(true);
    expect(plain.decoder.name).toBe('label-sa');

    const cband = decoder.decode({
      label: 'SA',
      text: 'M07AJL00800L2011916S',
    });
    expect(cband.decoded).toBe(true);
    expect(cband.decoder.name).toBe('c-band-label-sa');
    expect(cband.raw.flight_number).toBe('JL0080');
    expect(cband.raw.link_state).toBe('lost');
    expect(cband.raw.link_type).toBe('2');
    expect(cband.raw.available_links).toEqual(['S']);
  });
});
