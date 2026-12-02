import { describe, expect, test } from '@jest/globals';
import { decodeLido, decodeLidoBody, parseLidoHeader } from './lido_cipher';
import { LIDO_ALPHABETS, LIDO_TABLE_SETS, LIDO_UNREAD } from './lido_tables';

describe('lido_cipher', () => {
  test('reads a downlink header', () => {
    expect(parseLidoHeader('00009209271ABC', '1L')).toEqual({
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
    const h = parseLidoHeader('M85ALH074218063209263NZIG', '1L');
    expect(h).toMatchObject({ preamble: 'M85ALH0742', counter: '18063' });
  });

  test('reads an uplink header and its title', () => {
    expect(
      parseLidoHeader('05800003PC581ZCONNEX INFO,0027,081-X', '4L'),
    ).toMatchObject({
      kind: 'uplink',
      title: 'CONNEX INFO',
      subcode: '0027',
      step: 0,
      table: 8,
      body: '1-X',
    });
  });

  test('rejects headers that cannot be Lido', () => {
    // table 0 is plain text; a step with it never occurs
    expect(parseLidoHeader('00009209270ABC', '1L')).toBeUndefined();
    // F must be 2, 7 or 9
    expect(parseLidoHeader('00009209571ABC', '1L')).toBeUndefined();
    // a downlink header on an uplink label
    expect(parseLidoHeader('00009209271ABC', '3L')).toBeUndefined();
  });

  test('steps to the next table when a character repeats', () => {
    const t = LIDO_TABLE_SETS.LH_MAIN.tables;
    const a = LIDO_ALPHABETS.A44.indexOf('A');
    const h = parseLidoHeader('00001209231AAAA', '1L')!;
    // A in table 1; A repeats (still table 1), step 3 -> table 4; A again in table 4, which
    // starts a new run; the fourth A repeats it and is read in table 4 too
    expect(decodeLidoBody(h, 'LH_MAIN').text).toBe(
      t[0][a] + t[0][a] + t[3][a] + t[3][a],
    );
  });

  test('does not count line breaks as repeats', () => {
    const t = LIDO_TABLE_SETS.LH_MAIN.tables;
    const a = LIDO_ALPHABETS.A44.indexOf('A');
    const b = LIDO_ALPHABETS.A44.indexOf('B');
    const h = parseLidoHeader('00001209211A\r\n\r\nB', '1L')!;
    expect(decodeLidoBody(h, 'LH_MAIN').text).toBe(
      `${t[0][a]}\r\n\r\n${t[0][b]}`,
    );
  });

  test('reads uplinks with the tables backwards', () => {
    // a downlink sends A44[i] for the plain character table[i]; an uplink sends table[i] for A44[i]
    const t = LIDO_TABLE_SETS.LH_MAIN.tables[0];
    const sent = t[LIDO_ALPHABETS.A44.indexOf('A')];
    const h = parseLidoHeader(`1ZTEST,0027,01${sent}`, '3L')!;
    expect(decodeLidoBody(h, 'LH_MAIN').text).toBe('A');
  });

  test('prints a character the tables do not cover as unread', () => {
    const table = LIDO_TABLE_SETS.GAF_350.tables[0];
    const i = table.indexOf(LIDO_UNREAD);
    expect(i).toBeGreaterThanOrEqual(0);
    const h = parseLidoHeader(`00001209201${LIDO_ALPHABETS.C92[i]}`, '1L')!;
    const d = decodeLidoBody(h, 'GAF_350');
    expect(d.text).toBe(LIDO_UNREAD);
    expect(d.unread).toBe(1);
  });

  test('passes plain text through', () => {
    expect(decodeLido('00041216700EDDH,EDDM', '1L')).toMatchObject({
      fleet: null,
      text: 'EDDH,EDDM',
      unread: 0,
    });
  });

  test('every table is a permutation of its alphabet', () => {
    for (const set of Object.values(LIDO_TABLE_SETS)) {
      const alphabet = LIDO_ALPHABETS[set.alphabet];
      expect(set.tables.length).toBe(9);
      for (const t of set.tables) {
        expect([...t].length).toBe(alphabet.length);
        const seen = [...t].filter((c) => c !== LIDO_UNREAD);
        expect(new Set(seen).size).toBe(seen.length);
      }
    }
  });
});
