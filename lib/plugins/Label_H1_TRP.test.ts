import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_TRP } from './Label_H1_TRP';

describe('Label H1 TRP weather track report', () => {
  let decoder: MessageDecoder;
  let plugin: Label_H1_TRP;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_TRP(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-trp');
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: [
        'TRP ',
        'TRP#',
        ' TRP#',
        '\r\nTRP#',
        '\nTRP#',
        '\rTRP#',
        'A38/',
        'A39/',
      ],
    });
  });

  test('decodes a single point report', () => {
    const text =
      'TRP 143051  40.1094  -75.6699 280 161.7 457   4292 0.02713\r\n' +
      '  82.00  -96.33 0.998  0.886  0.015  0.010 -39  0 01 00 303 8    2722\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-trp');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('Weather Track Report');
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 40.1094,
        longitude: -75.6699,
        time: 52251, // 14:30:51
        altitude: 28000,
        temperature: -39,
        trueAirspeed: 457,
        windDirection: 264, // -96.33
        windSpeed: 82,
      },
    ]);
  });

  test('decodes a report with /A points', () => {
    const text =
      'TRP KBOS KORD  7 4\r\n' +
      '/A1 213039  43.0942  -77.0875 380 143.1 455 0.000000\r\n' +
      '0.000000 103.00 -106.88  11.6 -52  6.10 0\r\n' +
      '/A2 213339  43.0977  -77.4907 380 142.9 458 0.000000\r\n' +
      '0.000000 103.00 -101.95  11.4 -51  6.10 0\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.departure_icao).toBe('KBOS');
    expect(result.raw.arrival_icao).toBe('KORD');
    const obs = result.raw.weather_observations!;
    expect(obs.length).toBe(2);
    expect(obs[1]).toEqual({
      latitude: 43.0977,
      longitude: -77.4907,
      time: 77619,
      altitude: 38000,
      temperature: -51,
      trueAirspeed: 458,
      windDirection: 258,
      windSpeed: 103,
    });
  });

  test('decodes a low level report', () => {
    const text =
      'TRP KMSP KMIA  6 4\r\n' +
      '121955  44.7430  -93.1397  65 166.9 270 0.000000 0.000000  24.00\r\n' +
      '-140.63  24.9  -1 23.55 0 0.04742  0.000 -3.375  0.000  0.000\r\n' +
      '16 248  1 00\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 44.743,
        longitude: -93.1397,
        time: 44395,
        altitude: 6500,
        temperature: -1,
        trueAirspeed: 270,
        windDirection: 219,
        windSpeed: 24,
      },
    ]);
  });

  test('decodes an Alaska report with # between the values', () => {
    const text =
      ' TRP#061230#047.5012#-122.1045#142#120.3# 341#0009120#0.02611#0039.00#0279.15#' +
      ' 01.150#00.801#00.020#-0.031#-03#06#00#00# 281#0#0005102# ';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-trp');
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 47.5012,
        longitude: -122.1045,
        time: 22350, // 06:12:30
        altitude: 14200,
        temperature: -3,
        trueAirspeed: 341,
        windDirection: 279,
        windSpeed: 39,
      },
    ]);
    expect(result.remaining.text).toBe(
      '120.3#0009120#0.02611#01.150#00.801#00.020#-0.031#06#00#00#281#0#0005102',
    );
  });

  test('reads a zero padded temperature above freezing', () => {
    const text =
      'TRP#060118#037.7012#-122.3810#118#118.6# 327#0008701#0.02518#0024.00#0003.51#' +
      ' 01.120#00.866#00.019#00.004#008#10#N0#00# 274#0#0002650#';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.weather_observations![0]).toMatchObject({
      temperature: 8,
      windDirection: 4,
      windSpeed: 24,
    });
  });

  test('decodes a widebody report', () => {
    const text =
      'TRP EGLL KCLT 07  8 386   1  0 214108\r\n' +
      ' 43.0244 -71.3094379934666804830.0040.002111.50-103.01 50360-52 207OFF\r\n' +
      ' 42.7957 -71.6127380064659604820.0050.003111.87-102.66 49640-50 206OFF';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.message_timestamp).toBe(78068);
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 43.0244,
        longitude: -71.3094,
        altitude: 37993,
        temperature: -52,
        trueAirspeed: 483,
        windDirection: 257,
        windSpeed: 112,
      },
      {
        latitude: 42.7957,
        longitude: -71.6127,
        altitude: 38006,
        temperature: -50,
        trueAirspeed: 482,
        windDirection: 257,
        windSpeed: 112,
      },
    ]);
  });

  test('decodes a C1TRP report', () => {
    const text =
      'A39/A32139,1,1/C1TRP,115105,KEWR,KCLT,07,0,80304/' +
      'C2407838,-0742950,094,01641,286,0705,1/' +
      'C30007343,0000027,0341,28500,18598,-02/' +
      'C40045646,01082,00824,00021,-0013,23,249/C5000,01/';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.departure_icao).toBe('KEWR');
    expect(result.raw.arrival_icao).toBe('KCLT');
    expect(result.raw.message_timestamp).toBe(42665);
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 40.7838,
        longitude: -74.295,
        altitude: 9400,
        trueAirspeed: 286,
        temperature: -2,
      },
    ]);
  });

  test('decodes a C1TRP report with one point and no airports', () => {
    const text =
      'A38/A32038,1,1/C1TRP,171742,417192,-0851960,327,01446/' +
      'C2430,0002211,0021870,0648,27334/' +
      'C300998,00978,00004,-0009,-50,00,00,01/C4262,8,0002194/';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 41.7192,
        longitude: -85.196,
        time: 62262,
        altitude: 32700,
        temperature: -50,
      },
    ]);
  });

  test('does not decode a report without a position', () => {
    const text =
      'TRP 195822 ---.---- ----.---- 360 144.8 452   4137 0.01963\r\n' +
      '////.// ////.// 1.049  0.923  0.000 -0.009 -53  0 00 00 259 8    1996\r\n';
    const result = plugin.decode({ label: 'H1', text });
    expect(result.decoded).toBe(false);
  });

  test('does not take a shifted column as the temperature', () => {
    // a column missing before the temperature puts 0 or 01 in its place; 99 is not plausible
    const text =
      'TRP 143051  40.1094  -75.6699 280 161.7 457   4292 0.02713\r\n' +
      '  82.00  -96.33 0.998  0.886  0.015  0.010 99  0 01 00 303 8    2722\r\n';
    const result = plugin.decode({ label: 'H1', text });
    expect(result.decoded).toBe(false);
  });

  test('reads a C1TRP position south of the equator and unpadded', () => {
    const text =
      'A38/A32038,1,1/C1TRP,171742,-338688,1512093,327,01446/' +
      'C2430,0002211,0021870,0648,27334/' +
      'C300998,00978,00004,-0009,-50,00,00,01/C4262,8,0002194/';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.weather_observations![0]).toMatchObject({
      latitude: -33.8688,
      longitude: 151.2093,
    });
    const west = decoder.decode({
      label: 'H1',
      text:
        'A39/A32139,1,1/C1TRP,115105,KEWR,KCLT,07,0,80304/' +
        'C2-338688,-742950,094,01641,286,0705,1/' +
        'C30007343,0000027,0341,28500,18598,-02/',
    });
    expect(west.raw.weather_observations![0]).toMatchObject({
      latitude: -33.8688,
      longitude: -74.295,
      temperature: -2,
    });
  });

  test('publishes the C1TRP report time once', () => {
    const text =
      'A38/A32038,1,1/C1TRP,171742,417192,-0851960,327,01446/' +
      'C2430,0002211,0021870,0648,27334/' +
      'C300998,00978,00004,-0009,-50,00,00,01/C4262,8,0002194/';
    const result = decoder.decode({ label: 'H1', text });
    expect(
      result.formatted.items.filter((i) => i.code === 'TIMESTAMP').length,
    ).toBe(1);
  });

  test('does not store an empty airspeed as zero', () => {
    const result = decoder.decode({
      label: 'H1',
      text:
        'A39/A32139,1,1/C1TRP,115105,KEWR,KCLT,07,0,80304/' +
        'C2407838,-0742950,094,01641,,0705,1/' +
        'C30007343,0000027,0341,28500,18598,-02/',
    });
    expect(result.raw.weather_observations![0].trueAirspeed).toBeUndefined();
  });
});
