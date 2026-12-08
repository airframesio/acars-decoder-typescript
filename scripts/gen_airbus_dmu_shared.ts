// Writes the shared Airbus A318-A321 DMU report files that xng
// (crates/xng-acars/src/airbus_dmu/, tests/fixtures) and
// microservice-event-digger (pkg/maintenance/testdata) read, so the three
// decoders read the standard reports <01>-<19> the same way:
//
//   lib/utils/testdata/airbus-dmu-layouts.json   field table, report layouts,
//                                                phases, engines, trigger codes
//   lib/utils/testdata/airbus-dmu-fixtures.json  received reports (tails and
//                                                flight numbers replaced) and
//                                                what this decoder reads in them
//
// The layouts come from lib/utils/airbus_dmu_layouts.ts, airbus_dmu.ts and
// airbus_dmu_triggers.ts; the fixtures' `expected` from decoding each `text`.
// Run after changing any of them, then copy both files to the other repos:
//
//   npx ts-node --transpile-only scripts/gen_airbus_dmu_shared.ts
import * as fs from 'fs';
import * as path from 'path';
import { MessageDecoder } from '../lib/MessageDecoder';
import { DMU_ENGINES, DMU_PHASES, DMU_VENDORS } from '../lib/utils/airbus_dmu';
import { DMU_FIELDS, DMU_REPORTS } from '../lib/utils/airbus_dmu_layouts';
import {
  DMU_COMMON_TRIGGERS,
  DMU_REPORT_TRIGGERS,
  DMU_TENTATIVE_TRIGGERS,
  DMU_TRIGGER_RULES,
} from '../lib/utils/airbus_dmu_triggers';
import { airbusDmuExpected } from '../lib/utils/airbus_dmu_shared';

const dir = path.join(__dirname, '..', 'lib', 'utils', 'testdata');

const layouts = {
  fields: DMU_FIELDS,
  reports: DMU_REPORTS,
  phases: DMU_PHASES,
  engines: DMU_ENGINES,
  vendors: DMU_VENDORS,
  common_triggers: DMU_COMMON_TRIGGERS,
  report_triggers: DMU_REPORT_TRIGGERS,
  tentative_triggers: DMU_TENTATIVE_TRIGGERS,
  trigger_rules: DMU_TRIGGER_RULES,
};
fs.writeFileSync(
  path.join(dir, 'airbus-dmu-layouts.json'),
  JSON.stringify(layouts, null, 1) + '\n',
);

const fixtures = path.join(dir, 'airbus-dmu-fixtures.json');
const file = JSON.parse(fs.readFileSync(fixtures, 'utf8'));
const decoder = new MessageDecoder();
for (const c of file.cases) {
  c.expected = airbusDmuExpected(
    decoder.decode({ label: c.label, text: c.text }),
  );
}
// one parameter per line keeps the file readable and its diffs short
const text = JSON.stringify(file, null, 1).replace(
  /\{\n\s+"code"[^}]*\}/g,
  (p) => JSON.stringify(JSON.parse(p)),
);
fs.writeFileSync(fixtures, text + '\n');
