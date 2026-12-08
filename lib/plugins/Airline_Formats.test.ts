import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

// Label 3L (Jetstar), 32 APR (Cathay), 36 (JetBlue), 16 POS02 and 12 ETR01
// position reports.
describe('airline position reports', () => {
  let decoder: MessageDecoder;
  const decode = (label: string, text: string) =>
    decoder.decode({ label, text });

  beforeEach(() => {
    decoder = new MessageDecoder();
  });

  test('3L Jetstar position', () => {
    const r = decode('3L', 'S 33.984/E151.553 /UTC 0004');
    expect(r.decoder.name).toBe('label-3l-pos');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.position).toEqual({ latitude: -33.984, longitude: 151.553 });
    expect(r.raw.message_timestamp).toBe(4 * 60);
  });

  test('3L rejects a latitude over 90', () => {
    const r = decode('3L', 'S 93.984/E151.553 /UTC 0004');
    expect(r.decoded).toBe(false);
  });

  test('32 Cathay APR V04', () => {
    const r = decode(
      '32',
      'APR,V04,CX 105 20261201 1,0-37.841,+144.784,038,009500',
    );
    expect(r.decoder.name).toBe('label-32-apr');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.flight_number).toBe('CX105');
    expect(r.raw.departure_day).toBe(1);
    expect(r.raw.month).toBe(12);
    expect(r.raw.departure_year).toBe(2026);
    expect(r.raw.position).toEqual({ latitude: -37.841, longitude: 144.784 });
    // 038 is the flight level
    expect(r.raw.altitude).toBe(3800);
    expect(r.remaining.text).toBe('1,0,009500');
  });

  test('32 Cathay APR V04 altitude is the flight level field', () => {
    // B-KPW, received 2026-11-21 14:54:22 UTC near KMSP. ADS-B for the same
    // aircraft at 14:54:14: 45.20632, -91.47994, 37,000 ft.
    const r = decode(
      '32',
      'APR,V04,CX 830 20261121 1,0+45.202,-091.460,369,022600',
    );
    expect(r.decoder.name).toBe('label-32-apr');
    expect(r.raw.position).toEqual({ latitude: 45.202, longitude: -91.46 });
    expect(r.raw.altitude).toBe(36900);
    expect(r.remaining.text).toBe('1,0,022600');
  });

  test('32 Cathay APR V03 with the route and a four-digit flight', () => {
    const r = decode(
      '32',
      'APR,V03,CX 327320261130 1,KMIA,PANC,N050.028,W113.507,34001, 545',
    );
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.flight_number).toBe('CX3273');
    expect(r.raw.departure_day).toBe(30);
    expect(r.raw.departure_icao).toBe('KMIA');
    expect(r.raw.arrival_icao).toBe('PANC');
    // 50 deg 02.8 min N, 113 deg 50.7 min W
    expect(r.raw.position.latitude).toBeCloseTo(50.04667, 5);
    expect(r.raw.position.longitude).toBeCloseTo(-113.845, 5);
    expect(r.raw.altitude).toBe(34001);
    expect(r.remaining.text).toBe('1,545');
  });

  test('32 Cathay APR V03 position is degrees and decimal minutes', () => {
    // B-LJN, received 2026-11-26 08:11:56 UTC near KMSP. ADS-B for the same
    // aircraft at 08:11:54: 44.87174, -92.87816, 33,000 ft.
    const r = decode(
      '32',
      'APR,V03,CX 329020261125 2,PANC,KORD,N044.523,W092.527,33012, 197',
    );
    expect(r.decoder.name).toBe('label-32-apr');
    expect(r.raw.position.latitude).toBeCloseTo(44.87167, 5);
    expect(r.raw.position.longitude).toBeCloseTo(-92.87833, 5);
    expect(r.raw.altitude).toBe(33012);
  });

  test('32 APR V03 with minutes of 60 or more is not decoded', () => {
    expect(
      decode(
        '32',
        'APR,V03,CX 329020261125 2,PANC,KORD,N044.623,W092.527,33012, 197',
      ).decoded,
    ).toBe(false);
  });

  test('32 APR with an impossible date is not decoded', () => {
    for (const date of ['20260231', '20260431']) {
      expect(
        decode('32', `APR,V04,CX 105 ${date} 1,0-37.841,+144.784,038,009500`)
          .decoded,
      ).toBe(false);
    }
  });

  test('32 APR with an unknown version is not decoded', () => {
    expect(
      decode('32', 'APR,V09,CX 105 20261201 1,0-37.841,+144.784').decoded,
    ).toBe(false);
  });

  test('36 JetBlue position, decimal degrees', () => {
    const r = decode(
      '36',
      '28,E,01DEC26,010824,N 36.589,W 78.066,36030, 12320,KMCO,KLGA,KLGA,31/,/,,,,,,,,1,0,0,0,0,1,0,,130.3,008.9,',
    );
    expect(r.decoder.name).toBe('label-36-jbu-pos');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 1, 8, 24) / 1000,
    );
    expect(r.raw.position).toEqual({ latitude: 36.589, longitude: -78.066 });
    expect(r.raw.altitude).toBe(36030);
    expect(r.raw.departure_icao).toBe('KMCO');
    expect(r.raw.arrival_icao).toBe('KLGA');
  });

  test('36 JetBlue position, degrees and decimal minutes', () => {
    const r = decode(
      '36',
      '28,E,01DEC26,003330,N3826.2,W07632.5,36997,8000,KTPA,KBOS,KBOS,27/,/,,,,,,,,0,0,0,0,0,0,0,,116.8,',
    );
    expect(r.raw.position).toEqual({ latitude: 38.437, longitude: -76.542 });
    expect(r.raw.altitude).toBe(36997);
  });

  test('36 rejects an invalid date', () => {
    expect(
      decode(
        '36',
        '28,E,31NOV26,003330,N3826.2,W07632.5,36997,8000,KTPA,KBOS,KBOS,27/',
      ).decoded,
    ).toBe(false);
  });

  test('16 POS02', () => {
    const r = decode(
      '16',
      'POS02    ASA101/30010013EGLLKSEA\r\nN47442W122183,5372,001300,+176,-145,36,195,0019,-536,207,0.348,+3,24.0',
    );
    expect(r.decoder.name).toBe('label-16-pos02');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.flight_number).toBe('ASA101');
    expect(r.raw.day).toBe(1);
    expect(r.raw.departure_icao).toBe('EGLL');
    expect(r.raw.arrival_icao).toBe('KSEA');
    expect(r.raw.position).toEqual({ latitude: 47.737, longitude: -122.305 });
    expect(r.raw.altitude).toBe(5372);
    expect(r.raw.message_timestamp).toBe(13 * 60);
    expect(r.raw.eta_time).toBe(19 * 60);
    expect(r.raw.vertical_speed).toBe(-536);
    expect(r.raw.mach).toBe(0.348);
    expect(r.raw.outside_air_temperature).toBe(3);
    expect(r.remaining.text).toBe('30,+176,-145,36,195,207,24.0');
  });

  test('16 POS02 keeps a header time that differs from the report time', () => {
    const r = decode(
      '16',
      'POS02    ASA101/30010014EGLLKSEA\r\nN47442W122183,5372,001300,+176,-145,36,195,0019,-536,207,0.348,+3,24.0',
    );
    expect(r.raw.message_timestamp).toBe(13 * 60);
    expect(r.remaining.text).toBe('30,0014,+176,-145,36,195,207,24.0');
  });

  test('12 ETR01', () => {
    const r = decode('12', 'ETR01G74403/30010000KCAEKORD0043N39561W085244714');
    expect(r.decoder.name).toBe('label-12-etr');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.flight_number).toBe('G74403');
    expect(r.raw.day).toBe(1);
    expect(r.raw.message_timestamp).toBe(0);
    expect(r.raw.departure_icao).toBe('KCAE');
    expect(r.raw.arrival_icao).toBe('KORD');
    expect(r.raw.eta_time).toBe(43 * 60);
    expect(r.raw.position).toEqual({ latitude: 39.935, longitude: -85.407 });
    expect(r.remaining.text).toBe('30,714');
  });

  test('12 ETR01 with minutes over 59 is not decoded', () => {
    expect(
      decode('12', 'ETR01G74403/30010000KCAEKORD0043N39961W085244714').decoded,
    ).toBe(false);
  });
});

describe('airline requests, doors and in range reports', () => {
  let decoder: MessageDecoder;
  const decode = (label: string, text: string) =>
    decoder.decode({ label, text });

  beforeEach(() => {
    decoder = new MessageDecoder();
  });

  test('22 PSA door report', () => {
    const r = decode('22', 'DOOR/MAINCABIN CLSD 1550');
    expect(r.decoder.name).toBe('label-4a-door');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.door_event).toEqual({ door: 'MAINCABIN', state: 'CLSD' });
    expect(r.raw.message_timestamp).toBe(15 * 3600 + 50 * 60);
  });

  test('22 PSA door report with a padded door name', () => {
    const r = decode('22', 'DOOR/CARGO     OPEN 0411');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.door_event).toEqual({ door: 'CARGO', state: 'OPEN' });
    expect(r.raw.message_timestamp).toBe(4 * 3600 + 11 * 60);
  });

  test('door reports with an impossible time are not decoded', () => {
    for (const label of ['22', '4A']) {
      const r = decode(label, 'DOOR/MAINCABIN CLSD 2560');
      expect(r.decoded).toBe(false);
    }
  });

  test('5Z in range report with free text', () => {
    const r = decode(
      '5Z',
      '/IR DFW0100011/UM   /WC 02/IB   /ETA 0050\r\nPOT H2O\r\nNEED BLUE JUICE AFT LAV',
    );
    expect(r.decoder.name).toBe('label-5z-ir');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.arrival_iata).toBe('DFW');
    expect(r.raw.eta_time).toBe(50 * 60);
    expect(r.raw.wheelchairs).toBe(2);
    expect(r.raw.unaccompanied_minors).toBeUndefined();
    expect(r.raw.text).toBe('POT H2O\r\nNEED BLUE JUICE AFT LAV');
    expect(r.remaining.text).toBe('0100011');
  });

  test('5Z in range report with every count', () => {
    const r = decode('5Z', '/IR LGA01000010/UM 00/WC 00/IB 01/ETA 0050');
    expect(r.raw.unaccompanied_minors).toBe(0);
    expect(r.raw.wheelchairs).toBe(0);
    expect(r.remaining.text).toBe('01000010/IB 01');
  });

  test('31 Southwest weather request', () => {
    const r = decode('31', 'WXR04\r\nKOAK,A0000000');
    expect(r.decoder.name).toBe('label-31-wxr');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.weather_station).toBe('KOAK');
    expect(r.remaining.text).toBe('04,A0000000');
  });

  test('B9 D-ATIS request without the ground address', () => {
    const r = decode('B9', 'TI2/024MCI AA09B');
    expect(r.decoder.name).toBe('arinc-622-text');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw.arinc622_crc_ok).toBe(true);
    expect(r.raw.atis_airport).toBe('MCI');
    expect(r.raw.atis_type).toBe('arrival');
    expect(r.raw.ground_address).toBeUndefined();
  });

  test('B9 bare request with a bad CRC is not decoded', () => {
    expect(decode('B9', 'TI2/024MCI AA09C').decoded).toBe(false);
  });
});
