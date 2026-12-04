import { beforeEach, describe, expect, it } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_20_POS } from './Label_20_POS';

describe('Label_20_POS', () => {
  let plugin: Label_20_POS;
  const message = { label: '20', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_20_POS(decoder);
  });

  it('decodes POS variation with 11 fields (coordinates only required)', () => {
    message.text = 'POSN38160W077075,,211733,360,OTT,212041,,N42,19689,40,544';
    const res = plugin.decode(message);

    expect(res.decoded).toBe(true);
    expect(res.decoder.name).toBe('label-20-pos');
    expect(res.decoder.decodeLevel).toBe('full');
    expect(res.formatted.description).toBe('Position Report');

    expect(res.raw.preamble).toBe('POS');
    expect(res.raw.position).toBeDefined();
    expect(res.raw.position.latitude).toBeCloseTo(38.26667, 5);
    expect(res.raw.position.longitude).toBeCloseTo(-77.125, 5);

    const posItem = res.formatted.items.find((i) => i.code === 'POS');
    if (!posItem) {
      expect(posItem).toBeDefined();
      return;
    }
    expect(posItem.value).toContain('38.267');
    expect(posItem.value).toContain('77.125');
  });

  it('decodes POS variation with 5 fields (coordinates only)', () => {
    message.text = 'POSN38160W077075,,211733,360,OTT';
    const res = plugin.decode(message);

    expect(res.decoded).toBe(true);
    expect(res.decoder.name).toBe('label-20-pos');
    expect(res.decoder.decodeLevel).toBe('full');
    expect(res.formatted.description).toBe('Position Report');

    expect(res.raw.preamble).toBe('POS');
    expect(res.raw.position).toBeDefined();
    expect(res.raw.position.latitude).toBeCloseTo(38.26667, 5);
    expect(res.raw.position.longitude).toBeCloseTo(-77.125, 5);

    const posItem = res.formatted.items.find((i) => i.code === 'POS');
    if (!posItem) {
      expect(posItem).toBeDefined();
      return;
    }
    expect(posItem.value).toContain('38.267');
    expect(posItem.value).toContain('77.125');
  });

  it('marks unknown variation as not decoded', () => {
    message.text = 'POSUNKNOWN';
    const res = plugin.decode(message);

    expect(res.decoded).toBe(false);
    expect(res.decoder.decodeLevel).toBe('none');
    expect(res.formatted.description).toBe('Position Report');
  });
  test('reads the position as degrees and decimal minutes', () => {
    // N950SF, 2026-10-12 22:25:07 UTC. ADS-B for the same aircraft at
    // 22:25:07 was 44.55249, -93.55729 at 22700 ft: 44 deg 33.2 min,
    // 93 deg 33.5 min, not 44.332, -93.335 (16.3 nm away).
    message.text =
      'POSN44332W093335,,222506,227,PEDLN    ,000349,,N19,25849,75,369';
    const res = plugin.decode(message);

    expect(res.decoded).toBe(true);
    expect(res.raw.position.latitude).toBeCloseTo(44.55333, 5);
    expect(res.raw.position.longitude).toBeCloseTo(-93.55833, 5);
  });
});
