/**
 * Maintenance and engine monitoring reports sent on H1: Bombardier MDC pages,
 * Boeing PLF fault reports, flight deck effect lists, Boeing APM and ACMS
 * reports, ACMF snapshots, GE engine reports and a few airline layouts.
 *
 * Each parser reads the report header (tail, flight, airports, time) and, where
 * the layout is known, the faults and parameters in the body. Field meanings
 * that were worked out from the messages (not from a published spec) are noted
 * where they are read.
 */

/** One fault, flight deck effect or maintenance message in a report. */
export interface MaintenanceFault {
  /**
   * `fde` flight deck effect, `message` maintenance/service message, `fault`
   * MDC fault, `warning` Airbus ECAM warning (WRN), `failure` Airbus CFDS
   * failure (FLR).
   */
  kind: 'fde' | 'message' | 'fault' | 'warning' | 'failure';
  /** Fault or message number as sent (PLF MSG/FDE number, MDC equation id, FDE code). */
  code?: string;
  /** ATA chapter (two digits), from the MDC `ATAcc-ss` line or the first digits of a Boeing message number. */
  ata_chapter?: string;
  /** ATA chapter and section (`32-51`) when the report names it. */
  ata?: string;
  /** System named by the report, else the ATA chapter's name. */
  system?: string;
  /** Unit or LRU the fault is on (MDC LRU line, PLF `DB` line). */
  lru?: string;
  /** Systems that reported the fault (Airbus FLR `/ID`). */
  reported_by?: string[];
  /** Status as sent (MDC `FAILED/WIRING`, PLF status letter). */
  status?: string;
  /** Fault text. */
  description?: string;
  /** Time of the fault as sent (HH:MM or HHMM or HHMMSS). */
  time?: string;
  /** Date of the fault as sent. */
  date?: string;
}

/** A measured value from a report body (engine trend, system parameters). */
export interface MaintenanceParameter {
  name: string;
  value: number;
  unit?: string;
}

export type MaintenanceFamily =
  | 'airbus_acms'
  | 'mdc'
  | 'plf'
  | 'fde'
  | 'apm'
  | 'acmf_snapshot'
  | 'boeing_acms'
  | 'ge_engine'
  | 'ual_hydraulic'
  | 'ual_pneumatic'
  | 'delta_239'
  | 'swa_engine'
  | 'lru_config'
  | 'apu_start'
  | 'apu_event'
  | 'engine_run';

export interface MaintenanceReport {
  family: MaintenanceFamily;
  /**
   * Report id as sent: `REP019`, `ENGINE TREND`, `ACM230`, `TOF`... Absent
   * on later parts of an Airbus report, which carry no REP block.
   */
  report?: string;
  /** Serial of this copy of the report (Airbus `016940`). */
  serial?: string;
  /** Human name of the report, when known. */
  name?: string;
  /** Aircraft type or model when the header carries it (`A321`, `737789`). */
  aircraft_type?: string;
  /** Flight phase the report was taken in, when the header says. */
  phase?: string;
  /** Message part and count (Airbus `1,2` = part 1 of 2). */
  part?: number;
  parts?: number;
  /** Engine position the report is for (GE engine reports). */
  engine?: number;
  faults?: MaintenanceFault[];
  parameters?: MaintenanceParameter[];
  /** APU run data (Airbus APU usage and start reports). */
  apu?: MaintenanceApu;
  /** The unit an LRU configuration report (CFG) is about. */
  lru?: MaintenanceLru;
  /** Engine start times (label 4L engine run reports). */
  engine_runs?: { engine: number; start?: string }[];
}

/** One unit and its part numbers, from a Boeing 787 CFG report. */
export interface MaintenanceLru {
  name: string;
  /** ATA reference of the unit as sent (`42-20-02`). */
  ata?: string;
  hardware_part_number?: string;
  hardware_serial_number?: string;
  /** Hardware modification level (HWML). */
  hardware_mod_level?: string;
}

/** One APU run, from an Airbus APU usage (REP230) or start (REP229) report. */
export interface MaintenanceApu {
  /** APU serial number (ASN). */
  serial?: string;
  /** APU hours and cycles since new (AHRS, ACYC). */
  hours?: number;
  cycles?: number;
  /** APU start and stop clocks, HHMMSS UTC. */
  start?: string;
  stop?: string;
  /** Fuel the APU burned on this run, in kg (APU BURN). */
  fuel_burn_kg?: number;
  /** Minutes the APU ran (APU USAGE). */
  run_minutes?: number;
  /** Flight phase when the APU started or stopped (label 5Z `/OO`). */
  phase?: string;
}

/** ATA iSpec 2200 chapter names. */
export const ATA_CHAPTERS: Record<string, string> = {
  '05': 'Time Limits / Maintenance Checks',
  '06': 'Dimensions and Areas',
  '07': 'Lifting and Shoring',
  '08': 'Leveling and Weighing',
  '09': 'Towing and Taxiing',
  '10': 'Parking, Mooring, Storage',
  '11': 'Placards and Markings',
  '12': 'Servicing',
  '18': 'Vibration and Noise Analysis',
  '20': 'Standard Practices - Airframe',
  '21': 'Air Conditioning',
  '22': 'Auto Flight',
  '23': 'Communications',
  '24': 'Electrical Power',
  '25': 'Equipment / Furnishings',
  '26': 'Fire Protection',
  '27': 'Flight Controls',
  '28': 'Fuel',
  '29': 'Hydraulic Power',
  '30': 'Ice and Rain Protection',
  '31': 'Indicating / Recording Systems',
  '32': 'Landing Gear',
  '33': 'Lights',
  '34': 'Navigation',
  '35': 'Oxygen',
  '36': 'Pneumatic',
  '37': 'Vacuum',
  '38': 'Water / Waste',
  '41': 'Water Ballast',
  '42': 'Integrated Modular Avionics',
  '44': 'Cabin Systems',
  '45': 'Central Maintenance System',
  '46': 'Information Systems',
  '47': 'Inert Gas System',
  '49': 'Airborne Auxiliary Power',
  '50': 'Cargo and Accessory Compartments',
  '51': 'Standard Practices and Structures',
  '52': 'Doors',
  '53': 'Fuselage',
  '54': 'Nacelles / Pylons',
  '55': 'Stabilizers',
  '56': 'Windows',
  '57': 'Wings',
  '61': 'Propellers',
  '70': 'Standard Practices - Engine',
  '71': 'Power Plant',
  '72': 'Engine',
  '73': 'Engine Fuel and Control',
  '74': 'Ignition',
  '75': 'Air',
  '76': 'Engine Controls',
  '77': 'Engine Indicating',
  '78': 'Exhaust',
  '79': 'Oil',
  '80': 'Starting',
  '83': 'Accessory Gearboxes',
};

const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

/** 1-12 for a three-letter month name (any case), NaN otherwise. */
export function monthNumber(name: string): number {
  const i = MONTHS.indexOf(name.toUpperCase());
  return i < 0 ? NaN : i + 1;
}

/** Seconds since the epoch for a UTC date and time; NaN when a part is invalid. */
export function utcEpoch(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0,
): number {
  if (year < 100) year += 2000;
  const values = [year, month, day, hour, minute, second];
  if (values.some((v) => isNaN(v))) return NaN;
  if (month < 1 || month > 12 || day < 1 || day > 31) return NaN;
  if (hour > 23 || minute > 59 || second > 59) return NaN;
  const ms = Date.UTC(year, month - 1, day, hour, minute, second);
  const check = new Date(ms);
  if (check.getUTCDate() !== day) return NaN;
  return ms / 1000;
}

/** True for a valid HHMMSS clock. */
export function isHhmmss(value: string): boolean {
  return /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(value);
}

/** The ATA chapter name for a code or a number starting with the chapter. */
export function ataSystem(chapter: string | undefined): string | undefined {
  return chapter ? ATA_CHAPTERS[chapter] : undefined;
}

/** Splits report text into lines; reports end lines with \r\n, \n\r, \n or a bare \r. */
export function reportLines(text: string): string[] {
  return text.split(/\r\n|\n\r|\n|\r/);
}

/** One line per fault, for the formatted items. */
export function faultSummary(fault: MaintenanceFault): string {
  const parts: string[] = [];
  if (fault.ata) parts.push(`ATA ${fault.ata}`);
  else if (fault.ata_chapter) parts.push(`ATA ${fault.ata_chapter}`);
  if (fault.system) parts.push(fault.system);
  if (fault.lru) parts.push(fault.lru);
  if (fault.description) parts.push(fault.description);
  if (fault.status) parts.push(`(${fault.status})`);
  if (fault.code) parts.push(`[${fault.code}]`);
  if (fault.time) parts.push(`at ${fault.time}`);
  return parts.join(' ');
}

// ---------------------------------------------------------------------------
// Bombardier CRJ MDC (Maintenance Diagnostic Computer) report pages.
// ---------------------------------------------------------------------------

/** Header fields of an MDC page. */
export interface MdcHeader {
  report: string;
  filename?: string;
  time?: string;
  /** `30Nov2026` */
  date?: string;
}

const MDC_PARAMETER =
  /^\s*([A-Z][A-Z0-9 /().+,-]*?[A-Z0-9)])\s{2,}(-?\d+(?:\.\d+)?)(?:\s+(%|[A-Z][A-Z/]*))?\s*$/;
const MDC_ATA = /^\s*ATA\s?(\d\d)-(\d\d)\s+(\S.*?)\s*$/;
const MDC_LRU =
  /^\s+(\S.*?)(?:\s{2,}([A-Z0-9-]+))?(?:\s+(\d\d[A-Za-z]{3}\d{4}))?\s*$/;
const MDC_STATUS = /^\s+(\S.*?)(?:\s{2,}(\d{4,5})\s+(\d\d:\d\d))?\s*$/;

/**
 * Reads an MDC page: the header, then parameter lines (engine trend, system
 * parameters, engine config/exceedance) or fault entries (current faults,
 * fault history, service messages).
 */
export function parseMdc(text: string): {
  header: MdcHeader;
  report: MaintenanceReport;
  leg?: string;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  let i = 0;
  // Later pages are numbered `PAGE 00002`, or `2-115` on some CRJ
  // operators' reports (the second number is not read yet), which are only
  // taken with the fault table's column titles.
  const paged = /^PAGE (\d+)\s*$/.exec(lines[0]);
  const dashed = paged ? null : /^(\d{1,3})-(\d{1,4})\s*$/.exec(lines[0] ?? '');
  if (dashed && !/^\s*ATA\/LRU\/STATUS/m.test(text)) return null;
  const page = paged ?? dashed;
  if (page) i++;
  const title = /^MDC REPORT:\s*(.*?)\s*$/.exec(lines[i] ?? '');
  // Pages after the first carry no title: the rest of the report's faults
  // or parameters.
  if ((!title || title[1].length === 0) && !(page && Number(page[1]) > 1)) {
    return null;
  }
  const header: MdcHeader = { report: title ? title[1] : '' };
  const headerLines: string[] = [];
  if (title) i++;
  for (; i < lines.length; i++) {
    const kv =
      /^(WRITE OPTION|FILENAME|TIME|DATE|MDC APPLICATION PN|MDC TABLES PN):\s*(.*?)\s*$/.exec(
        lines[i],
      );
    if (!kv) break;
    if (kv[1] === 'FILENAME') header.filename = kv[2];
    else if (kv[1] === 'TIME') header.time = kv[2];
    else if (kv[1] === 'DATE') header.date = kv[2];
    // Write option and part numbers are not named fields yet.
    else headerLines.push(`${kv[1]}: ${kv[2]}`);
  }

  const report: MaintenanceReport = {
    family: 'mdc',
    report: header.report,
    name: header.report ? `MDC ${titleCase(header.report)}` : 'MDC Report',
  };
  if (page) report.part = Number(page[1]);
  const faults: MaintenanceFault[] = [];
  const parameters: MaintenanceParameter[] = [];
  const unparsed: string[] = [...headerLines];
  if (dashed) unparsed.unshift(dashed[2]);
  let leg: string | undefined;
  let fault: MaintenanceFault | undefined;
  // Lines of the current fault entry after its ATA line: LRU, status,
  // message. The INTERMITNT/flight/phase line and the diagnostic data that
  // follow are kept unread.
  let faultLine = 0;
  let inDiagnostics = false;

  // A message cut at the end of an ACARS block ends mid-line (`L FUEL FLOW
  // 1`); the rest is in the next message, so the last line is not read.
  const cut = !/[\r\n]\s*$/.test(text) && lines.length - 1 >= i;
  const end = cut ? lines.length - 1 : lines.length;

  for (; i < end; i++) {
    const line = lines[i];
    if (line.trim().length === 0) continue;
    const ata = MDC_ATA.exec(line);
    if (ata) {
      fault = {
        kind: 'fault',
        ata_chapter: ata[1],
        ata: `${ata[1]}-${ata[2]}`,
        system: ata[3],
      };
      faults.push(fault);
      faultLine = 1;
      inDiagnostics = false;
      continue;
    }
    const legLine = /^LEG:\s*(\d+)\s*(.*)$/.exec(line);
    if (legLine) {
      leg = legLine[1];
      // The leg's own date and time are not named fields yet.
      if (legLine[2].trim()) unparsed.push(legLine[2].trim());
      continue;
    }
    if (fault) {
      const eq = /^\s*Equation ID:\s*(\S+)/.exec(line);
      if (eq) {
        fault.code = eq[1];
        inDiagnostics = true;
        continue;
      }
      if (inDiagnostics) {
        // Column titles of the diagnostic block carry no value.
        if (!/^\s*(LRU DIAGNOSTIC DATA|LRU NAME\s+DATA)\s*$/.test(line)) {
          unparsed.push(line.trim());
        }
        continue;
      }
      if (faultLine === 1) {
        faultLine++;
        // LRU, component id (kept unread) and date.
        const lru = MDC_LRU.exec(line);
        if (lru) {
          fault.lru = lru[1];
          if (lru[2]) unparsed.push(lru[2]);
          if (lru[3]) fault.date = lru[3];
          continue;
        }
      } else if (faultLine === 2) {
        faultLine++;
        // Status, leg (kept unread) and time.
        const status = MDC_STATUS.exec(line);
        if (status) {
          fault.status = status[1];
          if (status[2]) unparsed.push(status[2]);
          if (status[3]) fault.time = status[3];
          continue;
        }
      } else if (faultLine === 3) {
        faultLine++;
        fault.description = line.trim();
        continue;
      }
      unparsed.push(line.trim());
      continue;
    }
    if (
      /^[-\s]+$/.test(line) ||
      /^\s*(ATA\/LRU|FAULT MESSAGE\/|PARAMETER\s)/.test(line)
    ) {
      continue;
    }
    const param = MDC_PARAMETER.exec(line);
    if (param) {
      parameters.push({
        name: param[1].replace(/\s+/g, ' '),
        value: Number(param[2]),
        ...(param[3] ? { unit: param[3] } : {}),
      });
      continue;
    }
    unparsed.push(line.trim());
  }

  // The cut line comes last, as in the message.
  if (cut && lines[end].trim().length > 0) unparsed.push(lines[end].trim());
  if (faults.length > 0) report.faults = faults;
  if (parameters.length > 0) report.parameters = parameters;
  return { header, report, leg, unparsed };
}

function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w.length > 0 ? w[0].toUpperCase() + w.substring(1) : w))
    .join(' ');
}

// ---------------------------------------------------------------------------
// Boeing PLF (Present Leg Faults) reports from the onboard maintenance
// function: 737NG/MAX, 777, 787.
// ---------------------------------------------------------------------------

export interface PlfHeader {
  page: number;
  date: string;
  time: string;
  airline?: string;
  tail: string;
  flight: string;
  departure: string;
  arrival: string;
}

const PLF_HEADER =
  /^PLF (\d+) (\d\d)([A-Z]{3})(\d\d) (\d{4}) (?:([A-Z0-9]{2}) )?(\S+) (\S+) ([A-Z0-9]{4})\/([A-Z0-9]{4})\b(.*)$/;
const PLF_FDE = /^FDE (\d{6,10}) ([A-Z]) (\d{4}) (\d\d[A-Z]{3}\d\d)\s*(.*)$/;
const PLF_MSG = /^MSG (\d{5,8}) ([A-Z]) (\d{4}) (\d\d[A-Z]{3}\d\d)\s*(.*)$/;

export function parsePlf(text: string): {
  header: PlfHeader;
  timestamp: number;
  report: MaintenanceReport;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  const h = PLF_HEADER.exec(lines[0]);
  if (!h) return null;
  const header: PlfHeader = {
    page: Number(h[1]),
    date: `${h[2]}${h[3]}${h[4]}`,
    time: h[5],
    tail: h[7],
    flight: h[8],
    departure: h[9],
    arrival: h[10],
  };
  if (h[6]) header.airline = h[6];
  // Software part numbers and the leg status after the route are not named
  // fields yet.
  const trailer = h[11].trim();
  const timestamp = utcEpoch(
    Number(h[4]),
    monthNumber(h[3]),
    Number(h[2]),
    Number(h[5].substring(0, 2)),
    Number(h[5].substring(2, 4)),
  );

  const faults: MaintenanceFault[] = [];
  const unparsed: string[] = [];
  if (trailer) unparsed.push(trailer);
  let last: MaintenanceFault | undefined;
  for (const line of lines.slice(1)) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;
    const fde = PLF_FDE.exec(trimmed);
    const msg = fde ? null : PLF_MSG.exec(trimmed);
    const m = fde ?? msg;
    if (m) {
      last = {
        kind: fde ? 'fde' : 'message',
        code: m[1],
        ata_chapter: m[1].substring(0, 2),
        system: ataSystem(m[1].substring(0, 2)),
        status: m[2],
        time: m[3],
        date: m[4],
      };
      faults.push(last);
      // Flight phase, class and flags after the date: not named yet.
      if (m[5].trim()) unparsed.push(m[5].trim());
      continue;
    }
    const db = /^DB (.*)$/.exec(trimmed);
    if (db && last && db[1].trim().length > 0) {
      last.lru = db[1].trim();
      continue;
    }
    // The NCMM "not correlated" divider and the end marker carry nothing.
    // Correlation lines (FRC fault reporting code, OC occurrence, PD
    // parameter data) are kept unread.
    if (trimmed === 'NCMM' || trimmed === 'EOR') continue;
    unparsed.push(trimmed);
  }

  const report: MaintenanceReport = {
    family: 'plf',
    report: 'PLF',
    name: 'Present Leg Faults',
    part: header.page,
  };
  if (faults.length > 0) report.faults = faults;
  return { header, timestamp, report, unparsed };
}

// ---------------------------------------------------------------------------
// Flight deck effect lists (Embraer E-Jets and CRJs at SkyWest, Republic,
// Jazz): `FDE<hhmmss><mmdd><xxx>` then `<hhmmss><code> <n> <n>` lines.
// ---------------------------------------------------------------------------

export function parseFdeList(text: string): {
  time: string;
  month: number;
  day: number;
  suffix: string;
  report: MaintenanceReport;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  const h = /^FDE(\d{6})(\d\d)(\d\d)(\S*)\s*$/.exec(lines[0]);
  if (!h || !isHhmmss(h[1])) return null;
  if (Number(h[2]) < 1 || Number(h[2]) > 12) return null;
  if (Number(h[3]) < 1 || Number(h[3]) > 31) return null;
  const faults: MaintenanceFault[] = [];
  const unparsed: string[] = [];
  for (const line of lines.slice(1)) {
    if (line.trim().length === 0) continue;
    const e = /^(\d{6})(\d{4,5})\s+(\d+)\s+(\d+)\s*$/.exec(line);
    if (e) {
      faults.push({ kind: 'fde', code: e[2], time: e[1] });
      // The two counts after the code are not named fields yet.
      unparsed.push(`${e[3]} ${e[4]}`);
    } else {
      unparsed.push(line.trim());
    }
  }
  const report: MaintenanceReport = {
    family: 'fde',
    report: 'FDE',
    name: 'Flight Deck Effects',
  };
  if (faults.length > 0) report.faults = faults;
  return {
    time: h[1],
    month: Number(h[2]),
    day: Number(h[3]),
    suffix: h[4],
    report,
    unparsed,
  };
}

// ---------------------------------------------------------------------------
// Boeing APM (Airplane Performance Monitoring) cruise snapshots.
//   B03A\r\nAPM     N47569          UAL1385 KIADKLAX011226070620,737789     ,BCG3AL2000002,.776,,448.8,269.2,,,-26.68,,,33989,,,168073,,,2592,2598,,, 84.76, 84.77
//   APM    3 A6-BLL         ETD871  VHHHOMAA301126152650,\r\n,70990054,.847,,,309.7,,, -3.67,,,32000,,,457817,,,6751,6686,,,\r\n 87.93, 87.94,,,...
// The value positions were checked against each other: TAT and Mach give an
// ISA-like static temperature at the reported altitude, TAS matches Mach. In
// this layout weights are pounds, speeds knots, fuel flow pounds per hour and
// N1 percent (gross weights of 168,073 on a 737 MAX 9 and 457,817 on a 777
// only fit pounds). Columns not read here stay in `rest`.
// ---------------------------------------------------------------------------

export interface ApmSnapshot {
  page?: number;
  tail: string;
  flight: string;
  departure: string;
  arrival: string;
  /** DDMMYY */
  date: string;
  /** HHMMSS */
  time: string;
  model?: string;
  mach?: number;
  true_airspeed?: number;
  calibrated_airspeed?: number;
  total_air_temperature?: number;
  altitude?: number;
  gross_weight?: number;
  /** Per engine, numbered from 1. */
  fuel_flow?: { engine: number; value: number }[];
  n1?: { engine: number; value: number }[];
  latitude?: number;
  longitude?: number;
}

const APM_HEADER =
  /^(?:B03A\s*(?:\r\n|\n))?APM\s+(\d*)\s+(\S+)\s+(\S+)\s+([A-Z]{4})([A-Z]{4})(\d{6})(\d{6}),/;

export function parseApm(text: string): {
  snapshot: ApmSnapshot;
  rest: string;
} | null {
  const h = APM_HEADER.exec(text);
  if (!h) return null;
  const snapshot: ApmSnapshot = {
    tail: h[2],
    flight: h[3],
    departure: h[4],
    arrival: h[5],
    date: h[6],
    time: h[7],
  };
  if (h[1]) snapshot.page = Number(h[1]);
  const body = text.substring(h[0].length).replace(/\r|\n/g, '');
  const f = body.split(',');
  const num = (i: number) => {
    const v = (f[i] ?? '').trim();
    return v.length > 0 && /^[-+]?\d*\.?\d+$/.test(v) ? Number(v) : undefined;
  };
  const used = new Set<number>();
  const model = (f[0] ?? '').trim();
  if (model) {
    snapshot.model = model;
    used.add(0);
  }
  const set = <K extends keyof ApmSnapshot>(
    key: K,
    i: number,
    v: ApmSnapshot[K],
  ) => {
    if (v !== undefined) {
      snapshot[key] = v;
      used.add(i);
    }
  };
  set('mach', 2, num(2));
  set('true_airspeed', 4, num(4));
  set('calibrated_airspeed', 5, num(5));
  set('total_air_temperature', 8, num(8));
  set('altitude', 11, num(11));
  set('gross_weight', 14, num(14));
  const perEngine = (columns: number[]) => {
    const values: { engine: number; value: number }[] = [];
    columns.forEach((c, i) => {
      const value = num(c);
      if (value === undefined) return;
      values.push({ engine: i + 1, value });
      used.add(c);
    });
    return values.length > 0 ? values : undefined;
  };
  // Columns 19 and 20 sit between fuel flow and N1 and are not read: no
  // four-engine sample has shown whether they are engines 3 and 4.
  // perEngine marks the columns it reads, so an unread engine column
  // (N/A) stays in the rest.
  const fuelFlow = perEngine([17, 18]);
  if (fuelFlow) snapshot.fuel_flow = fuelFlow;
  const n1 = perEngine([21, 22]);
  if (n1) snapshot.n1 = n1;
  // Position, in degrees, further on (not in every report: long ones are cut
  // at the block boundary).
  const lat = num(43);
  const lon = num(46);
  if (
    lat !== undefined &&
    lon !== undefined &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  ) {
    snapshot.latitude = lat;
    snapshot.longitude = lon;
    used.add(43);
    used.add(46);
  }
  // Read columns are blanked, so the rest keeps the column positions.
  const rest = f
    .map((v, i) => (used.has(i) ? '' : v))
    .join(',')
    .replace(/[,\s]+$/, '');
  return { snapshot, rest };
}

// ---------------------------------------------------------------------------
// ACMF snapshot files (Embraer E-Jets and Boeing): the CSV file name, then
//   ACMF SNAPSHOT REPORT 2026DEC01 10:25:01
//   A/C N307LH
//   SWVER 23.2 APPVER S.4.1    APPNAME OEM.ACM
// ---------------------------------------------------------------------------

export interface AcmfSnapshot {
  file: string;
  /** `ACMF230`, `APM_REPORT_B` */
  report: string;
  /** `CRUISE`, `TAKEOFF` (from the file name), when present. */
  phase?: string;
  timestamp: number;
  tail?: string;
  software_version?: string;
  application_version?: string;
  application?: string;
}

export function parseAcmfSnapshot(text: string): {
  snapshot: AcmfSnapshot;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  const file =
    /^(([A-Z0-9_]+?)_(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)S\.CSV)\s*$/.exec(
      lines[0],
    );
  if (!file || !/^ACMF SNAPSHOT REPORT\b/.test(lines[1] ?? '')) return null;
  let report = file[2];
  let phase: string | undefined;
  const named = /^(ACMF\d+)_([A-Z_]+)$/.exec(report);
  if (named) {
    report = named[1];
    phase = named[2];
  }
  const snapshot: AcmfSnapshot = {
    file: file[1],
    report,
    timestamp: utcEpoch(
      Number(file[3]),
      Number(file[4]),
      Number(file[5]),
      Number(file[6]),
      Number(file[7]),
      Number(file[8]),
    ),
  };
  if (phase) snapshot.phase = phase;
  // The report line repeats the file time to the second; kept unread.
  const unparsed: string[] = [lines[1].trim()];
  for (const line of lines.slice(2)) {
    // Text after the values read is kept unread.
    const tail = /^A\/C\s+(\S+)(.*)$/.exec(line);
    if (tail) {
      snapshot.tail = tail[1];
      if (tail[2].trim()) unparsed.push(tail[2].trim());
      continue;
    }
    const sw = /^SWVER\s+(\S+)\s+APPVER\s+(\S+)\s+APPNAME\s+(\S+)(.*)$/.exec(
      line,
    );
    if (sw) {
      snapshot.software_version = sw[1];
      snapshot.application_version = sw[2];
      snapshot.application = sw[3];
      if (sw[4].trim()) unparsed.push(sw[4].trim());
      continue;
    }
    if (line.trim().length > 0) unparsed.push(line.trim());
  }
  return { snapshot, unparsed };
}

// ---------------------------------------------------------------------------
// Boeing 747/777 ACMS reports:
//   ACM01ACM230FSG-STBE  BAW8DS  KLAXEGLL011226  46ER051803271303170BAB23200
// `ACM<nnn>` is the report (210/211 takeoff, 220/221 climb, 230/245/300
// cruise, as the phase code beside it shows), then the tail, flight, route,
// DDMMYY date, a counter, the phase code and the HHMMSS time.
// ---------------------------------------------------------------------------

export interface BoeingAcmsHeader {
  version: string;
  report: string;
  variant: string;
  tail: string;
  flight: string;
  departure: string;
  arrival: string;
  /** DDMMYY */
  date: string;
  counter: string;
  phase: string;
  /** HHMMSS */
  time: string;
}

const BOEING_ACMS =
  /^ACM(\d\d)ACM(\d{3})([A-Z])S(.+?)\s*([A-Z]{3}\d{1,4}[A-Z]{0,2})\s+([A-Z]{4})([A-Z]{4})(\d{6})\s*(\d+)([A-Z]{2})(\d{6})/;

export const ACMS_PHASES: Record<string, string> = {
  TR: 'Takeoff',
  CL: 'Climb',
  ER: 'Cruise',
};

export function parseBoeingAcms(text: string): {
  header: BoeingAcmsHeader;
  rest: string;
} | null {
  const h = BOEING_ACMS.exec(text);
  if (!h) return null;
  return {
    header: {
      version: h[1],
      report: h[2],
      variant: h[3],
      tail: h[4].trim(),
      flight: h[5],
      departure: h[6],
      arrival: h[7],
      date: h[8],
      counter: h[9],
      phase: h[10],
      time: h[11],
    },
    rest: text.substring(h[0].length),
  };
}

// ---------------------------------------------------------------------------
// GE engine reports (GE90, GEnx) in an ARINC 622 style envelope addressed to
// GE (`ILNGE7X`):
//   /ILNGE7X.TOF005KE HL87302KAL072    261130211732CYVRRKSI-0940504...
//   /ILNGE7X.CLB103.N635UPUP2UPS211    261130164432KSDFEDDK+00007...
// Version 1xx puts the 7-character tail before the airline code, others after
// it. The digit before the flight is the engine position (1-2 on twins, up to
// 4 on 747s in the samples). The time is YYMMDDHHMMSS.
// ---------------------------------------------------------------------------

export interface GeEngineHeader {
  address: string;
  report: string;
  version: string;
  airline: string;
  tail: string;
  engine: number;
  flight: string;
  timestamp: number;
  departure?: string;
  arrival?: string;
}

export const GE_REPORTS: Record<string, string> = {
  TOF: 'Takeoff',
  CLB: 'Climb',
  SCR: 'Stable Cruise',
};

const GE_TAIL_FIRST =
  /^(.{7})([A-Z0-9]{2})(\d)(\S+)\s*(\d{12})([A-Z0-9]{4})([A-Z0-9]{4})/;
const GE_AIRLINE_FIRST =
  /^([A-Z0-9]{2})(.{7})(\d)(\S+)\s*(\d{12})([A-Z0-9]{4})([A-Z0-9]{4})/;

export function parseGeEngine(text: string): {
  header: GeEngineHeader;
  rest: string;
} | null {
  const env = /^\/([A-Z0-9]{7})\.([A-Z0-9]{3})(\d{3})/.exec(text);
  if (!env) return null;
  const body = text.substring(env[0].length);
  const tailFirst = env[3].startsWith('1');
  const m = (tailFirst ? GE_TAIL_FIRST : GE_AIRLINE_FIRST).exec(body);
  if (!m) return null;
  const [tailField, airline] = tailFirst ? [m[1], m[2]] : [m[2], m[1]];
  const ts = m[5];
  const header: GeEngineHeader = {
    address: env[1],
    report: env[2],
    version: env[3],
    airline,
    tail: tailField.replace(/^[.\s]+/, '').trim(),
    engine: Number(m[3]),
    flight: m[4],
    timestamp: utcEpoch(
      Number(ts.substring(0, 2)),
      Number(ts.substring(2, 4)),
      Number(ts.substring(4, 6)),
      Number(ts.substring(6, 8)),
      Number(ts.substring(8, 10)),
      Number(ts.substring(10, 12)),
    ),
  };
  // A route field that is not an ICAO code stays in the rest.
  const unread: string[] = [];
  if (/^[A-Z]{4}$/.test(m[6])) header.departure = m[6];
  else unread.push(m[6]);
  if (/^[A-Z]{4}$/.test(m[7])) header.arrival = m[7];
  else unread.push(m[7]);
  if (isNaN(header.timestamp)) return null;
  unread.push(body.substring(m[0].length));
  return { header, rest: unread.join(',') };
}

// ---------------------------------------------------------------------------
// United 737 HYD and PNM reports (hydraulic and pneumatic system data).
//   HYDN27246011226KDENCYVR10862000 4000...   tail, DDMMYY, route
//   PNM4G941N15751120100393374152515350KIAHKDFWCRS 8925...   type, tail, route, phase
// The phase is a 4-character field, space padded: CRS, CLMB, DESC, TOFF,
// SCR1, SCR2. The digits between the tail and the route are not read yet.
// United tails are six characters (N + five).
// ---------------------------------------------------------------------------

export function parseUalHydraulic(text: string): {
  tail: string;
  date: string;
  departure: string;
  arrival: string;
  rest: string;
} | null {
  const m = /^HYD(N[0-9A-Z]{5})(\d\d)(\d\d)(\d\d)([A-Z]{4})([A-Z]{4})/.exec(
    text,
  );
  if (!m) return null;
  return {
    tail: m[1],
    date: `${m[2]}${m[3]}${m[4]}`,
    departure: m[5],
    arrival: m[6],
    rest: text.substring(m[0].length),
  };
}

export function parseUalPneumatic(text: string): {
  type?: string;
  tail: string;
  departure: string;
  arrival: string;
  phase: string;
  rest: string;
} | null {
  const m =
    /^PNM([0-9][A-Z0-9]{4})?(N[0-9A-Z]{5})([\d ]+?)([A-Z]{4})([A-Z]{4})([A-Z][A-Z0-9 ]{3})/.exec(
      text,
    );
  if (!m) return null;
  return {
    ...(m[1] ? { type: m[1] } : {}),
    tail: m[2],
    departure: m[4],
    arrival: m[5],
    phase: m[6].trim(),
    rest: `${m[3]},${text.substring(m[0].length)}`,
  };
}

// ---------------------------------------------------------------------------
// Delta 239 reports (mainline, 717, 757):
//   239N919DU0904113026162035779 3795-10018319-23-50250 50AA-528 27960\r\n 282 41200212776300B0GMYKATLKSMF
// tail (6, sometimes 5), flight (4), date (6, MMDDYY or DDMMYY by fleet, space padded),
// HHMMSS (space padded), 3 characters, latitude and longitude in hundredths
// of a degree, flight level, TAT, SAT, wind direction and speed; the route
// ends the message. The date order differs between fleets, so only the time
// is read.
// ---------------------------------------------------------------------------

export interface Delta239 {
  tail: string;
  flight: string;
  /** Six characters as sent: MMDDYY or DDMMYY depending on the fleet. */
  date: string;
  time: string;
  latitude: number;
  longitude: number;
  flight_level: number;
  total_air_temperature: number;
  static_air_temperature: number;
  wind_direction: number;
  wind_speed: number;
  departure?: string;
  arrival?: string;
}

// The tail is five or six characters; both widths are tried (see
// parseDelta239).
const DELTA_239_FIELDS =
  /^(\d[\d ]{3})([\d ]{6})([\d ]{6})([\d ]{3})([- \d]{5})([- \d]{6})([\d ]{3})([- \d]{3})([- \d]{3})([\d ]{3})([\d ]{3})/;

function delta239Layout(
  text: string,
  width: number,
): { report: Delta239; length: number; extra: string } | null {
  if (!/^[A-Z0-9 ]+$/.test(text.substring(3, 3 + width))) return null;
  const m = DELTA_239_FIELDS.exec(text.substring(3 + width));
  if (!m) return null;
  // A330 reports pad after the sign (`- 9457`).
  const n = (s: string) => {
    const v = s.trim().replace(/^-\s+/, '-');
    return /^-?\d+$/.test(v) ? Number(v) : NaN;
  };
  const time = m[3].replace(/ /g, '0');
  const lat = n(m[5]) / 100;
  const lon = n(m[6]) / 100;
  if (isNaN(lat) || isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    return null;
  if (!isHhmmss(time)) return null;
  return {
    report: {
      tail: text.substring(3, 3 + width).trim(),
      // A330 reports pad the flight number with spaces (`386 `).
      flight: m[1].trim(),
      date: m[2],
      time,
      latitude: lat,
      longitude: lon,
      flight_level: n(m[7]),
      total_air_temperature: n(m[8]),
      static_air_temperature: n(m[9]),
      wind_direction: n(m[10]),
      wind_speed: n(m[11]),
    },
    length: 3 + width + m[0].length,
    extra: m[4],
  };
}

export function parseDelta239(text: string): {
  report: Delta239;
  rest: string;
} | null {
  if (!text.startsWith('239')) return null;
  // A six-character tail ending in a digit (N12345) also reads as a
  // five-character tail with a shifted flight number. Take the width whose
  // fields are valid; when both are, the report is ambiguous and not read.
  let five = delta239Layout(text, 5);
  let six = delta239Layout(text, 6);
  if (five && six) {
    // The date (MMDDYY or DDMMYY, spaces read as zeros) settles it when only
    // one width gives a real date.
    const real = (d: string) => {
      const v = d.replace(/ /g, '0');
      const [a, b, y] = [0, 2, 4].map((i) => Number(v.substring(i, i + 2)));
      return !isNaN(utcEpoch(y, a, b)) || !isNaN(utcEpoch(y, b, a));
    };
    if (real(five.report.date) !== real(six.report.date)) {
      if (!real(five.report.date)) five = null;
      else six = null;
    } else {
      return null;
    }
  }
  const layout = five ?? six;
  if (!layout) return null;
  const report = layout.report;
  // The three characters after the time are not read yet.
  let rest = `${layout.extra},${text.substring(layout.length)}`;
  const route = /([A-Z]{4})([A-Z]{4})\s*$/.exec(rest);
  if (route) {
    report.departure = route[1];
    report.arrival = route[2];
    rest = rest.substring(0, route.index);
  }
  return { report, rest };
}

/** One value of a titled Airbus report table (`C2 ASN   AHRS ...`). */
export interface AirbusTableCell {
  /** Table id as sent (`C2`). */
  table: string;
  /** Value row in the table, from 0. */
  row: number;
  /** Column title (`APU START`). */
  name: string;
  /** Value as sent, with its unit when the report prints one (`87 kg`). */
  value: string;
}

const TABLE_UNITS = /^(kg|lbs?|min|hrs?|sec|deg|psi|%)$/i;

/**
 * Column titles of a table line. Titles are separated by two or more spaces,
 * except where the report runs two together (`APU START APU STOP`), which is
 * split where the first word repeats.
 */
function tableColumns(header: string): string[] {
  const columns: string[] = [];
  for (const group of header.trim().split(/\s{2,}/)) {
    let words = group.split(/\s+/);
    while (words.length > 1) {
      const k = words.indexOf(words[0], 1);
      if (k < 0) break;
      columns.push(words.slice(0, k).join(' '));
      words = words.slice(k);
    }
    columns.push(words.join(' '));
  }
  return columns;
}

/** The values of a table row, one per column, or undefined when they do not line up. */
function tableValues(row: string, count: number): string[] | undefined {
  const spaced = row.trim().split(/\s{2,}/);
  if (spaced.length === count) return spaced;
  const values: string[] = [];
  for (const token of row.trim().split(/\s+/)) {
    const last = values[values.length - 1];
    if (
      TABLE_UNITS.test(token) &&
      last !== undefined &&
      /^-?\d+(\.\d+)?$/.test(last)
    ) {
      values[values.length - 1] = `${last} ${token}`;
    } else {
      values.push(token);
    }
  }
  return values.length === count ? values : undefined;
}

/**
 * Reads the C2, C3, ... tables of a titled Airbus report: a `Cn` line of
 * column titles, then indented value rows until a blank line. Returns the
 * cells and, per table, the line numbers it was read from. Tables whose
 * values do not line up with the titles are left out.
 */
export function parseAirbusTables(lines: string[]): {
  cells: AirbusTableCell[];
  tables: Map<string, number[]>;
} {
  const cells: AirbusTableCell[] = [];
  const tables = new Map<string, number[]>();
  for (let i = 0; i < lines.length; i++) {
    const m = /^(C[2-9]) +(\S.*?)\s*$/.exec(lines[i]);
    if (!m) continue;
    const columns = tableColumns(m[2]);
    const used = [i];
    const found: AirbusTableCell[] = [];
    let j = i + 1;
    for (; j < lines.length && /^\s+\S/.test(lines[j]); j++) {
      const values = tableValues(lines[j], columns.length);
      if (!values) break;
      values.forEach((value, k) =>
        found.push({ table: m[1], row: j - i - 1, name: columns[k], value }),
      );
      used.push(j);
    }
    if (j < lines.length && lines[j].trim() !== '') continue;
    if (found.length === 0) continue;
    cells.push(...found);
    tables.set(m[1], used);
    i = j - 1;
  }
  return { cells, tables };
}

/**
 * APU run data from the table cells of an APU usage or start report. Returns
 * the tables every cell of which was read, so the caller can drop them.
 */
export function apuFromTables(cells: AirbusTableCell[]): {
  apu?: MaintenanceApu;
  read: Set<string>;
} {
  const apu: MaintenanceApu = {};
  const unread = new Set<string>();
  for (const c of cells) {
    const v = c.value;
    let ok = c.row === 0;
    if (ok) {
      switch (c.name) {
        case 'ASN':
          ok = /^[A-Z0-9]+$/.test(v);
          if (ok) apu.serial = v;
          break;
        case 'AHRS':
          ok = /^\d+$/.test(v);
          if (ok) apu.hours = Number(v);
          break;
        case 'ACYC':
          ok = /^\d+$/.test(v);
          if (ok) apu.cycles = Number(v);
          break;
        case 'APU START':
          ok = isHhmmss(v);
          if (ok) apu.start = v;
          break;
        case 'APU STOP':
          ok = isHhmmss(v);
          if (ok) apu.stop = v;
          break;
        case 'APU BURN': {
          const m = /^(\d+) kg$/i.exec(v);
          ok = m !== null;
          if (m) apu.fuel_burn_kg = Number(m[1]);
          break;
        }
        case 'APU USAGE': {
          const m = /^(\d+) min$/i.exec(v);
          ok = m !== null;
          if (m) apu.run_minutes = Number(m[1]);
          break;
        }
        default:
          ok = false;
      }
    }
    if (!ok) unread.add(c.table);
  }
  const read = new Set(cells.map((c) => c.table).filter((t) => !unread.has(t)));
  return {
    apu: Object.keys(apu).length > 0 ? apu : undefined,
    read,
  };
}

/**
 * An Airbus CFDS warning (`WRN/WN...`) or failure (`FLR/FR...`) record:
 * `WN` / `FR` + YYMMDDHHMMSS + a six-digit ATA reference + two more digits +
 * the message text, then on failures `/ID` and the reporting systems:
 *
 *   WRN/WN26113015310028000006FUEL ACT PUMP LO PR
 *   FLR/FR26113023590034510006DME1(2SD1)\r/IDDME 1
 *
 * The ATA reference matches the text (28 fuel, 29 hydraulics, 34
 * navigation, 38 water/waste). The two digits after it are `06` on nearly
 * every message and are kept unread. The `.1/WRN/` form has no seconds
 * (`WN2612010039  383100506...`) and three digits after the ATA reference.
 */
export function parseAirbusFault(record: string): {
  kind: 'warning' | 'failure';
  /** YY, MM, DD, hh, mm, ss as sent. */
  date: string;
  clock: string;
  fault: MaintenanceFault;
  /** The digits after the ATA reference, unread. */
  unparsed: string[];
} | null {
  const m = record.match(
    /^(WN|FR)(\d{6})(\d{4})(\d{2}| {2})(\d{6})(\d{2,3})(?=\D)([\s\S]*)$/,
  );
  if (!m) return null;
  const [, tag, date, hhmm, ss, ref, rest, body] = m;
  const clock = hhmm + (ss.trim() === '' ? '00' : ss);
  if (!isHhmmss(clock)) return null;
  const kind = tag === 'WN' ? 'warning' : 'failure';
  const idAt = body.indexOf('/ID');
  const text = (idAt < 0 ? body : body.substring(0, idAt)).trim();
  if (text === '') return null;
  const chapter = ref.substring(0, 2);
  const fault: MaintenanceFault = {
    kind,
    code: ref,
    ata_chapter: chapter,
    ata: `${chapter}-${ref.substring(2, 4)}-${ref.substring(4, 6)}`,
    system: ataSystem(chapter),
    description: text.replace(/\s+/g, ' '),
  };
  if (idAt >= 0) {
    const ids = body
      .substring(idAt + 3)
      .split(',')
      .map((v) => v.trim())
      .filter((v) => v !== '');
    if (ids.length > 0) fault.reported_by = ids;
  }
  return { kind, date, clock, fault, unparsed: [rest] };
}

// ---------------------------------------------------------------------------
// Southwest 737 engine snapshots (takeoff TO and cruise CR):
//   8X201,0240,B737-700,261130,WN2443,KSAN,KLAS,2833,SW2501
//   15.25.41,TO,1690,-0008,092.2,.150,025.0,026.3,N3243.8,W11710.8,120640
//    N1L   N2L   EGT    FF   TLA    VSV    VBV    PS3    T25    T3
//   086.6,095.9,...
// Header: report id, ship number, type, YYMMDD, flight, route, an unread
// number and the software id. Then the time, phase, an unread number,
// altitude (feet), CAS (knots), mach, SAT and TAT (C), position (degrees
// and minutes) and gross weight (pounds). Then column titles and one row
// per engine; cruise rows start with ENG1, takeoff rows do not and are
// numbered in order. Most reports are cut at the end of the first block,
// so the last row is often short.
// ---------------------------------------------------------------------------

export interface SwaEngineSnapshot {
  report: string;
  ship: string;
  aircraft_type: string;
  flight: string;
  departure: string;
  arrival: string;
  timestamp: number;
  phase: string;
  altitude: number;
  calibrated_airspeed: number;
  mach: number;
  static_air_temperature: number;
  total_air_temperature: number;
  latitude: number;
  longitude: number;
  gross_weight: number;
  engines: { engine: number; values: MaintenanceParameter[] }[];
}

const SWA_HEADER =
  /^(\d[A-Z]\d{3}),(\d{4}),(B7\d7-\d00),(\d\d)(\d\d)(\d\d),([A-Z]{2,3}\d{1,4}[A-Z]?),([A-Z]{4}),([A-Z]{4}),(\d+),([A-Z0-9]+)\r?\n/;
const SWA_DATA =
  /^(\d\d)\.(\d\d)\.(\d\d),([A-Z]{2}),(\d+),(-?\d+),(\d+\.\d),(\.\d+),(-?\d+\.\d),(-?\d+\.\d),([NS])(\d\d)(\d\d\.\d),([EW])(\d{3})(\d\d\.\d),(\d+)[ \t]*(?:\r?\n|$)/;

export function parseSwaEngineSnapshot(text: string): {
  snapshot: SwaEngineSnapshot;
  rest: string;
} | null {
  const h = SWA_HEADER.exec(text);
  if (!h) return null;
  const body = text.substring(h[0].length);
  const d = SWA_DATA.exec(body);
  if (!d) return null;
  const timestamp = utcEpoch(
    Number(h[4]),
    Number(h[5]),
    Number(h[6]),
    Number(d[1]),
    Number(d[2]),
    Number(d[3]),
  );
  if (isNaN(timestamp)) return null;
  const degrees = (sign: string, deg: string, min: string) =>
    ((sign === 'S' || sign === 'W' ? -1 : 1) *
      Math.round((Number(deg) + Number(min) / 60) * 1000)) /
    1000;
  const snapshot: SwaEngineSnapshot = {
    report: h[1],
    ship: h[2],
    aircraft_type: h[3],
    flight: h[7],
    departure: h[8],
    arrival: h[9],
    timestamp,
    phase: d[4],
    altitude: Number(d[6]),
    calibrated_airspeed: Number(d[7]),
    mach: Number(d[8]),
    static_air_temperature: Number(d[9]),
    total_air_temperature: Number(d[10]),
    latitude: degrees(d[11], d[12], d[13]),
    longitude: degrees(d[14], d[15], d[16]),
    gross_weight: Number(d[17]),
    engines: [],
  };
  const unread = [h[10], h[11], d[5]];

  const lines = body
    .substring(d[0].length)
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
  const titles = lines[0]?.trim().split(/\s+/) ?? [];
  if (titles.length > 0 && titles.every((t) => /^[A-Z][A-Z0-9]*$/.test(t))) {
    lines.shift();
    for (const line of lines) {
      const row = /^(?:ENG(\d),)?((?:[ \d.-]*,)*[ \d.-]*)$/.exec(line);
      if (!row) {
        unread.push(line);
        continue;
      }
      const cells = row[2].split(',');
      // A row without a trailing comma that is shorter than the titles was
      // cut: its last value may be cut too.
      if (cells.length < titles.length && !row[2].endsWith(',')) cells.pop();
      const values: MaintenanceParameter[] = [];
      cells.forEach((c, i) => {
        const v = c.trim();
        if (i < titles.length && /^-?(\d+\.?\d*|\.\d+)$/.test(v)) {
          values.push({ name: titles[i], value: Number(v) });
        }
      });
      const engine = row[1] ? Number(row[1]) : snapshot.engines.length + 1;
      if (values.length > 0) snapshot.engines.push({ engine, values });
    }
  } else {
    unread.push(...lines);
  }
  return { snapshot, rest: unread.join(',') };
}

// ---------------------------------------------------------------------------
// Boeing 787 LRU configuration reports (one unit's part numbers):
//   CFG422002 1 30NOV26 1535 CZ B-1167 CSN320 YPPH/ZGGG BCG4F-45LD-0077 C L
//   LRU Left 5 General Processor Module
//   HW / HWPN 182513-001 / HWML 14 / HWSN 150903903 / SW / LOC ...
// Some units print the numbers as text lines instead:
//   TXT Hardware Part Number: / TXT 822-2023-101 / TXT Serial Number: / ...
// The header has the unit's ATA reference, a page number, the date and time,
// the airline (IATA), tail, flight and route; the airplane configuration id
// and the letters after it are not read yet.
// ---------------------------------------------------------------------------

const CFG_HEADER =
  /^CFG(\d\d)(\d\d)(\d\d) (\d+) (\d\d)([A-Z]{3})(\d\d) (\d{4}) ([A-Z0-9]{2}) (\S+) (\S+) ([A-Z]{4})\/([A-Z]{4})(.*)$/;

export function parseLruConfig(text: string): {
  header: {
    tail: string;
    flight: string;
    departure: string;
    arrival: string;
    airline: string;
  };
  timestamp: number;
  report: MaintenanceReport;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  const h = CFG_HEADER.exec(lines[0]);
  if (!h) return null;
  const lruLine = /^LRU (.+?)\s*$/.exec(lines[1] ?? '');
  if (!lruLine) return null;
  const lru: MaintenanceLru = {
    name: lruLine[1],
    ata: `${h[1]}-${h[2]}-${h[3]}`,
  };
  const unparsed: string[] = [];
  if (h[14].trim()) unparsed.push(h[14].trim());
  const rest = lines.slice(2).map((l) => l.trim());
  // A report cut at the end of a block ends mid-line; the last line is kept
  // unread then.
  const cut = !/[\r\n]\s*$/.test(text);
  const end = cut ? rest.length - 1 : rest.length;
  for (let i = 0; i < end; i++) {
    const line = rest[i];
    if (line === '' || line === 'HW' || line === 'SW') continue;
    const kv = /^(HWPN|HWML|HWSN)\s+(\S+)$/.exec(line);
    if (kv) {
      if (kv[1] === 'HWPN') lru.hardware_part_number = kv[2];
      else if (kv[1] === 'HWML') lru.hardware_mod_level = kv[2];
      else lru.hardware_serial_number = kv[2];
      continue;
    }
    const title = /^TXT (Hardware Part Number|Serial Number):\s*$/.exec(line);
    const next = /^TXT (\S+)$/.exec(rest[i + 1] ?? '');
    if (title && next && i + 1 < end) {
      if (title[1] === 'Serial Number') lru.hardware_serial_number = next[1];
      else lru.hardware_part_number = next[1];
      i++;
      continue;
    }
    unparsed.push(line);
  }
  if (cut && rest[end]) unparsed.push(rest[end]);
  const timestamp = utcEpoch(
    Number(h[7]),
    monthNumber(h[6]),
    Number(h[5]),
    Number(h[8].substring(0, 2)),
    Number(h[8].substring(2, 4)),
  );
  return {
    header: {
      airline: h[9],
      tail: h[10],
      flight: h[11],
      departure: h[12],
      arrival: h[13],
    },
    timestamp,
    report: {
      family: 'lru_config',
      report: 'CFG',
      name: 'LRU Configuration Report',
      part: Number(h[4]),
      lru,
    },
    unparsed,
  };
}

// ---------------------------------------------------------------------------
// APU start reports. Alaska (737) sends a #-separated table:
//   APU START REPORT
//   472#APU#30-1123:59:52#-031.5#035799#0.782#
//   -----#-----.-#-----#-99#
// The first row is the ship number, DD-MM and the time, a temperature,
// altitude and mach at the start (in-flight starts are tested at cruise); the other rows
// are not read yet. Qantas sends a page with the route and flight:
//   DEPT:YBBN DEST:YSSY  SID:W0713 FNO: 701 A/C:N37
// ---------------------------------------------------------------------------

export interface ApuStart {
  day?: number;
  month?: number;
  time?: string;
  altitude?: number;
  mach?: number;
  departure?: string;
  arrival?: string;
  flight?: string;
}

export function parseApuStartReport(text: string): {
  start: ApuStart;
  report: MaintenanceReport;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  if (!/^APU START REPORT\b/.test(lines[0])) return null;
  const report: MaintenanceReport = {
    family: 'apu_start',
    report: 'APU START',
    name: 'APU Start Report',
  };
  const unparsed: string[] = [];
  const start: ApuStart = {};
  const row =
    /^([A-Z0-9]+)#APU#(\d\d)-(\d\d)(\d\d):(\d\d):(\d\d)#\s*(-?\d+\.\d)#(\d+)#(\d?\.\d+)#\s*$/.exec(
      lines[1] ?? '',
    );
  const page =
    /^DEPT:([A-Z]{4}) DEST:([A-Z]{4})\s+SID:(\S+) FNO:\s*(\S+) A\/C:(\S+)/.exec(
      lines[1] ?? '',
    );
  if (row) {
    start.day = Number(row[2]);
    start.month = Number(row[3]);
    const time = `${row[4]}${row[5]}${row[6]}`;
    if (isHhmmss(time)) start.time = time;
    start.altitude = Number(row[8]);
    start.mach = Number(row[9]);
    // The temperature reads too warm for the static air temperature at
    // these altitudes; it is kept unread until its meaning is known.
    unparsed.push(row[1], row[7]);
    if (start.time) report.apu = { start: start.time };
  } else if (page) {
    start.departure = page[1];
    start.arrival = page[2];
    start.flight = page[4];
    unparsed.push(page[3], page[5]);
  } else {
    return null;
  }
  // The trailing letters of the Qantas title line and the other rows are
  // not read yet.
  const title = lines[0].substring('APU START REPORT'.length).trim();
  if (title) unparsed.unshift(title);
  for (const line of lines.slice(2)) {
    if (line.trim()) unparsed.push(line.trim());
  }
  return { start, report, unparsed };
}
