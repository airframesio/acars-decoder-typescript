import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Arinc702 } from './ARINC_702';

describe('Label H1 LDI', () => {
  let plugin: Arinc702;
  const message = { label: 'H1', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Arinc702(decoder);
  });

  test('decodes variant 2', () => {
    message.text =
      'LDI/RW27R,,,,,M160,1676,,,,202003,2,,,,P8,137147150,0,,M160,,146149150,P48,2,2.27L,,,,,M160,1676,,,,202003,2,,,,P8,137147150,0,,M160,,147150151,P52,2,2.35O,,,,,M160,1676,,,,202003,2,,,,P8,127133138,0,,,,,,3:KPHL,H1007,1036,1036,1036/CG225/SN69EAE8';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.departure_icao).toBe('KPHL');
    expect(decodeResult.raw.departure_runway).toBe('27R');
    expect(decodeResult.raw.center_of_gravity).toBe(22.5);
    expect(decodeResult.raw.checksum).toBe(0xeae8);
    expect(decodeResult.formatted.description).toBe(
      'Load Distribution Information',
    );
    expect(decodeResult.raw.qnh).toEqual({ value: 1007, unit: 'hPa' });
    expect(decodeResult.raw.takeoff_runways).toEqual([
      {
        runway: '27R',
        windDirection: 202,
        windSpeed: 3,
        v1: 137,
        vr: 147,
        v2: 150,
      },
      {
        runway: '27L',
        windDirection: 202,
        windSpeed: 3,
        v1: 137,
        vr: 147,
        v2: 150,
      },
      {
        runway: '35O',
        windDirection: 202,
        windSpeed: 3,
        v1: 127,
        vr: 133,
        v2: 138,
      },
    ]);
    expect(decodeResult.formatted.items.length).toBe(6);
    expect(decodeResult.remaining.text).toBe(
      'M160,1676,2,P8,0,M160,146149150,P48,2,2.M160,1676,2,P8,0,M160,147150151,P52,2,2.M160,1676,2,P8,0,3,1036,1036,1036',
    );
  });

  test('decodes variant 1', () => {
    message.text =
      'LDI/RW16L,,,,,,1552,,P4,D7,164008,1,1,0,,P60,155159161:,,800,800,800/CG2356485';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.departure_runway).toBe('16L');
    expect(decodeResult.raw.center_of_gravity).toBe(23.5);
    expect(decodeResult.raw.checksum).toBe(0x6485);
    expect(decodeResult.formatted.description).toBe(
      'Load Distribution Information',
    );
    expect(decodeResult.raw.takeoff_runways).toEqual([
      {
        runway: '16L',
        outsideAirTemperature: 4,
        windDirection: 164,
        windSpeed: 8,
        v1: 155,
        vr: 159,
        v2: 161,
      },
    ]);
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.remaining.text).toBe('1552,D7,1,1,0,P60,,800,800,800');
  });

  test('variant 3', () => {
    message.text =
      'LDI/RW01L,,,,0,,1792,1805,P26,U01,266008,2,10,0,,P34,147150156.19R,,,,0,,1792,1801,P26,U00,266008,2,10,0,,P36,151154160.01R,,,,0,,1792,1792,P26,U02,266008,2,10,0,,P31,147149156.19L,,,,0,,1792,1797,P26,D01,266008,2,10,0,,P30,14814915650C4';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.departure_runway).toBe('01L');
    expect(decodeResult.raw.checksum).toBe(0x50c4);
  });

  test('decodes response', () => {
    message.text = 'RESLDI/AK,7151B9';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.checksum).toBe(0x51b9);
    expect(decodeResult.formatted.description).toBe(
      'Response for Load Distribution Information',
    );
    expect(decodeResult.raw.response_code).toBe('AK');
    expect(decodeResult.raw.response_reference).toBe('71');
    expect(decodeResult.formatted.items.length).toBe(3);
    expect(decodeResult.remaining.text).toBe('');
  });

  test('decodes request', () => {
    message.text = '#MDREQLDI57CC';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.checksum).toBe(0x57cc);
    expect(decodeResult.formatted.description).toBe(
      'Request for Load Distribution Information',
    );
    expect(decodeResult.formatted.items.length).toBe(1);
  });
});
