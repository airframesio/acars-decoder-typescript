import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { parseAirbusPostFlight } from '../utils/maintenance';

// Airbus post-flight reports (H1 MPF), the same texts as
// microservice-event-digger pkg/maintenance/post_flight_test.go.
const A321 =
  'MPF/               /AN.N562UW/FIAAL792D   /DM261207204900/DAKSEA/DSKPHL/WN26120722200027000006F/CTL\r,26120722210030310006ANTI ICE STBY PITOT\r,26120723020032000006L/G SHOCK ABSORBER FAULT\r,26120723020022000006AUTO FLT AP OFF\r,26120723020022000006AUTO FLT A/THR OFF\r,26120723390030310006ANTI ICE STBY PITOT\r/FR26120720490028460002FUEL LEVEL SENSINGFLSCU2 9QJ\r/IDFUEL\r/FR26120720500034530002NO ADF 1 DATA\r/IDCFDS\r/FR26120720590034120002ADIRU1(1FP1) IR BUS/WXR1(1SQ1)\r/IDRADAR 1\r/FR26120722200032310006CHECK LGCIU2 DISC INPUTS\r/IDEFCS 1\r,PHC 3\r,EFCS 2\r,AFS 1\r/FR26120722210032310006N LG EXTPROX SNSR(25GA)TGT POS\r/IDLGCIU 2\r,PHC 3\r,EFCS 2\r,AFS 1\r/FR26120723020032310006CHECK LGCIU1 DISC INPUTS\r/IDEFCS 1\r,EFCS 2\r,AFS 1\r/FR26120723020032210006N LG SHOCK ABSORBER(2526GM)\r/IDLGCIU 1\r/FR26120723020032210006N LG SHOCK ABSORBER(2526GM)\r/IDLGCIU 2\r ';

describe('Airbus post-flight report (MPF)', () => {
  test('reads every warning and failure of the flight', () => {
    const r = parseAirbusPostFlight(A321)!;
    expect(r).not.toBeNull();
    expect([r.tail, r.flight, r.departure, r.arrival]).toEqual([
      'N562UW',
      'AAL792D',
      'KSEA',
      'KPHL',
    ]);
    expect(r.start).toBe(Date.UTC(2026, 11, 7, 20, 49) / 1000);
    const faults = r.report.faults!;
    expect(faults).toHaveLength(14);
    expect(faults[2]).toMatchObject({
      kind: 'warning',
      description: 'L/G SHOCK ABSORBER FAULT',
      ata: '32-00-00',
      flight_phase: 6,
      timestamp: Date.UTC(2026, 11, 7, 23, 2) / 1000,
    });
    expect(faults[4].description).toBe('AUTO FLT A/THR OFF');
    expect(faults[10]).toMatchObject({
      kind: 'failure',
      description: 'N LG EXTPROX SNSR(25GA)TGT POS',
      ata: '32-31-00',
      reported_by: ['LGCIU 2', 'PHC 3', 'EFCS 2', 'AFS 1'],
    });
    expect(faults[6].flight_phase).toBe(2);
    expect(faults[8].description).toBe('ADIRU1(1FP1) IR BUS/WXR1(1SQ1)');
    expect(r.unparsed).toEqual([]);
  });

  test('keeps commas and slashes in fault texts', () => {
    const r = parseAirbusPostFlight(
      'MPF/               /AN.N182UW/FIAAL9794   /DM261207233600/DAKSEA/DSKPHL/WN26120801280077000006ENG 1 SHUT DOWN\r,26120801280028000006FUEL ENG 1 LP VALVE OPEN\r/FR26120801280076120006MASTER LEVER, HMU  ENG1B\r/IDEIU1FADEC\r/FR26120801300073250006CHECK ECB(59KD)/EIU CIRCUIT OR EIU2\r/IDEIU2FADEC\r  ',
    )!;
    const faults = r.report.faults!;
    expect(faults).toHaveLength(4);
    expect(faults[2].description).toBe('MASTER LEVER, HMU ENG1B');
    expect(faults[3]).toMatchObject({
      description: 'CHECK ECB(59KD)/EIU CIRCUIT OR EIU2',
      ata: '73-25-00',
      reported_by: ['EIU2FADEC'],
    });
  });

  test('leaves out a record cut at the end of the first block', () => {
    const head =
      'MPF/               /AN.N562UW/FIAAL792D   /DM261207204900/DAKSEA/DSKPHL/WN26120722200027000006F/CTL\r,26120722210030310006ANTI ICE STBY PITOT\r';
    let r = parseAirbusPostFlight(
      head +
        ',26120723020032000006L/G SHOCK ABSORBER FAULT\r,261207230200220000',
    )!;
    expect(r.report.faults).toHaveLength(3);
    expect(r.unparsed).toEqual([',261207230200220000']);
    r = parseAirbusPostFlight(head.replace('PITOT\r', 'PI'))!;
    expect(r.report.faults).toHaveLength(1);
    expect(r.unparsed).toEqual([',26120722210030310006ANTI ICE STBY PI']);
    const result = new MessageDecoder().decode({
      label: 'H1',
      text: head.replace('PITOT\r', 'PI'),
    });
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.remaining.text).toContain('ANTI ICE STBY PI');
  });

  test('reads records ended by LF, CRLF or LFCR', () => {
    const head =
      'MPF/               /AN.N562UW/FIAAL792D   /DM261207204900/DAKSEA/DSKPHL/WN26120722200027000006F/CTL';
    // One fault ending in LF.
    let r = parseAirbusPostFlight(head + '\n')!;
    expect(r.report.faults).toHaveLength(1);
    expect(r.unparsed).toEqual([]);
    // Two faults separated by LF.
    r = parseAirbusPostFlight(
      head + '\n,26120722210030310006ANTI ICE STBY PITOT\n',
    )!;
    expect(r.report.faults!.map((f) => f.description)).toEqual([
      'F/CTL',
      'ANTI ICE STBY PITOT',
    ]);
    // A good fault ending CRLF, then a torn head.
    r = parseAirbusPostFlight(head + '\r\n,261207230200220000')!;
    expect(r.report.faults).toHaveLength(1);
    expect(r.unparsed).toEqual([',261207230200220000']);
    // The long report with LF breaks and a torn head: the tear is not a
    // reporting system.
    r = parseAirbusPostFlight(
      A321.replace(/\r/g, '\n').trimEnd() + '\n,261207230200220000',
    )!;
    expect(r.report.faults).toHaveLength(14);
    expect(r.report.faults![13].reported_by).toEqual(['LGCIU 2']);
    expect(r.unparsed).toEqual([',261207230200220000']);
  });

  test('keeps unread digits, impossible dates and odd airports', () => {
    let r = parseAirbusPostFlight(
      'MPF/               /AN.N562UW/FIAAL792D   /DM261132204900/DASEA/DSSFO/WN26120722200027000099F/CTL\r',
    )!;
    expect(r.report.faults).toHaveLength(1);
    expect(r.report.faults![0].flight_phase).toBeUndefined();
    expect(r.unparsed).toEqual(['DM261132204900', '99']);
    const result = new MessageDecoder().decode({
      label: 'H1',
      text: 'MPF/               /AN.N562UW/FIAAL792D   /DM261207204900/DASEA/DSSFO/WN26120722200027000006F/CTL\r',
    });
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.raw.departure_iata).toBe('SEA');
    expect(result.raw.arrival_iata).toBe('SFO');
    expect(result.raw.departure_icao).toBeUndefined();
  });

  test('a report whose only record was cut still reads the header', () => {
    const text =
      'MPF/               /AN.N562UW/FIAAL792D   /DM261207204900/DAKSEA/DSKPHL/WN26120722200027000006F/CT';
    const r = parseAirbusPostFlight(text)!;
    expect(r.report.faults).toEqual([]);
    expect(r.unparsed).toEqual(['/WN26120722200027000006F/CT']);
    const result = new MessageDecoder().decode({ label: 'H1', text });
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.tail).toBe('N562UW');
  });

  test('a report cut before its first record head stays partial', () => {
    const text =
      'MPF/               /AN.N562UW/FIAAL792D   /DM261207204900/DAKSEA/DSKPHL/WN2612072220';
    const r = parseAirbusPostFlight(text)!;
    expect(r.report.faults).toEqual([]);
    expect(r.unparsed).toEqual(['/WN2612072220']);
    const result = new MessageDecoder().decode({ label: 'H1', text });
    expect(result.decoder.decodeLevel).toBe('partial');
  });

  test('formats each fault with its phase and full time', () => {
    const result = new MessageDecoder().decode({ label: 'H1', text: A321 });
    const first = result.formatted.items.find((i) => i.code === 'WRN')!;
    expect(first.value).toBe(
      'ATA 27-00-00 Flight Controls F/CTL in phase 6 (In Flight) at 2026-12-07 22:20:00',
    );
  });

  test('decodes behind a #CFB sublabel', () => {
    const result = new MessageDecoder().decode({
      label: 'H1',
      text: '#CFB' + A321,
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-dfb-label-h1-maintenance');
    expect(result.raw.maintenance.faults).toHaveLength(14);
  });

  test('decodes through the message decoder', () => {
    const decoder = new MessageDecoder();
    const result = decoder.decode({ label: 'H1', text: A321 });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('label-h1-maintenance');
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('Post Flight Report');
    expect(result.raw.tail).toBe('N562UW');
    expect(result.raw.flight_number).toBe('AAL792D');
    expect(result.raw.departure_icao).toBe('KSEA');
    expect(result.raw.arrival_icao).toBe('KPHL');
    expect(result.raw.maintenance.family).toBe('airbus_pfr');
    const items = result.formatted.items.filter((i) =>
      ['WRN', 'FLR'].includes(i.code),
    );
    expect(items).toHaveLength(14);
    expect(items[0]).toMatchObject({ code: 'WRN', label: 'Warning' });
    expect(items[13].label).toBe('Failure');
  });

  test('flight phase on live warnings', () => {
    const decoder = new MessageDecoder();
    const result = decoder.decode({
      label: 'H1',
      text: 'WRN/WN24030400580028000006FUEL L TK PUMP 1 2 LO PR ',
    });
    expect(result.raw.flight_phase).toBe('06');
    expect(result.formatted.items.at(-1)).toMatchObject({
      code: 'PHASE',
      value: 'In Flight',
    });
  });
});
