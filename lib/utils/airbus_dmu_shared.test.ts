import * as fs from 'fs';
import * as path from 'path';
import { MessageDecoder } from '../MessageDecoder';
import { DMU_ENGINES, DMU_PHASES, DMU_VENDORS } from './airbus_dmu';
import { DMU_FIELDS, DMU_REPORTS } from './airbus_dmu_layouts';
import { airbusDmuExpected } from './airbus_dmu_shared';
import {
  DMU_COMMON_TRIGGERS,
  DMU_REPORT_TRIGGERS,
  DMU_TENTATIVE_TRIGGERS,
  DMU_TRIGGER_RULES,
} from './airbus_dmu_triggers';

// xng and microservice-event-digger read the standard A318-A321 reports from these
// files; scripts/gen_airbus_dmu_shared.ts writes them.
const dir = path.join(__dirname, 'testdata');
const read = (name: string) =>
  JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));

describe('shared Airbus DMU files', () => {
  test('airbus-dmu-layouts.json matches the layouts here', () => {
    expect(read('airbus-dmu-layouts.json')).toEqual(
      JSON.parse(
        JSON.stringify({
          fields: DMU_FIELDS,
          reports: DMU_REPORTS,
          phases: DMU_PHASES,
          engines: DMU_ENGINES,
          vendors: DMU_VENDORS,
          common_triggers: DMU_COMMON_TRIGGERS,
          report_triggers: DMU_REPORT_TRIGGERS,
          tentative_triggers: DMU_TENTATIVE_TRIGGERS,
          trigger_rules: DMU_TRIGGER_RULES,
        }),
      ),
    );
  });

  const decoder = new MessageDecoder();
  const cases: {
    name: string;
    label: string;
    text: string;
    remaining_includes?: string[];
    expected: unknown;
  }[] = read('airbus-dmu-fixtures.json').cases;
  test.each(cases.map((c) => [c.name, c]))('%s', (_, c) => {
    const result = decoder.decode({ label: c.label, text: c.text });
    expect(result.decoded).toBe(true);
    // the TB field and the lines not read stay in remaining
    expect(result.decoder.decodeLevel).toBe('partial');
    for (const line of c.remaining_includes ?? []) {
      expect(result.remaining.text).toContain(line);
    }
    expect(airbusDmuExpected(result)).toEqual(c.expected);
  });
});
