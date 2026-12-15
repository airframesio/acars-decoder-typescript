import { beforeEach, describe, expect, test } from '@jest/globals';
import { MessageDecoder } from '../MessageDecoder';
import { Label_5Z_Slash } from './Label_5Z_Slash';

describe('Label 5Z', () => {
  let plugin: Label_5Z_Slash;
  const message = { label: '5Z', text: '' };

  beforeEach(() => {
    const decoder = new MessageDecoder();
    plugin = new Label_5Z_Slash(decoder);
  });

  test('/ matches qualifiers', () => {
    expect(plugin.decode).toBeDefined();
    expect(plugin.name).toBe('label-5z-slash');
    expect(plugin.qualifiers).toBeDefined();
    expect(plugin.qualifiers()).toEqual({
      labels: ['5Z'],
      preambles: ['/'],
    });
  });

  test('/TXT', () => {
    message.text = '/TXT\r\nDID U GET THE TIMES';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.airline).toBeUndefined();
    expect(decodeResult.raw.text).toBe('DID U GET THE TIMES');
    expect(decodeResult.formatted.items.length).toBe(1);
    expect(decodeResult.formatted.items[0].label).toBe('Text Message');
    expect(decodeResult.formatted.items[0].value).toBe('DID U GET THE TIMES');
  });

  test('/B3 variant 1', () => {
    message.text = '/B3 ATLIAD 14 R1C G1273';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.airline).toBe('United Airlines');
    expect(decodeResult.raw.message_type).toBe('B3');
    expect(decodeResult.raw.day).toBe(14);
    expect(decodeResult.raw.departure_iata).toBe('ATL');
    expect(decodeResult.raw.arrival_iata).toBe('IAD');
    expect(decodeResult.raw.arrival_runway).toBe('1C');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[0].label).toBe('Airline');
    expect(decodeResult.formatted.items[0].value).toBe('United Airlines');
    expect(decodeResult.formatted.items[1].label).toBe('Message Type');
    expect(decodeResult.formatted.items[1].value).toBe(
      'Request Departure Clearance (B3)',
    );
    expect(decodeResult.formatted.items[2].label).toBe('Origin');
    expect(decodeResult.formatted.items[2].value).toBe('ATL');
    expect(decodeResult.formatted.items[3].label).toBe('Destination');
    expect(decodeResult.formatted.items[3].value).toBe('IAD');
    expect(decodeResult.formatted.items[4].label).toBe('Arrival Runway');
    expect(decodeResult.formatted.items[4].value).toBe('1C');
    expect(decodeResult.remaining.text).toBe('G1273');
  });

  test('/B3 variant 2', () => {
    message.text = '/B3 DCAORD 14 R27C';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.airline).toBe('United Airlines');
    expect(decodeResult.raw.message_type).toBe('B3');
    expect(decodeResult.raw.day).toBe(14);
    expect(decodeResult.raw.departure_iata).toBe('DCA');
    expect(decodeResult.raw.arrival_iata).toBe('ORD');
    expect(decodeResult.raw.arrival_runway).toBe('27C');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[0].label).toBe('Airline');
    expect(decodeResult.formatted.items[0].value).toBe('United Airlines');
    expect(decodeResult.formatted.items[1].label).toBe('Message Type');
    expect(decodeResult.formatted.items[1].value).toBe(
      'Request Departure Clearance (B3)',
    );
    expect(decodeResult.formatted.items[2].label).toBe('Origin');
    expect(decodeResult.formatted.items[2].value).toBe('DCA');
    expect(decodeResult.formatted.items[3].label).toBe('Destination');
    expect(decodeResult.formatted.items[3].value).toBe('ORD');
    expect(decodeResult.formatted.items[4].label).toBe('Arrival Runway');
    expect(decodeResult.formatted.items[4].value).toBe('27C');
  });

  test('/B6 landing data request', () => {
    message.text =
      '/B6 LDG DATA REQ   / KEWR KORD 30 223441 KORD R27C/---- F30 G1481';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.message_type).toBe('B6');
    expect(decodeResult.raw.departure_icao).toBe('KEWR');
    expect(decodeResult.raw.arrival_icao).toBe('KORD');
    expect(decodeResult.raw.day).toBe(30);
    expect(decodeResult.raw.message_timestamp).toBe(22 * 3600 + 34 * 60 + 41);
    expect(decodeResult.raw.landing_icao).toBe('KORD');
    expect(decodeResult.raw.arrival_runway).toBe('27C');
    expect(decodeResult.formatted.items[1].value).toBe(
      'Request Landing Data (B6)',
    );
    expect(decodeResult.remaining.text).toBe('---- F30 G1481');
  });

  test('/B6 landing data request with a short runway', () => {
    message.text =
      '/B6 LDG DATA REQ   / KAUS KIAD 30 205219 KIAD R1L /---- G1590';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.raw.arrival_runway).toBe('1L');
    expect(decodeResult.raw.landing_icao).toBe('KIAD');
  });

  test('/B6 short landing data request', () => {
    message.text = '/B6 ORDIAD IAD R01R F3';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.departure_iata).toBe('ORD');
    expect(decodeResult.raw.arrival_iata).toBe('IAD');
    expect(decodeResult.raw.arrival_runway).toBe('01R');
    expect(decodeResult.remaining.text).toBe('F3');

    message.text = '/B6 MEXSFO SFO R28L';
    const full = plugin.decode(message);
    expect(full.decoder.decodeLevel).toBe('full');
    expect(full.raw.arrival_runway).toBe('28L');
  });

  test('/B6 other than a landing data request is not decoded', () => {
    message.text = '/B6 OTHER / KEWR';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
  });

  test('/B6 landing data request without its fields is not decoded', () => {
    message.text = '/B6 LDG DATA REQ';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(false);
  });

  test('/B6 landing data request with an invalid day keeps the fields', () => {
    message.text =
      '/B6 LDG DATA REQ   / KEWR KORD 45 223441 KORD R27C/---- F30 G1481';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.day).toBeUndefined();
    expect(decodeResult.raw.departure_icao).toBeUndefined();
  });

  test('/B3 request without its fields is not decoded', () => {
    message.text = '/B3 TO DATA REQ    ';
    const decodeResult = plugin.decode(message);
    expect(decodeResult.decoded).toBe(false);
  });

  test('/B3 request', () => {
    message.text =
      '/B3 TO DATA REQ    / KIAH KBOS 14 152532 R4R /---- BOPT/OFF C0.000/1 LNO  G1600';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.airline).toBe('United Airlines');
    expect(decodeResult.raw.message_type).toBe('B3');
    expect(decodeResult.raw.day).toBe(14);
    expect(decodeResult.raw.message_timestamp).toBe(55532);
    expect(decodeResult.raw.departure_icao).toBe('KIAH');
    expect(decodeResult.raw.arrival_icao).toBe('KBOS');
    expect(decodeResult.raw.arrival_runway).toBe('4R');
    expect(decodeResult.formatted.items.length).toBe(6);
    expect(decodeResult.formatted.items[0].label).toBe('Airline');
    expect(decodeResult.formatted.items[0].value).toBe('United Airlines');
    expect(decodeResult.formatted.items[1].label).toBe('Message Type');
    expect(decodeResult.formatted.items[1].value).toBe(
      'Request Departure Clearance (B3)',
    );
    expect(decodeResult.formatted.items[2].label).toBe('Origin');
    expect(decodeResult.formatted.items[2].value).toBe('KIAH');
    expect(decodeResult.formatted.items[3].label).toBe('Destination');
    expect(decodeResult.formatted.items[3].value).toBe('KBOS');
    expect(decodeResult.formatted.items[4].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[4].value).toBe('15:25:32');
    expect(decodeResult.formatted.items[5].label).toBe('Arrival Runway');
    expect(decodeResult.formatted.items[5].value).toBe('4R');
    expect(decodeResult.remaining.text).toBe(
      '---- BOPT/OFF C0.000/1 LNO  G1600',
    );
  });

  test('/ET variant 1', () => {
    // https://app.airframes.io/messages/3459203875
    message.text = '/ET EXP TIME       / KEWR KBNA 20 122559/EON 1336 AUTO';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.airline).toBe('United Airlines');
    expect(decodeResult.raw.message_timestamp).toBe(44759);
    expect(decodeResult.raw.day).toBe(20);
    expect(decodeResult.raw.departure_icao).toBe('KEWR');
    expect(decodeResult.raw.arrival_icao).toBe('KBNA');
    expect(decodeResult.raw.eta_time).toBe(48960);
    expect(decodeResult.formatted.items.length).toBe(6);
    expect(decodeResult.formatted.items[2].label).toBe('Origin');
    expect(decodeResult.formatted.items[2].value).toBe('KEWR');
    expect(decodeResult.formatted.items[3].label).toBe('Destination');
    expect(decodeResult.formatted.items[3].value).toBe('KBNA');
    expect(decodeResult.formatted.items[4].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[4].value).toBe('12:25:59');
    expect(decodeResult.formatted.items[5].label).toBe(
      'Estimated Time of Arrival',
    );
    expect(decodeResult.formatted.items[5].value).toBe('13:36:00');

    expect(decodeResult.remaining.text).toBe('AUTO');
  });

  test('/C3 variant1', () => {
    message.text = '/C3 IADDFW';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.raw.airline).toBe('United Airlines');
    expect(decodeResult.raw.departure_iata).toBe('IAD');
    expect(decodeResult.raw.arrival_iata).toBe('DFW');
    expect(decodeResult.formatted.items.length).toBe(4);
    expect(decodeResult.formatted.items[0].label).toBe('Airline');
    expect(decodeResult.formatted.items[0].value).toBe('United Airlines');
    expect(decodeResult.formatted.items[1].label).toBe('Message Type');
    expect(decodeResult.formatted.items[1].value).toBe('Off Message (C3)');
    expect(decodeResult.formatted.items[2].label).toBe('Origin');
    expect(decodeResult.formatted.items[2].value).toBe('IAD');
    expect(decodeResult.formatted.items[3].label).toBe('Destination');
    expect(decodeResult.formatted.items[3].value).toBe('DFW');
  });

  test('/C3 Request', () => {
    message.text =
      '/C3 GATE REQ       / KBNA KEWR 22 115400 0554 ---- ---- ---- ----';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('partial');
    expect(decodeResult.raw.airline).toBe('United Airlines');
    expect(decodeResult.raw.message_timestamp).toBe(42840);
    expect(decodeResult.raw.day).toBe(22);
    expect(decodeResult.raw.departure_icao).toBe('KBNA');
    expect(decodeResult.raw.arrival_icao).toBe('KEWR');
    expect(decodeResult.formatted.items.length).toBe(5);
    expect(decodeResult.formatted.items[0].label).toBe('Airline');
    expect(decodeResult.formatted.items[0].value).toBe('United Airlines');
    expect(decodeResult.formatted.items[1].label).toBe('Message Type');
    expect(decodeResult.formatted.items[1].value).toBe('Off Message (C3)');
    expect(decodeResult.formatted.items[2].label).toBe('Origin');
    expect(decodeResult.formatted.items[2].value).toBe('KBNA');
    expect(decodeResult.formatted.items[3].label).toBe('Destination');
    expect(decodeResult.formatted.items[3].value).toBe('KEWR');
    expect(decodeResult.formatted.items[4].label).toBe('Message Timestamp');
    expect(decodeResult.formatted.items[4].value).toBe('11:54:00');

    expect(decodeResult.remaining.text).toBe('0554 ---- ---- ---- ----');
  });

  test('/ does not decode invalid', () => {
    message.text = '/ Bogus message';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(false);
    expect(decodeResult.decoder.decodeLevel).toBe('none');
    expect(decodeResult.remaining.text).toBe(message.text);
  });

  test('decodes an APU stop report', () => {
    message.text = '/APU\r\n/DA KDCA/DS KBOS/OO OFF  /EV STOP /TM 1559/DU 0056';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.decoder.decodeLevel).toBe('full');
    expect(decodeResult.formatted.description).toBe('APU Report');
    expect(decodeResult.raw.departure_icao).toBe('KDCA');
    expect(decodeResult.raw.arrival_icao).toBe('KBOS');
    expect(decodeResult.raw.message_timestamp).toBe(15 * 3600 + 59 * 60);
    expect(decodeResult.raw.maintenance).toEqual({
      family: 'apu_event',
      report: 'APU',
      name: 'APU Stop',
      apu: { stop: '155900', phase: 'OFF', run_minutes: 56 },
    });
  });

  test('decodes an APU report with IATA airports', () => {
    message.text = '/APU\r\n/DA DFW/DS BTR/OO OUT  /EV STOP /TM 1543/DU 0045';
    const decodeResult = plugin.decode(message);

    expect(decodeResult.decoded).toBe(true);
    expect(decodeResult.raw.departure_iata).toBe('DFW');
    expect(decodeResult.raw.arrival_iata).toBe('BTR');
    expect(decodeResult.raw.maintenance.apu.run_minutes).toBe(45);
  });
});

test('decodes the database HOWGOZIT route/time/flight without dropping repeated fields', () => {
  const r = new MessageDecoder().decode({
    label: '5Z',
    text: '/R3 HOWGOZIT REQ   / KDFW KORD 03 000016 0066 03 KDFW',
  });
  expect(r.decoder.name).toBe('label-5z-slash');
  expect(r.raw.departure_icao).toBe('KDFW');
  expect(r.raw.arrival_icao).toBe('KORD');
  expect(r.raw.message_timestamp).toBe(16);
  expect(r.raw.flight_number).toBe('0066');
  expect(r.raw.airline).toBeUndefined();
  expect(r.remaining.text).toBe('03 03 KDFW');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test('retains ET qualifiers and extra slash/line fields', () => {
  const r = new MessageDecoder().decode({
    label: '5Z',
    text: '/ET EXP TIME       / KEWR KBNA 20 122559/EON 1336 AUTO EXTRA/UNREAD\r\nTAIL',
  });
  expect(r.raw.estimate_tag).toBe('EON');
  expect(r.raw.eta_time).toBe(48960);
  expect(r.remaining.text).toContain('AUTO EXTRA');
  expect(r.remaining.text).toContain('UNREAD');
  expect(r.remaining.text).toContain('TAIL');
  expect(r.decoder.decodeLevel).toBe('partial');
});
test.each([
  '/R3 HOWGOZIT REQ',
  '/R3 HOWGOZIT REQ   / KDFW',
  '/R3 HOWGOZIT REQ   / KDFW KORD 03 246099 0066 03 KDFW',
  '/ET EXP TIME',
  '/ET EXP TIME       / KEWR KBNA 20 122559',
  '/ET EXP TIME       / KEWR KBNA 20 122559/EON 9960 AUTO',
])(
  'does not throw or fully decode truncated/malformed requests: %s',
  (text) => {
    const plugin = new Label_5Z_Slash(new MessageDecoder());
    expect(() => plugin.decode({ label: '5Z', text })).not.toThrow();
    expect(plugin.decode({ label: '5Z', text }).decoded).toBe(false);
  },
);

test('retains the observed short IATA HOWGOZIT form', () => {
  const r = new MessageDecoder().decode({
    label: '5Z',
    text: '/R3 SFOPSP 0581-03 SFO',
  });
  expect(r.raw.departure_iata).toBe('SFO');
  expect(r.raw.arrival_iata).toBe('PSP');
  expect(r.raw.flight_number).toBe('0581');
  expect(r.raw.message_timestamp).toBeUndefined();
  expect(r.remaining.text).toBe('03 SFO');
  expect(r.decoder.decodeLevel).toBe('partial');
});
