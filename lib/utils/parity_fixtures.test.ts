import * as fs from 'fs';
import * as path from 'path';
import {
  AOC_CIPHER_ALPHABETS,
  AOC_CIPHER_TABLE_SETS,
  AOC_CIPHER_UNREAD,
} from './aoc_cipher_tables';
import { parityExpected, ParityCase } from './parity_fixtures';

// The fixture files xng and microservice-event-digger test against hold what
// this decoder gives for each case. When a change here makes this fail, run
// `npx ts-node --transpile-only scripts/gen_parity_fixtures.ts` and copy the
// files to the other repos (and port the change there).
const dir = path.join(__dirname, 'testdata');
const files = [
  'aoc-cipher-fixtures.json',
  'bizjet-fixtures.json',
  'miam-round2-fixtures.json',
  'position-round5-fixtures.json',
];

describe('shared parity fixtures', () => {
  test('aoc-cipher-tables.json matches aoc_cipher_tables.ts', () => {
    const doc = JSON.parse(
      fs.readFileSync(path.join(dir, 'aoc-cipher-tables.json'), 'utf8'),
    );
    expect(doc.unread).toBe(AOC_CIPHER_UNREAD);
    expect(doc.alphabets).toEqual(AOC_CIPHER_ALPHABETS);
    expect(doc.sets).toEqual(
      JSON.parse(JSON.stringify(AOC_CIPHER_TABLE_SETS)),
    );
  });

  for (const file of files) {
    const doc = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as {
      cases: (ParityCase & Record<string, unknown>)[];
    };
    describe(file, () => {
      test.each(doc.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
        const { name, label, sublabel, text, ...expected } = c;
        expect(parityExpected({ name, label, sublabel, text })).toEqual(
          expected,
        );
      });
    });
  }
});
