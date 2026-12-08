import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Arinc702 } from './ARINC_702';

describe('Label H1 PWI', () => {
  let plugin: Arinc702;
  const message = { label: 'H1', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Arinc702(decoder);
  });

  test('decodes Label H1 Preamble PWI valid', () => {
    message.text =
      'PWI/WD390,COLZI,258070.AWYAT,252071.IPTAY,250065.CHOPZ,244069.MGMRY,234065.CATLN,230060/WD340,COLZI,256073,340M41.AWYAT,252070,340M41.IPTAY,244059,340M41.CHOPZ,240059,340M41.MGMRY,232056,340M41.CATLN,218053,340M40/WD300,COLZI,256065.AWYAT,254062.IPTAY,250051.CHOPZ,248050.MGMRY,232044.CATLN,222047/WD240,COLZI,260045.AWYAT,258048.IPTAY,254043.CHOPZ,256041.MGMRY,238035.CATLN,226034/DD300214059.240214040.180236024.100250018:,,,,/CB300246040.240246017.180226015.1002100080338';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.items.length).toBe(27);
    expect(decodeResult.formatted.items[0].type).toBe('wind_data');
    expect(decodeResult.formatted.items[0].code).toBe('WIND');
    expect(decodeResult.formatted.items[0].label).toBe('Wind Data');
    expect(decodeResult.formatted.items[0].value).toBe(
      'COLZI at FL390: 258° at 70kt',
    );
    expect(decodeResult.formatted.items[1].type).toBe('wind_data');
    expect(decodeResult.formatted.items[1].code).toBe('WIND');
    expect(decodeResult.formatted.items[1].label).toBe('Wind Data');
    expect(decodeResult.formatted.items[1].value).toBe(
      'AWYAT at FL390: 252° at 71kt',
    );
    // every /WD level is kept, not only the last one
    expect(decodeResult.raw.wind_data.length).toBe(24);
    expect(decodeResult.raw.wind_data[23].flightLevel).toBe(240);
    expect(decodeResult.raw.descent_winds).toEqual([
      { flightLevel: 300, windDirection: 214, windSpeed: 59 },
      { flightLevel: 240, windDirection: 214, windSpeed: 40 },
      { flightLevel: 180, windDirection: 236, windSpeed: 24 },
      { flightLevel: 100, windDirection: 250, windSpeed: 18 },
    ]);
    expect(decodeResult.raw.climb_winds[0]).toEqual({
      flightLevel: 300,
      windDirection: 246,
      windSpeed: 40,
    });
    expect(decodeResult.formatted.items[24].label).toBe('Descent Winds');
    expect(decodeResult.formatted.items[24].value).toBe(
      'FL300: 214° at 59kt, FL240: 214° at 40kt, FL180: 236° at 24kt, FL100: 250° at 18kt',
    );
    expect(decodeResult.formatted.items[25].label).toBe('Climb Winds');
    expect(decodeResult.formatted.items[26].label).toBe('Message Checksum');
    expect(decodeResult.formatted.items[26].value).toBe('0x0338');
    expect(decodeResult.remaining.text).toBe('');
  });

  test('decodes <invalid>', () => {
    message.text = 'PWI Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
  });
});
