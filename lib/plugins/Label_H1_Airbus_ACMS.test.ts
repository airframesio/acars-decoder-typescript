import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_Airbus_ACMS } from './Label_H1_Airbus_ACMS';

describe('Label H1 Airbus ACMS reports', () => {
  let plugin: Label_H1_Airbus_ACMS;
  let decoder: MessageDecoder;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_Airbus_ACMS(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-airbus-acms');
    expect(plugin.qualifiers().labels).toEqual(['H1']);
    expect(plugin.qualifiers().preambles).toContain('A320,');
  });

  test('decodes the header and CC block of an engine report', () => {
    const text =
      'A320,016940,1,1,TB000000/REP019,00,00,1/CCG-EUYN,NOV30,204904,EGLL,EHAM,0048/' +
      'C0TIA050BA210101/C171,16001,8100,50,0011,0,1100,48,X/CE0093,08359,250,439,6295,324,I21A21';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('Airbus ACMS Report');
    expect(result.raw.tail).toBe('G-EUYN');
    expect(result.raw.month).toBe(11);
    expect(result.raw.day).toBe(30);
    expect(result.raw.message_timestamp).toBe(20 * 3600 + 49 * 60 + 4);
    expect(result.raw.departure_icao).toBe('EGLL');
    expect(result.raw.arrival_icao).toBe('EHAM');
    expect(result.raw.flight_number).toBe('0048');
    expect(result.raw.maintenance).toEqual({
      family: 'airbus_acms',
      report: 'REP019',
      serial: '016940',
      name: 'Airbus ACMS Report 019',
      aircraft_type: 'A320',
      part: 1,
      parts: 1,
    });
    // The TB field and REP counters are kept, then the whole body.
    expect(result.remaining.text).toBe(
      'TB000000,00,00,1/CCG-EUYN,NOV30,204904,EGLL,EHAM,0048/C0TIA050BA210101/' +
        'C171,16001,8100,50,0011,0,1100,48,X/CE0093,08359,250,439,6295,324,I21A21',
    );
  });

  test('reads the A350 H01 date and time as an absolute time', () => {
    const text =
      'A350,000354,1,1,TB000000/REP035,01,02;H01,035,01,02,4000,00066,.F-HREV,3,0,08,12,19,06,58,42,071/' +
      'H02,KSFO LFPO,FBU711  ,';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('F-HREV');
    expect(result.raw.day).toBe(8);
    expect(result.raw.month).toBe(12);
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2019, 11, 8, 6, 58, 42) / 1000,
    );
    expect(result.raw.departure_icao).toBe('KSFO');
    expect(result.raw.arrival_icao).toBe('LFPO');
    expect(result.raw.flight_number).toBe('FBU711');
  });

  test('reads the CC block when a wildcard plugin would also accept the body', () => {
    const text =
      'A320,016940,1,1,TB000000/REP019,00,00,1/CCG-EUYN,NOV30,204904,EGLL,EHAM,0048/' +
      'LOADSHEET FINAL 1359 EDNO1';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.name).toBe('label-h1-airbus-acms');
    expect(result.raw.tail).toBe('G-EUYN');
    expect(result.raw.departure_icao).toBe('EGLL');
    expect(result.raw.loadsheet).toBeUndefined();
  });

  test('reads each CC airport from its own field', () => {
    const text =
      'A320,016940,1,1,TB000000/REP019,00,00,1/CCG-EUYN,NOV30,204904,    ,EHAM,0048/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.departure_icao).toBeUndefined();
    expect(result.raw.arrival_icao).toBe('EHAM');
    expect(result.raw.flight_number).toBe('0048');
  });

  test('reads a C1 table line with a blank flight', () => {
    const text =
      'A320,010688,1,1,TB000000/REP229,00,00,1/\r\n          APU START REPORT <229>\r\n\r\n' +
      '   ACID   DATE  UTC      FROM TO   FLT\r\nC1 VH-UVQ DEC01 04.36.23\r\n\r\n' +
      'C2 ASN   AHRS  ACYC  APU START\r\n    2899 41137 41127 023829\r\n\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.tail).toBe('VH-UVQ');
    expect(result.raw.flight_number).toBeUndefined();
    expect(result.raw.maintenance?.apu?.hours).toBe(41137);
  });

  test('skips out-of-range clocks but keeps the route', () => {
    const cc = plugin.decode({
      label: 'H1',
      text: 'A320,016940,1,1,TB000000/REP019,00,00,1/CCG-EUYN,NOV30,240000,EGLL,EHAM,0048/',
    });
    expect(cc.raw.message_timestamp).toBeUndefined();
    expect(cc.raw.departure_icao).toBe('EGLL');
    const c1 = plugin.decode({
      label: 'H1',
      text: 'A320,010688,1,1,TB000000/REP229,00,00,1/\r\nC1 VH-UVQ DEC01 24.00.00 YSSY YBBN 0418\r\n',
    });
    expect(c1.raw.message_timestamp).toBeUndefined();
    expect(c1.raw.departure_icao).toBe('YSSY');
    expect(c1.remaining.text).toContain('24.00.00');
  });

  test('reads a CC block without time or airports', () => {
    const text =
      'A320,015096,1,1,TB000000/REP021,00,00,4/CCN368FR,DEC01,    ,    ,0000/C1XXXX,X,01,01';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N368FR');
    expect(result.raw.day).toBe(1);
    expect(result.raw.departure_icao).toBeUndefined();
    expect(result.raw.flight_number).toBeUndefined();
  });

  test('names titled reports and reads their table header', () => {
    const text =
      'A321,004791,1,1,TB000000/REP230,00,00,1/\r\n\r\n\r\n          APU USAGE REPORT <230>\r\n\r\n' +
      '   ACID   DATE  UTC      FROM TO   FLT\r\nC1 VH-OYD DEC01 02.04.50 YPPH WADD 0110\r\n\r\n' +
      'C2 ASN   AHRS  ACYC  APU START APU STOP\r\n   10941  6648  4980 020357    020449\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.maintenance?.name).toBe('APU Usage Report');
    expect(result.raw.tail).toBe('VH-OYD');
    expect(result.raw.message_timestamp).toBe(2 * 3600 + 4 * 60 + 50);
    expect(result.raw.departure_icao).toBe('YPPH');
    expect(result.raw.arrival_icao).toBe('WADD');
    expect(result.raw.flight_number).toBe('0110');
  });

  test('reads the APU run from an APU usage report', () => {
    const text =
      'A320,012329,1,1,TB000000/REP230,00,00,1/\r\n\r\n\r\n          APU USAGE REPORT <230>\r\n\r\n' +
      '   ACID   DATE  UTC      FROM TO   FLT\r\nC1 VH-X3H NOV30 22.37.28 YSSY YBBN 0812\r\n\r\n' +
      'C2 ASN   AHRS  ACYC  APU START APU STOP\r\n    5615 23121 24024 214642    223728\r\n\r\n' +
      'C3 APU BURN   APU USAGE\r\n      87 kg      51 min\r\n\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance?.apu).toEqual({
      serial: '5615',
      hours: 23121,
      cycles: 24024,
      start: '214642',
      stop: '223728',
      fuel_burn_kg: 87,
      run_minutes: 51,
    });
    expect(result.raw.month).toBe(11);
    expect(result.raw.day).toBe(30);
    expect(result.raw.message_timestamp).toBe(22 * 3600 + 37 * 60 + 28);
    // Only the TB field and the REP counters are left.
    expect(result.remaining.text).toBe('TB000000,00,00,1');
    expect(
      result.formatted.items
        .filter((i) => i.type === 'apu')
        .map((i) => `${i.label}: ${i.value}`),
    ).toEqual([
      'APU Serial: 5615',
      'APU Hours: 23121',
      'APU Cycles: 24024',
      'APU Start: 21:46:42',
      'APU Stop: 22:37:28',
      'APU Run Time: 51 min',
      'APU Fuel Burn: 87 kg',
    ]);
  });

  test('reads an APU start report taken before the route was entered', () => {
    const text =
      'A320,010688,1,1,TB000000/REP229,00,00,1/\r\n\r\n\r\n          APU START REPORT <229>\r\n\r\n' +
      '   ACID   DATE  UTC      FROM TO   FLT\r\nC1 VH-UVQ DEC01 04.36.23 ---- ---- ----\r\n\r\n' +
      'C2 ASN   AHRS  ACYC  APU START\r\n    2899 41137 41127 023829\r\n\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.maintenance?.name).toBe('APU Start Report');
    expect(result.raw.maintenance?.apu).toEqual({
      serial: '2899',
      hours: 41137,
      cycles: 41127,
      start: '023829',
    });
    expect(result.raw.tail).toBe('VH-UVQ');
    expect(result.raw.departure_icao).toBeUndefined();
    expect(result.raw.flight_number).toBeUndefined();
    expect(result.remaining.text).toBe('TB000000,00,00,1');
  });

  test('keeps tables it does not read in remaining', () => {
    const text =
      'A320,015041,1,1,TB000000/REP231,00,00,1/\r\n\r\n\r\n        FLIGHT START REPORT <231>\r\n\r\n' +
      '   ACID   DATE  UTC      FROM TO   FLT\r\nC1 VH-VFD NOV30 23.51.14           0660\r\n\r\n' +
      'C2 UTC ENG1 VALVE        UTC ENG2 VALVE\r\n   233725                233843\r\n\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.maintenance?.apu).toBeUndefined();
    expect(result.raw.tail).toBe('VH-VFD');
    expect(result.raw.departure_icao).toBeUndefined();
    expect(result.raw.flight_number).toBe('0660');
    expect(result.remaining.text).toBe(
      'TB000000,00,00,1/C2 UTC ENG1 VALVE        UTC ENG2 VALVE\n   233725                233843',
    );
  });

  test('names the hydraulic report and reads its C1 block', () => {
    const text =
      'A320,090396,1,1,TB000000/REP032,00,00,4/HYDRAULIC,REPORT,/C1.N460UA,DEC,01,022659,KORKOR,KONT/' +
      'FLIGHT.NUMBER,TRIGGER.REASON,FLIGHT.PHSAE/C2UAL1904,1200,09';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.maintenance?.name).toBe('Hydraulic Report');
    expect(result.raw.tail).toBe('N460UA');
    expect(result.raw.month).toBe(12);
    expect(result.raw.day).toBe(1);
    expect(result.raw.message_timestamp).toBe(2 * 3600 + 26 * 60 + 59);
  });

  test('decodes later parts by their header', () => {
    const text = 'A321,021092,2,2,TB000000/0,00000/I000000,00000,00000';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance).toEqual({
      family: 'airbus_acms',
      serial: '021092',
      name: 'Airbus ACMS Report (part 2 of 2)',
      aircraft_type: 'A321',
      part: 2,
      parts: 2,
    });
  });

  test('lets another plugin decode a body in a format it reads', () => {
    const text =
      'A320,027922,1,1,TB000000/REP306,00,00,1/76401\r\n02E01LGTSLGAV\r\n' +
      'N38026E02367213271088M008339013BXXXX25::B805Z\r\nN37942E02366213280948M007018007GXXXX25::J820;\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-airbus-acms-label-h1-76401');
    expect(result.formatted.description).toBe('Position Report');
    expect(result.raw.departure_icao).toBe('LGTS');
    expect(result.raw.arrival_icao).toBe('LGAV');
    expect(result.raw.position).toEqual({
      latitude: 37.942,
      longitude: 23.662,
    });
    expect(result.raw.maintenance?.report).toBe('REP306');
    expect(result.raw.maintenance?.aircraft_type).toBe('A320');
  });

  test('decodes the wrapped A330 form with a Delta 239 body', () => {
    const text =
      '239025602001010156059\r\nR39/A33039,1,1\r\n' +
      '239N820NW386 120126091421816 3831- 9457390-26-56273 59AG0516 30720 254 524 000 66620030W/XPHNLKDTW  681  693  70837984039';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe(
      'label-h1-airbus-acms-label-h1-maintenance',
    );
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.tail).toBe('N820NW');
    expect(result.raw.flight_number).toBe('386');
    expect(result.raw.position).toEqual({ latitude: 38.31, longitude: -94.57 });
    expect(result.raw.maintenance?.aircraft_type).toBe('A330');
    expect(result.raw.maintenance?.report).toBe('REP039');
  });

  test('decodes the wrapped A330 form with a comma C1 line', () => {
    const text =
      '001014800301010734166\r\nR01/A33001,1,1\r\n' +
      'C1,F-UJCS ,26NOV30,15.34.24,EHEH,EHEH,FAF4135   ,7000,379\r\n' +
      'C2,009,07.1,000000,D1333RR06C00000,000,136,136\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.tail).toBe('F-UJCS');
    expect(result.raw.message_timestamp).toBe(1796052864);
    expect(result.raw.departure_icao).toBe('EHEH');
    expect(result.raw.arrival_icao).toBe('EHEH');
    expect(result.raw.flight_number).toBe('FAF4135');
    expect(result.raw.maintenance?.report).toBe('REP001');
  });

  test('does not read the wrapped form when the R number differs', () => {
    const text = '001014800301010734166\r\nR02/A33001,1,1\r\nC1,X';
    expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
  });

  test('does not decode text without the header', () => {
    const text = 'A320,not a report';
    const result = plugin.decode({ label: 'H1', text });
    expect(result.decoded).toBe(false);
    expect(result.decoder.decodeLevel).toBe('none');
    expect(result.remaining.text).toBe(text);
  });
  test('decodes the slashed form', () => {
    const text =
      'A01/A31901,1,1/CCN712US,NOV30,151054,KCLT,KROC,2218/C106,00438,5000,XX,0000,0,0100,XX,X/CEN132,31047,287,777,1358,327,C83014/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.tail).toBe('N712US');
    expect(result.raw.departure_icao).toBe('KCLT');
    expect(result.raw.arrival_icao).toBe('KROC');
    expect(result.raw.flight_number).toBe('2218');
    expect(result.raw.maintenance).toEqual({
      family: 'airbus_acms',
      report: 'REP001',
      name: 'Airbus ACMS Report 001',
      aircraft_type: 'A319',
      part: 1,
      parts: 1,
    });
  });

  test('leaves slashed TRP weather reports to their plugin', () => {
    const text =
      'A38/A32138,1,1/C1TRP,153419,KBOS,KDFW,08,8,64238/C2421864,-0723020,282,01818,426,0318,1/';
    expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
  });

  test('does not read the slashed form when the report numbers differ', () => {
    const text = 'A01/A32002,1,1/CCN112US,NOV30,231533,KSAT,KPHX,2252/';
    expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
  });
});
