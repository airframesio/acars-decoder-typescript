import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_H1_Maintenance } from './Label_H1_Maintenance';

describe('Label H1 maintenance reports', () => {
  let plugin: Label_H1_Maintenance;
  let decoder: MessageDecoder;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Label_H1_Maintenance(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.name).toBe('label-h1-maintenance');
    expect(plugin.qualifiers().labels).toEqual(['H1']);
    expect(plugin.qualifiers().preambles).toContain('PLF ');
    expect(plugin.qualifiers().preambles).toContain('MDC REPORT:');
  });

  test('decodes an MDC engine trend page and skips the line cut at the block end', () => {
    const text =
      'PAGE 00001\nMDC REPORT: ENGINE TREND   \r\nWRITE OPTION: ACARS AUTO          \r\n' +
      'FILENAME: AC15435B.ETD \r\nTIME: 21:23 \r\nDATE: 30Nov2026 \r\n' +
      'MDC APPLICATION PN: 832-6207-426 \r\nMDC TABLES PN:      810-0042-115 \r\n\n\r\n' +
      'LEG:16073  DATE:30NOV26 TIME:21:22  \r\n\n------------------------------------\r\n' +
      'L N1                      82.1 %    \r\nR N1                      82.1 %    \r\n' +
      'L ITT                      720 C    \r\nL OIL PRESSURE              67 PSI  \r\n' +
      'L FUEL FLOW               1';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('MDC Report');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 10, 30, 21, 23) / 1000,
    );
    expect(result.raw.report_file).toBe('AC15435B.ETD');
    expect(result.raw.leg).toBe('16073');
    expect(result.raw.maintenance).toEqual({
      family: 'mdc',
      report: 'ENGINE TREND',
      name: 'MDC Engine Trend',
      part: 1,
      parameters: [
        { name: 'L N1', value: 82.1, unit: '%' },
        { name: 'R N1', value: 82.1, unit: '%' },
        { name: 'L ITT', value: 720, unit: 'C' },
        { name: 'L OIL PRESSURE', value: 67, unit: 'PSI' },
      ],
    });
    // Header lines without a named field are kept, as is the cut line.
    expect(result.remaining.text).toBe(
      'WRITE OPTION: ACARS AUTO\nMDC APPLICATION PN: 832-6207-426\n' +
        'MDC TABLES PN: 810-0042-115\nDATE:30NOV26 TIME:21:22\n' +
        'L FUEL FLOW               1',
    );
  });

  test('decodes MDC service messages with their ATA chapter, LRU and status', () => {
    const text =
      'PAGE 00001\nMDC REPORT: SERVICE MESSAGE HISTORY   \r\nWRITE OPTION: CURRENT LEG         \r\n' +
      'FILENAME: AC15361T.SMH \r\nTIME: 16:13 \r\nDATE: 30Nov2026 \r\n' +
      'MDC APPLICATION PN: 832-6207-426 \r\nMDC TABLES PN:      810-0042-115 \r\n\r\n' +
      'ATA/LRU/STATUS/      COMP-ID  DATE/\r\nFAULT MESSAGE/STORAGE  LEG    TIME\r\n' +
      '---------------------  ----- -----\r\n' +
      'ATA32-51 NOSEWHEEL STEERING        \r\n NWS ECU           A164    30Nov2026  \r\n' +
      '  LRU OK/INFO         05735  16:05\r\n  NO LA-IOC-6 BUS INPUT             \r\n' +
      '  INTERMITNT: 0   FN5358     AIR   \r\nEquation ID: B1-007459   \r\n\r\n' +
      '        LRU DIAGNOSTIC DATA\r\n       LRU NAME              DATA\r\n' +
      '  350  NWS ECU              000401 \r\n\r\n' +
      'ATA21-61 TEMPERATURE CONTROL       \r\n LAVATORY FAN      B04     30Nov2026  \r\n' +
      '  FAILED/WIRING       05735  16:05\r\n  LOW FAN SPEED                     \r\n' +
      '  INTERMITNT: 0   FN5358     AIR   \r\nEquation ID: B1-007306   \r\n\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    // Component ids, legs, the INTERMITNT line and diagnostic data are kept.
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.remaining.text).toBe(
      [
        'WRITE OPTION: CURRENT LEG',
        'MDC APPLICATION PN: 832-6207-426',
        'MDC TABLES PN: 810-0042-115',
        'A164',
        '05735',
        'INTERMITNT: 0   FN5358     AIR',
        '350  NWS ECU              000401',
        'B04',
        '05735',
        'INTERMITNT: 0   FN5358     AIR',
      ].join('\n'),
    );
    expect(result.raw.maintenance?.faults).toEqual([
      {
        kind: 'fault',
        ata_chapter: '32',
        ata: '32-51',
        system: 'NOSEWHEEL STEERING',
        lru: 'NWS ECU',
        date: '30Nov2026',
        status: 'LRU OK/INFO',
        time: '16:05',
        description: 'NO LA-IOC-6 BUS INPUT',
        code: 'B1-007459',
      },
      {
        kind: 'fault',
        ata_chapter: '21',
        ata: '21-61',
        system: 'TEMPERATURE CONTROL',
        lru: 'LAVATORY FAN',
        date: '30Nov2026',
        status: 'FAILED/WIRING',
        time: '16:05',
        description: 'LOW FAN SPEED',
        code: 'B1-007306',
      },
    ]);
    expect(
      result.formatted.items.filter((i) => i.type === 'fault')[1].value,
    ).toBe(
      'ATA 21-61 TEMPERATURE CONTROL LAVATORY FAN LOW FAN SPEED (FAILED/WIRING) [B1-007306] at 16:05',
    );
  });

  test('decodes a PLF report with flight deck effects and maintenance messages', () => {
    const text =
      'PLF 1 01DEC26 1151 QR A7-BIA QTR51F OTHH/EGPH BCG47-45LD-0080 C L 0457 01DEC26\r\n' +
      'FDE 34211500 A 1010 01DEC26\r\nMSG 3420113 A 0901 01DEC26 ER I 3 PL\r\n' +
      'DB LEFT AHRU SENSOR\r\nFRC 35322  \r\nNCMM\r\n' +
      'MSG 4613103 A 1443 01DEC26 ES H PL\r\nOC 1443 01DEC26 : - -\r\nEOR';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.remaining.text).toBe(
      'QR\nBCG47-45LD-0080 C L 0457 01DEC26\nER I 3 PL\nFRC 35322\nES H PL\nOC 1443 01DEC26 : - -',
    );
    expect(result.formatted.description).toBe('Present Leg Faults');
    expect(result.raw.tail).toBe('A7-BIA');
    expect(result.raw.flight_number).toBe('QTR51F');
    expect(result.raw.departure_icao).toBe('OTHH');
    expect(result.raw.arrival_icao).toBe('EGPH');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 11, 51) / 1000,
    );
    expect(result.raw.maintenance?.faults).toEqual([
      {
        kind: 'fde',
        code: '34211500',
        ata_chapter: '34',
        system: 'Navigation',
        status: 'A',
        time: '1010',
        date: '01DEC26',
      },
      {
        kind: 'message',
        code: '3420113',
        ata_chapter: '34',
        system: 'Navigation',
        status: 'A',
        time: '0901',
        date: '01DEC26',
        lru: 'LEFT AHRU SENSOR',
      },
      {
        kind: 'message',
        code: '4613103',
        ata_chapter: '46',
        system: 'Information Systems',
        status: 'A',
        time: '1443',
        date: '01DEC26',
      },
    ]);
  });

  test('does not give a DB line to the fault before an unread entry', () => {
    const text =
      'PLF 1 01DEC26 1151 QR A7-BIA QTR51F OTHH/EGPH\r\n' +
      'MSG 3420113 A 0901 01DEC26\r\nFDE 12345 A 1010 01DEC26\r\nDB LEFT AHRU SENSOR\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.raw.maintenance?.faults).toHaveLength(1);
    expect(result.raw.maintenance?.faults?.[0].lru).toBeUndefined();
  });

  test('leaves out Southwest coordinates out of range', () => {
    const text =
      '8X201,0240,B737-700,261130,WN2443,KSAN,KLAS,2833,SW2501\r\n' +
      '15.25.41,TO,1690,-0008,092.2,.150,025.0,026.3,N9100.0,W11760.0,120640\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.position).toBeUndefined();
    expect(result.raw.flight_number).toBe('WN2443');
  });

  test('decodes a PLF report with \\n\\r line ends and no faults', () => {
    const text =
      'PLF 1 01DEC26 1406 N8817L SWA3053 KMHT/KMDW BCG59-U000-08E7 BCG38-0MFC-0017 L 1211 01DEC26\n\rEOR';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N8817L');
    expect(result.raw.maintenance?.faults).toBeUndefined();
  });

  test('decodes a flight deck effect list', () => {
    const text =
      'FDE1722401130ABZ\n17203907301   0   0\n17203907308   0   0\n17204507310   0   0\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.month).toBe(11);
    expect(result.raw.day).toBe(30);
    expect(result.raw.message_timestamp).toBe(17 * 3600 + 22 * 60 + 40);
    expect(result.raw.maintenance?.faults).toEqual([
      { kind: 'fde', code: '07301', time: '172039' },
      { kind: 'fde', code: '07308', time: '172039' },
      { kind: 'fde', code: '07310', time: '172045' },
    ]);
    // The suffix and the two counts after each code are kept.
    expect(result.remaining.text).toBe('ABZ\n0 0\n0 0\n0 0');
  });

  test('decodes a 737 APM snapshot', () => {
    const text =
      'B03A     \r\nAPM     N47569          UAL1385 KIADKLAX011226070620,737789     ,BCG3AL2000002,' +
      '.776,,448.8,269.2,,,-26.68,,,33989,,,168073,,,2592,2598,,, 84.76, 84.77,,, 2.8,352.7,,,' +
      '0,0,,0,0,,0,0,0,0,0,0,,, 38.1748,,,-103.3712,,,-101.59,,, -7.3\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.formatted.description).toBe(
      'Airplane Performance Monitoring',
    );
    expect(result.raw.tail).toBe('N47569');
    expect(result.raw.flight_number).toBe('UAL1385');
    expect(result.raw.departure_icao).toBe('KIAD');
    expect(result.raw.arrival_icao).toBe('KLAX');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 7, 6, 20) / 1000,
    );
    expect(result.raw.position).toEqual({
      latitude: 38.1748,
      longitude: -103.3712,
    });
    expect(result.raw.mach).toBe(0.776);
    expect(result.raw.airspeed).toBe(448.8);
    expect(result.raw.altitude).toBe(33989);
    expect(result.raw.total_air_temperature).toBe(-26.68);
    expect(result.raw.gross_weight).toBe(168073);
    // Columns that are not read stay in place; read ones are blanked.
    expect(result.remaining.text).toBe(
      ',BCG3AL2000002,,,,,,,,,,,,,,,,,,,,,,,, 2.8,352.7,,,0,0,,0,0,,0,0,0,0,0,0,,,,,,,,,-101.59,,, -7.3',
    );
    expect(result.raw.maintenance).toEqual({
      family: 'apm',
      report: 'APM',
      name: 'Airplane Performance Monitoring',
      aircraft_type: '737789',
      parameters: [
        { name: 'CAS', value: 269.2, unit: 'KT' },
        { name: 'ENG 1 FUEL FLOW', value: 2592, unit: 'LB/HR' },
        { name: 'ENG 2 FUEL FLOW', value: 2598, unit: 'LB/HR' },
        { name: 'ENG 1 N1', value: 84.76, unit: '%' },
        { name: 'ENG 2 N1', value: 84.77, unit: '%' },
      ],
    });
  });

  test('decodes a widebody APM snapshot without true airspeed', () => {
    const text =
      'APM    3 A6-BLL         ETD871  VHHHOMAA301126152650,\r\n,70990054,.847,,,309.7,,, -3.67,,,' +
      '32000,,,457817,,,6751,6686,,,\r\n 87.93, 87.94,,,  1.458,429.6,,,';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('A6-BLL');
    expect(result.raw.airspeed).toBeUndefined();
    expect(result.raw.altitude).toBe(32000);
    expect(result.raw.maintenance?.part).toBe(3);
    expect(result.remaining.text).toBe(
      ',70990054,,,,,,,,,,,,,,,,,,,,,,,,  1.458,429.6',
    );
    expect(result.raw.maintenance?.parameters?.[0]).toEqual({
      name: 'CAS',
      value: 309.7,
      unit: 'KT',
    });
  });

  test('numbers APM engine values by their column, not by position in a list', () => {
    const text =
      'APM     N47569          UAL1385 KIADKLAX011226070620,737789,,.776,,,,,,,,,,,,,,,,2598,,,,84.77\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.maintenance?.parameters).toEqual([
      { name: 'ENG 2 FUEL FLOW', value: 2598, unit: 'LB/HR' },
      { name: 'ENG 2 N1', value: 84.77, unit: '%' },
    ]);
  });

  test('decodes an ACMF snapshot header', () => {
    const text =
      'ACMF230_CRUISE_20261201102500S.CSV\nACMF SNAPSHOT REPORT 2026DEC01 10:25:01\nA/C N307LH\n' +
      'SWVER 23.2 APPVER S.4.1    APPNAME OEM.ACM\nSIZE 2189\n1, 0, 0, 287.402\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.tail).toBe('N307LH');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 10, 25) / 1000,
    );
    expect(result.raw.maintenance).toEqual({
      family: 'acmf_snapshot',
      report: 'ACMF230',
      name: 'ACMF230 Cruise',
      phase: 'CRUISE',
    });
    expect(result.raw.software_version).toBe('OEM.ACM S.4.1 (SW 23.2)');
  });

  test('decodes a Boeing ACMS report header', () => {
    const text =
      'ACM01ACM221ASB-16732 EVA272  RPLLRCTP011226  71CL053813 65803103EVA77P30\r\n 729011591002\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('B-16732');
    expect(result.raw.flight_number).toBe('EVA272');
    expect(result.raw.departure_icao).toBe('RPLL');
    expect(result.raw.arrival_icao).toBe('RCTP');
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 5, 38, 13) / 1000,
    );
    expect(result.raw.maintenance).toEqual({
      family: 'boeing_acms',
      report: 'ACM221',
      name: 'ACMS 221 Climb',
      phase: 'CL',
    });
    // Format version, variant and counter are kept.
    expect(result.remaining.text).toBe(
      '01,A,71, 65803103EVA77P30\r\n 729011591002\r\n',
    );
  });

  test('decodes GE engine reports with the tail after the airline (version 0xx)', () => {
    const text =
      '/ILNGE7X.TOF005UA N120211UAL945    261201081716EDDFKORD-122050495880976000013000022447M85P04';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.formatted.description).toBe('GE Engine Report');
    expect(result.raw.ground_address).toBe('ILNGE7X');
    expect(result.raw.tail).toBe('N12021');
    expect(result.raw.flight_number).toBe('UAL945');
    expect(result.raw.departure_icao).toBe('EDDF');
    expect(result.raw.arrival_icao).toBe('KORD');
    expect(result.raw.engine_position).toBe(1);
    expect(result.raw.message_timestamp).toBe(
      Date.UTC(2026, 11, 1, 8, 17, 16) / 1000,
    );
    expect(result.raw.maintenance).toEqual({
      family: 'ge_engine',
      report: 'TOF',
      name: 'GE Engine Takeoff',
      engine: 1,
    });
    // Format version and airline code are kept, then the engine data.
    expect(result.remaining.text).toBe(
      '005,UA,-122050495880976000013000022447M85P04',
    );
  });

  test('decodes GE engine reports with the tail first (version 1xx)', () => {
    const text =
      '/ILNGE7X.CLB103.N859GT5Y1GTI537    261130174645PANCZSPD+00007  8F959177670001000072124M70P04';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N859GT');
    expect(result.raw.flight_number).toBe('GTI537');
    expect(result.raw.engine_position).toBe(1);
    expect(result.raw.maintenance?.name).toBe('GE Engine Climb');
  });

  test('decodes United hydraulic and pneumatic report headers', () => {
    const hyd = plugin.decode({
      label: 'H1',
      text: 'HYDN27246011226KDENCYVR10862000 40000000000004G94100   9.3 20.34 2\r\n',
    });
    expect(hyd.decoded).toBe(true);
    expect(hyd.raw.tail).toBe('N27246');
    expect(hyd.raw.day).toBe(1);
    expect(hyd.raw.month).toBe(12);
    expect(hyd.raw.departure_icao).toBe('KDEN');
    expect(hyd.raw.arrival_icao).toBe('CYVR');

    const pnm = plugin.decode({
      label: 'H1',
      text: 'PNM4G941N1375012010057 733170726050KMCIKIAHSCR1874461888674RBTL231\r\n1-00001100 36001\r\n',
    });
    expect(pnm.decoded).toBe(true);
    expect(pnm.raw.tail).toBe('N13750');
    expect(pnm.raw.departure_icao).toBe('KMCI');
    expect(pnm.raw.arrival_icao).toBe('KIAH');
    expect(pnm.raw.maintenance).toEqual({
      family: 'ual_pneumatic',
      report: 'PNM',
      name: 'Pneumatic Report',
      phase: 'SCR1',
      aircraft_type: '4G941',
    });
    // The digits between the tail and the route are kept.
    expect(pnm.remaining.text).toBe(
      '12010057 733170726050,874461888674RBTL231\r\n1-00001100 36001\r\n',
    );
    // The year of the hydraulic report date is kept.
    expect(hyd.remaining.text).toBe(
      '26,10862000 40000000000004G94100   9.3 20.34 2\r\n',
    );
  });

  test('decodes a Delta 239 report', () => {
    const text =
      '239N391DA108012 126 33350777 3371-11163329-16-44278 88AA-528 18920\r\n 275 5400051 6385003020)KLAXKMEM';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N391DA');
    expect(result.raw.flight_number).toBe('1080');
    expect(result.raw.message_timestamp).toBe(3 * 3600 + 33 * 60 + 50);
    expect(result.raw.position).toEqual({
      latitude: 33.71,
      longitude: -111.63,
    });
    expect(result.raw.altitude).toBe(32900);
    expect(result.raw.total_air_temperature).toBe(-16);
    expect(result.raw.outside_air_temperature).toBe(-44);
    expect(result.raw.wind_direction).toBe(278);
    expect(result.raw.wind_speed).toBe(88);
    expect(result.raw.departure_icao).toBe('KLAX');
    expect(result.raw.arrival_icao).toBe('KMEM');
    // The date (day/month order differs by fleet) is kept, not published.
    expect(result.raw.month).toBeUndefined();
    expect(result.remaining.text).toBe(
      '12 126,777,AA-528 18920\r\n 275 5400051 6385003020)',
    );
  });

  test('rejects impossible clocks and skips an invalid wind direction', () => {
    expect(
      plugin.decode({
        label: 'H1',
        text: '239N391DA108012 126 33996777 3371-11163329-16-44278 88KLAXKMEM',
      }).decoded,
    ).toBe(false);
    const wind = plugin.decode({
      label: 'H1',
      text: '239N391DA108012 126 33350777 3371-11163329-16-44999 88KLAXKMEM',
    });
    expect(wind.decoded).toBe(true);
    expect(wind.raw.wind_direction).toBeUndefined();
    expect(wind.raw.wind_speed).toBeUndefined();
    expect(wind.remaining.text).toBe('12 126,999,88,777,');
    expect(
      plugin.decode({ label: 'H1', text: 'FDE1722401330ABZ\n' }).decoded,
    ).toBe(false);
    expect(
      plugin.decode({ label: 'H1', text: 'FDE2522401130ABZ\n' }).decoded,
    ).toBe(false);
  });

  test('keeps unread values that were next to read ones', () => {
    // A cut line that is the only body line is still not read.
    const mdc = plugin.decode({
      label: 'H1',
      text: 'PAGE 00001\nMDC REPORT: ENGINE TREND\r\nTIME: 21:23\r\nDATE: 30Nov2026\r\nL FUEL FLOW               1',
    });
    expect(mdc.raw.maintenance?.parameters).toBeUndefined();
    expect(mdc.remaining.text).toBe('L FUEL FLOW               1');

    // A DB line before any fault has nothing to attach to.
    const plf = plugin.decode({
      label: 'H1',
      text: 'PLF 1 01DEC26 1151 QR A7-BIA QTR51F OTHH/EGPH\r\nDB LEFT AHRU SENSOR\r\nEOR',
    });
    expect(plf.remaining.text).toBe('QR\nDB LEFT AHRU SENSOR');

    // An engine column that is not a number stays in the rest.
    const apm = plugin.decode({
      label: 'H1',
      text: 'APM     N47569          UAL1385 KIADKLAX011226070620,737789,,.776,,,,,,,,,,,,,,,N/A,2598,,,,84.77\r\n',
    });
    expect(apm.raw.maintenance?.parameters).toContainEqual({
      name: 'ENG 2 FUEL FLOW',
      value: 2598,
      unit: 'LB/HR',
    });
    expect(apm.remaining.text).toContain('N/A');

    // Text after the ACMF tail and software fields.
    const acmf = plugin.decode({
      label: 'H1',
      text:
        'ACMF230_CRUISE_20261201102500S.CSV\nACMF SNAPSHOT REPORT 2026DEC01 10:25:01\nA/C N307LH  X1\n' +
        'SWVER 23.2 APPVER S.4.1    APPNAME OEM.ACM EXTRA\n',
    });
    expect(acmf.raw.tail).toBe('N307LH');
    expect(acmf.remaining.text).toContain('X1');
    expect(acmf.remaining.text).toContain('EXTRA');
  });

  test('reads a Delta 239 report with a six-character tail ending in a digit', () => {
    const result = plugin.decode({
      label: 'H1',
      text: '239N12345108012 126 33350777 3371-11163329-16-44278 88KLAXKMEM',
    });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N12345');
    expect(result.raw.flight_number).toBe('1080');
    expect(result.raw.message_timestamp).toBe(3 * 3600 + 33 * 60 + 50);
  });

  test('is reached through the message decoder', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'PLF 1 01DEC26 1406 N8817L SWA3053 KMHT/KMDW BCG59-U000-08E7 L 1211 01DEC26\n\rEOR',
    });
    expect(result.decoder.name).toBe('label-h1-maintenance');
  });

  test('does not decode other text with the same preambles', () => {
    for (const text of [
      'PAGE 00001\nHELLO',
      'PLF NOT A REPORT',
      'FDE INVALID',
      'APM <invalid>',
      'ACMF',
      'ACM01 something else',
      '/ILNGE7X.TOF',
      'HYD',
      'PNM',
      '239 TEST',
    ]) {
      const result = plugin.decode({ label: 'H1', text });
      expect(result.decoded).toBe(false);
      expect(result.decoder.decodeLevel).toBe('none');
      expect(result.remaining.text).toBe(text);
      // Through the message decoder, no other plugin takes it as a
      // maintenance report either.
      const full = decoder.decode({ label: 'H1', text });
      expect(full.raw.maintenance).toBeUndefined();
    }
  });

  describe('Southwest engine snapshots', () => {
    test('decodes a takeoff report cut after the first row', () => {
      const text =
        '8X201,0240,B737-700,261130,WN2443,KSAN,KLAS,2833,SW2501\r\n' +
        '15.25.41,TO,1690,-0008,092.2,.150,025.0,026.3,N3243.8,W11710.8,120640\r\n\r\n' +
        ' N1L   N2L   EGT    FF   TLA    VSV    VBV    PS3    T25    T3\r\n086.6,095.9,';
      const result = decoder.decode({ label: 'H1', text });

      expect(result.decoder.name).toBe('label-h1-maintenance');
      expect(result.decoder.decodeLevel).toBe('partial');
      expect(result.formatted.description).toBe('Engine Report');
      expect(result.raw.flight_number).toBe('WN2443');
      expect(result.raw.departure_icao).toBe('KSAN');
      expect(result.raw.arrival_icao).toBe('KLAS');
      expect(result.raw.message_timestamp).toBe(1796052341);
      expect(result.raw.position).toEqual({
        latitude: 32.73,
        longitude: -117.18,
      });
      expect(result.raw.altitude).toBe(-8);
      expect(result.raw.mach).toBe(0.15);
      expect(result.raw.outside_air_temperature).toBe(25);
      expect(result.raw.total_air_temperature).toBe(26.3);
      expect(result.raw.gross_weight).toBe(120640);
      expect(result.raw.maintenance).toEqual({
        family: 'swa_engine',
        report: '8X201',
        name: 'Engine Takeoff Report',
        aircraft_type: 'B737-700',
        phase: 'TO',
        parameters: [
          { name: 'CAS', value: 92.2, unit: 'KT' },
          { name: 'ENG 1 N1L', value: 86.6 },
          { name: 'ENG 1 N2L', value: 95.9 },
        ],
      });
      expect(result.remaining.text).toBe('0240,2833,SW2501,1690');
    });

    test('decodes a cruise report and drops a cut last value', () => {
      const text =
        '7X773,8681,B737-800,261130,WN0845,KMDW,KTPA,2816,SW2501\r\n' +
        '15.34.42,CR,0735,36986,254.7,.786,-53.3,-26.0,N3832.7,W08700.3,144280\r\n' +
        '     N1  N1C  N1T  N1I N2  N2C  N2T  LPT\r\nENG1, 85,0.45,1.06,203, 91,0.12,0.07';
      const result = plugin.decode({ label: 'H1', text });

      expect(result.decoded).toBe(true);
      expect(result.raw.altitude).toBe(36986);
      expect(result.raw.maintenance.name).toBe('Engine Cruise Report');
      expect(
        result.raw.maintenance.parameters.map(
          (p: { name: string; value: number }) => `${p.name}=${p.value}`,
        ),
      ).toEqual([
        'CAS=254.7',
        'ENG 1 N1=85',
        'ENG 1 N1C=0.45',
        'ENG 1 N1T=1.06',
        'ENG 1 N1I=203',
        'ENG 1 N2=91',
        'ENG 1 N2C=0.12',
      ]);
    });

    test('does not decode a header without the data line', () => {
      const text =
        '8X201,0240,B737-700,261130,WN2443,KSAN,KLAS,2833,SW2501\r\n';
      expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
    });
  });

  describe('more report types', () => {
    test('decodes a CRJ MDC page numbered 2-115', () => {
      const text =
        '2-115 \r\n\nATA/LRU/STATUS/      COMP-ID  DATE/\r\nFAULT MESSAGE/STORAGE  LEG    TIME\r\n' +
        '---------------------  ----- -----\r\nATA21-31 CABIN PRESSURE CONTROL    \r\n' +
        ' SAFETY VLV1       V07     30Nov2026  \r\n  FAILED/WI';
      const result = decoder.decode({ label: 'H1', text });

      expect(result.decoder.name).toBe('label-h1-maintenance');
      expect(result.raw.maintenance.part).toBe(2);
      expect(result.raw.maintenance.faults).toEqual([
        {
          kind: 'fault',
          ata_chapter: '21',
          ata: '21-31',
          system: 'CABIN PRESSURE CONTROL',
          lru: 'SAFETY VLV1',
          date: '30Nov2026',
        },
      ]);
      expect(result.remaining.text).toBe('115\nV07\nFAILED/WI');
    });

    test('does not read a dashed page number without the fault table', () => {
      const text = '2-115 \r\nSOMETHING ELSE\r\n';
      expect(plugin.decode({ label: 'H1', text }).decoded).toBe(false);
    });

    test('decodes a 787 LRU configuration report', () => {
      const text =
        'CFG422002 1 30NOV26 1535 CZ B-1167 CSN320 YPPH/ZGGG BCG4F-45LD-0077 C L\r\n' +
        'LRU Left 5 General Processor Module\r\nHW\r\nHWPN 182513-001 \r\n' +
        'HWML 14                            \r\nHWSN 150903903\r\nSW\r\nLOC LS1876125 CCR';
      const result = decoder.decode({ label: 'H1', text });

      expect(result.decoder.name).toBe('label-h1-maintenance');
      expect(result.formatted.description).toBe('LRU Configuration Report');
      expect(result.raw.tail).toBe('B-1167');
      expect(result.raw.flight_number).toBe('CSN320');
      expect(result.raw.departure_icao).toBe('YPPH');
      expect(result.raw.arrival_icao).toBe('ZGGG');
      expect(result.raw.message_timestamp).toBe(
        Date.UTC(2026, 10, 30, 15, 35) / 1000,
      );
      expect(result.raw.maintenance).toEqual({
        family: 'lru_config',
        report: 'CFG',
        name: 'LRU Configuration Report',
        part: 1,
        lru: {
          name: 'Left 5 General Processor Module',
          ata: '42-20-02',
          hardware_part_number: '182513-001',
          hardware_mod_level: '14',
          hardware_serial_number: '150903903',
        },
      });
      expect(result.remaining.text).toBe(
        'BCG4F-45LD-0077 C L,LOC LS1876125 CCR',
      );
    });

    test('decodes the TXT form of an LRU configuration report', () => {
      const text =
        'CFG231500 1 01DEC26 0015 JQ VH-VKB JST48 RKSI/YSSY BCG4F-45LD-0077 C L\r\n' +
        'LRU Left Satellite Receiver Transmitter\r\nTXT Hardware Part Number:\r\n' +
        'TXT 822-2023-101\r\nTXT Serial Number:\r\nTXT 203108\r\nTXT Software Loc';
      const result = plugin.decode({ label: 'H1', text });

      expect(result.raw.maintenance.lru).toEqual({
        name: 'Left Satellite Receiver Transmitter',
        ata: '23-15-00',
        hardware_part_number: '822-2023-101',
        hardware_serial_number: '203108',
      });
      expect(result.remaining.text).toBe(
        'BCG4F-45LD-0077 C L,TXT Software Loc',
      );
    });

    test('decodes an in-flight APU start report', () => {
      const text =
        'APU START REPORT\r\n472#APU#30-1123:59:52#-031.5#035799#0.782#\r\n' +
        '-----#-----.-#-----#-99#\r\n13.8#1302#\r\n15.0#\r\n';
      const result = decoder.decode({ label: 'H1', text });

      expect(result.decoder.name).toBe('label-h1-maintenance');
      expect(result.formatted.description).toBe('APU Start Report');
      expect(result.raw.day).toBe(30);
      expect(result.raw.month).toBe(11);
      expect(result.raw.altitude).toBe(35799);
      expect(result.raw.mach).toBe(0.782);
      expect(result.raw.maintenance.apu).toEqual({ start: '235952' });
      expect(result.remaining.text).toBe(
        '472,-031.5,-----#-----.-#-----#-99#,13.8#1302#,15.0#',
      );
    });

    test('decodes the Qantas APU start page', () => {
      const text =
        'APU START REPORT                                               F\r\n' +
        'DEPT:YBBN DEST:YSSY  SID:W0713 FNO: 701 A/C:N37                   A\r\n';
      const result = plugin.decode({ label: 'H1', text });

      expect(result.decoded).toBe(true);
      expect(result.raw.departure_icao).toBe('YBBN');
      expect(result.raw.arrival_icao).toBe('YSSY');
      // FNO is not the flight number.
      expect(result.raw.flight_number).toBeUndefined();
    });
  });

  test('settles a Delta 239 tail width by the date', () => {
    // Both tail widths read; only the five-character one gives a real date
    // (201000 against 010001).
    const text =
      '239N12345100201000110110112000000001011102121212102112011000011201KLAXKMEM';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('N1234');
    expect(result.raw.flight_number).toBe('5100');
  });
  test('decodes a 701 engine report', () => {
    const text =
      '<701>KER\r\n N785AVAVA120    ER 769301126094056SKBOEGLL3890948 C  3\r\n' +
      ' 409982503843-284 243957 -573804  339 318432\r\n' +
      '  340  390  524586    0ENGD303NOTA 2534\r\n' +
      ' 41000-28512502843 2839-58814796 -01  24\r\nBSM5170990';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.formatted.description).toBe('Engine Report');
    expect(result.raw.tail).toBe('N785AV');
    expect(result.raw.flight_number).toBe('AVA120');
    expect(result.raw.departure_icao).toBe('SKBO');
    expect(result.raw.arrival_icao).toBe('EGLL');
    expect(result.raw.message_timestamp).toBe(1796031656);
    expect(result.raw.position).toEqual({
      latitude: 24.3957,
      longitude: -57.3804,
    });
    expect(result.raw.altitude).toBe(40998);
    expect(result.raw.mach).toBe(0.843);
    expect(result.raw.total_air_temperature).toBe(-28.4);
    expect(result.raw.maintenance).toEqual({
      family: 'engine_report',
      report: '701',
      name: 'Engine Report <701>',
    });
    expect(result.remaining.text?.split('\n').slice(0, 4)).toEqual([
      'KER',
      '769',
      '3890948 C  3',
      '2503',
    ]);
  });

  test('splits a 701 tail from a flight with a letter suffix', () => {
    const text =
      '<701>IEG\r\n TC-LLCTHY31K    ER 463301126184450LTFMKATL4604749 C  5\r\n' +
      ' 359992803841-162 660608 -290050 -957 52069\r\n';
    const result = plugin.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.raw.tail).toBe('TC-LLC');
    expect(result.raw.flight_number).toBe('THY31K');
    expect(result.raw.position).toEqual({
      latitude: 66.0608,
      longitude: -29.005,
    });
  });
});

test.each(['APM', ' #CFBAPM'.trim()])(
  'accepts separated APM airports while preserving the richer shared profile: %s',
  (prefix) => {
    const r = new MessageDecoder().decode({
      label: 'H1',
      text:
        prefix +
        ' 6 HL8573 KAL075 RKSI CYVR 200426221336\n,ACMF0021,.837,,,285.2,,,-28.81,,,35001,,,432443,,,5681,5697,,,84.72,84.72,,,UNKNOWN',
    });
    expect(r.decoder.name).toBe('label-h1-maintenance');
    expect(r.raw.message_timestamp).toBe(
      Date.UTC(2026, 3, 20, 22, 13, 36) / 1000,
    );
    expect(r.raw.mach).toBe(0.837);
    expect(r.raw.altitude).toBe(35001);
    expect(r.raw.total_air_temperature).toBe(-28.81);
    expect(r.raw.gross_weight).toBe(432443);
    expect(r.raw.maintenance?.parameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'ENG 1 N1', value: 84.72 }),
        expect.objectContaining({ name: 'ENG 1 FUEL FLOW', value: 5681 }),
      ]),
    );
    expect(r.remaining.text).toContain('UNKNOWN');
  },
);
test.each(['310426120000', '200426246000'])(
  'rejects invalid APM calendar/clock: %s',
  (stamp) => {
    expect(
      new Label_H1_Maintenance(new MessageDecoder()).decode({
        label: 'H1',
        text: 'APM 1 N123AB TEST1 KJFKKLAX' + stamp + ',\n,ACMF0021,.837',
      }).decoded,
    ).toBe(false);
  },
);
