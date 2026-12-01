import { describe, expect, test } from '@jest/globals';
import { arinc622Crc, parseArinc622 } from './arinc_622';

describe('parseArinc622', () => {
  test('AFN downlink with CRC', () => {
    const msg = parseArinc622(
      '/NANCDYA.AFN/FMHUAL60,.N36962,A43100,165328/FAK0,NFFF/FARADS,0/FARATC,0EA05',
    );
    expect(msg).toBeDefined();
    if (msg?.kind !== 'text') throw new Error('expected text');
    expect(msg.prefix).toBe('');
    expect(msg.groundAddress).toBe('NANCDYA');
    expect(msg.imi).toBe('AFN');
    expect(msg.application).toBe('ATS Facilities Notification');
    expect(msg.text).toBe(
      'FMHUAL60,.N36962,A43100,165328/FAK0,NFFF/FARADS,0/FARATC,0',
    );
    expect(msg.crc).toBe(0xea05);
    expect(msg.crcOk).toBe(true);
  });

  test('H1 without the leading slash', () => {
    const msg = parseArinc622('BNECAYA.AFN/FMHVOZ182,.VH-8IH/FCAMELCAYA,0A5A8');
    expect(msg?.groundAddress).toBe('BNECAYA');
    expect(msg?.crcOk).toBe(true);
  });

  test('H1 sublabel prefix', () => {
    const msg = parseArinc622(
      '- #M1BBNECAYA.AFN/FMHVOZ182,.VH-8IH/FCAMELCAYA,0A5A8',
    );
    expect(msg?.prefix).toBe('- #M1B');
    expect(msg?.crcOk).toBe(true);
  });

  test('D-ATIS with JAERO line breaks checks the CRC over CR LF', () => {
    const msg = parseArinc622(
      '/FUKJJYA.FS1/FSM 1243 261201 RKSI\n\tXXX501 CDA RECEIVED\n\tCLEARANCE CONFIRMED\n\t',
    );
    // No CRC at all: cut short.
    expect(msg?.kind).toBe('text');
    expect(msg?.crcOk).toBe(false);
    expect(msg?.crc).toBeUndefined();

    const body =
      'FS1/FSM 1243 261201 RKSI\r\nXXX501 CDA RECEIVED\r\nCLEARANCE CONFIRMED\r\n';
    const crc = (arinc622Crc(body) ^ 0xffff)
      .toString(16)
      .toUpperCase()
      .padStart(4, '0');
    const jaero = parseArinc622(
      `/FUKJJYA.${body.replace(/\r\n/g, '\n\t')}${crc}`,
    );
    expect(jaero?.crcOk).toBe(true);
    if (jaero?.kind !== 'text') throw new Error('expected text');
    expect(jaero.text).toBe(
      'FSM 1243 261201 RKSI\n\tXXX501 CDA RECEIVED\n\tCLEARANCE CONFIRMED\n\t',
    );
  });

  test('text cut short keeps a hex-looking ending as text', () => {
    const msg = parseArinc622('/LONATXA.TI2/EGCC ARR ATIS O 2110Z\r\nQNH 1017');
    if (msg?.kind !== 'text') throw new Error('expected text');
    expect(msg.crcOk).toBe(false);
    expect(msg.crc).toBeUndefined();
    expect(msg.text).toBe('EGCC ARR ATIS O 2110Z\r\nQNH 1017');
  });

  test('ADS-C binary payload without the CRC', () => {
    const msg = parseArinc622(
      '/BOMASAI.ADS.VT-ANB072501A070A988CA73248F0E5DC10200000F5EE1ABC000102B885E0A19F5',
    );
    if (msg?.kind !== 'binary') throw new Error('expected binary');
    expect(msg.groundAddress).toBe('BOMASAI');
    expect(msg.imi).toBe('ADS');
    expect(msg.tail).toBe('.VT-ANB');
    expect(msg.crcOk).toBe(true);
    expect(msg.crc).toBe(0x19f5);
    expect(msg.payloadHex).toBe(
      '072501A070A988CA73248F0E5DC10200000F5EE1ABC000102B885E0A',
    );
    expect(msg.bytes.length).toBe(28);
  });

  test('registration without a dot', () => {
    const body = 'AT1B-16710';
    const payload = new Uint8Array([0x02, 0x80, 0x00]);
    const crc = arinc622Crc(payload, arinc622Crc(body)) ^ 0xffff;
    const hex = '028000' + crc.toString(16).toUpperCase().padStart(4, '0');
    const msg = parseArinc622(`TPEXXYA.${body}${hex}`);
    if (msg?.kind !== 'binary') throw new Error('expected binary');
    expect(msg.tail).toBe('B-16710');
    expect(msg.payloadHex).toBe('028000');
    expect(msg.crcOk).toBe(true);
  });

  test('bad CRC still parses', () => {
    const msg = parseArinc622(
      '/NANCDYA.AFN/FMHUAL60,.N36962,A43100,165328/FAK0,NFFF/FARADS,0/FARATC,1EA05',
    );
    expect(msg?.crcOk).toBe(false);
  });

  test('not ARINC 622', () => {
    expect(parseArinc622('/HDQDLUA.POSN33376W084260,THRSR')).toBeUndefined();
    expect(parseArinc622('POSN33376W084260')).toBeUndefined();
    expect(parseArinc622('/NANCDYA.AFNX')).toBeUndefined();
    expect(parseArinc622('/BOMASAI.ADS.VT-ANBZZ')).toBeUndefined();
  });
});
