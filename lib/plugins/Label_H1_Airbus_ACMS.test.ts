import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_Airbus_ACMS, isTransportCut } from './Label_H1_Airbus_ACMS';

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
      name: 'ECS Report',
      aircraft_type: 'A320',
      part: 1,
      parts: 1,
    });
    // C0, C1 and CE are read too; only the TB field and REP counters are left.
    expect(result.raw.dmu_unit).toEqual({
      vendor: 'Teledyne',
      engine: 'IAE V2500',
      software: 'A050BA210101',
    });
    expect(result.raw.flight_phase).toBe('71');
    expect(result.raw.report_counter).toEqual({
      counter: 160,
      previous_report: '01',
    });
    expect(result.raw.trigger_code).toBe('8100');
    expect(result.raw.pack_flow).toEqual(['50', '48']);
    expect(result.raw.bleed_valves_open).toEqual([
      'engine 1 pressure regulating',
      'engine 1 high pressure',
      'engine 2 high pressure',
      'engine 2 pressure regulating',
    ]);
    expect(result.raw.crossfeed_open).toBe(false);
    expect(result.raw.apu_bleed_open).toBeUndefined();
    expect(result.raw.total_air_temperature).toBe(9.3);
    expect(result.raw.altitude).toBe(8359);
    expect(result.raw.calibrated_airspeed).toBe(250);
    expect(result.raw.mach).toBe(0.439);
    expect(result.raw.gross_weight).toBe(62950);
    expect(result.raw.gross_weight_unit).toBe('kg');
    expect(result.raw.center_of_gravity).toBe(32.4);
    expect(result.raw.dmu_software).toBe('I21A21');
    const item = (code: string) =>
      result.formatted.items.find((i) => i.code === code)?.value;
    expect(item('PH')).toBe('Final approach');
    expect(item('CODE')).toBe(
      '8100 Requested from the ground (uplink), sent at once',
    );
    expect(item('PACK')).toBe('0.50 kg/s / 0.48 kg/s');
    expect(item('GWT')).toBe('62950 kg');
    expect(item('DMUSW')).toBe('I21A21 (IAE V2500 engines)');
    expect(result.remaining.text).toBe('TB000000,00,00,1');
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

  test('leaves an NX block on other reports unread', () => {
    const text =
      'A350,000354,1,1,TB000000/REP035,01,02;H01,035,01,02,4000,00066,.F-HREV,3,0,08,12,19,06,58,42,071/' +
      'H02,KSFO LFPO,FBU711  ,/NX,KMCO LFPG';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.departure_icao).toBe('KSFO');
    expect(result.raw.arrival_icao).toBe('LFPO');
    expect(result.remaining.text).toContain('NX,KMCO LFPG');
  });

  test('keeps A350 H blocks it cannot trust in remaining', () => {
    const text =
      'A350,000354,1,1,TB000000/REP035,01,02;H01,999,77,66,4000,00066,.------,3,0,08,12,19,31,04,42,071/' +
      'H02,--,---,S0385/H03,00012';
    const result = plugin.decode({ label: 'H1', text });

    // dashes are not a tail; an impossible clock gives no time
    expect(result.raw.tail).toBeUndefined();
    expect(result.raw.message_timestamp).toBeUndefined();
    // a number is not a trigger name
    expect(result.raw.maintenance?.name).toBe('Airbus ACMS Report 035');
    expect(result.remaining.text).toBe(
      'TB000000,01,02/------,08,12,19,31,04,42,999,77,66,4000,00066,3,0,071,--,---/H03,00012',
    );
  });

  test('the loose H01 reader stores no dash tail either', () => {
    // An extra field after the H01 counters: the strict reader refuses it.
    const text =
      'A350,000354,1,1,TB000000/REP035,01,02;H01,035,01,02,4000,00066,.------,3,0,08,12,19,06,58,42,071,9/' +
      'H02,KSFO LFPO,FBU711  ,';
    const result = plugin.decode({ label: 'H1', text });
    expect(result.raw.tail).toBeUndefined();
  });

  test('reads an NX route on report 081 only', () => {
    const cc = plugin.decode({
      label: 'H1',
      text: 'A350,000456,1,1,TB000000/REP019,00,00,1/CCG-EUYN,NOV30,204904,EGLL,EHAM,0048/NX,KMCO LFPG',
    });
    expect(cc.raw.tail).toBe('G-EUYN');
    expect(cc.raw.departure_icao).toBe('EGLL');
    expect(cc.raw.arrival_icao).toBe('EHAM');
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
      name: 'Engine Cruise Report',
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

describe('Label H1 Airbus ACMS report header lines', () => {
  let plugin: Label_H1_Airbus_ACMS;
  const item = (
    result: ReturnType<Label_H1_Airbus_ACMS['decode']>,
    code: string,
  ) => result.formatted.items.find((i) => i.code === code)?.value;

  beforeEach(() => {
    plugin = new Label_H1_Airbus_ACMS(new MessageDecoder());
  });

  test('names the trigger of a load report: red level hard landing with bounce', () => {
    // A321neo G-TNEJ landing at Heathrow, first block of two
    const text =
      'A321,123841,1,2,TB000000/REP015,85,02,1/CCG-TNEJ,NOV22,090605,HECA,EGLL,0399/' +
      'C0TFC050BA040101/C107,66301,4510,66,0011,0,1100,66,X/' +
      'CE0090,00178,151,229,7466,258,F22A04/EC59D392,03379,06,0200,2199/EE59D394,03';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.trigger_code).toBe('4510');
    expect(item(result, 'CODE')).toBe(
      '4510 Red level hard landing with bounce',
    );
    expect(item(result, 'PH')).toBe('Descent');
    expect(result.raw.report_counter).toEqual({
      counter: 663,
      previous_report: '01',
    });
    expect(result.raw.dmu_unit).toEqual({
      vendor: 'Teledyne',
      engine: 'CFM LEAP-1A',
      software: 'C050BA040101',
    });
    expect(item(result, 'DMUSW')).toBe('F22A04 (CFM LEAP-1A engines)');
    expect(result.raw.gross_weight).toBe(74660);
    expect(result.raw.altitude).toBe(178);
    // the engine lines are not read here; the cut final line stays unread in
    // remaining, as sent
    expect(result.remaining.text).toBe(
      'TB000000,85,02,1/EC ESN 59D392/EC AP 06/EC FLAP 0200/EC SLAT 2199/EE59D394,03',
    );
    expect(result.raw.report_truncated).toBe(true);
    expect(result.raw.truncated_last_value).toBeUndefined();
  });

  test('reads pounds, and a code no table names', () => {
    // A321neo N550DN, set to pounds
    const text =
      'A321,041826,1,1,TB000000/REP015,84,02,4/CCN550DN,NOV29,145505,KMCO,KBOS,1901/' +
      'C0TWP04005030002/C107,23002,7000,14,0X11,0,11X0,14,X/' +
      'CE0113,-0016,133,199,1606,292,W52503';
    const result = plugin.decode({ label: 'H1', text });

    expect(item(result, 'CODE')).toBe(
      '7000 Normal landing (sent after every landing)',
    );
    expect(item(result, 'GWT')).toBe('160600 lb');
    expect(item(result, 'PACK')).toBe('14 (unscaled) / 14 (unscaled)');
    expect(result.raw.altitude).toBe(-16);
    // a valve position sent as X: the bleed digits are kept as sent
    expect(result.raw.bleed_valves_open).toBeUndefined();
    expect(result.remaining.text).toBe('TB000000,84,02,4/BLEED 0X11,11X0');
    expect(item(result, 'DMUSW')).toBe(
      'W52503 (Pratt & Whitney PW1100G engines)',
    );
  });

  test('marks a tentative trigger reading and a unit that keeps no count', () => {
    const text =
      'A15/A32015,1,1/CCN126UW,NOV29,042333,KDFW,KMSN,1641/' +
      'C108,00000,9900,12,0010,0,0100,12,X/CE0097,00973,102,157,1320,294,C32041/';
    const result = plugin.decode({ label: 'H1', text });

    expect(item(result, 'CODE')).toBe(
      '9900 Landing (operator-programmed) (tentative)',
    );
    expect(result.raw.report_counter).toBeUndefined();
    expect(item(result, 'PH')).toBe('Landing roll');
    expect(item(result, 'BLEED')).toBe(
      'engine 1 pressure regulating, engine 2 pressure regulating',
    );
  });

  test('leaves an unknown trigger code as sent', () => {
    const text =
      'A320,064890,1,1,TB000000/REP047,00,00,1/CCG-EZRY,DEC01,094824,LFPG,EGPH,0087/' +
      'C102,12301,5000,13,0111,0,0000,06,0/CE0068,-0031,---,---,6386,320,C51011';
    const result = plugin.decode({ label: 'H1', text });

    // REP047 is not a standard report, so 5000 has no meaning here
    expect(item(result, 'CODE')).toBe('5000 (not identified)');
    expect(result.raw.cas).toBeUndefined();
    expect(result.raw.calibrated_airspeed).toBeUndefined();
    expect(result.raw.apu_bleed_open).toBe(false);
  });

  test('reads a CC date sent as DDMMYY, and the flight before extra fields', () => {
    // Brussels Airlines: date with year, then a field after the flight
    const text =
      'A320,025002,1,1,TB000000/REP950,00,00,1/CCOO-SNE,301126,054055,ESSA,EBBR,0007,1/' +
      'C0TCF060BL100006/C1050505,044948,052817,223148/C2000000,044256,044837,044826/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.tail).toBe('OO-SNE');
    expect(result.raw.day).toBe(30);
    expect(result.raw.month).toBe(11);
    expect(result.raw.year).toBe(2026);
    expect(result.raw.message_timestamp).toBe(5 * 3600 + 40 * 60 + 55);
    expect(result.raw.departure_icao).toBe('ESSA');
    expect(result.raw.arrival_icao).toBe('EBBR');
    expect(result.raw.flight_number).toBe('0007');
    // the field after the flight and the airline's own lines stay unread
    expect(result.remaining.text).toBe(
      'TB000000,00,00,1/1/C1050505,044948,052817,223148/C2000000,044256,044837,044826/',
    );
  });

  test('takes the flight that follows the airports', () => {
    // TAP: received as flight TP0932
    const text =
      'A78/A32078,1,1/C1CS-TNX,NOV24,154617,LPPT,LSZH,0932,10/C2101,61470,354,0349,7800/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.tail).toBe('CS-TNX');
    expect(result.raw.flight_number).toBe('0932');
  });

  test('keeps the fields before a flight read as the last field', () => {
    // the airports do not read, so the flight is taken from the end
    const text =
      'A320,017838,1,1,TB000000/REP021,00,00,4/CCN385FR,NOV29,KSFO,KORKOR,4402/' +
      'CE0097,00973,102,157,2800,294,C32041/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.flight_number).toBe('4402');
    expect(result.raw.departure_icao).toBeUndefined();
    expect(result.raw.gross_weight).toBeUndefined();
    expect(result.remaining.text).toBe('TB000000,00,00,4/KSFO,KORKOR/GW 2800');
  });

  test('reads a CC line without a clock', () => {
    // Frontier: date, then the airports
    const text =
      'A320,017838,1,1,TB000000/REP021,00,00,4/CCN385FR,NOV29,KSFO,KLAS,4402/C10062,1,11,11/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.departure_icao).toBe('KSFO');
    expect(result.raw.arrival_icao).toBe('KLAS');
    expect(result.raw.flight_number).toBe('4402');
    expect(result.raw.message_timestamp).toBeUndefined();
  });

  test('rejoins a registration dash sent as / (CCEI/DEI,…)', () => {
    const text =
      'A04/A32104,1,4/CCEI/DEI,NOV10,072926,EIDW,EDDM,0000/C105,23015,4000,06,0000,0,0000,01,X/CE0175,02945,159,254,7429,282,C63015/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('EI-DEI');
    expect(result.raw.departure_icao).toBe('EIDW');
    expect(result.raw.arrival_icao).toBe('EDDM');
  });

  test('rejoins a split CC after the REP block (modern form)', () => {
    const text =
      'A320,006831,1,1,TB000000/REP004,65,02,1/CCEI/DEI,NOV10,072926,EIDW,EDDM,0000/C105,23015,4000,06,0000,0,0000,01,X/CE0175,02945,159,254,7429,282,C63015/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('EI-DEI');
  });

  test('a bare CC-looking segment mid-body does not reject the report', () => {
    const text =
      'A320,006831,1,1,TB000000/REP004,00,00,1/CCG-GATP,OCT25,070403,EGKK,LDDU,0034/C105,65210,4000,05,0000,0,0000,00,X/CE0130,00528,158,240,5981,346,C22088/CCXX/S10910,0910,0982,7930,3996,3432,0979/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('G-GATP');
    expect(result.remaining.text).toContain('CCXX');
  });

  test('rejects a report whose CC line is malformed', () => {
    // matching envelope (A04/A32004): the malformed CC must be caught by the
    // section validation, not by the report-number check
    const text =
      'A04/A32004,1,1/CCB....R,52,000068,A./C171,12345,4000,06,0000,0,0000,01,X/CE0911,00618,271,XXX,XXXX,XXX,C63015/';
    expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
  });

  test.each([
    ['CCN4,62J,NOV04,230214,XXXX,XXXX,0000'],
    ['CC9H,EUC,OCT15,104247,EDDR,LEPA,0053'],
    ['CCXXXXXX,XXXXX,170902,XXXX,XXXX,XXXX'],
  ])('reads the report below an unreadable CC line: %s', (cc) => {
    const result = plugin.decode({
      label: 'H1',
      text: `A320,003595,1,1,TB000000/REP004,01,01,1/${cc}/C0SC060064020006/C105,01113,5002,51,0010,0,0100,46,X/CE0162,01981,144,225,6557,261,C31002/`,
    });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance?.report).toBe('REP004');
    expect(result.raw.altitude).toBe(1981);
    // nothing of the line is published: the lost character is not known
    expect(result.raw.tail).toBeUndefined();
    expect(result.raw.departure_icao).toBeUndefined();
    expect(result.raw.flight_number).toBeUndefined();
    expect(result.remaining.text).toContain(cc);
  });

  test('does not take the CC line of REP051 for a damaged flight line', () => {
    const body =
      'CC/ 34.25/ 34.25/\r\nEC/205/148/033/0000/NO /\r\nCE/222/149/032/0005/NO /\r\n';
    const result = plugin.decode({
      label: 'H1',
      text: `A320,073133,1,1,TB000000/REP051,00,00,1/${body}`,
    });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance?.report).toBe('REP051');
    expect(result.remaining.text).toContain(body);
  });

  test.each([
    ['a bare CC in another report', 'REP004,01,01,1/CC/FOO,BAR/'],
    ['numbers after a bare CC in another report', 'REP004,01,01,1/CC/ 34.25/'],
    ['a REP051 CC line without numbers', 'REP051,00,00,1/CC/FOO,BAR/'],
  ])('rejects %s', (_name, body) => {
    const text = `A320,003595,1,1,TB000000/${body}`;
    expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
  });

  test('still rejects a bare CC prefix that could not be rejoined', () => {
    const text =
      'A04/A32004,1,1/CCEI/FOO,BAR/C105,23015,4000,06,0000,0,0000,01,X/CE0175,02945,159,254,7429,282,C63015/';
    expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
  });

  test('accepts a CC with an optional trailing comma', () => {
    // the trailing delimiter must not flip the layout classification nor
    // reject the report
    const text =
      'A04/A32004,1,1/CCOCT26,152643,KDCA,KBOS,1015,/C105,48401,5000,44,0010,0,0100,44,X/CE0911,00618,271,262,7429,282,C63015/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.departure_icao).toBe('KDCA');
    expect(result.raw.arrival_icao).toBe('KBOS');
    expect(result.raw.flight_number).toBe('1015');
    // date-first CC: OCT26 is the first field and gives the month and day
    expect(result.raw.month).toBe(10);
    expect(result.raw.day).toBe(26);
  });

  test('keeps the station prefix in remaining on the A350 return path', () => {
    const text =
      '/QUKAXBA HFDPWCR.A350,000354,1,1,TB000000/REP035,01,02;H01,035,01,02,4000,00066,.F-HREV,3,0,08,12,19,06,58,42,071/' +
      'H02,KSFO LFPO,FBU711  ,';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('F-HREV');
    expect(result.remaining.text).toContain('/QUKAXBA HFDPWCR.');
  });

  test('never emits a date-like CC first field as a tail', () => {
    const text =
      'A04/A32004,1,1/CCOCT26,NOV10,072926,EIDW,EDDM,0000/C105,48401,5000,44,0010,0,0100,44,X/CE0911,00618,271,262,7429,282,C63015/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBeUndefined();
    expect(result.raw.cc_first_field).toBe('OCT26');
  });

  test('keeps a ground-station prefix in remaining and the original message', () => {
    const text =
      '/QUKAXBA HFDPWCR.A320,072748,1,1,TB000000/REP004,00,00,1/CCG-GATP,OCT25,070403,EGKK,LDDU,0034/C105,85704,4000,45,0010,0,0100,45,X/CE0123,01356,148,244,6550,310,C52088/';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('G-GATP');
    expect(result.remaining.text).toContain('/QUKAXBA HFDPWCR.');
    expect(result.message.text).toBe(text);
  });

  test('routes a station-prefixed message through the public decoder', () => {
    const text =
      '/QUKAXBA HFDPWCR.A320,072748,1,1,TB000000/REP004,00,00,1/CCG-GATP,OCT25,070403,EGKK,LDDU,0034/C105,85704,4000,45,0010,0,0100,45,X/CE0123,01356,148,244,6550,310,C52088/';
    const result = new MessageDecoder().decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-airbus-acms');
    expect(result.raw.tail).toBe('G-GATP');
    expect(result.remaining.text).toContain('/QUKAXBA HFDPWCR.');
  });

  test('flags a cut report and leaves its cut final line unread', () => {
    // cut inside the final EC line, which has fewer values than its layout:
    // the line is not read, so no value is taken from a possibly cut field
    const text =
      'A04/A32104,1,1/CCN922US,OCT22,213558,KTPA,KCLT,1982/C105,68940,4000,11,0010,0,0100,11,X/CE0285,00355,172,262,1655,280,I62024/EC018215,02633,0';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.report_truncated).toBe(true);
    expect(result.raw.truncated_last_value).toBeUndefined();
    expect(result.remaining.text).toContain('EC018215,02633,0');
    expect(result.decoder.decodeLevel).toBe('partial');
  });

  test('a cut line whose layouts disagree stays unread (no mislabeled values)', () => {
    // REP015 S1 has a 7-field and a 3-field layout; cut after two values, the
    // positions disagree across layouts and must not be decoded
    const text =
      'A321,123841,1,2,TB000000/REP015,85,02,1/CCG-TNEJ,NOV22,090605,HECA,EGLL,0399/' +
      'C0TFC050BA040101/C107,66301,4510,66,0011,0,1100,66,X/' +
      'CE0090,00178,151,229,7466,258,F22A04/EC59D392,03379,06,0200,2199/EE59D394,03/S100123,00010,';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.report_truncated).toBe(true);
    const maint = result.raw.maintenance as unknown as {
      parameters?: Array<{ line: string }>;
    };
    expect(maint?.parameters?.some((p) => p.line === 'S1') ?? false).toBe(
      false,
    );
    expect(result.remaining.text).toContain('S100123,00010,');
  });

  test('a cut final line with its layout value count stays unread', () => {
    const text =
      'A04/A32104,1,1/CCN922US,OCT22,213558,KTPA,KCLT,1982/C105,68940,4000,11,0010,0,0100,11,X/CE0285,00355,172,262,1655,280,I62024/EC018215,02633,01043,23';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.report_truncated).toBe(true);
    expect(result.remaining.text).toContain('EC018215,02633,01043,23');
  });
});

describe('H1 ACMS cut flag through decode()', () => {
  const decoder = new MessageDecoder();

  test('a complete one-line REP033 POSDMU report is not flagged as cut', () => {
    const text =
      'A320,244689,1,1,TB000000/REP033,00,00,1/POSDMU,151610, 47.220,   1.504,  5207,370\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.report_truncated).toBeUndefined();
  });

  test('a 206-character REP048 cut after a line break is flagged as cut', () => {
    // A321 N217HA, first block only; the whole report is 418 characters
    const text =
      'A321,009999,1,1,TB000000/REP048,00,00,4/C1,N217HA,26NOV10,01.53.41,ASA853  \r\n' +
      'C2,7457\r\n01.53.41\r\n23.02.03\r\n01.43.56\r\n00.33.58\r\n01.07.18\r\n' +
      '23.13.21\r\n00.03.50\r\n--.--.--\r\n--.--.--\r\n--.--.--\r\n--.--.--\r\n00.31.18\r\n';
    expect(text.length).toBe(206);
    const result = decoder.decode({ label: 'H1', text });

    expect(result.raw.report_truncated).toBe(true);
  });
});

describe('isTransportCut (H1 ACMS block limit)', () => {
  // a message of exactly `n` characters ending with `ending`
  const of = (n: number, ending: string, head = 'A') =>
    head + 'x'.repeat(n - head.length - ending.length) + ending;

  test('a report ending on / or : is complete', () => {
    expect(isTransportCut('A320,1/')).toBe(false);
    expect(isTransportCut('A320,1:')).toBe(false);
    expect(isTransportCut(of(206, '/'))).toBe(false);
  });

  test('one-line REP033 POSDMU ending on a line break is complete', () => {
    const line =
      '0/REP033,00,00,1/POSDMU,092648, 39.761,-  3.806,  3356,186\r\n';
    expect(isTransportCut(line)).toBe(false);
  });

  test('a 204-character report ending on a line break is complete', () => {
    expect(isTransportCut(of(204, '\r\n'))).toBe(false);
  });

  test('a report ending on a line break is complete on either side of 206', () => {
    expect(isTransportCut(of(205, '\r\n'))).toBe(false);
    expect(isTransportCut(of(207, '\r\n'))).toBe(false);
  });

  test('exactly 206 characters ending on a line break is a cut', () => {
    expect(isTransportCut(of(206, '\r\n'))).toBe(true);
    expect(isTransportCut(of(206, '\n'))).toBe(true);
  });

  test('exactly 210 characters with the #DFB prefix ending on a line break is a cut', () => {
    expect(isTransportCut(of(210, '\r\n', '#DFBA321,'))).toBe(true);
  });

  test('210 characters without #DFB ending on a line break is complete', () => {
    expect(isTransportCut(of(210, '\r\n'))).toBe(false);
    expect(isTransportCut(of(206, '\r\n', '#DFB'))).toBe(true);
  });

  test('a carriage return or another ending is still a cut, at any length', () => {
    expect(isTransportCut(of(206, '\r'))).toBe(true);
    expect(isTransportCut(of(206, ','))).toBe(true);
    expect(isTransportCut(of(83, '\r'))).toBe(true);
    expect(isTransportCut(of(150, ','))).toBe(true);
  });

  test('an empty message counts as a cut', () => {
    expect(isTransportCut('')).toBe(true);
  });
});
