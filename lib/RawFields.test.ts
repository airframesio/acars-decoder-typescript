import { beforeEach, describe, expect, test } from '@jest/globals';
import { DecodeResult, RawFields } from './DecoderPluginInterface';

describe('RawFields type', () => {
  test('known fields are accessible with correct types', () => {
    const raw: RawFields = {};

    // Position
    raw.position = { latitude: 33.87, longitude: -84.302 };
    expect(raw.position.latitude).toBe(33.87);
    expect(raw.position.longitude).toBe(-84.302);

    // Altitude
    raw.altitude = 35000;
    expect(raw.altitude).toBe(35000);

    // Airport codes
    raw.departure_icao = 'KATL';
    raw.arrival_icao = 'KJFK';
    expect(raw.departure_icao).toBe('KATL');
    expect(raw.arrival_icao).toBe('KJFK');

    // Times
    raw.message_timestamp = 86400;
    raw.eta_time = 43200;
    expect(raw.message_timestamp).toBe(86400);
    expect(raw.eta_time).toBe(43200);

    // Fuel
    raw.fuel_on_board = 50000;
    raw.fuel_remaining = 30000;
    expect(raw.fuel_on_board).toBe(50000);
    expect(raw.fuel_remaining).toBe(30000);
  });

  test('ARINC 622 character application fields are typed', () => {
    const raw: RawFields = {};
    raw.atis_type = 'arrival';
    raw.atis_available = true;
    raw.atis_code = '024';
    raw.afn_message_type = 'contact';
    raw.afn_applications = [{ name: 'ATC', value: '01' }];
    raw.nat_track = 'C';
    raw.clearance_end_of_message = false;
    raw.squawk = '1000';
    expect(raw.atis_type).toBe('arrival');
    expect(raw.afn_applications[0].name).toBe('ATC');
    expect(raw.clearance_end_of_message).toBe(false);
  });

  test('military mission and weather fields are typed', () => {
    const raw: RawFields = {};

    raw.mission_number = 'AJM363201271';
    raw.mission = {
      value: 'AJM363201271',
      prefix: 'AJM',
      basic: '3632',
      suffix: '01',
      day_of_year: 271,
    };
    raw.weather_report = {
      station: 'KADW',
      time: '1200',
      type: 'METAR',
      report: 'KADW 211200Z VRB06KT 9999 SCT250',
    };

    expect(raw.mission.prefix).toBe('AJM');
    expect(raw.mission.day_of_year).toBe(271);
    expect(raw.weather_report.station).toBe('KADW');
    expect(raw.weather_report.type).toBe('METAR');
  });

  test('types weather observations and the report fields that go with them', () => {
    const raw: RawFields = {};
    raw.weather_observations = [
      { latitude: 38.932, altitude: 35000, temperature: -56.3, windSpeed: 50 },
    ];
    raw.aircraft_type = 'B738';
    raw.report_date = '2026-11-30';

    expect(raw.weather_observations[0].temperature).toBe(-56.3);
    expect(raw.weather_observations[0].windSpeed).toBe(50);
    expect(raw.aircraft_type).toBe('B738');
    expect(raw.report_date).toBe('2026-11-30');
  });

  test('allows plugin-specific fields via index signature', () => {
    const raw: RawFields = {};

    // Custom fields from plugins (e.g., Label_SQ, Label_H1_ATIS)
    raw.network = 'A';
    raw.atis_code = 'B';
    raw.loadsheet = { some: 'data' };

    expect(raw.network).toBe('A');
    expect(raw.atis_code).toBe('B');
    expect(raw.loadsheet).toEqual({ some: 'data' });
  });

  test('works correctly within a DecodeResult', () => {
    const result: DecodeResult = {
      decoded: true,
      decoder: { name: 'test', type: 'pattern-match', decodeLevel: 'full' },
      formatted: { description: 'Test', items: [] },
      raw: {},
      remaining: {},
    };

    result.raw.position = { latitude: 40.0, longitude: -74.0 };
    result.raw.altitude = 10000;
    result.raw.departure_icao = 'KEWR';

    expect(result.raw.position).toEqual({ latitude: 40.0, longitude: -74.0 });
    expect(result.raw.altitude).toBe(10000);
    expect(result.raw.departure_icao).toBe('KEWR');
  });
});
