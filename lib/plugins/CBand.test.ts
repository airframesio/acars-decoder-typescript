import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { CBand } from './CBand';

describe('CBand', () => {
  let plugin: CBand;

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new CBand(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('c-band');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['*'],
    });
  });

  test('decodes Label 4A', () => {
    // https://app.airframes.io/messages/3461407615
    const text =
      'M60ALH0752N22456E077014OSE35 ,192027370VEX36 ,192316,M46,275043309,85220111';
    const decodeResult = plugin.decode({ label: '4A', text: text });

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('c-band-label-4a');
    expect(decodeResult.formatted.description).toBe('Latest New Format');
    expect(decodeResult.raw.flight_number).toBe('LH0752');
    expect(decodeResult.raw.position.latitude).toBeCloseTo(22.76, 5);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(77.02333, 5);
    expect(decodeResult.raw.route.waypoints.length).toBe(2);
    expect(decodeResult.raw.route.waypoints[0].name).toBe('OSE35');
    expect(decodeResult.raw.route.waypoints[1].name).toBe('VEX36');
    expect(decodeResult.raw.outside_air_temperature).toBe(-46);
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.remaining.text).toBe('275043309,85220111');
  });

  test('decodes Label 4N variant 2C (C-band)', () => {
    // https://app.airframes.io/messages/3422221702
    const text =
      'M85AUP0109285,C,,10/12,,,,,NRT,ANC,ANC,07R/,33/,0,0,,,,,,0,0,0,0,1,0,,0,0,709.8,048.7,758.5,75F3';
    const decodeResult = plugin.decode({ label: '4N', text: text });

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('c-band-label-4n');
    expect(decodeResult.formatted.description).toBe('Airline Defined');
    expect(decodeResult.raw.flight_number).toBe('UP0109');
    expect(decodeResult.raw.date).toBe('10/12');
    expect(decodeResult.raw.departure_icao).toBe('NRT');
    expect(decodeResult.raw.arrival_icao).toBe('ANC');
    expect(decodeResult.raw.alternate_icao).toBe('ANC');
    expect(decodeResult.raw.arrival_runway).toBe('07R');
    expect(decodeResult.raw.alternate_runway).toBe('33');
    expect(decodeResult.raw.checksum).toBe(30195);
    expect(decodeResult.remaining.text).toBe(
      'C,0,0,0,0,0,0,1,0,0,0,709.8,048.7,758.5',
    );
    expect(decodeResult.formatted.items.length).toBe(7);
  });

  test('decodes Label 83 variant 1 (C-band)', () => {
    // https://app.airframes.io/messages/3413113024
    const text =
      'M05AUA0007KIAH,RJAA,110012, 39.12,-175.10,39001,265,-107.6, 64900';
    const decodeResult = plugin.decode({ label: '83', text: text });

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('c-band-label-83');
    expect(decodeResult.formatted.description).toBe('Airline Defined');
    expect(decodeResult.raw.flight_number).toBe('UA0007');
    expect(decodeResult.raw.departure_icao).toBe('KIAH');
    expect(decodeResult.raw.arrival_icao).toBe('RJAA');
    expect(decodeResult.raw.day).toBe('11');
    expect(decodeResult.raw.position.latitude).toBe(39.12);
    expect(decodeResult.raw.position.longitude).toBe(-175.1);
    expect(decodeResult.raw.altitude).toBe(39001);
    expect(decodeResult.raw.indicated_airspeed).toBe(265);
    expect(decodeResult.raw.heading).toBe(252.4);
    expect(decodeResult.remaining.text).toBe('64900');
    expect(decodeResult.formatted.items.length).toBe(7);
  });

  test('keeps leading zeros in the wrapped flight number', () => {
    const text =
      'M05AUA0007KIAH,RJAA,110012, 39.12,-175.10,39001,265,-107.6, 64900';
    const decodeResult = plugin.decode({ label: '83', text: text });

    expect(decodeResult.raw.flight_number).toBe('UA0007');
    const flightItems = decodeResult.formatted.items.filter(
      (item) => item.code === 'FLIGHT',
    );
    expect(flightItems.length).toBe(1);
    expect(flightItems[0].value).toBe('UA0007');

    // Inner plugin (Label H1 position) also emits a FLIGHT item; only one must remain
    const nested = new MessageDecoder().decode({
      label: 'H1',
      text: 'F37AQF0073M85AQF0073YSSY,KSFO,101621,-4.9985,-169.9820,35003,290',
    });
    expect(nested.raw.flight_number).toBe('QF0073');
    const nestedItems = nested.formatted.items.filter(
      (item) => item.code === 'FLIGHT',
    );
    expect(nestedItems.map((item) => item.value)).toEqual(['QF0073']);
  });

  test('decodes Label 83 variant 3 (C-band)', () => {
    // https://app.airframes.io/messages/3413346742
    const text = 'M09AXA0001001PR11013423N0556.6E11603.0000000----';
    const decodeResult = plugin.decode({ label: '83', text: text });

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.decoder.name).toBe('c-band-label-83');
    expect(decodeResult.formatted.description).toBe('Airline Defined');
    expect(decodeResult.raw.flight_number).toBe('XA0001');
    expect(decodeResult.raw.day).toBe('11');
    expect(decodeResult.raw.position.latitude).toBe(5.943333333333333);
    expect(decodeResult.raw.position.longitude).toBe(116.05);
    expect(decodeResult.raw.altitude).toBe(0);
    expect(decodeResult.remaining.text).toBe('0----');
    expect(decodeResult.formatted.items.length).toBe(3);
  });
});
