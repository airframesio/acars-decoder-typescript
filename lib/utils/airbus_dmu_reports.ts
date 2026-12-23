import { DmuMassUnit, dmuMassUnit, signedZero } from './airbus_dmu';
import {
  DMU_FIELDS,
  DMU_REPORTS,
  DmuFieldDef,
  DmuLineDef,
  DmuReportDef,
} from './airbus_dmu_layouts';
import { MaintenanceParameter } from './maintenance';

/**
 * The body lines of the standard A318-A321 reports, after the CC, C0, C1 and CE lines:
 *
 *   N11349,1349,3850,0798,0842,0235,06772      line N1, seven values
 *
 * Each line starts with a two-character identifier. Its values are read with the layout for
 * that identifier, and only when the line has exactly as many values as the layout has
 * fields; a line with more or fewer values stays unread. Engine reports lay out their engine
 * lines by engine type, and CFM56 and IAE V2500 layouts are known; engine and APU reports
 * from A320neo aircraft (`W` and `F` in the DMU software id) are not read. Load and ECS
 * reports read the same on every engine type.
 */
export interface DmuBodyRead {
  parameters: MaintenanceParameter[];
  /** For each body line, whether it was read (a line not read is left as sent). */
  read: boolean[];
  /** Values of read lines that could not be read (`V1 ECW1 1C000`). */
  unread: string[];
}

/**
 * The unit's settings: mass in kilograms or pounds, cockpit and cabin temperatures in Celsius
 * or Fahrenheit. Each is undefined when the report does not show it.
 */
export interface DmuUnits {
  mass?: DmuMassUnit;
  cabin?: 'C' | 'F';
}

/**
 * The units a REP block's fourth field sets: 1 kg and C, 2 lb and C, 3 kg and F, 4 lb and F;
 * 0 sends values as the source system gives them. Over 477,942 REP reports with a gross weight,
 * it disagrees with the mass unit in 45.
 */
export function dmuRepUnits(code: string | undefined): DmuUnits {
  switch (code) {
    case '1':
      return { mass: 'kg', cabin: 'C' };
    case '2':
      return { mass: 'lb', cabin: 'C' };
    case '3':
      return { mass: 'kg', cabin: 'F' };
    case '4':
      return { mass: 'lb', cabin: 'F' };
  }
  return {};
}

/** The title of a two-digit report number, or undefined. */
export function dmuReportTitle(report: string): string | undefined {
  return DMU_REPORTS[report]?.title;
}

/**
 * Reads the body lines of report `report` (two digits). `engine` is the first letter of the
 * DMU software id, and `cut` says the message stops inside its last line, which is then left
 * unread. `source` identifies the sending unit, for the report 19 scales that depend on it.
 */
export function readDmuBody(
  report: string,
  lines: string[],
  engine: string | undefined,
  units: DmuUnits,
  cut: boolean,
  source: DmuSource = {},
): DmuBodyRead {
  const out: DmuBodyRead = {
    parameters: [],
    read: lines.map(() => false),
    unread: [],
  };
  const def = DMU_REPORTS[report];
  if (!def || (!def.allEngines && engine !== 'C' && engine !== 'I')) {
    return out;
  }
  const last = lines.length - 1;
  lines.forEach((line, n) => {
    const code = line.substring(0, 2);
    const values = line.substring(2).split(',');
    // a line may end with a comma before the next `/`
    if (values.length > 1 && values[values.length - 1] === '') values.pop();
    const layout = pickLayout(def, engine, code, values.length);
    if (!layout || (cut && n === last)) return;
    out.read[n] = true;
    layout.forEach((key, i) => {
      const raw = values[i].trim();
      if (report === '19') {
        const word = values[0].trim();
        readEcsValue(out, code, key, raw, units, source, word);
      } else {
        readValue(out, code, key, raw, units);
      }
    });
  });
  return out;
}

/** Field codes of the layout for this line, or undefined when none has this many values. */
function pickLayout(
  def: DmuReportDef,
  engine: string | undefined,
  code: string,
  count: number,
): string[] | undefined {
  const match = (defs: DmuLineDef[]) =>
    defs.filter(([ids]) => ids.split(' ').includes(code));
  let candidates = match(def.lines);
  if (def.engine && engine === 'C') {
    const own = match(def.cfm ?? []);
    // An engine line the CFM56 layouts do not list is not read with the IAE one.
    if (own.length || !/^(?:X\d|\dX|C\d|CN)$/.test(code)) candidates = own;
  }
  return candidates
    .map(([, fields]) => fields.split(' '))
    .find((fields) => fields.length === count);
}

/** What identifies the unit that sent a report. */
export interface DmuSource {
  /** The REP block's second field (`64` in `REP019,64,01,1`). */
  variant?: string;
  /** DMU software id from the CE line (`W22012`). */
  software?: string;
}

/** REP block variants whose report 19 sends burner pressure in steps of 0.2 psia. */
const DOUBLE_STEP_PS3 = new Set(['65', '84']);

/**
 * One value of the ECS report (19), where some fields depend on the sending unit. `word` is the
 * first value of the line: on an X line, the pressure controller status word. Anything not
 * covered here is read like any other report's value.
 */
function readEcsValue(
  out: DmuBodyRead,
  line: string,
  key: string,
  raw: string,
  units: DmuUnits,
  source: DmuSource,
  word: string,
) {
  if (raw === '' || /^[-X_]+$/.test(raw)) return;
  // a tentative key follows the same rules and keeps its mark
  const tentative = key.endsWith('?');
  const id = key.replace(/\?$/, '');
  const field = DMU_FIELDS[id];
  const code = id.replace(/_\d+$/, '');
  const number = /^([N-])?(\d+)$/.exec(raw);
  const n = number ? (number[1] ? -1 : 1) * Number(number[2]) : undefined;
  const add = (value: number | string, unit?: string) => {
    const p: MaintenanceParameter = { name: field!.label, value, code, line };
    if (unit) p.unit = unit;
    if (tentative) p.tentative = true;
    out.parameters.push(p);
  };
  const unread = () => out.unread.push(`${line} ${code} ${raw}`);

  // engine serial numbers may hold letters
  // (a leading `N` is a letter here, not a minus sign)
  if (
    code === 'ESN' &&
    !/^\d+$/.test(raw) &&
    /^(?=.*\d)[0-9A-Z]{6}$/.test(raw)
  ) {
    return add(raw);
  }
  if (n !== undefined) {
    if (code === 'P3' && DOUBLE_STEP_PS3.has(source.variant ?? '')) {
      return add((n * 2) / 10, field!.unit);
    }
    // fan and core speeds cannot reach 130 %: the digits of two lines were joined
    if ((code === 'N1' || code === 'N2') && Math.abs(n) > 1300) return unread();
    // tenths of lb/s from a unit set to pounds; larger numbers are on another scale
    if (code === 'PF' && units.mass === 'lb') {
      return n >= 0 && n <= 30 ? add(n / 10, 'lb/s') : unread();
    }
    // Fahrenheit cabin temperatures: whole degrees or tenths, told apart by size
    if (field?.cabin && units.cabin === 'F') {
      if (n >= 32 && n <= 150) return add(n, 'F');
      return n >= 320 && n <= 1500 ? add(n / 10, 'F') : unread();
    }
  }
  // W220 units give this column another meaning while bit 3 of the status
  // word's third digit is clear
  if (
    code === 'PDC' &&
    source.software?.startsWith('W220') &&
    !(parseInt(word.charAt(2), 16) & 8)
  ) {
    return unread();
  }
  readValue(out, line, key, raw, units);
}

function readValue(
  out: DmuBodyRead,
  line: string,
  key: string,
  raw: string,
  units: DmuUnits,
) {
  // all X, dashes or underscores: not available
  if (raw === '' || /^[-X_]+$/.test(raw)) return;
  const tentative = key.endsWith('?');
  const id = key.replace(/\?$/, '');
  const field: DmuFieldDef | undefined = DMU_FIELDS[id];
  const code = id.replace(/_\d+$/, '');
  if (!field || field.kind === 'text') {
    out.unread.push(`${line} ${id === '-' ? '?' : code} ${raw}`);
    return;
  }
  const m = /^([N-])?(\d+)$/.exec(raw);
  const value = scaled(field, m, units);
  if (!value) {
    out.unread.push(`${line} ${code} ${raw}`);
    return;
  }
  const p: MaintenanceParameter = {
    name: field.label,
    value: value.value,
    code,
    line,
  };
  if (value.unit) p.unit = value.unit;
  if (tentative) p.tentative = true;
  out.parameters.push(p);
}

/** The value in its unit, or undefined when it does not read or its unit is not known. */
function scaled(
  field: DmuFieldDef,
  m: RegExpExecArray | null,
  units: DmuUnits,
): { value: number; unit?: string } | undefined {
  if (!m) return undefined;
  const n = signedZero((m[1] ? -1 : 1) * Number(m[2]));
  const value = n / 10 ** (field.decimals ?? 0);
  const unit = units.mass;
  // Fahrenheit cabin temperatures come in tenths from some units and whole degrees from others
  if (field.cabin) {
    return units.cabin === 'C' ? { value, unit: 'C' } : undefined;
  }
  switch (field.mass) {
    case 'fuel':
      // kg/h as sent; a unit set to pounds sends lb/h divided by 10
      if (unit === 'kg') return { value, unit: 'kg/h' };
      if (unit === 'lb') return { value: value * 10, unit: 'lb/h' };
      return undefined;
    case 'flow':
      // the scale of pack and bleed flow from a unit set to pounds is not settled
      return unit === 'kg' ? { value, unit: field.unit } : undefined;
    case 'weight': {
      const own = dmuMassUnit(m[2]);
      if (m[1] || !own) return undefined;
      return { value: n * (own === 'lb' ? 100 : 10), unit: own };
    }
  }
  return { value, unit: field.unit };
}
