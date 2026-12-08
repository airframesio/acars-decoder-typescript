import { describe, expect, test } from '@jest/globals';
import { parseArinc622 } from './arinc_622';
import {
  parseAgmAtis,
  parseAgmEnvelope,
  parsePdc,
  parseUndelivered,
} from './agm_uplink';
import { parseAtis } from './fans_text';
import fixtures from './testdata/agm-uplink-fixtures.json';

// Shared with xng (crates/xng-acars/tests/fixtures) and
// microservice-event-digger (pkg/fanstext/testdata): production messages
// with registrations, flight numbers and squawks replaced, and the parsed
// result every port must produce (snake_case keys, null when absent).

type Json = Record<string, unknown>;

const snake = (v: unknown): unknown => {
  if (v === undefined) return null;
  if (Array.isArray(v)) return v.map(snake);
  if (v && typeof v === 'object') {
    return Object.fromEntries(
      Object.entries(v as Json)
        .filter(([, x]) => x !== undefined)
        .map(([k, x]) => [
          k.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase()),
          snake(x),
        ]),
    );
  }
  return v;
};

describe('AGM uplink shared fixtures', () => {
  test.each((fixtures as Json[]).map((f) => [f.name as string, f]))(
    '%s',
    (_name, f) => {
      const fx = f as Json;
      const text = fx.text as string;
      const env = parseAgmEnvelope(text);
      if (fx.agm === null) {
        expect(env).toBeUndefined();
        const u = parseUndelivered(text);
        expect(u).toBeDefined();
        const { text: inner, ...rest } = u!;
        expect(snake(rest)).toEqual(fx.undelivered);
        const e = parseArinc622(inner);
        expect(e?.kind === 'text' && e.imi === 'TI2').toBe(true);
        if (e?.kind === 'text')
          expect(snake(parseAtis(e.text))).toEqual(fx.atis);
        return;
      }
      expect(env).toBeDefined();
      const { body, ...rest } = env!;
      expect(snake(rest)).toEqual(fx.agm);
      expect(snake(parseAgmAtis(body))).toEqual(fx.atis);
      expect(snake(parsePdc(body))).toEqual(fx.pdc);
    },
  );
});

describe('AGM envelope', () => {
  test('blank lines, tab indents and a space after the time', () => {
    const env = parseAgmEnvelope(
      '.MELOJJQ 221152 \r\n\r\nAGM\r\n\r\nAN VH-ABC/MA 708A\r\n\r\n-  /\r\n\r\nTEXT',
    );
    expect(env).toMatchObject({
      groundAddress: 'MELOJJQ',
      sent: '221152',
      registration: 'VH-ABC',
      msn: '708A',
    });
    expect(
      parseAgmEnvelope(
        '.HDQBQSK 191354\r\n\tAGM\r\n\tAN LN-ABC/FI SK932\r\n\t- X',
      ),
    ).toMatchObject({ registration: 'LN-ABC', flight: 'SK932' });
  });

  test('not an AGM uplink', () => {
    expect(parseAgmEnvelope('/BJSATYA.TI2/ZSSS ARR ATIS T')).toBeUndefined();
    expect(parseUndelivered('.SYDAXQF 080557\r\nAGM')).toBeUndefined();
  });
});
