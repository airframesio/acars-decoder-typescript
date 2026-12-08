import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_32_CSV_POS } from './Label_32_CSV_POS';

describe('Label 32 CSV position report', () => {
  let plugin: Label_32_CSV_POS;
  let decoder: MessageDecoder;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_32_CSV_POS(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-32-csv-pos');
    expect(plugin.qualifiers()).toEqual({
      labels: ['32', '17', '12'],
      preambles: ['P,'],
    });
  });

  test('decodes a cruise report with ETA', () => {
    const message = {
      label: '32',
      text: 'P,E,2026-11-30 16:07:42,9650,74815,N 39.295 W 120.526,33998,268,140,-52,363,424,731,1722,',
    };
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('Position Report');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 10, 30, 16, 7, 42) / 1000,
    );
    expect(result.raw.fuel_on_board).toBe(9650);
    expect(result.raw.gross_weight).toBe(74815);
    expect(result.raw.position).toEqual({
      latitude: 39.295,
      longitude: -120.526,
    });
    expect(result.raw.altitude).toBe(33998);
    expect(result.raw.wind_direction).toBe(268);
    expect(result.raw.wind_speed).toBe(140);
    expect(result.raw.outside_air_temperature).toBe(-52);
    expect(result.raw.groundspeed).toBe(363);
    expect(result.raw.airspeed).toBe(424);
    expect(result.raw.mach).toBe(0.731);
    expect(result.raw.eta_time).toBe(17 * 3600 + 22 * 60);
    expect(result.remaining.text).toBeUndefined();
  });

  test('decodes the variant without spaces or ETA', () => {
    const message = {
      label: '32',
      text: 'P,R,2026-11-30 15:27:10,5108,62600,N43.541 W079.446,3125,317,35,-01,134,164,255,,',
    };
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.raw.position).toEqual({
      latitude: 43.541,
      longitude: -79.446,
    });
    expect(result.raw.altitude).toBe(3125);
    expect(result.raw.outside_air_temperature).toBe(-1);
    expect(
      plugin.decode({
        label: '32',
        text: 'P,R,2026-11-30 15:36:20,6328,66800,N34.038 W118.246,2968,199,18,+12,229,221,337,,',
      }).raw.outside_air_temperature,
    ).toBe(12);
    expect(result.raw.mach).toBe(0.255);
    expect(result.raw.eta_time).toBeUndefined();
  });

  test('decodes a weather request on label 17', () => {
    const message = {
      label: '17',
      text: 'P,E,2026-12-01 00:00:02,6740,METAR,KPSC,',
    };
    const result = plugin.decode(message);

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('Weather Request');
    expect(result.raw.fuel_on_board).toBe(6740);
    expect(result.raw.weather_request).toEqual({
      kind: 'METAR',
      stations: ['KPSC'],
    });
  });

  test('is picked by the message decoder', () => {
    const result = decoder.decode({
      label: '32',
      text: 'P,E,2026-11-30 15:26:45,6680,72433,N 40.830 W 086.013,22634,278,045,-27,280,311,509,1551,',
    });
    expect(result.decoder.name).toBe('label-32-csv-pos');
    expect(result.decoder.decodeLevel).toBe('full');
  });

  test('does not decode other comma text', () => {
    const result = plugin.decode({ label: '32', text: 'P,E,bogus,1,2' });
    expect(result.decoded).toBe(false);
    expect(result.decoder.decodeLevel).toBe('none');
  });

  test('decodes the H family with a DDMMMYY date', () => {
    const result = plugin.decode({
      label: '32',
      text: 'P,H,01DEC26 00:37:31,5064,  48760,N 37.710 W122.274,4402,245,  8,  15,272875,248.8,405,0106,',
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 0, 37, 31) / 1000,
    );
    expect(result.raw.gross_weight).toBe(48760);
    expect(result.raw.position).toEqual({
      latitude: 37.71,
      longitude: -122.274,
    });
    expect(result.raw.wind_speed).toBe(8);
    expect(result.raw.outside_air_temperature).toBe(15);
    expect(result.raw.mach).toBe(0.405);
    expect(result.remaining.text).toBe('272875,248.8');
  });

  test('decodes a winds request without a station', () => {
    const result = plugin.decode({
      label: '32',
      text: 'P,E,2026-12-01 15:09:00,9310,WINDS,,',
    });
    expect(result.decoded).toBe(true);
    expect(result.raw.weather_request).toEqual({ kind: 'WINDS', stations: [] });
  });
  test('publishes the aircraft family', () => {
    const result = plugin.decode({
      label: '32',
      text: 'P,E,2026-11-30 16:07:42,9650,74815,N 39.295 W 120.526,33998,268,140,-52,363,424,731,1722,',
    });
    expect(result.raw.aircraft_family).toBe('E');
  });

  test('rejects impossible dates and positions', () => {
    for (const text of [
      'P,E,2026-02-31 23:00:00,9650,74815,N 39.295 W 120.526,33998,268,140,-52,363,424,731,1722,',
      'P,E,2026-11-30 24:00:00,9650,74815,N 39.295 W 120.526,33998,268,140,-52,363,424,731,1722,',
      'P,E,2026-11-30 16:07:42,9650,74815,N 99.900 W 200.526,33998,268,140,-52,363,424,731,1722,',
    ]) {
      expect(plugin.decode({ label: '32', text }).decoded).toBe(false);
    }
  });

  test('keeps fields that fail their checks in remaining', () => {
    const result = plugin.decode({
      label: '32',
      text: 'P,E,2026-11-30 16:07:42,9650,74815,N 39.295 W 120.526,33998,400,140,ABC,363,424,7.31,2560,EXTRA',
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.wind_direction).toBeUndefined();
    expect(result.raw.outside_air_temperature).toBeUndefined();
    expect(result.raw.mach).toBeUndefined();
    expect(result.raw.eta_time).toBeUndefined();
    expect(result.remaining.text).toBe('400,140,ABC,7.31,2560,EXTRA');
  });

  test('keeps extra weather request stations in remaining', () => {
    const result = plugin.decode({
      label: '32',
      text: 'P,E,2026-12-01 00:00:02,6740,METAR,KPSC,KJFK',
    });
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.remaining.text).toBe('KJFK');
  });

  test('does not count blank wind and speed fields as unknown', () => {
    const message = {
      label: '32',
      text: 'P,E,2026-11-30 16:07:42,9650,74815,N 39.295 W 120.526,33998,,,-52,,,731,1722,',
    };
    const result = plugin.decode(message);
    expect(result.decoded).toBe(true);
    expect(result.remaining.text ?? '').toBe('');
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.raw.altitude).toBe(33998);
    expect(result.raw.outside_air_temperature).toBe(-52);
    expect(result.raw.mach).toBe(0.731);
    expect(result.raw.eta_time).toBe(17 * 3600 + 22 * 60);
    expect(result.raw.wind_direction).toBeUndefined();
    expect(result.raw.wind_speed).toBeUndefined();
    expect(result.raw.groundspeed).toBeUndefined();
    expect(result.raw.airspeed).toBeUndefined();
  });
});
