import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_83 } from './Label_83';
describe('Label 83', () => {
  let plugin: Label_83;
  const message = { label: '83', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_83(decoder);
  });

  test('matches Label 83 qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-83');
  });

  test('decodes Label 83 variant 1', () => {
    // https://globe.adsbexchange.com/?icao=A2A3B5&showTrace=2024-09-22&timestamp=1726967032
    message.text = 'KLAX,KEWR,220103, 40.53,- 74.47, 3836,212, 140.0, 19700';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-83');
    expect(decodeResult.formatted.description).toBe('Airline Defined');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.departure_icao).toBe('KLAX');
    expect(decodeResult.raw.arrival_icao).toBe('KEWR');
    expect(decodeResult.raw.day).toBe('22');
    expect(decodeResult.raw.position.latitude).toBe(40.53);
    expect(decodeResult.raw.position.longitude).toBe(-74.47);
    expect(decodeResult.raw.altitude).toBe(3836);
    expect(decodeResult.raw.groundspeed).toBeUndefined();
    expect(decodeResult.raw.indicated_airspeed).toBe(212);
    expect(decodeResult.raw.heading).toBe(140);
    expect(decodeResult.remaining.text).toBe('19700');
    expect(decodeResult.formatted.items.length).toBe(6);
    expect(decodeResult.formatted.items[0].type).toBe('icao');
    expect(decodeResult.formatted.items[0].value).toBe('KLAX');
    expect(decodeResult.formatted.items[1].type).toBe('icao');
    expect(decodeResult.formatted.items[1].value).toBe('KEWR');
    expect(decodeResult.formatted.items[2].type).toBe('aircraft_position');
    expect(decodeResult.formatted.items[2].value).toBe('40.530 N, 74.470 W');
    expect(decodeResult.formatted.items[3].type).toBe('altitude');
    expect(decodeResult.formatted.items[3].value).toBe('3836 feet');
    expect(decodeResult.formatted.items[4].type).toBe('indicated_airspeed');
    expect(decodeResult.formatted.items[4].value).toBe('212 knots');
    expect(decodeResult.formatted.items[5].type).toBe('heading');
    expect(decodeResult.formatted.items[5].value).toBe('140');
  });

  test('variant 1 field 7 is airspeed and field 8 a signed heading', () => {
    // N30913, received 2026-12-01 19:13:22 UTC near KMSP. ADS-B for the same
    // aircraft at 19:13:20: 38,975 ft, ground speed 524 kt, track 125.
    // 261 kt calibrated at 38,999 ft is Mach 0.84 (TAS ~480 kt, ISA).
    message.text = 'RJAA,KORD,011913, 44.29,- 93.75,38999,261, 127.3, 25200';
    let decodeResult = plugin.decode(message);
    expect(decodeResult.raw.indicated_airspeed).toBe(261);
    expect(decodeResult.raw.groundspeed).toBeUndefined();
    expect(decodeResult.raw.heading).toBe(127.3);

    // JY-BAA, received 2026-12-01 19:45:46 UTC. ADS-B at 19:45:07:
    // 40,000 ft, ground speed 470 kt, track 202.
    message.text = 'OJAI,KDFW,011945, 45.56,- 90.71,40000,260,-151.2, 14300';
    decodeResult = plugin.decode(message);
    expect(decodeResult.raw.indicated_airspeed).toBe(260);
    expect(decodeResult.raw.heading).toBe(208.8);
  });

  test.each([
    '4DH3 ETAT2',
    '4DH3 ETAT2 0907/22',
    '4DH3 ETAT2 0907/22 ENGM/KEWR',
    '4DH3 ETAT2 0907/22 ENGM/KEWR .LN-RKO',
    '4DH3 ETAT2 0907/22 ENGM/KEWR .LN-RKO /ETA',
    '4DH3 ETAT2 0907/22 ENGM/KEWR .LN-RKO /ETA   ',
    '4DH3 ETAT2 0907/22 ENGM/KEWR .LN-RKO /ETA\r\n',
  ])('rejects truncated variant 2 input %j', (text) => {
    const input = { label: '83', text };

    // Call directly so the dispatcher's exception handler cannot hide a throw.
    const result = plugin.decode(input);

    expect(result.decoded).toBe(false);
    expect(result.decoder.decodeLevel).toBe('none');
    expect(result.message).toBe(input);
    expect(result.remaining.text).toBe(text);
    expect(result.raw).toEqual({});
    expect(result.formatted.items).toEqual([]);
  });

  test('rejects truncated variant 2 without a plugin exception', () => {
    const input = { label: '83', text: '4DH3 ETAT2' };

    const result = new MessageDecoder().decode(input);

    expect(result.decoded).toBe(false);
    expect(result.decoder.decodeLevel).toBe('none');
    expect(result.remaining.text).toBe(input.text);
    expect(result.error).not.toContain('Decoder plugin failed');
  });

  test('decodes complete variant 2 with trailing whitespace', () => {
    const result = plugin.decode({
      label: '83',
      text: '4DH3 ETAT2  0907/22 ENGM/KEWR .LN-RKO\r\n/ETA 1641 \t\r\n',
    });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.departure_icao).toBe('ENGM');
    expect(result.raw.arrival_icao).toBe('KEWR');
    expect(result.raw.tail).toBe('LN-RKO');
    expect(result.raw.eta_time).toBe(60060);
    expect(result.remaining.text).toBe('0907');
    expect(result.formatted.items).toHaveLength(4);
  });

  test('decodes Label 83 variant 2', () => {
    // https://globe.adsbexchange.com/?icao=478F43&showTrace=2024-09-22&timestamp=1727022863
    message.text = '4DH3 ETAT2  0907/22 ENGM/KEWR .LN-RKO\r\n/ETA 1641';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-83');
    expect(decodeResult.formatted.description).toBe('Airline Defined');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.departure_icao).toBe('ENGM');
    expect(decodeResult.raw.arrival_icao).toBe('KEWR');
    expect(decodeResult.raw.day).toBe('22');
    expect(decodeResult.raw.tail).toBe('LN-RKO');
    expect(decodeResult.raw.eta_time).toBe(60060);
    expect(decodeResult.remaining.text).toBe('0907');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[0].code).toBe('ORG');
    expect(decodeResult.formatted.items[0].value).toBe('ENGM');
    expect(decodeResult.formatted.items[1].code).toBe('DST');
    expect(decodeResult.formatted.items[1].value).toBe('KEWR');
    expect(decodeResult.formatted.items[2].code).toBe('TAIL');
    expect(decodeResult.formatted.items[2].value).toBe('LN-RKO');
    expect(decodeResult.formatted.items[3].code).toBe('ETA');
    expect(decodeResult.formatted.items[3].value).toBe('16:41:00');
  });

  test('decodes Label 83 variant 3', () => {
    const decoder = new MessageDecoder();
    const decoderPlugin = new Label_83(decoder);

    // https://globe.adsbexchange.com/?icao=AC15A1&showTrace=2024-09-22&timestamp=1726977342
    message.text = '001PR22035539N4038.6W07427.80292500008';
    const decodeResult = decoderPlugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('label-83');
    expect(decodeResult.formatted.description).toBe('Airline Defined');
    expect(decodeResult.message).toBe(message);
    expect(decodeResult.raw.day).toBe('22');
    expect(decodeResult.raw.position.latitude).toBe(40.64333333333333);
    expect(decodeResult.raw.position.longitude).toBe(-74.46333333333334);
    expect(decodeResult.raw.altitude).toBe(2925);
    expect(decodeResult.remaining.text).toBe('00008');
    expect(decodeResult.formatted.items.length).toBe(2);
    expect(decodeResult.formatted.items[0].type).toBe('aircraft_position');
    expect(decodeResult.formatted.items[0].value).toBe('40.643 N, 74.463 W');
    expect(decodeResult.formatted.items[1].type).toBe('altitude');
    expect(decodeResult.formatted.items[1].value).toBe('2925 feet');
  });

  test('decodes Label 83 <invalid>', () => {
    message.text = '83 Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.decoder.name).toBe('label-83');
    expect(decodeResult.formatted.description).toBe('Airline Defined');
    expect(decodeResult.formatted.items.length).toBe(0);
  });
  test('decodes a SAS ETA report', () => {
    // Production message, 2026-11-22
    const decodeResult = plugin.decode({
      label: '83',
      text: 'V09CA033/ETA-30/0550/',
    });

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.formatted.description).toBe('ETA Report');
    expect(decodeResult.raw.eta_time).toBe(21000);
    expect(decodeResult.remaining.text).toBe('V09CA033/ETA-30');
  });

  test('is the plugin MessageDecoder picks for label 83', () => {
    const result = new MessageDecoder().decode({
      label: '83',
      text: 'V09CA033/ETA-30/0550/',
    });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-83');
  });
});
