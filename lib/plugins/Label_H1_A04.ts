import { AcmsLegacyReport, Field, Group } from './AcmsLegacyReport';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';
import { A02_GROUPS } from './Label_H1_A02';

const tenths = (unit: string) => ({ divisor: 10, decimals: 1, unit });
const whole = (unit: string) => ({ divisor: 1, decimals: 0, unit });

// CE air data: same positional layout as the A02 `CE` (A04 carries no `CN`)
const CE_GROUP: Group = { ...A02_GROUPS[0], blocks: ['CE'] };

// EC/EE on CFM: serial number, flight hours, running time, cycles. A trailing
// status code, when present, is not identified and stays in `remaining`.
// Other engine makers send a different layout, shown as sent.
const EC_FIELDS: Field[] = [
  { key: 'engine_serial', label: 'Engine Serial Number' },
  { key: 'engine_hours', label: 'Engine Flight Hours (EHRS)', unscaled: true },
  {
    key: 'engine_running_time',
    label: 'Engine Running Time (ERT)',
    unscaled: true,
  },
  { key: 'engine_cycles', label: 'Engine Cycles (ECYC)', unscaled: true },
];

// N1/N2 block: binary flags, then EGT at [8]
const N_FIELDS: (Field | undefined)[] = [];
for (let i = 0; i < 8; i++) {
  N_FIELDS[i] = {
    key: `delta_flag_${i}`,
    label: `Delta flag ${i} (unscaled)`,
    unscaled: true,
  };
}
N_FIELDS[8] = {
  key: 'summary_egt',
  label: 'EGT (N block)',
  scale: tenths(' C'),
};

// S1/S2 (CFM): N1, N1 command, N2, EGT, fuel flow, P3. A trailing 7th value,
// when present, is not identified and stays in `remaining`.
const S_FIELDS: Field[] = [
  { key: 'n1', label: 'N1', scale: tenths(' %') },
  { key: 'n1_command', label: 'N1 Command', scale: tenths(' %') },
  { key: 'n2', label: 'N2', scale: tenths(' %') },
  { key: 'egt', label: 'EGT', scale: tenths(' C') },
  { key: 'fuel_flow', label: 'Fuel Flow' },
  {
    key: 'p3',
    label: 'P3 Burner Pressure',
    scale: { divisor: 10, decimals: 1, unit: ' psia' },
  },
];

// T1/T2 (CFM): T3, T25, TAT, static pressure, an unidentified position [4]
// (kept in `remaining`), VSV position (deg), VBV position (%)
const T_FIELDS: (Field | undefined)[] = [
  {
    key: 't3',
    label: 'T3 Compressor Discharge Temperature',
    scale: tenths(' C'),
  },
  {
    key: 't25',
    label: 'T25 Compressor Inlet Temperature',
    scale: tenths(' C'),
  },
  {
    key: 'tat_t',
    label: 'Total Air Temperature (T block)',
    scale: tenths(' C'),
  },
  {
    key: 'static_pressure',
    label: 'Static Pressure',
    scale: { divisor: 10, decimals: 1, unit: ' psi' },
  },
  undefined,
  {
    key: 'vsv',
    label: 'VSV Position (Variable Stator Vanes)',
    scale: whole(' deg'),
  },
  {
    key: 'vbv',
    label: 'VBV Position (Variable Bleed Valve)',
    scale: whole(' %'),
  },
];

// V1/V2 (CFM): same EVMU vibration layout as the A02 V1/V2 group
const V_GROUP: Group = A02_GROUPS.find((g) => g.blocks.includes('V1'))!;

const A04_GROUPS: Group[] = [
  CE_GROUP,
  { blocks: ['EC', 'EE'], cfm: true, fields: EC_FIELDS },
  { blocks: ['N1', 'N2'], cfm: true, fields: N_FIELDS },
  { blocks: ['S1', 'S2'], cfm: true, fields: S_FIELDS },
  { blocks: ['T1', 'T2'], cfm: true, fields: T_FIELDS },
  V_GROUP,
];

// Blocks outside this list (V3, V4, …) are not decoded: they land in
// `remaining` as raw segments instead of being dropped or mislabeled.
// X1/X2 are not in the block set: no position is decoded (the [2] value caps
// at 100, valve-like, not a settled angle of attack), so the blocks stay in
// `remaining` as raw segments
const BLOCK = /^(CC|C1|CE|EC|EE|N1|N2|S1|S2|T1|T2|V1|V2)(.*)$/;

/**
 * Airbus ACMS engine take-off report <04> (A04), sent on H1 by A319/A320/A321,
 * legacy envelope `A04/A3xx04,…` (optionally prefixed `#DFB` when blocks were
 * joined on the ground). Header, then `/`-separated blocks: CC flight, C1
 * report codes, CE air data, per-engine EC/EE, N1/N2, S1/S2, T1/T2, V1/V2,
 * X1/X2. Engine blocks follow the CFM layout; other engine makers send them
 * in another layout, shown as sent. Fields whose identity is not established
 * stay in `remaining`. The modern envelope `A3xx,<serial>,<part>,<parts>,TB…/
 * REP004,…/body` is rewritten to the legacy shape, so the same groups apply;
 * its `C0` software block, `C2`-`C9` part numbers and REP counters stay in
 * `remaining`.
 */
export class Label_H1_A04 extends AcmsLegacyReport {
  name = 'label-h1-a04';

  protected reportNumber = '04';
  protected description = 'Engine Take-Off Report';
  protected blockRegex = BLOCK;
  protected groups = A04_GROUPS;
  // modern envelope: A320,006831,1,1,TB000000/REP004,65,02,1/CC…/…
  protected modernHeader =
    /^A(3[0-9A-Z]{2}),(\d{6}),(\d+),(\d+),[A-Z0-9]{8}\/REP(\d{3}),([^/]*)\//;

  // Unit-configuration codes (C1 field 4) for this report: gross weight and
  // fuel flow are x100 lb / x10 lb/h in the pound set, x10 kg / x1 kg/h in the
  // kilogram set.
  protected readonly poundConfigs = ['09', '10', '11', '12', '13', 'XX'];
  protected readonly kilogramConfigs = ['00', '01', '03', '06', '07', '53'];

  qualifiers() {
    // no preamble: the modern `A3xx,…/REP004,…` envelope has no fixed prefix,
    // so this plugin is tried for every H1 message and fails fast on others
    return { labels: ['H1'] };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    // transport markers, never content: `#DFB` may appear at every block
    // boundary of a joined report, and a leading ground-station prefix
    // `/QUKAXBA HFDPWCR.` may precede the envelope. Strip them for parsing;
    // the station prefix stays visible in `remaining`, and the result keeps
    // the original message.
    // strip `#DFB` first: a joined report may carry it before the station
    // prefix (`#DFB/QUKAXBA HFDPWCR.A320,…`)
    const noDfb = message.text.split('#DFB').join('');
    const stationPrefix = /^\/[A-Z0-9]{5,8} [A-Z0-9]{5,8}\./.exec(noDfb)?.[0];
    const text = noDfb.slice(stationPrefix?.length ?? 0);
    const result = super.decode({ ...message, text }, options);
    if (result.decoded) {
      result.message = message;
      if (stationPrefix) {
        ResultFormatter.unknown(result, stationPrefix, '/');
        // appending the prefix makes remaining non-empty: never 'full'
        if (result.decoder.decodeLevel === 'full')
          result.decoder.decodeLevel = 'partial';
      }
    }
    return result;
  }
}
