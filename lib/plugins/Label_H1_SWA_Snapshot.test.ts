import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

describe('Label_H1_SWA_Snapshot', () => {
  let decoder: MessageDecoder;
  const decode = (text: string) => decoder.decode({ label: 'H1', text });

  beforeEach(() => {
    decoder = new MessageDecoder();
  });

  test('decodes a cruise snapshot', () => {
    const r = decode(
      '72740,0944,B737-700,261130,WN4801,KPIT,KDAL,2919,SW2501\r\n' +
        '15.33.46,CR,1498,35983,263.2,.794,-53.5,-25.8,N4014.7,W08215.7,139760\r\n' +
        '   0.67,FHP,AIR\r\n' +
        '        1     2     3     4     5     6     7     8\r\n' +
        'SIN,-0.63  0.28  0.29  0.29  0.27  0.28  0.27 -0.68\r\n',
    );
    expect(r.decoder.name).toBe('label-h1-swa-snapshot');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.message_timestamp).toBe(
      Date.UTC(2026, 10, 30, 15, 33, 46) / 1000,
    );
    expect(r.raw.ship_number).toBe('0944');
    expect(r.raw.aircraft_type).toBe('B737-700');
    expect(r.raw.flight_number).toBe('WN4801');
    expect(r.raw.departure_icao).toBe('KPIT');
    expect(r.raw.arrival_icao).toBe('KDAL');
    expect(r.raw.flight_phase).toBe('CR');
    expect(r.raw.altitude).toBe(35983);
    expect(r.raw.calibrated_airspeed).toBe(263.2);
    expect(r.raw.mach).toBe(0.794);
    expect(r.raw.outside_air_temperature).toBe(-53.5);
    expect(r.raw.total_air_temperature).toBe(-25.8);
    expect(r.raw.position).toEqual({ latitude: 40.245, longitude: -82.262 });
    expect(r.raw.gross_weight).toBe(139760);
    expect(r.raw.leg_counter).toBe(2919);
    expect(r.raw.software_version).toBe('SW2501');
    expect(r.remaining.text?.startsWith('72740,1498\r\n')).toBe(true);
  });

  test('decodes the first block of a long report on its own', () => {
    const r = decode(
      '72740,8311,B737-800,261201,WN1864,KALB,KMCO,1124,SW2501\r\n' +
        '00.07.40,CR,1625,33999,277.5,.798,-47.5,-18.8,N4128.0,W07416.0,150120\r\n' +
        '   0.60,FHP,AIR\r\nSIN,-0.8',
    );
    expect(r.decoded).toBe(true);
    expect(r.raw.position).toEqual({ latitude: 41.467, longitude: -74.267 });
  });

  test('reads a tail instead of a ship number, and bare CR line breaks', () => {
    const r = decode(
      '72740,N8311Q,B737-800,261201,WN1864,KALB,KMCO,1124,SW2501\r' +
        '00.07.40,CR,1625,33999,277.5,.798,-47.5,-18.8,N4128.0,W07416.0,150120',
    );
    expect(r.decoder.name).toBe('label-h1-swa-snapshot');
    expect(r.raw.tail).toBe('N8311Q');
    expect(r.raw.ship_number).toBeUndefined();
    expect(r.raw.position).toEqual({ latitude: 41.467, longitude: -74.267 });
  });

  test('does not decode an invalid date', () => {
    const r = decode(
      '72740,8311,B737-800,260231,WN1864,KALB,KMCO,1124,SW2501\r\n' +
        '00.07.40,CR,1625,33999,277.5,.798,-47.5,-18.8,N4128.0,W07416.0,150120',
    );
    expect(r.decoder.name).not.toBe('label-h1-swa-snapshot');
  });

  test('does not decode a bad position', () => {
    const r = decode(
      '72740,8311,B737-800,261201,WN1864,KALB,KMCO,1124,SW2501\r\n' +
        '00.07.40,CR,1625,33999,277.5,.798,-47.5,-18.8,N4168.0,W07416.0,150120',
    );
    expect(r.decoder.name).not.toBe('label-h1-swa-snapshot');
  });

  test('decodes the 737 MAX 82740 snapshot, signed and four-digit temperatures', () => {
    const r = decode(
      '82740,8906,B737-8MAX,261201,WN3138,KMSY,KAUS,1870,SM2502\r\n' +
        '00.13.32,AP,2570,00626,151.0,.230,+014.8,0018.0,N3012.7,W09739.8,142880\r\n' +
        '  90.35,FHP,AIR\r\n',
    );
    expect(r.decoder.name).toBe('label-h1-swa-snapshot');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.aircraft_type).toBe('B737-8MAX');
    expect(r.raw.flight_phase).toBe('AP');
    expect(r.raw.altitude).toBe(626);
    expect(r.raw.outside_air_temperature).toBe(14.8);
    expect(r.raw.total_air_temperature).toBe(18);
    expect(r.raw.position).toEqual({ latitude: 30.212, longitude: -97.663 });
    expect(r.remaining.text).toBe('82740,2570\r\n90.35,FHP,AIR');
  });

  test('decodes the first two lines of the 74302 takeoff snapshot', () => {
    const r = decode(
      '74302,0948,B737-700,261201,WN0320,KDAL,KMCO,1406,SW2501\r\n' +
        '00.01.01,TO,0500,02240,190.7,.299,009.3,014.3,N3248.9,W09649.2,126040\r\n' +
        '1959,021.6\r\n' +
        '087.06,095.3,769.0,07194,066.6,12.0,60,078,154,09.19,126.1,000.6\r\n',
    );
    expect(r.decoder.name).toBe('label-h1-swa-snapshot');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.message_timestamp).toBe(Date.UTC(2026, 11, 1, 0, 1, 1) / 1000);
    expect(r.raw.flight_number).toBe('WN0320');
    expect(r.raw.flight_phase).toBe('TO');
    expect(r.raw.altitude).toBe(2240);
    expect(r.raw.gross_weight).toBe(126040);
    expect(r.remaining.text).toBe(
      '74302,0500\r\n1959,021.6\r\n087.06,095.3,769.0,07194,066.6,12.0,60,078,154,09.19,126.1,000.6',
    );
  });
});
