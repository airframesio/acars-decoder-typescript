import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_WX02 } from './Label_H1_WX02';

describe('Label H1 WX02 Airbus weather report', () => {
  let decoder: MessageDecoder;
  let plugin: Label_H1_WX02;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_WX02(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-wx02');
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: ['/WX02', 'WX02'],
    });
  });

  test('decodes a report sent without the ACMS header', () => {
    const text =
      '/WX02GN08KDENKORD N39871W10467301122655M3842710820XXXX2400J820)';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-wx02');
    expect(result.formatted.description).toBe('Weather Report');
    expect(result.raw.departure_icao).toBe('KDEN');
    expect(result.raw.arrival_icao).toBe('KORD');
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 39.871,
        longitude: -104.673,
        day: 8,
        time: 4320, // 01:12
        altitude: 26550,
        temperature: -38.4,
        windDirection: 271,
        windSpeed: 82,
      },
    ]);
    expect(result.remaining.text).toBe('GN,0XXXX2400J820)');
  });

  test('decodes report 286 behind the ACMS header', () => {
    const text =
      'A320,012345,1,1,TB000000/REP286,00,00,4//WX02EN08KATLKBOS\r\n' +
      'N34012W08401214071503M0602700410XXXX25::J8PSZ\r\n' +
      'N34101W08392214081702M0922720450XXXX25::B0NXW\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-airbus-acms-label-h1-wx02');
    expect(result.raw.maintenance?.report).toBe('REP286');
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 34.012,
        longitude: -84.012,
        day: 8,
        time: 50820,
        altitude: 15030,
        temperature: -6,
        windDirection: 270,
        windSpeed: 41,
      },
      {
        latitude: 34.101,
        longitude: -83.922,
        day: 8,
        time: 50880,
        altitude: 17020,
        temperature: -9.2,
        windDirection: 272,
        windSpeed: 45,
      },
    ]);
  });

  test('leaves out a position and temperature that were not sent', () => {
    const text =
      'A321,012345,1,1,TB000000/REP281,00,00,1//WX02EN08LTFMUDYZ\r\n' +
      ' 00000 00000020133300 0002390200XXXX2100B8IH-\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.weather_observations).toEqual([
      {
        day: 8,
        time: 72780,
        altitude: 33000,
        windDirection: 239,
        windSpeed: 20,
      },
    ]);
  });

  test('keeps an implausible temperature and wind in remaining', () => {
    const result = decoder.decode({
      label: 'H1',
      text: '/WX02GN08KDENKORD N39871W10467301122655M9992710820XXXX2400J820)\r\nN39871W10467301132655M3849990820XXXX2400J820)',
    });
    expect(result.raw.weather_observations![0].temperature).toBeUndefined();
    expect(result.raw.weather_observations![1].windDirection).toBeUndefined();
    expect(result.remaining.text).toBe(
      'GN,M999 0XXXX2400J820),999082 0XXXX2400J820)',
    );
  });

  test('does not decode a header without observations', () => {
    const result = plugin.decode({
      label: 'H1',
      text: '/WX02EN08KATLKBOS\r\nGARBAGE\r\n',
    });
    expect(result.decoded).toBe(false);
  });
});
