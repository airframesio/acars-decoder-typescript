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
      value: 'Cruise',
    });
  });
});
