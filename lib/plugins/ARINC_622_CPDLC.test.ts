import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Arinc622Cpdlc } from './ARINC_622_CPDLC';

describe('ARINC 622 FANS-1/A CPDLC', () => {
  let decoder: MessageDecoder;
  let plugin: Arinc622Cpdlc;

  beforeEach(() => {
    decoder = new MessageDecoder();
    plugin = new Arinc622Cpdlc(decoder);
  });

  test('matches qualifiers', () => {
    expect(plugin.qualifiers()).toEqual({ labels: ['AA', 'BA', 'H1'] });
    expect(plugin.name).toBe('arinc622-cpdlc');
  });

  test('uplink with position, unit name and frequency (libacars guide example)', () => {
    const result = decoder.decode({
      label: 'AA',
      text: '/AKLCDYA.AT1.9V-SVG21D0755D84AD067448398722949A7521C8AB4A1C8EAB5CE393',
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.name).toBe('arinc622-cpdlc');
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('FANS-1/A CPDLC');
    expect(result.raw.ground_address).toBe('AKLCDYA');
    expect(result.raw.tail).toBe('9V-SVG');
    const cpdlc = result.raw.cpdlc!;
    expect(cpdlc).toMatchObject({
      v: 1,
      source: 'fans',
      direction: 'uplink',
      kind: 'message',
      facility: 'AKLCDYA',
      min: 3,
      timestamp: '20:07:21',
      crc_ok: true,
      complete: true,
    });
    expect(cpdlc.mrn).toBeUndefined();
    expect(cpdlc.elements).toEqual([
      {
        id: 'UM118',
        tag: 'uM118PositionICAOunitnameFrequency',
        label: 'AT [position] CONTACT [icaounitname] [frequency]',
        text: 'AT VANDA CONTACT CHRISTCHURCH CONTROL 128.100 MHz',
        values: {
          position: { fix: 'VANDA' },
          unit_name: { facility: 'CHRISTCHURCH', function: 'control' },
          frequency: { mhz: 128.1 },
        },
      },
    ]);
    expect(result.formatted.items).toContainEqual({
      type: 'cpdlc_element',
      code: 'UM118',
      label: 'UM118',
      value: 'AT VANDA CONTACT CHRISTCHURCH CONTROL 128.100 MHz',
    });
  });

  test('downlink position report with free text (libacars example)', () => {
    const result = decoder.decode({
      label: 'BA',
      text: '/MSTEC7X.AT1.VT-ANKA094D88C3D903BB465D0723053B2E5123CFA53279400014B0894A2C6A73CBD8F52447AF1244CB4C9B94600089D65C84314892694587510528B1A9CF41169D440C1AB36A08B42',
    });
    expect(result.decoder.decodeLevel).toBe('full');
    const cpdlc = result.raw.cpdlc!;
    expect(cpdlc.direction).toBe('downlink');
    expect(cpdlc.elements.map((e) => e.id)).toEqual(['DM48', 'DM67']);
    expect(cpdlc.elements[0].values.position_report).toEqual({
      position: { lat: 52.67833, lon: 7.23333 },
      time: { hh: 5, mm: 14 },
      altitude: { fl: 400 },
      next_fix: { fix: 'GORLO', deg: 161, nm: 0.5 },
      next_fix_eta: { hh: 5, mm: 33 },
      next_next_fix: { fix: 'REFSO' },
      destination_eta: { hh: 5, mm: 59 },
      temperature: { temperature_c: -50 },
      winds: { wind_direction: 330, wind_speed: { kt: 35 } },
      speed: { mach: 0.84 },
      reported_waypoint_position: { fix: 'HLZ27', deg: 164, nm: 0.2 },
      reported_waypoint_time: { hh: 4, mm: 58 },
      reported_waypoint_altitude: { fl: 400 },
    });
    expect(cpdlc.elements[0].text).toContain("52°40.7'N 7°14.0'E");
    expect(cpdlc.elements[1].values).toEqual({
      free_text: 'DIRECT REFSO EST 0535',
    });
  });

  test('climb clearance with two elements', () => {
    const result = decoder.decode({
      label: 'AA',
      text: '/NYCODYA.AT1.PH-TFME208239514CB910397203565',
    });
    const cpdlc = result.raw.cpdlc!;
    expect(cpdlc.min).toBe(4);
    expect(cpdlc.mrn).toBe(4);
    expect(cpdlc.text).toBe('CLIMB TO AND MAINTAIN FL400, REPORT LEVEL FL400');
    expect(cpdlc.elements.map((e) => [e.id, e.values])).toEqual([
      ['UM20', { altitude: { fl: 400 } }],
      ['UM129', { altitude: { fl: 400 } }],
    ]);
  });

  test('connect request names the facility', () => {
    const result = decoder.decode({
      label: 'AA',
      text: '/ABJCAYA.CR1.N199512023A268E2499326F934',
    });
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe('FANS-1/A CPDLC Connect Request');
    const cpdlc = result.raw.cpdlc!;
    expect(cpdlc.kind).toBe('connect_request');
    expect(cpdlc.direction).toBe('uplink');
    expect(cpdlc.tail).toBe('N19951');
    expect(cpdlc.elements[0]).toMatchObject({
      id: 'UM163',
      text: 'DIII LABEL B',
      values: { facility_designation: 'DIII', tp4_table: 'labelB' },
    });
  });

  test('H1 connect request is an uplink', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'USADCXA.CR1.N858DZ2050F1E8E5D5A7064463',
    });
    expect(result.raw.cpdlc).toMatchObject({
      direction: 'uplink',
      kind: 'connect_request',
      text: 'KUSA LABEL B',
    });
  });

  test('connect confirm carries the version number', () => {
    const result = decoder.decode({
      label: 'BA',
      text: '/USADCXA.CC1.N935JB600145D3491002E2',
    });
    expect(result.raw.cpdlc).toMatchObject({
      direction: 'downlink',
      kind: 'connect_confirm',
      min: 0,
      mrn: 0,
      timestamp: '20:23:19',
    });
    expect(result.raw.cpdlc!.elements[0]).toMatchObject({
      id: 'DM73',
      values: { version_number: 1 },
    });
  });

  test('disconnect without a message is fully decoded', () => {
    const result = decoder.decode({
      label: 'BA',
      text: '/USADCXA.DR1.N588AT7270',
    });
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.formatted.description).toBe(
      'FANS-1/A CPDLC Disconnect Request',
    );
    expect(result.raw.cpdlc).toMatchObject({
      kind: 'disconnect',
      direction: 'downlink',
      elements: [],
      complete: true,
    });
  });

  test('uplink disconnect with an error element', () => {
    const result = decoder.decode({
      label: 'AA',
      text: '/BOMCBYA.DR1RPC878201CF9CD83E\r\n',
    });
    expect(result.raw.cpdlc).toMatchObject({
      kind: 'disconnect',
      direction: 'uplink',
      tail: 'RPC8782',
      text: 'ERROR COMMANDED TERMINATION',
    });
  });

  test('BA downlink WILCO', () => {
    const result = decoder.decode({
      label: 'BA',
      text: '/USADCXA.AT1.N872CB6A96B8E600EE01',
    });
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.raw.cpdlc).toMatchObject({
      direction: 'downlink',
      min: 21,
      mrn: 11,
      timestamp: '11:35:38',
      text: 'WILCO',
    });
    expect(result.raw.cpdlc!.ambiguous).toBeUndefined();
  });

  test('H1 payloads that read the same both ways are ambiguous', () => {
    // DM0 WILCO and UM0 UNABLE are the same bits.
    const wilco = decoder.decode({
      label: 'H1',
      text: 'USADCXA.AT1.N872CB6A96B8E600EE01',
    });
    expect(wilco.decoder.decodeLevel).toBe('partial');
    expect(wilco.remaining.text).toBe('6A96B8E600');
    expect(wilco.raw.cpdlc).toMatchObject({
      direction: 'downlink',
      text: 'WILCO',
      ambiguous: true,
      alternative: { direction: 'uplink', text: 'UNABLE', min: 21, mrn: 11 },
    });
    expect(wilco.formatted.items).toContainEqual({
      type: 'cpdlc_alternative',
      code: 'ALT',
      label: 'Alternative reading',
      value: 'uplink: UNABLE',
    });
    // DM37 LEVEL FL350 is also UM37 EXPEDITE DESCENT TO FL350.
    const level = decoder.decode({
      label: 'H1',
      text: 'USADCXA.AT1.N872CB0192E500BC0F',
    });
    expect(level.decoder.decodeLevel).toBe('partial');
    expect(level.raw.cpdlc).toMatchObject({
      text: 'LEVEL FL350',
      ambiguous: true,
      alternative: { text: 'EXPEDITE DESCENT TO FL350' },
    });
  });

  test('H1 uplink is found when only that direction decodes', () => {
    const result = decoder.decode({
      label: 'H1',
      text: 'SOUCAYA.AT1.N580UP22C014D28D2E7CB06E1B',
    });
    expect(result.raw.cpdlc).toMatchObject({
      direction: 'uplink',
      text: 'PROCEED DIRECT TO KOK',
    });
    expect(result.raw.cpdlc!.elements[0].values).toEqual({
      position: { navaid: 'KOK' },
    });
  });

  test('route clearances use the route-plans shape', () => {
    // Encoded from the schema; xng and event-digger decode the same vectors.
    const um80 = decoder.decode({
      label: 'AA',
      text: '/NYCODYA.AT1.N123AB263822543EA972A34B8B1E64C78D62458B6AD3590A2D4A915A44853A73182142428B52A458E73164CCD90009425969362D293505900F08A0C287161448B192BACE8352081B30011E003680022800407611',
    });
    expect(um80.decoder.decodeLevel).toBe('full');
    const rc = um80.raw.cpdlc!.elements[0].values.route_clearance as Record<
      string,
      unknown
    >;
    expect(rc).toMatchObject({
      departure_airport: 'KJFK',
      destination_airport: 'EGLL',
      departure_runway: '31L',
      departure_procedure: { name: 'DEEZZ5', transition: 'BETTE' },
      arrival_runway: '27R',
      arrival_procedure: { name: 'BNN1A' },
    });
    expect(rc.route).toEqual([
      { fix: 'BETTE' },
      { airway: 'N123' },
      { lat: 50, lon: -40.5 },
      { fix: 'MERIT', deg: 90, nm: 12 },
      {
        place_bearings: [
          { fix: 'ABC', deg: 45, true: true },
          { fix: 'DEF', deg: 300 },
        ],
      },
      {
        track: 'NATA',
        points: [
          { lat: 51, lon: -30 },
          { lat: 52, lon: -20 },
        ],
      },
    ]);

    const um79 = decoder.decode({
      label: 'AA',
      text: '/NYCODYA.AT1.N123AB06A789327CDA72406545CB9023294FA732CD48F6A300D8A53772326C',
    });
    expect(um79.raw.cpdlc!.text).toBe(
      "CLEARED TO LOMSI VIA Airway intercept Q99, Route ROSLY 41°12.3'N 70°0.6'W J79",
    );
    expect(um79.raw.cpdlc!.elements[0].values).toEqual({
      position: { fix: 'LOMSI' },
      route_clearance: {
        airway_intercept: 'Q99',
        route: [{ fix: 'ROSLY', lat: 41.205, lon: -70.01 }, { airway: 'J79' }],
        text: "Airway intercept Q99, Route ROSLY 41°12.3'N 70°0.6'W J79",
      },
    });
  });

  test('H1 downlinks with a #M1B sublabel', () => {
    for (const text of [
      '#M1BUSADCXA.CC1.N935JB600145D3491002E2',
      '#M1B/USADCXA.CC1.N935JB600145D3491002E2',
    ]) {
      const result = decoder.decode({ label: 'H1', text });
      expect(result.decoder.name).toBe('arinc622-cpdlc');
      expect(result.decoder.decodeLevel).toBe('full');
      expect(result.raw.cpdlc).toMatchObject({
        kind: 'connect_confirm',
        direction: 'downlink',
        facility: 'USADCXA',
      });
    }
  });

  test('bad CRC decodes but is partial', () => {
    const result = decoder.decode({
      label: 'AA',
      text: '/NYCODYA.AT1.PH-TFME208239514CB910397203566',
    });
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.cpdlc).toMatchObject({ crc_ok: false, complete: true });
    expect(result.remaining.text).toBe('E208239514CB91039720');
    expect(result.formatted.items).toContainEqual(
      expect.objectContaining({ type: 'cpdlc_crc', code: 'CRC' }),
    );
  });

  test('an empty payload is complete only for a disconnect', () => {
    for (const text of ['/NYCODYA.AT1.N1234570FF', '/NYCODYA.CR1.N12345F4FD']) {
      const result = decoder.decode({ label: 'AA', text });
      expect(result.raw.cpdlc).toMatchObject({ crc_ok: true, complete: false });
      expect(result.decoder.decodeLevel).toBe('partial');
    }
  });

  test('values outside the legal range stop the decode', () => {
    // Heading 512 (1..360) and hour 31 (0..23) fit the bits but are not legal.
    const heading = decoder.decode({
      label: 'AA',
      text: '/KZNYCYA.AT1.N123AB03AF03FEDB15',
    });
    expect(heading.decoder.decodeLevel).toBe('partial');
    expect(heading.raw.cpdlc!.elements).toEqual([]);
    const hour = decoder.decode({
      label: 'BA',
      text: '/KZNYCYA.AT1.N123AB23FC000000FED4',
    });
    expect(hour.decoder.decodeLevel).toBe('partial');
    expect(hour.raw.cpdlc!.complete).toBe(false);
  });

  test.each([
    [
      '/KZNYCYA.AT1.N123AB0399090A7C2A95725995408EEC',
      'CROSS BOBTU BETWEEN FL330 AND FL370',
      {
        position: { fix: 'BOBTU' },
        altitude: { fl: 330 },
        altitude_2: { fl: 370 },
      },
    ],
    [
      '/KZNYCYA.AT1.N123AB039B297320D8600D78EBBA',
      'CROSS KLAX BETWEEN 12:00 AND 13:30',
      {
        position: { airport: 'KLAX' },
        time: { hh: 12, mm: 0 },
        time_2: { hh: 13, mm: 30 },
      },
    ],
    [
      '/KZNYCYA.AT1.N123AB03B3A4512150A31C',
      'AT 09:05 EXPECT 250 kts TO 280 kts',
      { time: { hh: 9, mm: 5 }, speed: { kt: 250 }, speed_2: { kt: 280 } },
    ],
    [
      '/KZNYCYA.AT1.N123AB03B409362D29353475407F57',
      'AT MERIT EXPECT M0.78 TO M0.82',
      {
        position: { fix: 'MERIT' },
        speed: { mach: 0.78 },
        speed_2: { mach: 0.82 },
      },
    ],
    [
      '/KZNYCYA.AT1.N123AB03B4E348545C10AB',
      'AT FL240 EXPECT 280 kts TO 300 kts',
      { altitude: { fl: 240 }, speed: { kt: 280 }, speed_2: { kt: 300 } },
    ],
  ])('a pair of values fills both brackets (%s)', (text, sentence, values) => {
    const result = decoder.decode({ label: 'AA', text });
    expect(result.decoder.decodeLevel).toBe('full');
    expect(result.raw.cpdlc!.text).toBe(sentence);
    expect(result.raw.cpdlc!.elements[0].values).toEqual(values);
  });

  test('a message cut short keeps what decodes and the payload', () => {
    const result = decoder.decode({
      label: 'BA',
      text: '/MSTEC7X.AT1.VT-ANKA094D88C3D903BB465D0723053B2E5123CFA5327940001',
    });
    expect(result.decoded).toBe(true);
    expect(result.decoder.decodeLevel).toBe('partial');
    expect(result.raw.cpdlc!.complete).toBe(false);
    expect(result.remaining.text).toBeDefined();
  });

  test('ignores text that is not CPDLC', () => {
    const result = plugin.decode({
      label: 'H1',
      text: 'POSN 4737.2N 12218.1W',
    });
    expect(result.decoded).toBe(false);
    const adsc = plugin.decode({
      label: 'BA',
      text: '/BOMASAI.ADS.VT-ANB072501A070A988CA73248F0E5DC10200000F5EE1ABC000102B885E0A19F5',
    });
    expect(adsc.decoded).toBe(false);
  });
});
