import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_16_Slash_POS } from './Label_16_Slash_POS';

describe('Label 16 slash position report', () => {
  let plugin: Label_16_Slash_POS;

  beforeEach(() => {
    plugin = new Label_16_Slash_POS(new MessageDecoder());
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-16-slash-pos');
    expect(plugin.qualifiers()).toEqual({
      labels: ['16'],
      preambles: ['/', ' /'],
    });
  });

  test('decodes hemisphere letters', () => {
    const result = plugin.decode({
      label: '16',
      text: '/N 51.278/E 10.220/35999/3011/1531/08580/1707/',
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.position).toEqual({ latitude: 51.278, longitude: 10.22 });
    expect(result.raw.altitude).toBe(35999);
    expect(result.raw.day).toBe(30);
    expect(result.raw.month).toBe(11);
    expect(result.raw.message_timestamp).toBe(15 * 3600 + 31 * 60);
    expect(result.raw.eta_time).toBe(17 * 3600 + 7 * 60);
    expect(result.remaining.text).toBe('08580');
  });

  test('decodes signs and a leading space', () => {
    let result = plugin.decode({
      label: '16',
      text: '/+40.886/-74.028/18039/3011/1627/12100/1635/',
    });
    expect(result.decoded).toBe(true);
    expect(result.raw.position).toEqual({
      latitude: 40.886,
      longitude: -74.028,
    });

    result = plugin.decode({
      label: '16',
      text: ' /N 52.315/E 12.605/33998/3011/1547/57/1623/',
    });
    expect(result.decoded).toBe(true);
    expect(result.raw.altitude).toBe(33998);
  });

  test('decodes zero-padded coordinates', () => {
    const result = plugin.decode({
      label: '16',
      text: '/N037.41/W122.27/8270/0112/0008/6568/0012/',
    });
    expect(result.decoded).toBe(true);
    expect(result.raw.position).toEqual({
      latitude: 37.41,
      longitude: -122.27,
    });
    expect(result.raw.month).toBe(12);
  });

  test('does not decode <invalid>', () => {
    const result = plugin.decode({ label: '16', text: '/N bogus/' });
    expect(result.decoded).toBe(false);
    expect(result.decoder.decodeLevel).toBe('none');
  });
  test('rejects out of range values', () => {
    for (const text of [
      '/N151.278/E 10.220/35999/3011/1531/08580/1707/',
      '/N 51.278/E 10.220/35999/3213/1531/08580/1707/',
      '/N 51.278/E 10.220/35999/3011/1860/08580/1707/',
    ]) {
      expect(plugin.decode({ label: '16', text }).decoded).toBe(false);
    }
  });

  test('is full when the undecoded field is empty', () => {
    const result = plugin.decode({
      label: '16',
      text: '/N 51.278/E 10.220/35999/3011/1531//1707/',
    });
    expect(result.decoder.decodeLevel).toBe('full');
  });

  test('is chosen by MessageDecoder over the generic slash plugin', () => {
    const result = new MessageDecoder().decode({
      label: '16',
      text: '/N 51.278/E 10.220/35999/3011/1531/08580/1707/',
    });
    expect(result.decoder.name).toBe('label-16-slash-pos');
  });
});
