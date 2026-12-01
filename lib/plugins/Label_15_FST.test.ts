import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_15_FST } from './Label_15_FST';

describe('Label_15_FST', () => {
  let plugin: Label_15_FST;
  const message = { label: '15', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_15_FST(decoder);
  });

  test('matches Label 15 Preamble FST qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-15-fst');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['15'],
      preambles: ['FST01'],
    });
  });

  test('decodes Label 15 Preamble FST variant 1', () => {
    message.text =
      'FST01EGKKKMCON373488W0756927380 156 495 M53C 4427422721045313002518521710';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.position).toEqual({
      latitude: 37.3488,
      longitude: -75.6927,
    });
    expect(decodeResult.raw.altitude).toBe(38000);
    expect(decodeResult.raw.outside_air_temperature).toBe(-53);
    expect(decodeResult.raw.departure_icao).toBe('EGKK');
    expect(decodeResult.raw.arrival_icao).toBe('KMCO');
    // ETA 18:52, sent at 17:10
    expect(decodeResult.raw.eta_time).toBe(18 * 3600 + 52 * 60);
    expect(decodeResult.raw.message_timestamp).toBe(17 * 3600 + 10 * 60);
    expect(decodeResult.formatted.items[0].label).toBe('Aircraft Position');
    expect(decodeResult.formatted.items[0].value).toBe('37.349 N, 75.693 W');
    expect(decodeResult.remaining.text).toBe('156 495 44274227210453130025');
  });

  test('decodes the short-haul layout (five-digit latitude)', () => {
    message.text =
      'FST01LSGGEGLLN51156E0002939129  22  22     25245      312  15541535';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.position).toEqual({
      latitude: 51.156,
      longitude: 0.2939,
    });
    expect(decodeResult.raw.altitude).toBe(12900);
    expect(decodeResult.raw.eta_time).toBe(15 * 3600 + 54 * 60);
    expect(decodeResult.raw.message_timestamp).toBe(15 * 3600 + 35 * 60);
    expect(decodeResult.remaining.text).toBe('22 22 25245 312');
  });

  test('reads a space-padded flight level and temperature', () => {
    message.text =
      'FST01EGLLKIADN387674W0773669 21  77 475P  4C 3331124222019213665000340052';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.raw.position).toEqual({
      latitude: 38.7674,
      longitude: -77.3669,
    });
    expect(decodeResult.raw.altitude).toBe(2100);
    expect(decodeResult.raw.outside_air_temperature).toBe(4);
    expect(decodeResult.raw.eta_time).toBe(34 * 60);
    expect(decodeResult.raw.message_timestamp).toBe(52 * 60);
  });

  test('does not read a temperature out of a longer digit run', () => {
    message.text = 'FST01EGLLKIADN387674W0773669350 4427M12C310 17001750';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.raw.altitude).toBe(35000);
    expect(decodeResult.raw.outside_air_temperature).toBeUndefined();
    expect(decodeResult.remaining.text).toBe('4427M12C310');
  });

  test('keeps the rest when the flight level runs into other digits', () => {
    message.text =
      'FST01EGLCEIDWN51540W00209331003820130M045C044266293296393  16141534';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.position).toEqual({
      latitude: 51.54,
      longitude: -2.0933,
    });
    expect(decodeResult.raw.altitude).toBeUndefined();
    expect(decodeResult.raw.eta_time).toBe(16 * 3600 + 14 * 60);
    expect(decodeResult.remaining.text).toBe('1003820130M045C044266293296393');
  });

  test('does not decode a position out of range', () => {
    message.text = 'FST01EGLLKJFKN951560W0002939129  22  15541535';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(false);
  });

  test('decodes Label 15 Preamble FST <invalid>', () => {
    message.text = 'INI Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-15-fst');
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.message).toBe(message);
  });
});
