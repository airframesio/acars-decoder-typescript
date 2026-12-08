import { DmuMassUnit, dmuMassUnit } from './airbus_dmu';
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
  /** Last value of the cut final line, when it may be partial. */
  truncatedLast?: string;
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
 * DMU software id, and `cut` says the message stops inside its last line. A cut final line
 * is not read when it still has its layout's value count (the cut may have removed values);
 * when it has fewer, its complete values are read with the shortest layout that has at least
 * that many fields, and `partialLast` says whether its last value may be cut mid-field.
 */
export function readDmuBody(
  report: string,
  lines: string[],
  engine: string | undefined,
  units: DmuUnits,
  cut: boolean,
  partialLast = false,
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
    const isCutLast = cut && n === last;
    let layout = pickLayout(def, engine, code, values.length);
    let vals = values;
    if (!layout && isCutLast && values.length > 0) {
      // cut final line: read the values proven complete, keep a possibly
      // partial last value aside
      const complete = partialLast ? values.slice(0, -1) : values;
      if (partialLast) out.truncatedLast = values[values.length - 1];
      if (complete.length === 0) return;
      layout = pickLayoutPrefix(def, engine, code, complete.length);
      if (!layout) return;
      vals = complete;
    } else if (!layout || isCutLast) {
      return;
    }
    out.read[n] = true;
    // a cut line may have fewer values than its layout's fields: only the
    // complete values present are read
    layout
      .slice(0, vals.length)
      .forEach((key, i) => readValue(out, code, key, vals[i].trim(), units));
  });
  return out;
}

/** Field codes of every layout for this line, in table order. */
function lineLayouts(
  def: DmuReportDef,
  engine: string | undefined,
  code: string,
): string[][] {
  const match = (defs: DmuLineDef[]) =>
    defs.filter(([ids]) => ids.split(' ').includes(code));
  let candidates = match(def.lines);
  if (def.engine && engine === 'C') {
    const own = match(def.cfm ?? []);
    // An engine line the CFM56 layouts do not list is not read with the IAE one.
    if (own.length || !/^(?:X\d|\dX|C\d|CN)$/.test(code)) candidates = own;
  }
  return candidates.map(([, fields]) => fields.split(' '));
}

/** Field codes of the layout for this line, or undefined when none has this many values. */
function pickLayout(
  def: DmuReportDef,
  engine: string | undefined,
  code: string,
  count: number,
): string[] | undefined {
  return lineLayouts(def, engine, code).find(
    (fields) => fields.length === count,
  );
}

/** Shortest layout with at least `count` fields, for the complete prefix of a cut line. */
function pickLayoutPrefix(
  def: DmuReportDef,
  engine: string | undefined,
  code: string,
  count: number,
): string[] | undefined {
  return lineLayouts(def, engine, code)
    .filter((fields) => fields.length >= count)
    .sort((a, b) => a.length - b.length)[0];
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
  const n = (m[1] ? -1 : 1) * Number(m[2]);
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
