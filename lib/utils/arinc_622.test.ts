import { describe, expect, test } from '@jest/globals';
import { arinc622Crc, parseArinc622 } from './arinc_622';

const AFN =
  'NANCDYA.AFN/FMHUAL60,.N36962,A43100,165328/FAK0,NFFF/FARADS,0/FARATC,0EA05';

describe('arinc622Crc', () => {
  test('is CRC-16/IBM-3740 (check value 0x29B1)', () => {
    expect(arinc622Crc('123456789')).toBe(0x29b1);
    // What ACARS sends is that value inverted (CRC-16/GENIBUS).
    expect(arinc622Crc('123456789') ^ 0xffff).toBe(0xd64e);
  });
});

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

  test.each([
    ['#M1B/', '#M1B'],
    ['#M1B', '#M1B'],
    ['#M2B/', '#M2B'],
    ['- #M1B/', '- #M1B'],
  ])('sublabel %s (downlink and uplink spellings)', (before, prefix) => {
    const msg = parseArinc622(before + AFN);
    expect(msg?.prefix).toBe(prefix);
    expect(msg?.groundAddress).toBe('NANCDYA');
    expect(msg?.crcOk).toBe(true);
  });

  test.each([
    // [text, prefix, mfi]
    ['- #MD/A6 OAKODYA.ADS.50005B0807140A283050', '- #MD', 'A6'],
    [
      '#M1B/B6 OAKODYA.ADS.N933AK1421B1ED4833C0D851D40F0D21A66D482F0145003721A3ED477741FB80E384',
      '#M1B',
      'B6',
    ],
    // The message number and flight ID left in front of the sublabel.
    [
      'F44AUP0024#M1B/B6 LHWE1YA.ADS.N633UP0714BC125507498BD9481D0E37A10240005485',
      'F44AUP0024#M1B',
      'B6',
    ],
  ])('H1 sublabel with MFI: %s', (text, prefix, mfi) => {
    const msg = parseArinc622(text);
    expect(msg?.prefix).toBe(prefix);
    expect(msg?.mfi).toBe(mfi);
    expect(msg?.imi).toBe('ADS');
    expect(msg?.crcOk).toBe(true);
  });

  test('message number and flight ID before an uplink sublabel', () => {
    const msg = parseArinc622(
      'F44AUP0024- #MD/A6 OAKODYA.ADS.50005B0807140A283050',
    );
    expect(msg?.prefix).toBe('F44AUP0024- #MD');
    expect(msg?.mfi).toBe('A6');
    expect(msg?.crcOk).toBe(true);
  });

  test('no MFI without a sublabel', () => {
    expect(
      parseArinc622('/B6 OAKODYA.ADS.50005B0807140A283050'),
    ).toBeUndefined();
  });

  test('4-character ground address (the CRC starts at the IMI)', () => {
    const msg = parseArinc622('/EDYY' + AFN.substring(7));
    expect(msg?.groundAddress).toBe('EDYY');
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
    // The text is what the CRC covered.
    expect(jaero.text).toBe(
      'FSM 1243 261201 RKSI\r\nXXX501 CDA RECEIVED\r\nCLEARANCE CONFIRMED\r\n',
    );
    expect(arinc622Crc('FS1/' + jaero.text) ^ 0xffff).toBe(jaero.crc);
  });

  test('text cut short keeps a hex-looking ending as text', () => {
    const msg = parseArinc622('/LONATXA.TI2/EGCC ARR ATIS O 2110Z\r\nQNH 1017');
    if (msg?.kind !== 'text') throw new Error('expected text');
    expect(msg.crcOk).toBe(false);
    expect(msg.crc).toBe(0x1017);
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

  test('ADS-C: an odd trailing nibble is dropped, as libacars does', () => {
    const msg = parseArinc622(
      '/BOMASAI.ADS.VT-ANB072501A070A988CA73248F0E5DC10200000F5EE1ABC000102B885E0A19F5F\r\n',
    );
    if (msg?.kind !== 'binary') throw new Error('expected binary');
    expect(msg.crcOk).toBe(true);
    expect(msg.bytes.length).toBe(28);
  });

  test('ADS-C with anything but whitespace after the hex is rejected', () => {
    const hex = '072501A070A988CA73248F0E5DC10200000F5EE1ABC000102B885E0A19F5';
    expect(
      parseArinc622(
        `/BOMASAI.ADS.VT-ANB${hex.substring(0, 20)}\n${hex.substring(20)}`,
      ),
    ).toBeUndefined();
    expect(parseArinc622(`/BOMASAI.ADS.VT-ANB${hex}Z`)).toBeUndefined();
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

  test('bad CRC still parses and keeps the digits in the text', () => {
    const msg = parseArinc622(
      '/NANCDYA.AFN/FMHUAL60,.N36962,A43100,165328/FAK0,NFFF/FARADS,0/FARATC,1EA05',
    );
    if (msg?.kind !== 'text') throw new Error('expected text');
    expect(msg.crcOk).toBe(false);
    expect(msg.crc).toBe(0xea05);
    expect(msg.text.endsWith('1EA05')).toBe(true);
  });

  test('lower-case CRC digits', () => {
    const msg = parseArinc622('/' + AFN.replace(/EA05$/, 'ea05'));
    expect(msg?.crcOk).toBe(true);
  });

  test('not ARINC 622', () => {
    expect(parseArinc622('/HDQDLUA.POSN33376W084260,THRSR')).toBeUndefined();
    expect(parseArinc622('POSN33376W084260')).toBeUndefined();
    expect(parseArinc622('/NANCDYA.AFNX')).toBeUndefined();
    expect(parseArinc622('/BOMASAI.ADS.VT-ANBZZ')).toBeUndefined();
    // ARINC 702 reports behind a sublabel.
    expect(parseArinc622('#M1BPOSN37533W096476,ALS,190805')).toBeUndefined();
    expect(parseArinc622('- #MDFTX/ID50017,RCH4086,')).toBeUndefined();
  });
});

test.each([
  'L33ATR0892/SGNCAYA.ADS.9V-OFN0706071A7698C9C4383F1F0D07C9127E5249C404CB08285A808089C4000E0B20F40000E299',
  'J72ADL0173/ANCATYA.ADS.N569DZ0728520BF92E4999803C1F0E5868F180240F58C9A700240D28263BF2FC89C4012727105BD25849C400F4B2',
  'L09ATR0866/SGNCAYA.DIS.9V-OJH00EFED',
])(
  'keeps numbered ADS-C envelopes byte-equivalent to the direct form: %s',
  (text) => {
    const direct = text.slice(10),
      a = parseArinc622(text),
      b = parseArinc622(direct);
    expect(a).toBeDefined();
    expect(a).toEqual({ ...b, prefix: text.slice(0, 10) });
  },
);
test('does not scan arbitrary text for embedded envelopes', () => {
  expect(parseArinc622('JUNK/SGNCAYA.DIS.9V-OJH00EFED')).toBeUndefined();
  expect(
    parseArinc622('L09ATR0866/SGNCAYA.DIS.9V-OJH00EFEDJUNK'),
  ).toBeUndefined();
});
