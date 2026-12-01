import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_AMDAR } from './Label_H1_AMDAR';

describe('Label H1 AMDAR weather observations', () => {
  let decoder: MessageDecoder;
  let plugin: Label_H1_AMDAR;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_AMDAR(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-amdar');
    expect(plugin.qualifiers()).toEqual({
      labels: ['H1'],
      preambles: ['ABS', 'SB0', 'EB0', '#DFBABS', '#DFBSB0', '#DFBEB0'],
    });
  });

  test('decodes a readable ABS report', () => {
    const text =
      'ABS026AA_N17454,B737N17-5261130,UA    ,KMCO,KIAD,0653,BCG2E-S200-0009\r\n' +
      'N3821.8,W07728.5,301535,08583,-00.8,287,022,DC,00000,0,\r\n' +
      'N3825.7,W07727.8,301536,08013,+00.8,291,028,ER,00000,0,\r\n' +
      'N3843.3,W07727.6,301540,04373,+04.0,293,037,AP,00000,0,\r\n:\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-amdar');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('Weather Observations');
    expect(result.raw.tail).toBe('N17454');
    expect(result.raw.aircraft_type).toBe('B737');
    expect(result.raw.report_date).toBe('2026-11-30');
    expect(result.raw.departure_icao).toBe('KMCO');
    expect(result.raw.arrival_icao).toBe('KIAD');
    const obs = result.raw.weather_observations!;
    expect(obs.length).toBe(3);
    expect(obs[0].latitude).toBeCloseTo(38.36333, 5);
    expect(obs[0].longitude).toBeCloseTo(-77.475, 5);
    expect(obs[0]).toMatchObject({
      day: 30,
      time: 56100, // 15:35
      altitude: 8583,
      temperature: -0.8,
      windDirection: 287,
      windSpeed: 22,
      phase: 'Descent',
      humiditySensor: false,
    });
    expect(obs[2].phase).toBe('Approach');
    expect(result.raw.altitude).toBe(4373);
    expect(result.raw.position!.latitude).toBeCloseTo(38.72167, 5);
    expect(result.remaining.text).toBe('N17-5,UA,0653,BCG2E-S200-0009');
  });

  test('decodes a readable ABS report with the date and flight', () => {
    const text =
      'ABS026BA_N822NV ,B7378MAX ,261130,G42900,KSFB,KLCK,0368,BCG27-S200-0011\r\n' +
      'N3853.5,W08213.9,301858,22487,-24.0,267,056,DC,00000,0,\r\n:\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N822NV');
    expect(result.raw.aircraft_type).toBe('B7378MAX');
    expect(result.raw.flight_number).toBe('G42900');
    expect(result.raw.report_date).toBe('2026-11-30');
    expect(result.raw.weather_observations![0]).toMatchObject({
      altitude: 22487,
      temperature: -24,
      windDirection: 267,
      windSpeed: 56,
    });
  });

  test('decodes an EB0 report with a DDMMYY date', () => {
    const text =
      'EB0116AA_ G-ZBXA,10,301126,BAW33K,EGLL,KJFK,BSM570990065\r\n' +
      'N5258.7,W00123.4,301721, 24909,-29.6,255,034,CL,,,0,\r\n' +
      'N5300.7,W00126.0,301722, 25235,-30.6,256,035,CL,,,0,';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('G-ZBXA');
    expect(result.raw.flight_number).toBe('BAW33K');
    expect(result.raw.report_date).toBe('2026-11-30');
    const obs = result.raw.weather_observations!;
    expect(obs.length).toBe(2);
    expect(obs[1]).toMatchObject({
      day: 30,
      time: 62520,
      altitude: 25235,
      temperature: -30.6,
      phase: 'Climb',
    });
    expect(obs[1].humiditySensor).toBeUndefined();
  });

  test('decodes a compact ABS report', () => {
    const text =
      'ABS011DA_N975AK  KSANKEWR4\r\n' +
      ' 38932 -991121916035000-563248050XI8:FX0290470000--\r\n' +
      ' 38969 -989431917034999-55-239049XI820;0270470000--\r\n' +
      ' 39043 -98604191903';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.tail).toBe('N975AK');
    expect(result.raw.departure_icao).toBe('KSAN');
    expect(result.raw.arrival_icao).toBe('KEWR');
    expect(result.raw.weather_observations).toEqual([
      {
        latitude: 38.932,
        longitude: -99.112,
        time: 69360, // 19:16
        altitude: 35000,
        temperature: -56.3,
        windDirection: 248,
        windSpeed: 50,
      },
      {
        latitude: 38.969,
        longitude: -98.943,
        time: 69420,
        altitude: 34999,
        // no tenths digit
        temperature: -55,
        windDirection: 239,
        windSpeed: 49,
      },
    ]);
    // the cut off last line is left over
    expect(result.remaining.text).toContain(' 39043 -98604191903');
  });

  test('decodes a compact SB0 report with a space for the plus sign', () => {
    const text =
      'SB0121BA_N78005  LPPTKIAD1\r\n' +
      ' 39230-0773592018 04751 0603110370XGGMY045099\r\n' +
      ' 39150-0773562019 04012 02030202909820;025039';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N78005');
    expect(result.raw.weather_observations![0]).toEqual({
      latitude: 39.23,
      longitude: -77.359,
      time: 73080, // 20:18
      altitude: 4751,
      temperature: 6,
      windDirection: 311,
      windSpeed: 37,
    });
    expect(result.raw.weather_observations![1].temperature).toBe(2);
  });

  test('does not decode engine reports with the same prefixes', () => {
    const text =
      'SB0061EA_B777-300ER 33C-FITW  ACA860  CYVREGLL011226 104955 130DC\r\n' +
      '38651316ABSM79965AUTO  GE906437\r\n';
    const result = plugin.decode({ label: 'H1', text });
    expect(result.decoded).toBe(false);
    expect(result.decoder.decodeLevel).toBe('none');
  });

  test('reads the aircraft type before the flight number', () => {
    const point = 'N3853.5,W08213.9,301858,22487,-24.0,267,056,DC,00000,0,\r\n';
    for (const [type, flight] of [
      ['B738', 'UAL123'],
      ['A320', 'DAL45'],
      ['B737-800', 'SWA1'],
    ]) {
      const result = decoder.decode({
        label: 'H1',
        text: `ABS026BA_N822NV,${type},261130,${flight},KSFB,KLCK\r\n${point}`,
      });
      expect(result.decoded).toBe(true);
      expect(result.raw.aircraft_type).toBe(type);
      expect(result.raw.flight_number).toBe(flight);
      expect(result.remaining.text).toBeUndefined();
    }
  });

  test('keeps a date that is not a date in the remaining text', () => {
    const result = decoder.decode({
      label: 'H1',
      text:
        'ABS026BA_N822NV,B738,261301,UAL123,KSFB,KLCK\r\n' +
        'N3853.5,W08213.9,301858,22487,-24.0,267,056,DC,00000,0,\r\n',
    });
    expect(result.decoded).toBe(true);
    expect(result.raw.report_date).toBeUndefined();
    expect(result.remaining.text).toBe('261301');
  });

  test('reads an ambiguous date in the order that gives the observation day', () => {
    // 301126 is 2030-11-26 as YYMMDD; the observations are on day 30
    const result = decoder.decode({
      label: 'H1',
      text:
        'ABS026BA_N822NV,B738,301126,UAL123,KSFB,KLCK\r\n' +
        'N3853.5,W08213.9,301858,22487,-24.0,267,056,DC,00000,0,\r\n',
    });
    expect(result.raw.report_date).toBe('2026-11-30');
  });

  test('reads lines ended by a bare CR', () => {
    const result = decoder.decode({
      label: 'H1',
      text:
        'ABS026BA_N822NV,B738,261130,UAL123,KSFB,KLCK\r' +
        'N3853.5,W08213.9,301858,22487,-24.0,267,056,DC,00000,0,\r' +
        'N3855.5,W08213.9,301859,21487,-22.0,267,056,DC,00000,0,\r',
    });
    expect(result.raw.weather_observations!.length).toBe(2);
  });

  test('does not decode an engine report whose lines look like observations', () => {
    const text =
      'SB0061EA_B777-300ER 33C-FITW  ACA860  CYVREGLL011226 104955 130DC\r\n' +
      ' 38932 -991121916035000-563248050\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.decoder.name).not.toBe('label-h1-amdar');
    expect(result.raw.weather_observations).toBeUndefined();
    expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
  });

  test('publishes the report time once', () => {
    const result = decoder.decode({
      label: 'H1',
      text:
        'ABS026BA_N822NV,B738,261130,UAL123,KSFB,KLCK\r\n' +
        'N3853.5,W08213.9,301858,22487,-24.0,267,056,DC,00000,0,\r\n',
    });
    expect(
      result.formatted.items.filter((i) => i.code === 'TIMESTAMP').length,
    ).toBe(1);
  });
});
