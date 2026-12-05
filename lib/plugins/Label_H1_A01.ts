import { AcmsLegacyReport, Group } from './AcmsLegacyReport';
import { A02_GROUPS } from './Label_H1_A02';

/**
 * A01 groups derived from the A02 ones, with the two corpus-measured
 * differences:
 *  - no `CN` and no `X` block (A01 carries neither);
 *  - `EC`/`EE` have one field fewer: A01 omits `QA` and keeps `QE` (measured
 *    on same-aircraft A01↔A02 pairs: 824/895 track QE against 71/895 QA).
 */
const A01_GROUPS: Group[] = A02_GROUPS.filter(
  (group) => !group.blocks.some((block) => block.startsWith('X')),
).map((group) => {
  if (group.blocks.includes('EC')) {
    return {
      ...group,
      fields: group.fields.filter((field) => field?.key !== 'quality_aircraft'),
    };
  }
  if (group.blocks.includes('CN')) {
    return { ...group, blocks: ['CE'] };
  }
  return group;
});

const BLOCK = /^(CC|C1|CE|EC|EE|N1|N2|S1|S2|T1|T2|V[1-8])(.*)$/;

/**
 * Airbus ACMS engine cruise report <01> (A01), sent on H1. Same header and
 * blocks as the A02 cruise performance report without the `CN` and `X`
 * (aircraft state) blocks, and with a shorter `EC`/`EE` engine block. Also
 * exists as a short variant limited to CC/C1/CE/EC/EE.
 */
export class Label_H1_A01 extends AcmsLegacyReport {
  name = 'label-h1-a01';

  protected reportNumber = '01';
  protected description = 'Engine Cruise Report';
  protected blockRegex = BLOCK;
  protected groups = A01_GROUPS;

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['A01/A'],
    };
  }
}
