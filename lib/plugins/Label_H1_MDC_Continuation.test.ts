import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

describe('Label H1 MDC continuation', () => {
  const decoder = new MessageDecoder();

  test('decodes the parameter lines of a headerless MDC page', () => {
    const text =
      ' C  \r\nR OB L/E TEMP             -0.5 C  \r\n' +
      'L OB WHEEL SPEED           0.0 KTS\r\n' +
      'APU TOTAL OPER HOURS   ------- HRS\r\n' +
      'L SELECTED T2             2.75 C  \r\n' +
      'APU TOT HOURS HISTORY  27136.0 HRS\r\n' +
      'LOB SLAT DIS PROX SFEC1      NEAR \r\n' +
      'LIB SLATDISPROX ';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance).toEqual({
      family: 'mdc',
      name: 'MDC Report (continued)',
      parameters: [
        { name: 'R OB L/E TEMP', value: -0.5, unit: 'C' },
        { name: 'L OB WHEEL SPEED', value: 0, unit: 'KTS' },
        { name: 'L SELECTED T2', value: 2.75, unit: 'C' },
        { name: 'APU TOT HOURS HISTORY', value: 27136, unit: 'HRS' },
      ],
    });
    expect(result.remaining.text).toBe(
      'C\nAPU TOTAL OPER HOURS   ------- HRS\n' +
        'LOB SLAT DIS PROX SFEC1      NEAR\nLIB SLATDISPROX',
    );
  });

  test('leaves pages without units alone', () => {
    const text =
      'MACH             0804\r\nCAS              2730\r\nTAT              -210\r\n' +
      'ALT              35012\r\nGS FMC           4899\r\nINIT GW         291200\r\n';
    expect(decoder.decode({ label: 'H1', text }).decoded).toBe(false);
  });

  test('leaves free text alone', () => {
    const text = 'PLS CALL OPS\r\nGATE 12 AT 1530\r\nTHANKS';
    expect(decoder.decode({ label: 'H1', text }).decoded).toBe(false);
  });
  test('reads a leg header and engine trend rows', () => {
    const text =
      'LEG:05651  DATE:01DEC26 TIME:00:00  \r\n\n' +
      '------------------------------------\r\n' +
      'L N1                      83.3 %    \r\n' +
      'R N1                      83.3 %    \r\n' +
      'L N2                      86.9 %    \r\n' +
      'R N2           ';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.leg).toBe('05651');
    expect(result.raw.maintenance.parameters).toEqual([
      { name: 'L N1', value: 83.3, unit: '%' },
      { name: 'R N1', value: 83.3, unit: '%' },
      { name: 'L N2', value: 86.9, unit: '%' },
    ]);
    expect(result.remaining.text).toBe('DATE:01DEC26 TIME:00:00\nR N2');
  });

  test('reads FLEX DELTA counters, which have no unit', () => {
    const text =
      'TA 3            117      \r\n' +
      'RA FLEX DELTA 4            434      \r\n' +
      'RA FLEX DELTA 5           2974      \r\n' +
      'RA FLEX DELTA 6            165      \r\n' +
      'RA FLEX DELTA 7              0      \r\n' +
      'LA FLEX AV DELTA N1       5';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    expect(result.raw.maintenance.parameters).toEqual([
      { name: 'RA FLEX DELTA 4', value: 434 },
      { name: 'RA FLEX DELTA 5', value: 2974 },
      { name: 'RA FLEX DELTA 6', value: 165 },
      { name: 'RA FLEX DELTA 7', value: 0 },
    ]);
    // `TA 3` is the end of `LA FLEX DELTA 3` from the previous block.
    expect(result.remaining.text).toBe(
      'TA 3            117\nLA FLEX AV DELTA N1       5',
    );
  });

  test('does not name a parameter from a first row cut at the block start', () => {
    const text =
      'AL AIR TEMP           -16.8 C    \r\n' +
      'L FADEC BLEED STATUS      1040 INT  \r\n' +
      'R FADEC BLEED STATUS      1048 INT  \r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    expect(result.raw.maintenance.parameters).toEqual([
      { name: 'L FADEC BLEED STATUS', value: 1040, unit: 'INT' },
      { name: 'R FADEC BLEED STATUS', value: 1048, unit: 'INT' },
    ]);
    expect(result.remaining.text).toBe('AL AIR TEMP           -16.8 C');
  });

  test('reads wheel and engine sides LB and RB', () => {
    const text =
      'B MCT DURATION              0 MIN  \r\n' +
      'RB HI-POWER                  0 CNT  \r\n' +
      'LA FLEX                   4069 CNT  \r\n' +
      'LB FLEX                   4069 CNT  \r\n' +
      'LA FLEX DELTA 1            861      \r\n' +
      'LA FLEX DELTA 2  ';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.raw.maintenance.parameters).toEqual([
      { name: 'RB HI-POWER', value: 0, unit: 'CNT' },
      { name: 'LA FLEX', value: 4069, unit: 'CNT' },
      { name: 'LB FLEX', value: 4069, unit: 'CNT' },
      { name: 'LA FLEX DELTA 1', value: 861 },
    ]);
  });

  test('reads a fault that starts in the previous block', () => {
    const text =
      ' 08797  15:38\r\n' +
      '  NO CONTROL/POS DISAGREE           \r\n' +
      '  INTERMITNT: 0   FN5647     AIR   \r\n' +
      'Equation ID: B1-006170   \r\n\n' +
      '        LRU DIAGNOSTIC DATA\r\n' +
      '       LRU NAME              DATA\r\n' +
      '   DATA USED TO DETERMIN';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance).toEqual({
      family: 'mdc',
      name: 'MDC Report (continued)',
      faults: [
        {
          kind: 'fault',
          description: 'NO CONTROL/POS DISAGREE',
          code: 'B1-006170',
        },
      ],
    });
    expect(result.remaining.text).toBe(
      '08797  15:38\nINTERMITNT: 0   FN5647     AIR\nDATA USED TO DETERMIN',
    );
  });

  test('reads a fault entry after diagnostic data', () => {
    const text =
      'O DETERMINE MESSAGE\r\n' +
      '       LRU NAME              DATA\r\n' +
      '  350  CPC 1                100001\n\r\n\n' +
      'ATA31-30 CREW FORCE MEAS SYS       \r\n' +
      ' R AIL FDR CFS     MT238   30Nov2026  \r\n' +
      '  FAILED/WIRING       07974  23:50\r';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.raw.maintenance.faults).toEqual([
      {
        kind: 'fault',
        ata_chapter: '31',
        ata: '31-30',
        system: 'CREW FORCE MEAS SYS',
        lru: 'R AIL FDR CFS',
        date: '30Nov2026',
        status: 'FAILED/WIRING',
        time: '23:50',
      },
    ]);
    expect(result.remaining.text).toBe(
      'O DETERMINE MESSAGE\n350  CPC 1                100001\nMT238\n07974',
    );
  });

  test('keeps the system of an ATA line cut at the block start', () => {
    const text =
      '1-61 TEMPERATURE CONTROL       \r\n' +
      ' LAVATORY FAN       B04    \r\n' +
      '  FAILED/WIRING      \r\n' +
      '  LOW FAN SPEED                     \r\n' +
      'Equation ID: B1-007306   \r\n\n' +
      '        LRU DIAGNOSTIC DATA\r\n' +
      '       LRU NAME           ';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.raw.maintenance.faults).toEqual([
      {
        kind: 'fault',
        system: 'TEMPERATURE CONTROL',
        lru: 'LAVATORY FAN',
        status: 'FAILED/WIRING',
        description: 'LOW FAN SPEED',
        code: 'B1-007306',
      },
    ]);
  });

  test('reads a block of only diagnostic data', () => {
    const text =
      '       LRU NAME              DATA\r\n' +
      '  271B  ACSC 1               000001\r\n\n' +
      '  350A  ACSC 1               100000\r\n\n' +
      '  350B  ACSC 1               100001\r\n\n' +
      '  351A  ACSC 1               0E0000\r\n\n' +
      '  351B  ACSC 1               000';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance).toEqual({
      family: 'mdc',
      name: 'MDC Report (continued)',
    });
    expect(result.remaining.text).toBe(
      // The column titles carry no value and are dropped.
      '271B  ACSC 1               000001\n' +
        '350A  ACSC 1               100000\n350B  ACSC 1               100001\n' +
        '351A  ACSC 1               0E0000\n351B  ACSC 1               000',
    );
  });

  test('leaves CMC status pages with numbered rows alone', () => {
    const text =
      '#CFB2       NORM         NORM   \n\t 3       NORM         NORM   \n' +
      '\t 4   NORM  NORM\n\t 5  NORM\n\t 6  NORM NORM\n\t 7  30NOV26 16:32:40\n\t 8   ';
    expect(decoder.decode({ label: 'H1', text }).decoder.name).not.toContain(
      'mdc-continuation',
    );
  });

  test('leaves two side-named rows alone, with or without units', () => {
    for (const text of [
      'L GEAR   12 MIN\r\nR GEAR   14 MIN\r\n',
      'L GEAR   12\r\nR GEAR   14\r\n',
    ]) {
      expect(decoder.decode({ label: 'H1', text }).decoded).toBe(false);
    }
  });

  test('still reads a page whose complete first row is not side-named', () => {
    const text =
      'TOTAL AIR TEMP           -16.8 C\r\n' +
      'CABIN TEMP                21.0 C\r\n' +
      'DUCT TEMP                  5.0 C\r\n' +
      'VALVE STATE              NEAR\r\n' +
      'MODE STATE               NEAR\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    // The first row counts towards the layout but may be a cut name, so it
    // is not published.
    expect(result.raw.maintenance.parameters).toEqual([
      { name: 'CABIN TEMP', value: 21, unit: 'C' },
      { name: 'DUCT TEMP', value: 5, unit: 'C' },
    ]);
    expect(result.remaining.text).toBe(
      'TOTAL AIR TEMP           -16.8 C\nVALVE STATE              NEAR\n' +
        'MODE STATE               NEAR',
    );
  });

  test('keeps the ATA reference of a cut ATA line that still has it', () => {
    const text =
      '21-61 TEMPERATURE CONTROL       \r\n' +
      ' LAVATORY FAN       B04    \r\n' +
      '  FAILED/WIRING       07974  23:50\r\n' +
      '  LOW FAN SPEED                     \r\n' +
      'Equation ID: B1-007306   \r\n\n' +
      '        LRU DIAGNOSTIC DATA\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance.faults).toEqual([
      {
        kind: 'fault',
        ata_chapter: '21',
        ata: '21-61',
        system: 'TEMPERATURE CONTROL',
        lru: 'LAVATORY FAN',
        status: 'FAILED/WIRING',
        time: '23:50',
        description: 'LOW FAN SPEED',
        code: 'B1-007306',
      },
    ]);
  });

  test('does not take a status line for the LRU after a cut ATA line', () => {
    const text =
      '1-61 TEMPERATURE CONTROL\r\n' +
      '  FAILED/WIRING       07974  23:50\r\n' +
      '  LOW FAN SPEED\r\n' +
      'Equation ID: B1-007306\r\n' +
      '        LRU DIAGNOSTIC DATA\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance.faults).toEqual([
      {
        kind: 'fault',
        system: 'TEMPERATURE CONTROL',
        status: 'FAILED/WIRING',
        time: '23:50',
        description: 'LOW FAN SPEED',
        code: 'B1-007306',
      },
    ]);
  });

  test('publishes no empty fault for a block starting at INTERMITNT', () => {
    const text =
      '  INTERMITNT: 0   FN5647     AIR\r\n' +
      '        LRU DIAGNOSTIC DATA\r\n' +
      '       LRU NAME              DATA\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoder.name).toBe('label-h1-mdc-continuation');
    expect(result.raw.maintenance.faults).toBeUndefined();
    expect(
      result.formatted.items.filter((i) => i.code === 'FAULT'),
    ).toHaveLength(0);
  });

  test('does not read 99:99 as a time or a dispatch message as a cut ATA line', () => {
    expect(
      decoder.decode({
        label: 'H1',
        text: '-61 PLEASE CALL DISPATCH NOW\r\n PLEASE CALL\r\n  NOW       07974  99:99\r\n',
      }).decoded,
    ).toBe(false);
  });
  test('keeps the status and message when the clock is impossible', () => {
    const text =
      'ATA21-61 TEMPERATURE CONTROL\r\n' +
      ' LAVATORY FAN       B04    30Nov2026\r\n' +
      '  FAILED/WIRING       07974  99:99\r\n' +
      '  LOW FAN SPEED\r\n' +
      'Equation ID: B1-007306\r\n' +
      '        LRU DIAGNOSTIC DATA\r\n';
    const result = decoder.decode({ label: 'H1', text });

    const fault = result.raw.maintenance.faults[0];
    expect(fault.status).toBe('FAILED/WIRING');
    expect(fault.time).toBeUndefined();
    expect(fault.description).toBe('LOW FAN SPEED');
    expect(result.remaining.text).toBe('B04\n07974\n99:99');
  });

  test('keeps the text of a one-digit cut ATA reference', () => {
    const text =
      '1-61 TEMPERATURE CONTROL\r\n' +
      ' LAVATORY FAN       B04\r\n' +
      '  FAILED/WIRING       07974  23:50\r\n' +
      'Equation ID: B1-007306\r\n' +
      '        LRU DIAGNOSTIC DATA\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.raw.maintenance.faults[0].ata).toBeUndefined();
    expect(result.remaining.text.split('\n')[0]).toBe('1-61');
  });
});
