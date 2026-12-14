// Writes the shared fixtures and tables that xng (crates/xng-acars) and
// microservice-event-digger read, so the three decoders read these messages
// the same way:
//
//   lib/utils/testdata/aoc-cipher-tables.json       the AOC/BIZJET/SWA character tables
//                                                   (from lib/utils/aoc_cipher_tables.ts)
//   lib/utils/testdata/aoc-cipher-fixtures.json     labels 1L/3L/4L, 37 and 40
//   lib/utils/testdata/bizjet-fixtures.json         labels 41/42 uplinks, business aircraft
//                                                   downlinks, label 44 (keyed and plain)
//   lib/utils/testdata/miam-round2-fixtures.json    MIAM in base 41 on H1, LZMA and
//                                                   application bodies on MA
//   lib/utils/testdata/position-round5-fixtures.json  label 10 slash, Cathay 32 APR,
//                                                   Jetstar 3L and KLM (POS- reports
//
// Each fixture file lists cases (name, label, text); this script fills in what
// this decoder gives for each: decoder, level, description, raw and remaining.
// Add a case by adding its name, label and text, then run:
//
//   npx ts-node --transpile-only scripts/gen_parity_fixtures.ts
//
// and copy the files to the other repos.
import * as fs from 'fs';
import * as path from 'path';
import {
  AOC_CIPHER_ALPHABETS,
  AOC_CIPHER_TABLE_SETS,
  AOC_CIPHER_UNREAD,
} from '../lib/utils/aoc_cipher_tables';
import { parityExpected, ParityCase } from '../lib/utils/parity_fixtures';

const dir = path.join(__dirname, '..', 'lib', 'utils', 'testdata');

export const FIXTURE_FILES: Record<string, string> = {
  'aoc-cipher-fixtures.json':
    'AOC messages on labels 1L/3L/4L (Lufthansa group, Austrian, Eurowings, Air Dolomiti, German Air Force) and Southwest labels 37/40, read with the character tables in aoc-cipher-tables.json.',
  'bizjet-fixtures.json':
    'Business aviation messages (ARINCDirect, Satcom Direct, FDF): label 41/42 uplinks, downlink reports on 17, 41-43, 48, 49, 4A, 4E, 88, 8X, and label 44 reports, keyed with the BIZJET tables or plain.',
  'miam-round2-fixtures.json':
    'MIAM single transfers in base 41 on H1 and on label MA: LZMA bodies and application bodies (weather observations 0TU, winds 0PW, weather requests, OOOI 2OO, EFB JSON).',
  'position-round5-fixtures.json':
    'Position report fixes from December 2026: label 10 slash and Cathay 32 APR V03 positions in degrees and decimal minutes, Jetstar 3L with spaces, KLM H1 (POS- with tenths of a minute.',
};

const header =
  'Shared by acars-decoder-typescript (lib/utils/testdata), xng (crates/xng-acars/tests/fixtures) and microservice-event-digger (testdata); change all three together. Texts come from the decoder tests. raw and remaining are what acars-decoder-typescript gives (scripts/gen_parity_fixtures.ts writes them); the other decoders compare the fields they read.';

fs.writeFileSync(
  path.join(dir, 'aoc-cipher-tables.json'),
  JSON.stringify(
    {
      description:
        'Character tables for AOC (labels 1L/3L/4L, Southwest 37/40) and BIZJET messages, from lib/utils/aoc_cipher_tables.ts. Each set has nine tables; position i of a table holds the plain character sent as alphabet[i]; unread marks positions not yet seen.',
      unread: AOC_CIPHER_UNREAD,
      alphabets: AOC_CIPHER_ALPHABETS,
      sets: AOC_CIPHER_TABLE_SETS,
    },
    null,
    2,
  ) + '\n',
);

for (const [file, description] of Object.entries(FIXTURE_FILES)) {
  const p = path.join(dir, file);
  const doc = JSON.parse(fs.readFileSync(p, 'utf8')) as { cases: ParityCase[] };
  const cases = doc.cases.map((c) => ({
    name: c.name,
    label: c.label,
    ...(c.sublabel ? { sublabel: c.sublabel } : {}),
    text: c.text,
    ...parityExpected(c),
  }));
  fs.writeFileSync(
    p,
    JSON.stringify({ description: `${description} ${header}`, cases }, null, 2) +
      '\n',
  );
}
