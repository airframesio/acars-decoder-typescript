import { describe, expect, test } from '@jest/globals';
import { parseArinc622 } from './arinc_622';
import { parseAfn, parseAtis, parseClearance } from './fans_text';
import fixtures from './testdata/fans-text-fixtures.json';

// Shared with xng (crates/xng-acars/tests/fixtures) and
// microservice-event-digger (pkg/fanstext/testdata): production messages with
// callsigns, registrations and ICAO addresses replaced (CRCs recomputed),
// and the parsed result every port must produce (snake_case keys).

type Json = Record<string, unknown>;

const snake = (v: unknown): unknown => {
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

describe('FANS text shared fixtures', () => {
  test.each((fixtures as Json[]).map((f, i) => [i, f]))(
    'fixture %i',
    (_i, f) => {
      const fx = f as Json;
      const env = parseArinc622(fx.text as string);
      if (env?.kind !== 'text') throw new Error('expected a text application');
      expect({
        ground_address: env.groundAddress,
        imi: env.imi,
        crc: env.crc,
        crc_ok: env.crcOk,
        text: env.text,
      }).toEqual(snake(fx.envelope));
      if ('atis' in fx) expect(snake(parseAtis(env.text))).toEqual(fx.atis);
      if ('afn' in fx) expect(snake(parseAfn(env.text))).toEqual(fx.afn);
      if ('clearance' in fx) {
        expect(snake(parseClearance(env.text))).toEqual(fx.clearance);
      }
    },
  );
});
