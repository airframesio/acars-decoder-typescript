import { describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import fixtures from '../utils/testdata/agm-uplink-fixtures.json';

type Fixture = (typeof fixtures)[number];
const fx = (name: string): Fixture => {
  const f = fixtures.find((x) => x.name.startsWith(name));
  if (!f) throw new Error(name);
  return f;
};

describe('Label C1 D-ATIS and PDC', () => {
  const decoder = new MessageDecoder();
  const decode = (f: Fixture) =>
    decoder.decode({ label: f.label, text: f.text });

  test('Jetstar D-ATIS', () => {
    const r = decode(fx('Jetstar D-ATIS (enroute'));
    expect(r.decoded).toBe(true);
    expect(r.decoder.name).toBe('label-c1-atis-pdc');
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('D-ATIS');
    expect(r.raw).toMatchObject({
      ground_address: 'ATISAXS',
      day: 8,
      tail: 'VH-ZXA',
      atis_airport: 'YSSY',
      atis_type: 'enroute',
      atis_letter: 'N',
      atis_time: '0527',
    });
    expect(r.raw.text).toMatch(/^APCH: EXP INDEPENDENT VISUAL APCH\./);
    expect(r.raw.text).toMatch(/END OF ATIS N$/);
  });

  test('Qantas D-ATIS', () => {
    const r = decode(fx('Qantas D-ATIS with'));
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw).toMatchObject({
      flight_number: 'QF9734',
      message_sequence_number: '065I',
      atis_airport: 'YPPH',
      atis_letter: 'S',
      atis_time: '0532',
      // `FM TIME 0605 EXPECT RWY 21 FOR DEP, RWY 21 AND RWY 24 FOR
      // ARRIVALS` is for later.
      atis_landing_runways: ['03'],
      atis_approaches: [{ type: 'ILS', runway: '03' }],
    });
    expect(r.raw.atis_departure_runways).toBeUndefined();
    // Complete, but the header does not say it is an arrival ATIS.
    expect(r.raw.arrival_runway).toBeUndefined();
    expect(r.raw.text).not.toMatch(/END OF MESSAGE/);
  });

  test('a D-ATIS cut at 220 characters is partial', () => {
    const r = decode(fx('Qantas D-ATIS cut'));
    expect(r.formatted.description).toBe('D-ATIS');
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('Airservices PDC', () => {
    const r = decode(fx('Qantas PDC on the dash line'));
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.formatted.description).toBe('Pre-Departure Clearance');
    expect(r.raw).toMatchObject({
      pdc_format: 'australia',
      pdc_issued: '080515',
      clearance_end_of_message: false,
      callsign: 'QF9968',
      aircraft_type: 'A320',
      departure_icao: 'YPPH',
      arrival_icao: 'YANG',
      departure_time: '0600',
      clearance_via: 'AVNEX5',
      sid_name: 'AVNEX FIVE',
      clearance_route: 'AVNEX Y15 ESDEG Y60 TUSVA DCT GOKUP DCT',
      clearance_altitude: '5000',
      squawk: '7215',
      next_frequency: '118.700',
    });
  });

  test('Jetstar PDC with a runway', () => {
    const r = decode(fx('Jetstar PDC with runway'));
    expect(r.raw).toMatchObject({
      departure_runway: '34L',
      clearance_via: 'KADOM2',
      arrival_icao: 'YPAD',
    });
    expect(r.raw.sid_name).toBeUndefined();
  });

  test('FAA / NAV CANADA layout PDC', () => {
    const r = decode(fx('Jazz PDC'));
    expect(r.decoder.decodeLevel).toBe('full');
    expect(r.raw).toMatchObject({
      pdc_format: 'faa',
      callsign: 'JZA94',
      squawk: '2631',
      departure_icao: 'CYVR',
      arrival_icao: 'CYYC',
      aircraft_type: 'CRJ9',
      departure_time: '0610',
      filed_altitude: '370',
      clearance_route: 'DAPED PETLI MENBO Q983 NORET IGVEP7',
      clearance_via: 'FSR9',
      departure_runway: '08R',
      clearance_frequency: '121.4',
      pdc_identifier: '385V',
    });
  });

  test('a PDC cut before its route is partial', () => {
    const f = fx('Qantas PDC on the dash line');
    const r = decoder.decode({ label: 'C1', text: f.text.substring(0, 140) });
    expect(r.decoder.name).toBe('label-c1-atis-pdc');
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('a header with a bad clock gives no time and is partial', () => {
    const f = fx('Qantas PDC on the dash line');
    const r = decoder.decode({
      label: 'C1',
      text: f.text.replace('.SYDAXQF 080557', '.SYDAXQF 082560'),
    });
    expect(r.decoder.name).toBe('label-c1-atis-pdc');
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.raw.day).toBeUndefined();
    expect(r.raw.timestamp).toBeUndefined();
    expect(r.remaining.text).toBe('082560');
  });

  test('a PDC issue time that is not a clock stays unread', () => {
    const f = fx('Qantas PDC on the dash line');
    const r = decoder.decode({
      label: 'C1',
      text: f.text.replace('PDC 080515', 'PDC 089999'),
    });
    expect(r.decoder.decodeLevel).toBe('partial');
    expect(r.remaining.text).toBe('089999');
    expect(r.raw.pdc_issued).toBeUndefined();
    expect(r.raw.callsign).toBe('QF9968');
  });

  test('the dashed END OF MESSAGE trailer is flagged', () => {
    const r = decode(fx('Qantas PDC behind ACTUAL'));
    expect(r.raw.clearance_end_of_message).toBe(true);
    expect(r.raw.pdc_issued).toBe('080533');
    expect(r.raw.text).not.toMatch(/END OF MESSAGE/);
  });

  test('an FAA layout PDC cut after DESTINATION is partial', () => {
    const f = fx('Jazz PDC');
    const text = f.text.substring(
      0,
      f.text.indexOf('DESTINATION CYYC') + 'DESTINATION CYYC'.length,
    );
    const r = decoder.decode({ label: 'C1', text });
    expect(r.decoder.name).toBe('label-c1-atis-pdc');
    expect(r.raw).toMatchObject({
      arrival_icao: 'CYYC',
      clearance_route: 'DAPED PETLI MENBO Q983 NORET IGVEP7',
      clearance_end_of_message: false,
    });
    expect(r.raw.pdc_identifier).toBeUndefined();
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('notices are left to other plugins', () => {
    for (const name of ['JACARS notice', 'IFDS notice']) {
      expect(decode(fx(name)).decoder.name).not.toBe('label-c1-atis-pdc');
    }
  });
});

describe('Label HX undelivered uplink', () => {
  const decoder = new MessageDecoder();

  test('undelivered D-ATIS', () => {
    const f = fx('Undelivered D-ATIS');
    const r = decoder.decode({ label: f.label, text: f.text });
    expect(r.decoded).toBe(true);
    expect(r.decoder.name).toBe('label-hx-undelivered');
    expect(r.formatted.description).toBe('Undelivered Uplink: D-ATIS');
    expect(r.raw).toMatchObject({
      undelivered_label: 'A9',
      undelivered_code: 'IV2',
      undelivered_ground_address: 'BJSATYA',
      ground_address: 'BJSATYA',
      atis_airport: 'ZSSS',
      atis_type: 'arrival',
      atis_letter: 'T',
      atis_time: '0530',
    });
    // No CRC: the text was cut.
    expect(r.decoder.decodeLevel).toBe('partial');
  });

  test('other HX texts are untouched', () => {
    const r = decoder.decode({ label: 'HX', text: 'RA FMT 43 KJFK 1234' });
    expect(r.decoder.name).toBe('label-hx');
  });
});
