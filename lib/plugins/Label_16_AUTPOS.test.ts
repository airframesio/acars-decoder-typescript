import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_16_AUTPOS } from './Label_16_AUTPOS';

describe('Label 16 AUTPOS', () => {
  let plugin: Label_16_AUTPOS;
  const message = { label: '16', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_16_AUTPOS(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-16-autpos');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['16'],
      preambles: [''],
    });
  });

  test('matches redacted', () => {
    message.text =
      '283806/AUTPOS/LLD N400547 W0774954\r\n/ALT 12932/SAT ****\r\n/WND ******/TAT ****/TAS ****/CRZ ***\r\n/FOB 065120\r\n/DAT 260228/TIM 150742';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.day).toBe(28);
    expect(decodeResult.raw.flight_number).toBe('3806');
    expect(decodeResult.raw.position.latitude).toBeCloseTo(40.096, 3);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-77.832, 3);
    // no air data: /ALT is four times the altitude
    expect(decodeResult.raw.altitude).toBe(3233);
    expect(decodeResult.raw.fuel_on_board).toBe(65120);
    expect(decodeResult.raw.message_timestamp).toBe(1772291262);
    expect(decodeResult.formatted.description).toBe('Position Report');
    expect(decodeResult.formatted.items.length).toBe(6);
  });

  test('without air data /ALT is four times the altitude', () => {
    // N155FE, received 2026-12-02 00:25:59 UTC near KMSP. ADS-B for the same
    // aircraft at 00:25:57: 44.26969, -93.21558, 15,725 ft.
    message.text =
      '010798/AUTPOS/LLD N441547 W0931232\r\n/ALT 62912/SAT ****\r\n/WND ******/TAT ****/TAS ****/CRZ ***\r\n/FOB 026600\r\n/DAT 261202/TIM 002557';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.position.latitude).toBeCloseTo(44.263, 3);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-93.209, 3);
    expect(decodeResult.raw.altitude).toBe(15728);
  });

  test.each([
    ['SAT', '/SAT 0***\r\n/WND ******/TAT ****/TAS ****/CRZ ***'],
    ['SAT', '/SAT *-05\r\n/WND ******/TAT ****/TAS ****/CRZ ***'],
    ['WND', '/SAT ****\r\n/WND 1**2**/TAT ****/TAS ****/CRZ ***'],
    ['TAT', '/SAT ****\r\n/WND ******/TAT 0***/TAS ****/CRZ ***'],
    ['TAS', '/SAT ****\r\n/WND ******/TAT ****/TAS 1***/CRZ ***'],
    ['CRZ', '/SAT ****\r\n/WND ******/TAT ****/TAS ****/CRZ 1**'],
    ['every', '/SAT 0***\r\n/WND 1**2**/TAT 0***/TAS 1***/CRZ 1**'],
  ])('a partly masked %s field keeps /ALT in feet', (_, airData) => {
    message.text = `010798/AUTPOS/LLD N441547 W0931232\r\n/ALT 15728${airData}\r\n/FOB 026600\r\n/DAT 261202/TIM 002557`;
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.altitude).toBe(15728);
  });

  test('matches all values', () => {
    message.text =
      '289142/AUTPOS/LLD N395538 W0753341 \r\n/ALT 35000/SAT -057\r\n/WND 239065/TAT -027/TAS 476/CRZ 836\r\n/FOB 107600\r\n/DAT 260228/TIM 132714';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.day).toBe(28);
    expect(decodeResult.raw.flight_number).toBe('9142');
    expect(decodeResult.raw.position.latitude).toBeCloseTo(39.927, 3);
    expect(decodeResult.raw.position.longitude).toBeCloseTo(-75.561, 3);
    expect(decodeResult.raw.altitude).toBe(35000);
    expect(decodeResult.raw.wind_data[0].windSpeed).toBe(65);
    expect(decodeResult.raw.wind_data[0].windDirection).toBe(239);
    expect(decodeResult.raw.total_air_temperature).toBe(-27);
    expect(decodeResult.raw.airspeed).toBe(476);
    expect(decodeResult.raw.mach).toBe(0.836);
    expect(decodeResult.raw.fuel_on_board).toBe(107600);
    expect(decodeResult.raw.message_timestamp).toBe(1772285234);
    expect(decodeResult.formatted.items.length).toBe(11);
  });

  test('does not match if wrong format', () => {
    message.text = 'invalid AUTPOS message';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(false);
  });

  test('decodes a space before /SAT', () => {
    message.text =
      '300944/AUTPOS/LLD N335949 W1174708 \r\n/ALT 8600 /SAT 0005\r\n/WND 206026/TAT 0014/TAS 269/CRZ 414\r\n/FOB 064200\r\n/DAT 261201/TIM 003714';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.altitude).toBe(8600);
  });
});
