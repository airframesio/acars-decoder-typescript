import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

// Edge cases found in review: cut blocks, impossible clocks and dates, and
// fields that must stay unread.
describe('Maintenance report edge cases', () => {
  const decoder = new MessageDecoder();
  const h1 = (text: string) => decoder.decode({ label: 'H1', text });

  test('701 row cut inside the longitude leaves the position unread', () => {
    const r = h1(
      '<701>KER\r\n N785AVAVA120    ER 769301126094056SKBOEGLL3890948 C  3\r\n' +
        ' 409982503843-284 243957 -573',
    );
    expect(r.decoded).toBe(true);
    expect(r.raw.position).toBeUndefined();
  });

  test('CFG cut inside the unit name is not decoded as that name', () => {
    const r = h1(
      'CFG422002 1 30NOV26 1535 CZ B-1167 CSN320 YPPH/ZGGG BCG4F-45LD-0077 C L\r\nLRU Left 5 Gen',
    );
    expect(r.raw.maintenance?.lru?.name).toBeUndefined();
  });

  test('CFG with an impossible date keeps it unread', () => {
    const r = h1(
      'CFG422002 1 31NOV26 1535 CZ B-1167 CSN320 YPPH/ZGGG BCG4F-45LD-0077 C L\r\n' +
        'LRU Left 5 General Processor Module\r\nHWPN 182513-001\r\n',
    );
    expect(r.raw.message_timestamp).toBeUndefined();
    expect(r.remaining.text).toContain('31NOV26');
  });

  test('APU start row with November 31 and 24:00:00', () => {
    const r = h1(
      'APU START REPORT\r\n472#APU#31-1124:00:00#-031.5#035799#0.782#\r\n',
    );
    expect(r.raw.day).toBeUndefined();
    expect(r.remaining.text).toContain('31-11');
    expect(r.remaining.text).toContain('24:00:00');
  });

  test('Qantas page keeps the text after A/C unread', () => {
    const r = h1(
      'APU START REPORT                                               F\r\n' +
        'DEPT:YBBN DEST:YSSY  SID:W0713 FNO: 701 A/C:N37                   A\r\n',
    );
    expect(r.remaining.text).toMatch(/A$/);
  });

  test('Southwest rows: numbered by row, cut value kept unread', () => {
    const r = h1(
      '8X201,0240,B737-700,261130,WN2443,KSAN,KLAS,2833,SW2501\r\n' +
        '15.25.41,TO,1690,-0008,092.2,.150,025.0,026.3,N3243.8,W11710.8,120640\r\n' +
        ' N1L   N2L\r\n-,-\r\n86.6,9',
    );
    expect(r.raw.maintenance?.parameters).toContainEqual({
      name: 'ENG 2 N1L',
      value: 86.6,
    });
    expect(r.remaining.text).toContain('9');
  });

  test('717 fault list: invalid clock unread, nothing after END OF RPT', () => {
    const r = h1(
      '/BLVBOCR.\r\nACARS FAULT LIST (CURRENT LIST) PG 1 \r\n717   30NOV 2460 2968\r\n\r\n' +
        'VIA-1//30NOV//1450//9451//250//DU-1 LOW BRIGHTNESS..\r\nEND OF RPT\r\nTRAILER\r\n',
    );
    expect(r.raw.maintenance?.faults).toHaveLength(1);
    expect(r.remaining.text).toContain('2460');
    expect(r.remaining.text).toContain('TRAILER');
  });

  test('maintenance request cut after the header is not decoded', () => {
    const r = h1('.BLVBOCR 010000\r\nCFD\r\nAN B-2437\r\n- #CF');
    expect(r.raw.maintenance_request).toBeUndefined();
  });

  test('MDC continuation counts a complete non-numeric first row', () => {
    const r = h1(
      'VALVE STATE              NEAR \r\nR OB L/E TEMP             -0.5 C  \r\n' +
        'L OB WHEEL SPEED           0.0 KTS\r\nL SELECTED T2             2.75 C  \r\n' +
        'APU TOTAL OPER HOURS   ------- HRS\r\n',
    );
    expect(r.decoder.name).toBe('label-h1-mdc-continuation');
  });

  test('padded MDC page number reaches the maintenance plugin', () => {
    const r = h1(
      '02-115 \r\n\nATA/LRU/STATUS/      COMP-ID  DATE/\r\nFAULT MESSAGE/STORAGE  LEG    TIME\r\n' +
        '---------------------  ----- -----\r\nATA21-31 CABIN PRESSURE CONTROL    \r\n' +
        ' SAFETY VLV1       V07     30Nov2026  \r\n',
    );
    expect(r.decoder.name).toBe('label-h1-maintenance');
  });

  test('slashed Airbus body after a line break', () => {
    const r = h1(
      'A01/A31901,1,1/\r\nCCN712US,NOV30,151054,KCLT,KROC,2218/C106,00438,5000/',
    );
    expect(r.raw.tail).toBe('N712US');
    const wx = h1('A38/A32138,1,1/\r\nC1TRP,153419,KBOS,KDFW,08,8,64238/');
    expect(wx.decoder.name).not.toMatch(/airbus-acms/);
  });

  test('bare REP block gives the report number', () => {
    const r = h1(
      'A320,016940,1,1,TB000000/REP019/CCG-EUYN,NOV30,204904,EGLL,EHAM,0048/',
    );
    expect(r.raw.maintenance?.report).toBe('REP019');
  });

  test('wrapped report behind #DFB with a repeated sublabel', () => {
    const r = h1(
      '#DFB001014800301010734166\r\nR01/A33001,1,1\r\n' +
        'C1,F-#DFBUJCS ,26NOV30,15.34.24,EHEH,EHEH,FAF4135   ,7000,379\r\n',
    );
    expect(r.raw.tail).toBe('F-UJCS');
  });

  test('label 33 rejects an impossible day or clock', () => {
    for (const head of ['00 000221', '30 246000']) {
      const r = decoder.decode({
        label: '33',
        text: `/33 SYS CONF RPT   / KIAD EHAM ${head}\r\nAC TYPE B767\r\n`,
      });
      expect(r.decoded).toBe(false);
    }
  });

  test('label 5Z APU: invalid clock, duration and route stay unread', () => {
    const bad = decoder.decode({
      label: '5Z',
      text: '/APU\r\n/EV STOP/TM 2599',
    });
    expect(bad.raw.maintenance).toBeUndefined();
    const r = decoder.decode({
      label: '5Z',
      text: '/APU\r\n/DA ----/DS KBOS/EV STOP/TM 1559/DU 0099/XYZ payload',
    });
    expect(r.decoded).toBe(true);
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toContain('DA ----');
    expect(r.remaining.text).toContain('DU 0099');
    expect(r.remaining.text).toContain('XYZ payload');
  });

  test('label 4L keeps an invalid run clock unread', () => {
    const r = decoder.decode({
      label: '4L',
      text: '30154L KMSP KLAX7\r\n/FN 2102\r\n/ENG 1 RUN 246000/ENG 2 RUN 150543',
    });
    expect(r.raw.maintenance?.engine_runs).toEqual([
      { engine: 2, start: '150543' },
    ]);
    expect(r.remaining.text).toContain('246000');
  });
});
