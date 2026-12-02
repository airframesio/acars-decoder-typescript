import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';

describe('Label H1 maintenance link', () => {
  const decoder = new MessageDecoder();

  test('decodes a real-time parameter request', () => {
    const text = '.BLVBOCR 010000\r\nCFD\r\nAN B-2437\r\n- #CFEM-FUEL-REAL\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-maintenance-link');
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('Maintenance Request');
    expect(result.raw.ground_address).toBe('BLVBOCR');
    expect(result.raw.day).toBe(1);
    expect(result.raw.tail).toBe('B-2437');
    expect(result.raw.maintenance_request).toEqual({
      ground_address: 'BLVBOCR',
      day: 1,
      time: '0000',
      destination: 'CFD',
      tail: 'B-2437',
      command: 'EM-FUEL-REAL',
      kind: 'real_time_parameters',
      system: 'FUEL',
    });
  });

  test('decodes an ACMS parameter request split into blocks', () => {
    const text =
      '.TLSOP7X 010007\n\tDFD\n\tAN JA09XJ/MA 459I\n\t- #DFRQP;TBS27050;DS1,1;' +
      'PATAT,FPFWS,ALT;PR6326.35240.116#1,2001.253- #DF0.164;:';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance_request).toMatchObject({
      ground_address: 'TLSOP7X',
      destination: 'DFD',
      tail: 'JA09XJ',
      msn: '459',
      kind: 'parameters',
      parameters: ['TAT', 'FPFWS', 'ALT'],
    });
    expect(result.remaining.text).toBe(
      'I;TBS27050;DS1,1;PR6326.35240.116#1,2001.2530.164',
    );
  });

  test('decodes a report request', () => {
    const text = '.BLVBOCR 010011\r\nDFD\r\nAN N315UA\r\n- #DFXRP B44 1';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.raw.maintenance_request).toMatchObject({
      kind: 'report',
      report: 'B44',
    });
    expect(result.remaining.text).toBe('1');
  });

  test('shows other commands as sent', () => {
    const text = '.BLVBOCR 010101\n\tCFD\n\tAN HL8735\n\t- #CFCFG422002';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.maintenance_request.command).toBe('CFG422002');
    expect(result.raw.maintenance_request.kind).toBeUndefined();
  });

  test('decodes a 747-8 CMC real-time parameter page', () => {
    const text =
      '/BLVBOCR.\r\n\n\n\n A RPT15 PG1  L-ELECTRICAL REAL\r\n' +
      ' B OE-LRI 30NOV26 2359 CHG1542 KJFK/KIAD 685-2270-012 GE-508 DC\r\n\r\n\r\n' +
      ' 1    2   0 115 115 115 115   0   2\r\n 2    0   0 400 400 400 400   0   0\r\n';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.formatted.description).toBe('Real-Time Parameters');
    expect(result.raw.tail).toBe('OE-LRI');
    expect(result.raw.flight_number).toBe('CHG1542');
    expect(result.raw.departure_icao).toBe('KJFK');
    expect(result.raw.arrival_icao).toBe('KIAD');
    expect(result.raw.message_timestamp).toBe(1796083140);
    expect(result.raw.maintenance).toEqual({
      family: 'cmc_parameters',
      report: 'RPT15',
      name: 'Real-Time Parameters: ELECTRICAL',
      part: 1,
      phase: 'DC',
    });
    expect(result.remaining.text).toBe(
      '685-2270-012\nGE-508\n1    2   0 115 115 115 115   0   2\n2    0   0 400 400 400 400   0   0',
    );
  });

  test('reads the tail after a dot', () => {
    const text =
      '/BLVBOCR.\r\n\n\n\n A RPT44  PG1  L-FLIGHT CONTROL REAL\r\n' +
      ' B .HL7624 01DEC26 0033 KAL233   PANC/KORD CMC-802 GE-805    IC\r\n';
    const result = decoder.decode({ label: 'H1', text });
    expect(result.raw.tail).toBe('HL7624');
    expect(result.raw.maintenance.name).toBe(
      'Real-Time Parameters: FLIGHT CONTROL',
    );
  });

  test('decodes a 717 fault list', () => {
    const text =
      '/BLVBOCR.\r\nACARS FAULT LIST (CURRENT LIST) PG 1 \r\n717   30NOV 1542 2968\r\n\r\n' +
      'CFDIU//30NOV//1449//6395//252//ATC-1//ATC-2\r\n\r\n' +
      'VIA-1//30NOV//1450//9451//250//DU-1 LOW BRIGHTNESS..\r\n' +
      'DU-6 LOW BRIGHTNESS..\r\n\r\nEND OF RPT';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.formatted.description).toBe('Fault List');
    expect(result.raw.day).toBe(30);
    expect(result.raw.month).toBe(11);
    const report = result.raw.maintenance;
    expect(report.family).toBe('fault_list');
    expect(report.aircraft_type).toBe('B717');
    expect(report.faults).toEqual([
      {
        kind: 'fault',
        description: 'ATC-1',
        reported_by: ['CFDIU'],
        date: '30NOV',
        time: '1449',
      },
      {
        kind: 'fault',
        description: 'ATC-2',
        reported_by: ['CFDIU'],
        date: '30NOV',
        time: '1449',
      },
      {
        kind: 'fault',
        description: 'DU-1 LOW BRIGHTNESS..',
        reported_by: ['VIA-1'],
        date: '30NOV',
        time: '1450',
      },
      {
        kind: 'fault',
        description: 'DU-6 LOW BRIGHTNESS..',
        reported_by: ['VIA-1'],
        date: '30NOV',
        time: '1450',
      },
    ]);
    expect(result.formatted.items).toContainEqual({
      type: 'fault',
      code: 'FAULT',
      label: 'Fault',
      value: 'DU-1 LOW BRIGHTNESS.. reported by VIA-1 at 1450',
    });
    expect(result.remaining.text).toBe('2968\n6395,252\n9451,250');
  });

  test('decodes a command acknowledgement', () => {
    const text = '/BLVBOCR.OK\r\nXCM 99 PMFAILC 40  \r\nAA  ';
    const result = decoder.decode({ label: 'H1', text });

    expect(result.decoded).toBe(true);
    expect(result.formatted.description).toBe(
      'Maintenance Command Acknowledged',
    );
    expect(result.raw.acknowledged_command).toBe('XCM 99 PMFAILC 40');
    expect(result.remaining.text).toBe('AA');
  });

  test('leaves other text starting with a dot or slash alone', () => {
    for (const text of ['.HELLO THERE', '/SOMETHING.ELSE\r\nTEXT']) {
      const result = decoder.decode({ label: 'H1', text });
      expect(result.decoder.name).not.toBe('label-h1-maintenance-link');
    }
  });
});
