import { DecodeResult } from '../DecoderPluginInterface';
import { dmuTriggerMeaning } from './airbus_dmu_triggers';
import { ResultFormatter } from './result_formatter';

/**
 * The header lines that Airbus A318-A321 DMU reports share, standard and airline-programmed
 * alike, after the CC flight line:
 *
 *   C0SW030034100001                                  software and database
 *   C108,62733,9900,12,0010,0,0100,12,X               phase, counter, trigger, packs, bleeds
 *   CE0097,00973,102,157,1320,294,C32041              air data, weight, CG, DMU software
 *
 * About 129,000 reports from some 4,000 aircraft carry C1 in this nine-field form, across 40
 * report numbers.
 */

/** Flight phase, C1 field 1. `11`, `51` and `71` are phases 1.1, 5.1 and 7.1. */
export const DMU_PHASES: Record<string, string> = {
  '01': 'Electrical power on',
  '11': 'Engine start',
  '02': 'Taxi out',
  '03': 'Take-off roll',
  '04': 'Take-off roll',
  '05': 'Take-off climb',
  '51': 'Climb',
  '06': 'Cruise',
  '07': 'Descent',
  '71': 'Final approach',
  '08': 'Landing roll',
  '09': 'Taxi in',
  '10': 'Engine shutdown',
};

/**
 * Engine maker, the first letter of the DMU software id (CE field 7). Checked against the
 * engine type in national aircraft registers for every A318-A321 matched there (more than
 * 1,700 aircraft).
 */
export const DMU_ENGINES: Record<string, string> = {
  C: 'CFM56',
  I: 'IAE V2500',
  W: 'Pratt & Whitney PW1100G',
  F: 'CFM LEAP-1A',
};

/** Maker of the data management unit, the first letter of the C0 software id. */
export const DMU_VENDORS: Record<string, string> = {
  S: 'Sagem',
  T: 'Teledyne',
};

/** Bleed valves, C1 fields 5 and 7, one digit each, left to right; 1 is open. */
const BLEED_VALVES = [
  [
    'left wing anti-ice',
    'engine 1 nacelle anti-ice',
    'engine 1 pressure regulating',
    'engine 1 high pressure',
  ],
  [
    'engine 2 high pressure',
    'engine 2 pressure regulating',
    'engine 2 nacelle anti-ice',
    'right wing anti-ice',
  ],
];

export type DmuMassUnit = 'kg' | 'lb';

export interface DmuReportCodes {
  /** The nine C1 fields as sent; fields not read below are shown from here. */
  sent: string[];
  /** Flight phase code, when it is a known phase. */
  phase?: string;
  /**
   * Report counter (C1 field 2, first three digits), which steps by one per report. Some
   * units send `00000` and keep no count; then counter and previous_report are absent.
   */
  counter?: number;
  /**
   * Number of the report sent before this one (C1 field 2, last two digits). Over 28,266 pairs
   * of reports from one aircraft whose counters step by one, it names the earlier report in
   * 23,622.
   */
  previous_report?: string;
  trigger?: string;
  trigger_meaning?: string;
  /** Pack flow, left and right, as sent (C1 fields 4 and 8). */
  pack_flow?: [string, string];
  /** Bleed valves open (C1 fields 5 and 7). */
  bleed_open?: string[];
  crossfeed_open?: boolean;
  apu_bleed_open?: boolean;
}

export interface DmuAirData {
  /** Total air temperature, C. */
  tat?: number;
  /** Pressure altitude, feet. */
  altitude?: number;
  /** Calibrated airspeed, knots. */
  cas?: number;
  mach?: number;
  /** Gross weight in `gross_weight_unit`. */
  gross_weight?: number;
  gross_weight_unit?: DmuMassUnit;
  /** Centre of gravity, % MAC. */
  cg?: number;
  /** DMU software id (`C32041`); its first letter names the engine maker. */
  dmu_software?: string;
  engine?: string;
  /** CE fields that hold a value but could not be read, labelled (`GW 2800`). */
  unread?: string[];
}

const C1 =
  /^C1([0-9X]{2}),([0-9A-Z]{5}),(\d{4}),([-0-9X]{2}),([-0-9X]{4}),([-0-9X]),([-0-9X]{4}),([-0-9X]{2}),([-0-9X])$/;
const CE =
  /^CE([-N0-9X]{4}),([-N0-9X]{5}),([-0-9X]{3}),([-0-9X]{3}),([-0-9X]{4}),([-0-9X]{3}),([A-Z0-9]{6})$/;
const C0 = /^C0([A-Z])([A-Z])([A-Z0-9]{12})$/;

/**
 * `N000` and `-000` are zero, not negative zero (`Object.is(-0, 0)` is false, and the
 * shared fixtures compare with it). NaN stays NaN, so an unreadable field stays unread.
 * Apply it before any scaling: `-0 / 10` is still `-0`.
 */
export function signedZero(n: number): number {
  return Object.is(n, -0) ? 0 : n;
}

const signed = (v: string) =>
  /^[N-]\d+$/.test(v)
    ? signedZero(-Number(v.substring(1)))
    : /^\d+$/.test(v)
      ? Number(v)
      : NaN;

/**
 * The gross weight unit, from the value: the DMU sends hundreds of pounds or tens of kilograms,
 * and for an A318-A321 the two ranges do not overlap. Over 116,767 reports 48,184 fall in
 * 500-2600 (pounds) and 68,583 in 3000-11000 (kilograms); 2 fall in neither.
 */
export function dmuMassUnit(grossWeight: string): DmuMassUnit | undefined {
  if (!/^\d{4}$/.test(grossWeight)) return undefined;
  const v = Number(grossWeight);
  if (v >= 500 && v <= 2600) return 'lb';
  if (v >= 3000 && v <= 11000) return 'kg';
  return undefined;
}

/** Reads a C1 line (`C108,62733,9900,12,0010,0,0100,12,X`); report is the two-digit number. */
export function parseDmuC1(
  line: string,
  report?: string,
): DmuReportCodes | undefined {
  const m = C1.exec(line);
  if (!m) return undefined;
  const codes: DmuReportCodes = { sent: m.slice(1, 10) };
  if (DMU_PHASES[m[1]]) codes.phase = m[1];
  if (/^\d{5}$/.test(m[2]) && m[2] !== '00000') {
    codes.counter = Number(m[2].substring(0, 3));
    codes.previous_report = m[2].substring(3);
  }
  codes.trigger = m[3];
  const meaning = dmuTriggerMeaning(m[3], report);
  if (meaning) codes.trigger_meaning = meaning;
  codes.pack_flow = [m[4], m[8]];
  const open: string[] = [];
  [m[5], m[7]].forEach((bits, side) => {
    [...bits].forEach((b, i) => {
      if (b === '1') open.push(BLEED_VALVES[side][i]);
    });
  });
  if (/^[01]{4}$/.test(m[5]) && /^[01]{4}$/.test(m[7])) codes.bleed_open = open;
  if (/^[01]$/.test(m[6])) codes.crossfeed_open = m[6] === '1';
  if (/^[01]$/.test(m[9])) codes.apu_bleed_open = m[9] === '1';
  return codes;
}

/** Reads a CE line (`CE0097,00973,102,157,1320,294,C32041`). */
export function parseDmuCe(line: string): DmuAirData | undefined {
  const m = CE.exec(line);
  if (!m) return undefined;
  const air: DmuAirData = {};
  const unread: string[] = [];
  // a field of only X or - is not available; any other value that does not read is kept
  const keep = (name: string, v: string) => {
    if (!/^[-X]+$/.test(v)) unread.push(`${name} ${v}`);
  };
  const tat = signed(m[1]);
  if (!isNaN(tat)) air.tat = tat / 10;
  else keep('TAT', m[1]);
  const alt = signed(m[2]);
  if (!isNaN(alt)) air.altitude = alt;
  else keep('ALT', m[2]);
  const cas = signed(m[3]);
  if (!isNaN(cas)) air.cas = cas;
  else keep('CAS', m[3]);
  const mach = signed(m[4]);
  if (!isNaN(mach)) air.mach = mach / 1000;
  else keep('MN', m[4]);
  const unit = dmuMassUnit(m[5]);
  if (unit) {
    air.gross_weight = Number(m[5]) * (unit === 'lb' ? 100 : 10);
    air.gross_weight_unit = unit;
  } else keep('GW', m[5]);
  const cg = signed(m[6]);
  if (!isNaN(cg)) air.cg = cg / 10;
  else keep('CG', m[6]);
  if (!/^X+$/.test(m[7])) {
    air.dmu_software = m[7];
    if (DMU_ENGINES[m[7][0]]) air.engine = DMU_ENGINES[m[7][0]];
  }
  if (unread.length) air.unread = unread;
  return air;
}

/**
 * Pack flow for display: hundredths of kg/s on a unit set to kilograms. A unit set to pounds
 * sends values near 10 from some aircraft and near 98 from others, both about 1 lb/s if read
 * as tenths and hundredths, so its scale is left open and the value shown as sent, except on the
 * ECS report (`ecs`), where values up to 30 are tenths of lb/s.
 */
export function dmuPackFlow(
  value: string,
  unit?: DmuMassUnit,
  ecs = false,
): string {
  if (!/^\d{2}$/.test(value)) return 'not available';
  if (unit === 'kg') return `${(Number(value) / 100).toFixed(2)} kg/s`;
  if (ecs && unit === 'lb' && Number(value) <= 30) {
    return `${(Number(value) / 10).toFixed(1)} lb/s`;
  }
  return `${value} (unscaled)`;
}

/**
 * Adds the C1 report codes to the result and returns the fields it could not read, to be kept
 * in the remaining text. `unit` is the gross weight unit, when CE was read.
 */
export function dmuCodeItems(
  result: DecodeResult,
  codes: DmuReportCodes,
  unit?: DmuMassUnit,
  report?: string,
): string[] {
  const unread: string[] = [];
  const [phase, counter, , , bleed1, crossfeed, bleed2, , apu] = codes.sent;
  if (codes.phase) {
    ResultFormatter.raw(
      result,
      'flight_phase',
      'PH',
      'Flight Phase',
      DMU_PHASES[codes.phase],
      codes.phase,
    );
  } else if (!/^X+$/.test(phase)) {
    unread.push(`PH ${phase}`);
  }
  if (codes.counter !== undefined) {
    ResultFormatter.raw(
      result,
      'report_counter',
      'CNT',
      'Report Counter',
      `${codes.counter} (previous report ${codes.previous_report})`,
      { counter: codes.counter, previous_report: codes.previous_report },
    );
  } else if (counter !== '00000' && !/^X+$/.test(counter)) {
    unread.push(`CNT ${counter}`);
  }
  if (codes.trigger) {
    ResultFormatter.raw(
      result,
      'trigger_code',
      'CODE',
      'Report Trigger',
      codes.trigger_meaning
        ? `${codes.trigger} ${codes.trigger_meaning}`
        : `${codes.trigger} (not identified)`,
      codes.trigger,
    );
  }
  if (codes.pack_flow) {
    ResultFormatter.raw(
      result,
      'pack_flow',
      'PACK',
      'Pack Flow (left / right)',
      codes.pack_flow
        .map((v) => dmuPackFlow(v, unit, report === '19'))
        .join(' / '),
      codes.pack_flow,
    );
  }
  if (codes.bleed_open) {
    ResultFormatter.raw(
      result,
      'bleed_valves_open',
      'BLEED',
      'Bleed Valves Open',
      codes.bleed_open.length ? codes.bleed_open.join(', ') : 'none',
      codes.bleed_open,
    );
  } else if (!/^[-X]{8}$/.test(`${bleed1}${bleed2}`)) {
    // a valve sent as X: the digits are kept as sent
    unread.push(`BLEED ${bleed1},${bleed2}`);
  }
  if (codes.crossfeed_open !== undefined) {
    ResultFormatter.raw(
      result,
      'crossfeed_open',
      'XFEED',
      'Crossfeed Valve',
      codes.crossfeed_open ? 'open' : 'closed',
      codes.crossfeed_open,
    );
  }
  // X and - are not available; any other digit is kept as sent
  if (!/^[-01X]$/.test(crossfeed)) {
    unread.push(`XFEED ${crossfeed}`);
  }
  if (!/^[-01X]$/.test(apu)) unread.push(`APUB ${apu}`);
  if (codes.apu_bleed_open !== undefined) {
    ResultFormatter.raw(
      result,
      'apu_bleed_open',
      'APUB',
      'APU Bleed Valve',
      codes.apu_bleed_open ? 'open' : 'closed',
      codes.apu_bleed_open,
    );
  }
  return unread;
}

export function dmuAirItems(result: DecodeResult, air: DmuAirData) {
  if (air.tat !== undefined)
    ResultFormatter.totalAirTemp(result, String(air.tat));
  if (air.altitude !== undefined)
    ResultFormatter.altitude(result, air.altitude);
  if (air.cas !== undefined) {
    ResultFormatter.raw(
      result,
      'calibrated_airspeed',
      'CAS',
      'Calibrated Airspeed',
      `${air.cas} knots`,
      air.cas,
    );
  }
  if (air.mach !== undefined) ResultFormatter.mach(result, air.mach);
  if (air.gross_weight !== undefined) {
    ResultFormatter.raw(
      result,
      'gross_weight',
      'GWT',
      'Gross Weight',
      `${air.gross_weight} ${air.gross_weight_unit}`,
      air.gross_weight,
    );
    result.raw.gross_weight_unit = air.gross_weight_unit;
  }
  if (air.cg !== undefined) {
    ResultFormatter.raw(
      result,
      'center_of_gravity',
      'CG',
      'Centre of Gravity',
      `${air.cg.toFixed(1)} % MAC`,
      air.cg,
    );
  }
  if (air.dmu_software) {
    ResultFormatter.raw(
      result,
      'dmu_software',
      'DMUSW',
      'DMU Software',
      air.engine
        ? `${air.dmu_software} (${air.engine} engines)`
        : air.dmu_software,
      air.dmu_software,
    );
  }
}

/**
 * Reads a C0 line (`C0SW030034100001`): the unit's maker, the engine letter (as in the DMU
 * software id), then software and database ids. Undefined unless both letters are known.
 */
export function parseDmuC0(
  line: string,
): { vendor: string; engine: string; software: string } | undefined {
  const m = C0.exec(line);
  if (!m || !DMU_VENDORS[m[1]] || !DMU_ENGINES[m[2]]) return undefined;
  return {
    vendor: DMU_VENDORS[m[1]],
    engine: DMU_ENGINES[m[2]],
    software: m[3],
  };
}
