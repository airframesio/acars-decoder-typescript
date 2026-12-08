import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_A3M_D3M } from './Label_H1_A3M_D3M';

describe('Label H1 A3M/D3M climb and descent weather', () => {
  let decoder: MessageDecoder;
  let plugin: Label_H1_A3M_D3M;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_A3M_D3M(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-a3m-d3m');
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: ['A3M', 'D3M', 'A3B'],
    });
  });

  test('decodes a climb report with IATA airports and wrapped lines', () => {
    const text =
      'A3M3302219DFW BOS N32465W0964900859P092242027B0009N32474W096471094\r\n' +
      '2P085241030G0009A2011';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-a3m-d3m');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('Climb Weather Report');
    expect(result.raw.departure_iata).toBe('DFW');
    expect(result.raw.arrival_iata).toBe('BOS');
    expect(result.raw.message_timestamp).toBe(80340); // 22:19
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 32.775, // 32 degrees 46.5 minutes
        longitude: -96.81667,
        altitude: 8590,
        temperature: 9.2, // tenths with IATA airports
        windDirection: 242,
        windSpeed: 27,
      },
      {
        latitude: 32.79,
        longitude: -96.785,
        altitude: 9420,
        temperature: 8.5,
        windDirection: 241,
        windSpeed: 30,
      },
    ]);
    expect(result.remaining.text).toBe('330,B0009,G0009,A2011');
  });

  test('decodes a descent report with a time on each observation', () => {
    const text =
      'D3M330DFW AUS N30444W09724317501058P060259014G0009N30421W097256175\r\n' +
      '00989P077273018B0009A2011';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.formatted.description).toBe('Descent Weather Report');
    const obs = result.raw.weather_observations!;
    expect(obs.length).toBe(2);
    expect(obs[0]).toMatchObject({
      time: 64200,
      altitude: 10580,
      temperature: 6,
    });
    expect(obs[1]).toMatchObject({
      time: 64200,
      altitude: 9890,
      temperature: 7.7,
    });
  });

  test('reads whole degrees when the airports are ICAO codes', () => {
    const text =
      'D3M701KLAXKPAEN39459W11951700483400M054237080G0009\r\n' +
      'N39497W1195263400M055237081G0009\r\n-0004';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.departure_icao).toBe('KLAX');
    expect(result.raw.arrival_icao).toBe('KPAE');
    const obs = result.raw.weather_observations!;
    expect(obs[0]).toEqual({
      latitude: 39.765,
      longitude: -119.86167,
      time: 2880, // 00:48, only on the first observation
      altitude: 34000,
      temperature: -54,
      windDirection: 237,
      windSpeed: 80,
    });
    expect(obs[1].time).toBeUndefined();
    expect(obs[1].temperature).toBe(-55);
  });

  test('decodes observations sent without a position', () => {
    const text =
      'A3M1301853DCA DFW 0232P077312024B00090260P070309023B0009/A2011';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.weather_observations).toEqual([
      { altitude: 2320, temperature: 7.7, windDirection: 312, windSpeed: 24 },
      { altitude: 2600, temperature: 7, windDirection: 309, windSpeed: 23 },
    ]);
    expect(result.raw.position).toBeUndefined();
  });

  test('does not decode other text', () => {
    const result = plugin.decode({ label: 'H1', text: 'A3MXYZ' });
    expect(result.decoded).toBe(false);
  });

  test('publishes one time: the last positioned observation, else the header', () => {
    const text =
      'D3M330DFW AUS N30444W09724317501058P060259014G0009N30421W097256175\r\n' +
      '00989P077273018B0009A2011';
    const result = decoder.decode({ label: 'H1', text });
    const stamps = result.formatted.items.filter((i) => i.code === 'TIMESTAMP');
    expect(stamps.length).toBe(1);
    expect(result.raw.message_timestamp).toBe(
      result.raw.weather_observations!.at(-1)!.time,
    );

    const noPointTime = decoder.decode({
      label: 'H1',
      text: 'A3M3302219DFW BOS N32465W0964900859P092242027B0009A2011',
    });
    expect(
      noPointTime.formatted.items.filter((i) => i.code === 'TIMESTAMP').length,
    ).toBe(1);
    expect(noPointTime.raw.message_timestamp).toBe(22 * 3600 + 19 * 60);
  });

  test('keeps a wind it cannot use in the remaining text', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'A3M3302219DFW BOS N32465W0964900859P092999027B0009A2011',
    });
    const obs = result.raw.weather_observations![0];
    expect(obs.windDirection).toBeUndefined();
    expect(obs.windSpeed).toBeUndefined();
    expect(obs.temperature).toBe(9.2);
    expect(result.remaining.text).toContain('999027');
  });

  test('keeps a position it cannot use in the remaining text', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'A3M3302219DFW BOS N32695W0964900859P092242027B0009A2011',
    });
    const obs = result.raw.weather_observations![0];
    expect(obs.latitude).toBeUndefined();
    expect(result.remaining.text).toContain('N32695W096490');
  });

  test('reads an IATA destination sent without its space', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'A3M3302219DFW BOSN32465W0964900859P092242027B0009A2011',
    });
    expect(result.raw.arrival_iata).toBe('BOS');
    expect(result.raw.weather_observations![0].latitude).toBeCloseTo(32.775, 5);
  });

  test('joins lines ended by a bare CR', () => {
    const result = decoder.decode({
      label: 'H1',
      text:
        'A3M3302219DFW BOS N32465W0964900859P092242027B0009N32474W096471094\r' +
        '2P085241030G0009A2011',
    });
    expect(result.raw.weather_observations!.length).toBe(2);
  });

  test('refuses a temperature that is not plausible on either scale', () => {
    // M540 read as whole degrees is -540: tenths gives -54
    const result = decoder.decode({
      label: 'H1',
      text: 'D3M701KLAXKPAEN39459W11951700483400M540237080G0009\r\n-0004',
    });
    expect(result.raw.weather_observations![0].temperature).toBe(-54);
  });

  test('decodes an Alaska A3B report from the runway', () => {
    const text =
      'A3B0081412KSEAKBOIN47270W122187081412-021P0110009\r\n' +
      '-015P011205008G0009\r\n0010P010211011G0009\r\n0036P009214014G0009\r\n-0016\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-a3m-d3m');
    expect(result.formatted.description).toBe('Climb Weather Report');
    expect(result.raw.departure_icao).toBe('KSEA');
    expect(result.raw.arrival_icao).toBe('KBOI');
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 47.45,
        longitude: -122.31167,
        day: 8,
        time: 51120,
        altitude: -210,
        temperature: 11,
      },
      { altitude: -150, temperature: 11, windDirection: 205, windSpeed: 8 },
      { altitude: 100, temperature: 10, windDirection: 211, windSpeed: 11 },
      { altitude: 360, temperature: 9, windDirection: 214, windSpeed: 14 },
    ]);
    expect(result.remaining.text).toBe('008,0009,G0009,G0009,G0009,-0016');
  });
});
