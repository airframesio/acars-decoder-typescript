import { describe, expect, test } from '@jest/globals';
import {
  decodeAocCipher,
  decodeAocCipherBody,
  decodeAocCipherText,
  parseAocCipherHeader,
} from './aoc_cipher';
import {
  AOC_CIPHER_ALPHABETS,
  AOC_CIPHER_TABLE_SETS,
  AOC_CIPHER_UNREAD,
} from './aoc_cipher_tables';

describe('aoc_cipher', () => {
  test('reads a downlink header', () => {
    expect(parseAocCipherHeader('00009209271ABC', '1L')).toEqual({
      kind: 'downlink',
      counter: '00009',
      type: '209',
      trigger: '2',
      step: 7,
      table: 1,
      body: 'ABC',
    });
  });

  test('keeps the message number and flight id some feeds leave in front', () => {
    const h = parseAocCipherHeader('M85ALH074218063209263NZIG', '1L');
    expect(h).toMatchObject({ preamble: 'M85ALH0742', counter: '18063' });
  });

  test('reads an uplink header and its title', () => {
    expect(
      parseAocCipherHeader('05800003PC581ZCONNEX INFO,0027,081-X', '4L'),
    ).toMatchObject({
      kind: 'uplink',
      title: 'CONNEX INFO',
      subcode: '0027',
      step: 0,
      table: 8,
      body: '1-X',
    });
  });

  test('rejects headers that cannot occur', () => {
    // table 0 is plain text; a step with it never occurs
    expect(parseAocCipherHeader('00009209270ABC', '1L')).toBeUndefined();
    // F must be 2, 7 or 9
    expect(parseAocCipherHeader('00009209571ABC', '1L')).toBeUndefined();
    // a downlink header on an uplink label
    expect(parseAocCipherHeader('00009209271ABC', '3L')).toBeUndefined();
  });

  test('steps to the next table when a character repeats', () => {
    const t = AOC_CIPHER_TABLE_SETS.LH_MAIN.tables;
    const a = AOC_CIPHER_ALPHABETS.A44.indexOf('A');
    const h = parseAocCipherHeader('00001209231AAAA', '1L')!;
    // A in table 1; A repeats (still table 1), step 3 -> table 4; A again in table 4, which
    // starts a new run; the fourth A repeats it and is read in table 4 too
    expect(decodeAocCipherBody(h, 'LH_MAIN').text).toBe(
      t[0][a] + t[0][a] + t[3][a] + t[3][a],
    );
  });

  test('does not count line breaks as repeats', () => {
    const t = AOC_CIPHER_TABLE_SETS.LH_MAIN.tables;
    const a = AOC_CIPHER_ALPHABETS.A44.indexOf('A');
    const b = AOC_CIPHER_ALPHABETS.A44.indexOf('B');
    const h = parseAocCipherHeader('00001209211A\r\n\r\nB', '1L')!;
    expect(decodeAocCipherBody(h, 'LH_MAIN').text).toBe(
      `${t[0][a]}\r\n\r\n${t[0][b]}`,
    );
  });

  test('reads uplinks with the tables backwards', () => {
    // a downlink sends A44[i] for the plain character table[i]; an uplink sends table[i] for A44[i]
    const t = AOC_CIPHER_TABLE_SETS.LH_MAIN.tables[0];
    const sent = t[AOC_CIPHER_ALPHABETS.A44.indexOf('A')];
    const h = parseAocCipherHeader(`1ZTEST,0027,01${sent}`, '3L')!;
    expect(decodeAocCipherBody(h, 'LH_MAIN').text).toBe('A');
  });

  test('prints a character the tables do not cover as unread', () => {
    const table = AOC_CIPHER_TABLE_SETS.GAF_350.tables[0];
    const i = table.indexOf(AOC_CIPHER_UNREAD);
    expect(i).toBeGreaterThanOrEqual(0);
    const h = parseAocCipherHeader(
      `00001209201${AOC_CIPHER_ALPHABETS.C92[i]}`,
      '1L',
    )!;
    const d = decodeAocCipherBody(h, 'GAF_350');
    expect(d.text).toBe(AOC_CIPHER_UNREAD);
    expect(d.unread).toBe(1);
  });

  test('passes plain text through', () => {
    expect(decodeAocCipher('00041216700EDDH,EDDM', '1L')).toMatchObject({
      fleet: null,
      text: 'EDDH,EDDM',
      unread: 0,
    });
  });

  describe('text in one table', () => {
    const alphabet = AOC_CIPHER_ALPHABETS.B44;
    const t = AOC_CIPHER_TABLE_SETS.SWA.tables[3];
    // What a downlink sends for a plain character in table 4.
    const send = (s: string) =>
      [...s].map((c) => alphabet[t.indexOf(c)]).join('');

    test('reads a downlink, keeping line breaks', () => {
      expect(
        decodeAocCipherText(
          'SWA',
          'downlink',
          4,
          `${send('POS')}\n${send('02')}`,
        ),
      ).toEqual({ text: 'POS\n02', unread: 0 });
    });

    test('reads an uplink with the same table backwards', () => {
      // An uplink sends the plain character found at the position of the downlink's.
      const up = [...'ETA 1200'].map((c) => t[alphabet.indexOf(c)]).join('');
      expect(decodeAocCipherText('SWA', 'uplink', 4, up).text).toBe('ETA 1200');
    });

    test("reads a set's literals by direction and leaves other characters unread", () => {
      expect(decodeAocCipherText('SWA', 'downlink', 4, '>*')).toEqual({
        text: '+*',
        unread: 0,
      });
      expect(decodeAocCipherText('SWA', 'uplink', 4, '?_')).toEqual({
        text: '?_',
        unread: 0,
      });
      expect(decodeAocCipherText('SWA', 'downlink', 4, '?')).toEqual({
        text: AOC_CIPHER_UNREAD,
        unread: 1,
      });
    });

    test('passes characters outside the alphabet when a set lists no literals', () => {
      expect(decodeAocCipherText('OS_OE', 'downlink', 1, '?')).toEqual({
        text: '?',
        unread: 0,
      });
    });

    test('table 0 is plain text', () => {
      expect(decodeAocCipherText('SWA', 'uplink', 0, 'GATE B4')).toEqual({
        text: 'GATE B4',
        unread: 0,
      });
    });
  });

  test('every table is a permutation of its alphabet', () => {
    for (const set of Object.values(AOC_CIPHER_TABLE_SETS)) {
      const alphabet = AOC_CIPHER_ALPHABETS[set.alphabet];
      expect(set.tables.length).toBe(9);
      for (const t of set.tables) {
        expect([...t].length).toBe(alphabet.length);
        const seen = [...t].filter((c) => c !== AOC_CIPHER_UNREAD);
        expect(new Set(seen).size).toBe(seen.length);
      }
    }
  });
});
