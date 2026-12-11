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
  /**
   * Airbus flight phase the fault happened in, on the Flight Warning
   * Computer scale the CFDS post-flight report uses (names in
   * `AIRBUS_FLIGHT_PHASES`; 6 is every airborne moment above 1500 ft on
   * climb and down to 800 ft on descent).
   */
  flight_phase?: number;
  /** Seconds since the epoch (UTC) of the fault, when the record has a full date. */
  timestamp?: number;
}

/** A measured value from a report body (engine trend, system parameters). */
export interface MaintenanceParameter {
  name: string;
  value: number;
  unit?: string;
  /** Field code as sent (`EGT`), where the report names its fields. */
  code?: string;
  /** Line the value was read from (Airbus `N1`). */
  line?: string;
  /**
   * The name is inferred from the values or from the matching field of another engine type,
   * not from a published layout.
   */
  tentative?: true;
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
  | 'engine_run'
  | 'cmc_parameters'
  | 'fault_list'
  | 'engine_report'
  | 'boeing_ahm'
  | 'cruise_report'
  | 'acms_snapshot'
  | 'airbus_pfr'
  | 'a220_acms'
  | 'embraer_mm'
  | 'fuel_report'
  | 'door_report';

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
  /** ACMS software part (`BCG3B-L200-0003`), when the report carries it. */
  software?: string;
  /** Door open and close times (Emirates doors page). */
  doors?: DoorEvent[];
}

/** One door open or close time from a doors page. */
export interface DoorEvent {
  door: string;
  state: 'open' | 'closed';
  /** Day of the month as sent. */
  day: number;
  /** HHMMSS */
  time: string;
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

/**
 * Airbus Flight Warning Computer flight phases 1-10, as the CFDS records
 * (live WRN/FLR and the post-flight report) number them:
 * 1 electrical power until the first engine start, 2 first engine start
 * until takeoff power (taxi out), 3 takeoff power to 80 kt, 4 80 kt to
 * liftoff, 5 liftoff to 1500 ft (two minutes at most), 6 airborne outside 5
 * and 7, 7 below 800 ft until touchdown, 8 touchdown to 80 kt, 9 80 kt until
 * the second engine stops (taxi in), 10 five minutes after engine shutdown.
 */
export const AIRBUS_FLIGHT_PHASES: Record<number, string> = {
  1: 'Power On',
  2: 'Engine Start / Taxi',
  3: 'Takeoff to 80 kt',
  4: '80 kt to Liftoff',
  5: 'Initial Climb',
  6: 'In Flight',
  7: 'Below 800 ft',
  8: 'Landing Roll',
  9: 'Taxi In',
  10: 'Engine Shutdown',
};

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
  if (fault.reported_by?.length) {
    parts.push(`reported by ${fault.reported_by.join(', ')}`);
  }
  if (fault.status) parts.push(`(${fault.status})`);
  if (fault.code) parts.push(`[${fault.code}]`);
  if (fault.flight_phase) {
    const name = AIRBUS_FLIGHT_PHASES[fault.flight_phase];
    parts.push(`in phase ${fault.flight_phase}${name ? ` (${name})` : ''}`);
  }
  if (fault.timestamp !== undefined) {
    // 2026-12-07 22:20:00
    const iso = new Date(fault.timestamp * 1000).toISOString();
    parts.push(`at ${iso.substring(0, 10)} ${iso.substring(11, 19)}`);
  } else if (fault.time) parts.push(`at ${fault.time}`);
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
    // An FDE/MSG entry that did not read: a DB line after it is not the
    // previous fault's.
    if (/^(?:FDE|MSG)/.test(trimmed)) last = undefined;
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
  /^(?:B03A\s*(?:\r\n|\n))?(?:#CFB)?APM\s+(\d*)\s+(\S+)\s+(\S+)\s+([A-Z]{4})\s*([A-Z]{4})\s*(\d{6})(\d{6})(?:,|(?=\r?\n|$))/;

export function parseApm(text: string): {
  snapshot: ApmSnapshot;
  rest: string;
} | null {
  const h = APM_HEADER.exec(text);
  if (!h) return null;
  if (
    isNaN(
      utcEpoch(
        Number(h[6].slice(4)),
        Number(h[6].slice(2, 4)),
        Number(h[6].slice(0, 2)),
        Number(h[7].slice(0, 2)),
        Number(h[7].slice(2, 4)),
        Number(h[7].slice(4)),
      ),
    )
  )
    return null;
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
// Boeing 737 ACMS reports (Southwest, American, United, WestJet, flydubai
// and others). The header is fixed width; the data rows after it are not
// read yet.
//
//   B31BN1801U  306868 KBURKLASCL301126151801 7593...BCG3C-L200-0004 ...
//   B43C\r\nN8906K  4053138KMSYKAUSER301126233252\r\n...BCG3C-L200-0004
// B31B (climb) and B43C (cruise): report, 11 characters holding the tail and
// a counter, the flight (4, left aligned), route, phase, DDMMYY and HHMMSS.
//
//   A53A\r\nN8969S 01120018  65 264\r\n1  17KMCOKMCOESBSM23-H200-0005
//   A86BBSM25-H200-0003\r\nN37368 3011152626112253\r\n10942CLKORDKTPA...
// A53A and A86B: tail (7, either aligned), DDMMhhmm and 8 characters not
// read; then the flight (4), one digit, route and phase (A53A) or phase and
// route (A86B). The ACMS software part (`BSM25-H200-0003`) follows the route
// on A53A and the report on A86B.
//
// Phase codes are kept as sent; only those in ACMS_PHASES get a name.
// Header fields that are blank or out of range are kept in `unread` as sent.
// ---------------------------------------------------------------------------

export interface BoeingAhmReport {
  report: string;
  /** Registration as sent; absent when the field is blank or cut short. */
  tail?: string;
  flight?: string;
  departure: string;
  arrival: string;
  phase: string;
  /** Present only for a real calendar day. */
  day?: number;
  month?: number;
  /** B31B/B43C send the full date and time: seconds since the epoch. */
  timestamp?: number;
  /** A53A/A86B send minutes only: HHMM00. Present only when valid. */
  time?: string;
  /** ACMS software part (`BCG3C-L200-0004`, `BSM25-H200-0003`). */
  software?: string;
  /** Header fields not read, as sent. */
  unread: string[];
  rest: string;
}

/** A line break: CRLF, LF or a bare CR. */
const NL = '(?:\\r\\n|\\n|\\r)';
const SW = '[A-Z]{3}[0-9A-Z]{2}-[A-Z]\\d{3}-\\d{4}';
const AHM_CLIMB_CRUISE = new RegExp(
  `^(B31B|B43C)${NL}?(.{11})(.{4})([A-Z0-9]{4})([A-Z0-9]{4})([A-Z]{2})(\\d{6})(\\d{6})`,
);
const AHM_A53A = new RegExp(
  `^A53A${NL}(.{7})(\\d{4})(\\d{4})(.{8})${NL}(.{4})(\\d)([A-Z0-9]{4})([A-Z0-9]{4})([A-Z]{2})(${SW})`,
);
const AHM_A86B = new RegExp(
  `^A86B(${SW})${NL}(.{7})(\\d{4})(\\d{4})(.{8})${NL}(.{4})(\\d)([A-Z]{2})([A-Z0-9]{4})([A-Z0-9]{4})`,
);
const SOFTWARE_PART = new RegExp(`(${SW})`);

/** A registration field, or undefined when blank or cut short (`C   KZ`). */
function ahmTail(field: string): string | undefined {
  const t = field.trim();
  return /^[A-Z0-9]{1,2}-?[A-Z0-9]{2,5}$/.test(t) && t.length >= 4
    ? t
    : undefined;
}

/** A flight field without leading zeros; undefined when blank or zero. */
function reportFlight(field: string): string | undefined {
  const f = field.trim().replace(/^0+/, '');
  return /^[A-Z0-9]{1,4}$/.test(f) ? f : undefined;
}

/**
 * Day and month from DDMM when they are a real calendar day. The year is
 * not sent, so 29 February is allowed.
 */
export function dayMonth(ddmm: string): { day: number; month: number } | null {
  const day = Number(ddmm.substring(0, 2));
  const month = Number(ddmm.substring(2, 4));
  if (!/^\d{4}$/.test(ddmm) || month < 1 || month > 12 || day < 1) return null;
  const max = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
  return day <= max ? { day, month } : null;
}

/** Day, month and HHMM00 of a DDMMhhmm field; bad parts go to unread. */
function ddmmHhmm(
  r: { day?: number; month?: number; time?: string; unread: string[] },
  ddmm: string,
  hhmm: string,
) {
  const dm = dayMonth(ddmm);
  if (dm) {
    r.day = dm.day;
    r.month = dm.month;
  } else {
    r.unread.push(ddmm);
  }
  if (isHhmmss(`${hhmm}00`)) r.time = `${hhmm}00`;
  else r.unread.push(hhmm);
}

export function parseBoeingAhm(text: string): BoeingAhmReport | null {
  const c = AHM_CLIMB_CRUISE.exec(text);
  if (c) {
    // Tail and counter share 11 characters: `N8906K  405`, ` N8848Q 438`,
    // `N9001F 1068`.
    const words = c[2].trim().split(/\s+/);
    const counter = words.length > 1 ? words.pop()! : '';
    const r: BoeingAhmReport = {
      report: c[1],
      departure: c[4],
      arrival: c[5],
      phase: c[6],
      unread: counter ? [counter] : [],
      // The software part stays in place so the rows keep their width.
      rest: text.substring(c[0].length),
    };
    const tailField = words.join(' ');
    const tail = ahmTail(tailField);
    if (tail) r.tail = tail;
    else if (tailField) r.unread.push(tailField);
    const flight = reportFlight(c[3]);
    if (flight) r.flight = flight;
    else if (c[3].trim()) r.unread.push(c[3].trim());
    const [d, t] = [c[7], c[8]];
    const ts = utcEpoch(
      Number(d.substring(4, 6)),
      Number(d.substring(2, 4)),
      Number(d.substring(0, 2)),
      Number(t.substring(0, 2)),
      Number(t.substring(2, 4)),
      Number(t.substring(4, 6)),
    );
    if (!isNaN(ts)) r.timestamp = ts;
    else r.unread.push(d + t);
    const sw = SOFTWARE_PART.exec(r.rest);
    if (sw) r.software = sw[1];
    return r;
  }
  const a = AHM_A53A.exec(text);
  const b = a ? null : AHM_A86B.exec(text);
  const m = a ?? b;
  if (!m) return null;
  // Same order for both: tail, DDMM, hhmm, unread, flight, digit, dep, arr,
  // phase, software.
  const order = a
    ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    : [2, 3, 4, 5, 6, 7, 9, 10, 8, 1];
  const g = order.map((i) => m[i]);
  const r: BoeingAhmReport = {
    report: a ? 'A53A' : 'A86B',
    departure: g[6],
    arrival: g[7],
    phase: g[8],
    software: g[9],
    unread: [],
    rest: text.substring(m[0].length),
  };
  const tail = ahmTail(g[0]);
  if (tail) r.tail = tail;
  else if (g[0].trim()) r.unread.push(g[0].trim());
  ddmmHhmm(r, g[1], g[2]);
  r.unread.push(g[3].trim(), g[5]);
  const flight = reportFlight(g[4]);
  if (flight) r.flight = flight;
  else if (g[4].trim()) r.unread.push(g[4].trim());
  return r;
}

// ---------------------------------------------------------------------------
// Cruise reports (CRZN), United and American 737s:
//   CRZN69885KEWRKFLL011200013861-1975-470 34001077515768016421SCR24G3
//   CRZN357PV1736MCI DFW 0112000835581732 -267-530 3599807681301200562
// The tail without its leading N, then the route (ICAO, or IATA with a
// space after each on American) and DDMMhhmm. United's first line ends
// with the flight, a digit, `SCR` and a code; American's ends with the
// flight. American puts 4 characters between tail and route.
// ---------------------------------------------------------------------------

export interface CruiseReport {
  tail: string;
  departure: string;
  arrival: string;
  airport_type: 'ICAO' | 'IATA';
  day?: number;
  month?: number;
  /** HHMM00 */
  time?: string;
  flight?: string;
  unread: string[];
  rest: string;
}

/** An N-number without the N: 5 digits, 4 and a letter, or 3 and 2 letters. */
const N_SUFFIX = '[1-9](?:\\d{4}|\\d{3}[A-HJ-NP-Z]|\\d{2}[A-HJ-NP-Z]{2})';
const CRZN_UA = new RegExp(
  `^CRZN(${N_SUFFIX})([A-Z]{4})([A-Z]{4})(\\d{4})(\\d{4})`,
);
const CRZN_AA = new RegExp(
  `^CRZN(${N_SUFFIX})(.{4})([A-Z]{3}) ([A-Z]{3}) (\\d{4})(\\d{4})`,
);

export function parseCruiseReport(text: string): CruiseReport | null {
  const line = reportLines(text)[0] ?? '';
  const ua = CRZN_UA.exec(line);
  const aa = ua ? null : CRZN_AA.exec(line);
  const m = ua ?? aa;
  if (!m) return null;
  const r: CruiseReport = {
    tail: `N${m[1]}`,
    departure: ua ? m[2] : m[3],
    arrival: ua ? m[3] : m[4],
    airport_type: ua ? 'ICAO' : 'IATA',
    unread: aa ? [aa[2].trim()] : [],
    rest: text.substring(m[0].length),
  };
  ddmmHhmm(r, ua ? m[4] : m[5], ua ? m[5] : m[6]);
  const lineRest = line.substring(m[0].length);
  const flight = ua
    ? /(\d{4})\dSCR[0-9A-Z]*\s*$/.exec(lineRest)
    : /(\d{4})\s*$/.exec(lineRest);
  const f = flight && reportFlight(flight[1]);
  if (f) r.flight = f;
  return r;
}

// ---------------------------------------------------------------------------
// SB01 engine snapshots (Air France, British Airways, Emirates, FedEx and
// other 777 operators):
//   SB016BA_ 23030-193  3112   30001\r\n030-193  3137   50001\r\n
//   ER001620  02  26 12-19237001837000M07\r\n 800 600 200  20    5 70 ...
// The third line starts with a phase code (ER, DC, ...) and the HHMMSS time.
// The engine values are not read yet. AMDAR weather reports (`SB0122BA_`
// with a tail) do not match.
// ---------------------------------------------------------------------------

export function parseSb01(text: string): {
  variant: string;
  phase: string;
  time: string;
  rest: string;
} | null {
  const head = /^SB01(\d)([A-Z]{2})_/.exec(text);
  if (!head) return null;
  const lines = reportLines(text);
  const l3 = /^([A-Z]{2})(\d{6})(.*)$/.exec(lines[2] ?? '');
  if (!l3 || !isHhmmss(l3[2])) return null;
  const rest = [
    lines[0].substring(head[0].length),
    lines[1],
    l3[3],
    ...lines.slice(3),
  ]
    .map((l) => l.trim())
    .filter((l) => l)
    .join('\n');
  return { variant: `${head[1]}${head[2]}`, phase: l3[1], time: l3[2], rest };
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
 * navigation, 38 water/waste). Two digits from 01 to 10 after it are the
 * flight phase (`AIRBUS_FLIGHT_PHASES`); any other digits there (`99`, or
 * the three of the `.1/WRN/` form, `WN2612010039  383100506...`, which also
 * has no seconds) come back in `unparsed`. The ATA reference is in `ata`;
 * `code` is left unset.
 */
export function parseAirbusFault(record: string): {
  kind: 'warning' | 'failure';
  /** YY, MM, DD, hh, mm, ss as sent. */
  date: string;
  clock: string;
  fault: MaintenanceFault;
  /** The digits after the ATA reference when they are not a phase. */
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
  // The two digits after the ATA reference are the CFDS flight phase.
  const phase = Number(rest);
  if (rest.length === 2 && phase >= 1 && phase <= 10) {
    fault.flight_phase = phase;
    return { kind, date, clock, fault, unparsed: [] };
  }
  return { kind, date, clock, fault, unparsed: [rest] };
}

// ---------------------------------------------------------------------------
// Airbus post-flight report (CFDS PFR, H1 MPF):
//   MPF/               /AN.N562UW/FIAAL792D   /DM261207204900/DAKSEA/DSKPHL
//   /WN26120722200027000006F/CTL\r,26120722210030310006ANTI ICE STBY PITOT\r
//   /FR26120720490028460002FUEL LEVEL SENSINGFLSCU2 9QJ\r/IDFUEL\r
// Sent after landing: every warning (WN; the following ones of the list
// after a comma) and failure (FR, each with the reporting systems after
// /ID) of the flight, in the record layout of the live WRN/FLR messages.
// /AN is the registration, /FI the flight, /DM the report start
// (YYMMDDHHMMSS), /DA and /DS the departure and destination. Texts contain
// slashes and commas (L/G SHOCK ABSORBER FAULT, MASTER LEVER, HMU ENG1B), so
// records are found by their 20-digit heads, not by splitting. Long reports
// span several blocks; a record cut at the end of a block is left out.
// Same rules as microservice-event-digger pkg/maintenance/post_flight.go and
// xng crates/xng-acars/src/maintenance.rs.
// ---------------------------------------------------------------------------

export interface AirbusPostFlight {
  tail: string;
  flight: string;
  departure: string;
  arrival: string;
  /** Report start, seconds since the epoch (UTC); NaN when impossible. */
  start: number;
  report: MaintenanceReport;
  /**
   * Text left unread: a record cut at the end of the message, digits after
   * an ATA reference that are not a phase, an impossible /DM.
   */
  unparsed: string[];
}

const PFR_HEADER =
  /^MPF\/\s*\/AN\.?([A-Z0-9-]*)\s*\/FI([A-Z0-9]*)\s*\/DM(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)\/DA([A-Z0-9]{0,4})\s*\/DS([A-Z0-9]{0,4})\s*\//;
const PFR_RECORD = /(\/WN|\/FR|,)(\d{10}(?:\d{2}| {2})\d{8})/g;
/**
 * The start of a record cut at the end of a block, after the line break
 * that ended the record before it.
 */
const PFR_CUT_HEAD = /[\r\n][ ]*((?:\/W|\/WN|\/F|\/FR|,|\/)[\d ]*)$/;
/** Receivers end lines with CR, LF, CRLF or LFCR (see reportLines). */
const LINE_END = /[\r\n][ ]*$/;
/** The longest text one ACARS block carries. */
const SINGLE_BLOCK = 220;

export function parseAirbusPostFlight(text: string): AirbusPostFlight | null {
  const h = PFR_HEADER.exec(text);
  if (!h) return null;
  const n = (i: number) => Number(h[i]);
  const body = text.substring(h[0].length - 1);
  const hasBreak = /[\r\n]/.test(body);
  const heads = [...body.matchAll(PFR_RECORD)];
  const faults: MaintenanceFault[] = [];
  const unparsed: string[] = [];
  const start = utcEpoch(n(3), n(4), n(5), n(6), n(7), n(8));
  if (isNaN(start)) unparsed.push(`DM${h.slice(3, 9).join('')}`);
  // Text before the first record head (all of it when the block was cut
  // before one) stays unread.
  const lead = body.substring(0, heads.length ? heads[0].index : body.length);
  if (lead.trim() !== '' && lead.trim() !== '/') unparsed.push(lead.trim());
  let kind = '';
  for (let i = 0; i < heads.length; i++) {
    const head = heads[i];
    const at = head.index!;
    if (head[1] === '/WN') kind = 'WN';
    else if (head[1] === '/FR') kind = 'FR';
    let end = i + 1 < heads.length ? heads[i + 1].index! : body.length;
    if (i + 1 === heads.length) {
      let seg = body.substring(at);
      // Drop the start of a record the block cut off.
      const cut = PFR_CUT_HEAD.exec(seg);
      if (cut) {
        const cutAt = cut.index + cut[0].length - cut[1].length;
        seg = seg.substring(0, cutAt);
        end = at + cutAt;
        unparsed.push(body.substring(end).trim());
      }
      // A complete record ends with a line break; a text without any
      // (a source that dropped them) is whole when longer than one block.
      const complete = hasBreak
        ? LINE_END.test(seg)
        : text.length > SINGLE_BLOCK;
      if (!complete) {
        // The report was cut (one block of a longer report).
        unparsed.push(seg.trim());
        break;
      }
    }
    if (kind === '') {
      // A list entry before any /WN or /FR.
      unparsed.push(body.substring(at, end).trim());
      continue;
    }
    const record = kind + body.substring(at + head[1].length, end);
    const parsed = parseAirbusFault(record);
    if (!parsed) {
      unparsed.push(record.trim());
      continue;
    }
    const fault = parsed.fault;
    fault.date = parsed.date;
    fault.time = parsed.clock;
    const ts = utcEpoch(
      Number(parsed.date.substring(0, 2)),
      Number(parsed.date.substring(2, 4)),
      Number(parsed.date.substring(4, 6)),
      Number(parsed.clock.substring(0, 2)),
      Number(parsed.clock.substring(2, 4)),
      Number(parsed.clock.substring(4, 6)),
    );
    if (!isNaN(ts)) fault.timestamp = ts;
    unparsed.push(...parsed.unparsed);
    faults.push(fault);
  }
  return {
    tail: h[1],
    flight: h[2],
    departure: h[9],
    arrival: h[10],
    start,
    report: {
      family: 'airbus_pfr',
      report: 'MPF',
      name: 'Post Flight Report',
      faults,
    },
    unparsed: unparsed.filter((u) => u !== ''),
  };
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
  /** Unset when out of range. */
  latitude?: number;
  longitude?: number;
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
  const degrees = (sign: string, deg: string, min: string) => {
    const v = Number(deg) + Number(min) / 60;
    const limit = sign === 'N' || sign === 'S' ? 90 : 180;
    if (!(Number(min) >= 0 && Number(min) < 60) || v > limit) return undefined;
    return (
      ((sign === 'S' || sign === 'W' ? -1 : 1) * Math.round(v * 1000)) / 1000
    );
  };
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

  const tail = body.substring(d[0].length);
  // A block that ends without a line break was cut inside its last row.
  const cut = !/[\r\n]\s*$/.test(tail);
  const lines = tail.split(/\r?\n/).filter((l) => l.trim() !== '');
  const titles = lines[0]?.trim().split(/\s+/) ?? [];
  if (titles.length > 0 && titles.every((t) => /^[A-Z][A-Z0-9]*$/.test(t))) {
    lines.shift();
    let rowNumber = 0;
    lines.forEach((line, li) => {
      const row = /^(?:ENG(\d),)?((?:[ \d.-]*,)*[ \d.-]*)$/.exec(line);
      if (!row) {
        unread.push(line);
        return;
      }
      rowNumber++;
      const cells = row[2].split(',');
      // The last row of a cut block: its last value may be cut too, unless
      // a comma closes it.
      if (cut && li === lines.length - 1 && !row[2].endsWith(',')) {
        const fragment = cells.pop()?.trim();
        if (fragment) unread.push(fragment);
      }
      const values: MaintenanceParameter[] = [];
      cells.forEach((c, i) => {
        const v = c.trim();
        if (i < titles.length && /^-?(\d+\.?\d*|\.\d+)$/.test(v)) {
          values.push({ name: titles[i], value: Number(v) });
        }
      });
      // Engines are numbered by row, also when a row has no values.
      const engine = row[1] ? Number(row[1]) : rowNumber;
      if (values.length > 0) snapshot.engines.push({ engine, values });
    });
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
  // A report cut at the end of a block ends mid-line; the last line is kept
  // unread then (also when it is the unit name).
  const cut = !/[\r\n]\s*$/.test(text);
  const nameCut = cut && lines.slice(2).every((l) => l.trim() === '');
  if (nameCut) return null;
  const lru: MaintenanceLru = {
    name: lruLine[1],
    ata: `${h[1]}-${h[2]}-${h[3]}`,
  };
  const unparsed: string[] = [];
  if (h[14].trim()) unparsed.push(h[14].trim());
  const rest = lines.slice(2).map((l) => l.trim());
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
  if (isNaN(timestamp)) unparsed.push(`${h[5]}${h[6]}${h[7]}`, h[8]);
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
    // DD-MM without a year: February 29 is allowed.
    const day = Number(row[2]);
    const month = Number(row[3]);
    const monthDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (month >= 1 && month <= 12 && day >= 1 && day <= monthDays[month - 1]) {
      start.day = day;
      start.month = month;
    } else {
      unparsed.push(`${row[2]}-${row[3]}`);
    }
    const time = `${row[4]}${row[5]}${row[6]}`;
    if (isHhmmss(time)) start.time = time;
    else unparsed.push(`${row[4]}:${row[5]}:${row[6]}`);
    start.altitude = Number(row[8]);
    start.mach = Number(row[9]);
    // The temperature reads too warm for the static air temperature at
    // these altitudes; it is kept unread until its meaning is known.
    unparsed.push(row[1], row[7]);
    if (start.time) report.apu = { start: start.time };
  } else if (page) {
    start.departure = page[1];
    start.arrival = page[2];
    // FNO is not the flight number (FNO 701 and 929 were sent on QF519
    // and QF654); its meaning is not known yet.
    unparsed.push(page[3], page[4], page[5]);
    const after = (lines[1] ?? '').substring(page[0].length).trim();
    if (after) unparsed.push(after);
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

/**
 * Bombardier MDC parameter lines without a page header: the later ACARS
 * blocks of a long SYSTEM PARAMETERS or ENGINE TREND page, sent as messages
 * of their own. Read when at least 80% of the lines are laid out as
 * `NAME   value` (numeric or not: `NEAR`, `-------`) and either
 *  - five or more such lines, three of them numeric with a unit, or
 *  - three or more numeric lines named for an engine or wheel side (`L N1`,
 *    `RA FLEX DELTA 4`, `RB HI-POWER`), two of them with a unit; or two with
 *    units in a block of three or more rows that are all laid out; or four
 *    such lines without units (the FLEX DELTA counters give none).
 * Free text with a few numbers in it, and Airbus ACMS pages (no units, no
 * sides), are left alone. A `LEG:05651  DATE:01DEC26 TIME:00:00` line and the
 * dashes under it count as part of the page.
 */
export function parseMdcContinuation(text: string): {
  report: MaintenanceReport;
  leg?: string;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  // The first line is usually the end of a line cut at the block boundary
  // (` C  `), and the last one is cut unless the text ends with a newline.
  // Lines laid out as `NAME   value`, numeric or not (`NEAR`, `-------`).
  const column = /^\s*[A-Z][A-Z0-9 /().+,=-]*?[A-Z0-9)]\s{2,}\S/;
  const legLine = /^LEG:\s*(\d+)\s*(.*?)\s*$/;
  // A block boundary rarely falls on a line start, so a first row that
  // looks complete is often the tail of a longer name (`AL AIR TEMP` from
  // `TOTAL AIR TEMP`, `TA 3` from `LA FLEX DELTA 3`). Such a row counts
  // towards the layout as before, but it is only published when it starts
  // the way MDC names do: an engine or wheel side, or APU.
  const nameStart = /^\s*(L|R|LA|RA|LB|RB|LOB|LIB|ROB|RIB|APU) /;
  // A first row that is not laid out at all is the end of a cut line.
  let start = 0;
  if (
    !legLine.test(lines[0]) &&
    !MDC_PARAMETER.test(lines[0]) &&
    !column.test(lines[0])
  ) {
    start = 1;
  }
  const cut = !/[\r\n]\s*$/.test(text);
  const end = cut ? lines.length - 1 : lines.length;
  const parameters: MaintenanceParameter[] = [];
  const unparsed: string[] = [];
  if (start === 1 && lines[0].trim()) unparsed.push(lines[0].trim());
  let leg: string | undefined;
  let count = 0;
  let columns = 0;
  let withUnit = 0;
  for (let i = start; i < end; i++) {
    const line = lines[i];
    if (line.trim().length === 0 || /^-{3,}\s*$/.test(line)) continue;
    const l = legLine.exec(line);
    if (l) {
      leg = l[1];
      // The leg's own date and time are not named fields yet (as in parseMdc).
      if (l[2]) unparsed.push(l[2]);
      continue;
    }
    count++;
    if (column.test(line)) columns++;
    const param = MDC_PARAMETER.exec(line);
    if (param && param[3]) withUnit++;
    if (param && (i > 0 || nameStart.test(line))) {
      parameters.push({
        name: param[1].replace(/\s+/g, ' '),
        value: Number(param[2]),
        ...(param[3] ? { unit: param[3] } : {}),
      });
    } else {
      unparsed.push(line.trim());
    }
  }
  // MDC pages give a unit on nearly every value; Airbus ACMS pages, which
  // look alike, give none.
  const sided = parameters.filter(
    (p) => nameStart.test(p.name) && !/^APU /.test(p.name),
  );
  const sidedWithUnit = sided.filter((p) => p.unit).length;
  const laidOut = columns > 0 && columns * 10 >= count * 8;
  const general = withUnit >= 3 && columns >= 5;
  const engineSides =
    (sided.length >= 3 && sidedWithUnit >= 2) ||
    // A short block: three rows or more, all laid out, two sided with units.
    (sidedWithUnit >= 2 && count >= 3 && columns === count) ||
    sided.length >= 4;
  if (!laidOut || !(general || engineSides)) {
    return null;
  }
  if (cut && lines[end]?.trim()) unparsed.push(lines[end].trim());
  return {
    report: {
      family: 'mdc',
      name: 'MDC Report (continued)',
      parameters,
    },
    ...(leg ? { leg } : {}),
    unparsed,
  };
}

const MDC_FAULT_LRU =
  /^\s+(\S.*?)\s{2,}([A-Z0-9-]+)\s+(\d\d[A-Za-z]{3}\d{4})\s*$/;
const MDC_FAULT_STATUS = /^\s+(\S.*?)\s{2,}(\d{4,5})\s+(\d\d:\d\d)\s*$/;
const MDC_CLOCK = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
// Without a component id or date: `LAVATORY FAN       B04`.
const MDC_FAULT_LRU_SHORT = /^\s(\S.*?)\s{2,}([A-Z0-9-]+)\s*$/;
// Without a leg and time: `FAILED/WIRING`, `LRU OK/INFO`.
const MDC_FAULT_STATUS_SHORT = /^\s+([A-Z][A-Z0-9 ]*\/[A-Z0-9 ]*?)\s*$/;
const MDC_INTERMITTENT = /^\s*INTERMITNT:\s*\d+/;
const MDC_EQUATION = /^\s*Equation ID:\s*(\S+)\s*$/;
const MDC_DIAG_TITLE =
  /^\s*(LRU DIAGNOSTIC DATA|LRU NAME\s+DATA|DATA USED TO DETERMINE MESSAGE|ATA\/LRU\/STATUS\/.*|FAULT MESSAGE\/STORAGE.*)\s*$/;
// `  350A  ACSC 1               100000`: label, LRU and the raw word.
const MDC_DIAG_ROW = /^\s+\d{3}[A-Z]?\s+\S.*?\s{2,}[0-9A-F]{6}\s*$/;
// The end of an ATA line cut at the block start: `21-61 TEMPERATURE
// CONTROL` (chapter kept) or `1-61 TEMPERATURE CONTROL` (chapter lost).
const MDC_CUT_ATA =
  /^(?:A?TA ?)?(\d{1,2})-(\d{2})\s+([A-Z][A-Z0-9 /().,&-]*?)\s*$/;

/**
 * Later ACARS blocks of a Bombardier MDC fault page (fault history, current
 * faults) sent without the page header:
 *    08797  15:38
 *     NO CONTROL/POS DISAGREE
 *     INTERMITNT: 0   FN5647     AIR
 *   Equation ID: B1-006170
 *           LRU DIAGNOSTIC DATA
 *   ATA21-31 CABIN PRESSURE CONTROL
 *    SAFETY VLV1       V07     30Nov2026
 *     FAILED/WIRING       07974  23:50
 * Faults are read as in parseMdc; one that started in the previous block has
 * no ATA line and keeps only what this block shows. Only read with two or more
 * lines that only MDC fault pages carry (ATA, LRU with date, status with leg
 * and time, INTERMITNT, Equation ID, diagnostic titles; every two diagnostic
 * rows count as one, up to two), and at least 60% of the lines recognised.
 */
export function parseMdcFaultContinuation(text: string): {
  report: MaintenanceReport;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  const strong = (line: string) =>
    MDC_ATA.test(line) ||
    MDC_INTERMITTENT.test(line) ||
    MDC_EQUATION.test(line) ||
    MDC_DIAG_TITLE.test(line);
  // The first line is cut at the block boundary unless it is one that can
  // only be whole; the last one is cut unless the text ends with a newline.
  const start = strong(lines[0]) ? 0 : 1;
  const cut = !/[\r\n]\s*$/.test(text);
  const end = cut ? lines.length - 1 : lines.length;
  const faults: MaintenanceFault[] = [];
  const unparsed: string[] = [];
  let fault: MaintenanceFault | undefined;
  // Next line expected after the ATA line: 1 LRU, 2 status, 3 message.
  let faultLine = 0;
  // An ATA line cut at the boundary still names the system, and the ATA
  // reference when both chapter digits survived (`21-61`, not `1-61`). It
  // does not count as a telling line.
  const cutAta = start === 1 ? MDC_CUT_ATA.exec(lines[0]) : null;
  if (cutAta) {
    fault = { kind: 'fault', system: cutAta[3] };
    if (cutAta[1].length === 2) {
      fault.ata_chapter = cutAta[1];
      fault.ata = `${cutAta[1]}-${cutAta[2]}`;
    } else {
      // `1-61`: the chapter is incomplete, so the reference stays unread.
      unparsed.push(`${cutAta[1]}-${cutAta[2]}`);
    }
    faults.push(fault);
    faultLine = 1;
  } else if (start === 1 && lines[0].trim()) {
    unparsed.push(lines[0].trim());
  }
  let inDiagnostics = false;
  let count = 0;
  let known = 0;
  let marks = 0;
  let diagRows = 0;
  const orphan = () => {
    if (!fault) {
      fault = { kind: 'fault' };
      faults.push(fault);
    }
    return fault;
  };
  for (let i = start; i < end; i++) {
    const line = lines[i];
    if (line.trim().length === 0 || /^[-\s]+$/.test(line)) continue;
    count++;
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
      known++;
      marks++;
      continue;
    }
    if (MDC_DIAG_TITLE.test(line)) {
      // Column titles carry no value.
      if (/LRU|DATA USED/.test(line)) inDiagnostics = true;
      known++;
      marks++;
      continue;
    }
    const eq = MDC_EQUATION.exec(line);
    if (eq) {
      orphan().code = eq[1];
      inDiagnostics = true;
      faultLine = 0;
      known++;
      marks++;
      continue;
    }
    if (MDC_INTERMITTENT.test(line)) {
      // Count, flight number and phase are kept unread, as in parseMdc. The
      // line names nothing, so it starts no fault.
      unparsed.push(line.trim());
      faultLine = 0;
      known++;
      marks++;
      continue;
    }
    if (MDC_DIAG_ROW.test(line) && (inDiagnostics || faultLine === 0)) {
      // Diagnostic data is kept unread, as in parseMdc.
      diagRows++;
      known++;
      unparsed.push(line.trim());
      continue;
    }
    if (inDiagnostics) {
      unparsed.push(line.trim());
      continue;
    }
    // Right after the ATA line the date may be missing (the component id
    // must be there); elsewhere the date must be there too. A line laid out
    // as a status is not taken as the LRU.
    const timedStatus = MDC_FAULT_STATUS.exec(line);
    const datedLru = MDC_FAULT_LRU.exec(line);
    const lru =
      datedLru ??
      (faultLine === 1 && !timedStatus ? MDC_FAULT_LRU_SHORT.exec(line) : null);
    if (lru && (faultLine === 1 || !fault)) {
      const f = orphan();
      f.lru = lru[1];
      if (lru[2]) unparsed.push(lru[2]);
      if (lru[3]) f.date = lru[3];
      faultLine = 2;
      known++;
      // Only the full layout is telling enough to count.
      if (datedLru) marks++;
      continue;
    }
    const status =
      timedStatus ??
      (faultLine === 1 || faultLine === 2
        ? MDC_FAULT_STATUS_SHORT.exec(line)
        : null);
    if (status && faultLine <= 2) {
      const f = orphan();
      f.status = status[1];
      if (status[2]) unparsed.push(status[2]);
      // An impossible clock (`99:99`) stays unread with the leg.
      if (status[3] && MDC_CLOCK.test(status[3])) f.time = status[3];
      else if (status[3]) unparsed.push(status[3]);
      faultLine = 3;
      known++;
      if (timedStatus) marks++;
      continue;
    }
    // The fault message follows the status line, or comes right before the
    // INTERMITNT line on a fault whose status was in the previous block.
    const next = lines.slice(i + 1).find((l) => l.trim().length > 0) ?? '';
    if (
      /^\s+\S/.test(line) &&
      (faultLine === 3 || (faultLine === 0 && MDC_INTERMITTENT.test(next)))
    ) {
      const f = orphan();
      if (!f.description) {
        f.description = line.trim();
        faultLine = 4;
        known++;
        continue;
      }
    }
    unparsed.push(line.trim());
  }
  // Diagnostic rows (`350A  ACSC 1   100000`) are telling too: two count as
  // one of those lines, four as two.
  marks += Math.min(2, Math.floor(diagRows / 2));
  if (marks < 2 || known * 10 < count * 6) {
    return null;
  }
  if (cut && lines[end]?.trim()) unparsed.push(lines[end].trim());
  // A block of only diagnostic data names no fault. The page around these
  // faults is in other blocks, so the caller should not call this full.
  return {
    report: {
      family: 'mdc',
      name: 'MDC Report (continued)',
      ...(faults.length > 0 ? { faults } : {}),
    },
    unparsed,
  };
}

// ---------------------------------------------------------------------------
// 701 engine reports: a fixed-width ACMF report sent by widebodies of many
// airlines (`<701>IEG` / `<701>KER` first line).
// ---------------------------------------------------------------------------

export interface EngineReport701 {
  tail: string;
  flight: string;
  departure: string;
  arrival: string;
  /** Seconds since the epoch, NaN when the date or time is impossible. */
  timestamp: number;
  altitude?: number;
  mach?: number;
  /** Total air temperature, degrees C. */
  total_air_temperature?: number;
  latitude?: number;
  longitude?: number;
}

// Tail and flight run together (`CC-BMETAM8165`, `N785AVAVA120`): the flight
// is the ICAO airline code and number at the end. Then `ER`, a counter (four
// characters, not read), DDMMYY, HHMMSS, departure and arrival, digits not
// read, `C` and a number not read.
const ENGINE_701_ID =
  /^ ?([A-Z0-9-]+?)([A-Z]{3}\d[0-9A-Z]{0,4}) +ER([ \d]{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)([A-Z]{4})([A-Z]{4})(\d+ ?C +\d+)\s*$/;

/**
 * Reads the header and the first data line: altitude (5), a field not read
 * (4), Mach in thousandths (3), total air temperature in tenths (4),
 * latitude (7) and longitude (8) in ten-thousandths of a degree. The
 * position and temperature were checked against the route: every sample
 * lies between its airports, and the TAT is about 30 degrees above the SAT
 * on the fifth line, as at Mach 0.85. The other lines are not read.
 */
export function parseEngineReport701(text: string): {
  engine: EngineReport701;
  report: MaintenanceReport;
  unparsed: string[];
} | null {
  const lines = reportLines(text);
  const head = /^<701>([A-Z]{3})\s*$/.exec(lines[0]);
  const id = ENGINE_701_ID.exec(lines[1] ?? '');
  if (!head || !id) return null;
  const engine: EngineReport701 = {
    tail: id[1],
    flight: id[2],
    departure: id[10],
    arrival: id[11],
    timestamp: utcEpoch(
      Number(id[6]),
      Number(id[5]),
      Number(id[4]),
      Number(id[7]),
      Number(id[8]),
      Number(id[9]),
    ),
  };
  const unparsed = [head[1], id[3].trim(), id[12]];
  if (isNaN(engine.timestamp))
    unparsed.push(`${id[4]}${id[5]}${id[6]}${id[7]}${id[8]}${id[9]}`);
  const data = (lines[2] ?? '').replace(/^ /, '');
  const field = (from: number, to: number) => {
    const v = data.substring(from, to);
    return /^ *-?\d+$/.test(v) ? Number(v) : NaN;
  };
  const altitude = field(0, 5);
  const mach = field(9, 12);
  const tat = field(12, 16);
  const lat = field(16, 23) / 10000;
  const lon = field(23, 31) / 10000;
  // A row cut before the end of the longitude field is left unread.
  if (
    data.length >= 31 &&
    [altitude, mach, tat, lat, lon].every((v) => !isNaN(v)) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  ) {
    engine.altitude = altitude;
    engine.mach = mach / 1000;
    engine.total_air_temperature = tat / 10;
    engine.latitude = lat;
    engine.longitude = lon;
    unparsed.push(data.substring(5, 9).trim());
    if (data.substring(31).trim()) unparsed.push(data.substring(31).trim());
  } else if (data.trim()) {
    unparsed.push(data.trim());
  }
  for (const line of lines.slice(3)) {
    if (line.trim()) unparsed.push(line.trim());
  }
  return {
    engine,
    report: {
      family: 'engine_report',
      report: '701',
      name: 'Engine Report <701>',
    },
    unparsed,
  };
}

// ---------------------------------------------------------------------------
// Ground-addressed maintenance traffic: requests the airline's maintenance
// ground system uplinks to the maintenance computer (CMC/CFDIU, `CFD`) or
// the flight data acquisition unit (ACMS, `DFD`), and the answers.
// ---------------------------------------------------------------------------

export interface MaintenanceRequest {
  /** Ground address of the sender (`BLVBOCR`, `TLSOP7X`). */
  ground_address: string;
  /** Day of month and time the ground system sent it. */
  day: number;
  time: string;
  /** `CFD` (maintenance computer) or `DFD` (flight data acquisition, ACMS). */
  destination: 'CFD' | 'DFD';
  tail: string;
  /** Manufacturer serial number (`/MA 459I`, the last letter not read). */
  msn?: string;
  /** The request as sent, after its `#CF`/`#DF` sublabel. */
  command: string;
  /** What is asked for, where the form is known. */
  kind?: 'real_time_parameters' | 'report' | 'parameters';
  /** System of a real-time parameter request (`EM-FUEL-REAL`). */
  system?: string;
  /** Report asked for (`XRP B44 1`). */
  report?: string;
  /** Parameters asked for (`RQP;...;PAALT,TAT,...`). */
  parameters?: string[];
}

const REQUEST_HEAD =
  /^\.([A-Z0-9]{7}) (\d\d)(\d\d)(\d\d)(?: (\d+))?\r?\n\t?(CFD|DFD)\r?\n\t?AN ([A-Z0-9-]{2,8})(?:\/MA (\d+)([A-Z]))?\r?\n\t?- #(CF|DF)/;

export function parseMaintenanceRequest(text: string): {
  request: MaintenanceRequest;
  unparsed: string[];
} | null {
  const h = REQUEST_HEAD.exec(text);
  if (!h) return null;
  if ((h[6] === 'CFD') !== (h[10] === 'CF')) return null;
  const day = Number(h[2]);
  const time = `${h[3]}${h[4]}`;
  if (day < 1 || day > 31 || !/^(?:[01]\d|2[0-3])[0-5]\d$/.test(time)) {
    return null;
  }
  // Long requests repeat `- #DF` where the ground system split them into
  // blocks; the pieces join end to end.
  const command = text
    .substring(h[0].length)
    .split(`- #${h[10]}`)
    .join('')
    .replace(/[\r\n\t]+/g, '')
    .trim();
  // A request cut right after its header carries no command.
  if (!command) return null;
  const request: MaintenanceRequest = {
    ground_address: h[1],
    day,
    time,
    destination: h[6] as 'CFD' | 'DFD',
    tail: h[7],
    command,
    ...(h[8] ? { msn: h[8] } : {}),
  };
  const unparsed: string[] = [];
  if (h[5]) unparsed.push(h[5]);
  if (h[9]) unparsed.push(h[9]);
  const realTime = /^EM-([A-Z0-9]+)-REAL$/.exec(command);
  const report = /^XRP (\S+) (\d+)$/.exec(command);
  if (realTime) {
    request.kind = 'real_time_parameters';
    request.system = realTime[1];
  } else if (report) {
    request.kind = 'report';
    request.report = report[1];
    unparsed.push(report[2]);
  } else if (command.startsWith('RQP;')) {
    request.kind = 'parameters';
    const parts = command.replace(/;:?$/, '').split(';').slice(1);
    for (const part of parts) {
      if (part.startsWith('PA')) {
        request.parameters = part
          .substring(2)
          .split(',')
          .filter((p) => p);
      } else {
        unparsed.push(part);
      }
    }
  } else {
    unparsed.push(command);
  }
  return { request, unparsed };
}

/** A downlink to a ground address (`/BLVBOCR.` then the answer). */
export interface MaintenanceDownlink {
  ground_address: string;
  /** Command acknowledged (`/BLVBOCR.OK` then `XCM 99 PMFAILC 40`). */
  acknowledged?: string;
  tail?: string;
  flight?: string;
  departure?: string;
  arrival?: string;
  /** Seconds since the epoch; NaN when the date or time is impossible. */
  timestamp?: number;
  /** Day and month of a report that carries no year (717 fault list). */
  day?: number;
  month?: number;
  time?: string;
  report?: MaintenanceReport;
}

// 747-8 CMC real-time parameter page, the answer to `#CFEM-<system>-REAL`:
//   A RPT15 PG1  L-ELECTRICAL REAL
//   B OE-LRI 30NOV26 2359 CHG1542 KJFK/KIAD 685-2270-012 GE-508 DC
// then numbered rows. The B line's part number, engine and the rows are
// not read.
const CMC_PAGE_A = /^\s*A RPT(\d+)\s+PG(\d+)\s+L-(.+?) REAL\s*$/;
const CMC_PAGE_B =
  /^\s*B \.?([A-Z0-9-]{2,8}) (\d\d)([A-Z]{3})(\d\d) (\d\d)(\d\d) ([A-Z0-9]+)\s+([A-Z]{4})\/([A-Z]{4}) (\S+) (\S+)\s+([A-Z]{2})\s*$/;

export function parseMaintenanceDownlink(text: string): {
  downlink: MaintenanceDownlink;
  unparsed: string[];
} | null {
  const head = /^\/([A-Z0-9]{7})\.(OK)?[ \t]*\r?\n/.exec(text);
  if (!head) return null;
  const lines = reportLines(text.substring(head[0].length));
  const downlink: MaintenanceDownlink = { ground_address: head[1] };
  const unparsed: string[] = [];
  const rest = (from: number) => {
    for (const line of lines.slice(from)) {
      if (line.trim()) unparsed.push(line.trim());
    }
  };

  if (head[2]) {
    const command = /^(X[A-Z]{2} .*?)\s*$/.exec(lines[0]);
    if (!command) return null;
    downlink.acknowledged = command[1];
    rest(1);
    return { downlink, unparsed };
  }

  const first = lines.findIndex((l) => l.trim().length > 0);
  if (first < 0) return null;
  const a = CMC_PAGE_A.exec(lines[first]);
  if (a) {
    const b = CMC_PAGE_B.exec(lines[first + 1] ?? '');
    if (!b) return null;
    downlink.tail = b[1];
    downlink.flight = b[7];
    downlink.departure = b[8];
    downlink.arrival = b[9];
    downlink.timestamp = utcEpoch(
      Number(b[4]),
      monthNumber(b[3]),
      Number(b[2]),
      Number(b[5]),
      Number(b[6]),
    );
    if (isNaN(downlink.timestamp)) {
      unparsed.push(`${b[2]}${b[3]}${b[4]} ${b[5]}${b[6]}`);
    }
    downlink.report = {
      family: 'cmc_parameters',
      report: `RPT${a[1]}`,
      name: `Real-Time Parameters: ${a[3]}`,
      part: Number(a[2]),
      phase: b[12],
    };
    unparsed.push(b[10], b[11]);
    rest(first + 2);
    return { downlink, unparsed };
  }

  // Boeing 717 fault list:
  //   ACARS FAULT LIST (CURRENT LIST) PG 1
  //   717   30NOV 1542 2968
  //   CFDIU//30NOV//1449//6395//252//ATC-1//ATC-2//MMR-1//MMR-2
  //   VIA-1//30NOV//1450//9451//250//DU-1 LOW BRIGHTNESS..
  //   DU-6 LOW BRIGHTNESS..//DU-5 LOW BRIGHTNESS..
  // Each entry is the reporting system, date, time, two numbers not read
  // (they look like altitude and airspeed) and its faults, separated by
  // `//` and continued on the next lines until a blank line.
  const list = /^ACARS FAULT LIST \((.+?)\) PG (\d+)\s*$/.exec(lines[first]);
  if (!list) return null;
  const sent = /^(\d{3})\s+(\d\d)([A-Z]{3}) (\d\d)(\d\d) (\d+)\s*$/.exec(
    lines[first + 1] ?? '',
  );
  if (!sent || isNaN(monthNumber(sent[3]))) return null;
  downlink.day = Number(sent[2]);
  downlink.month = monthNumber(sent[3]);
  if (isHhmmss(`${sent[4]}${sent[5]}00`))
    downlink.time = `${sent[4]}${sent[5]}`;
  else unparsed.push(`${sent[4]}${sent[5]}`);
  unparsed.push(sent[6]);
  const faults: MaintenanceFault[] = [];
  let entry: { system: string; date: string; time: string } | undefined;
  let ended = false;
  for (const line of lines.slice(first + 2)) {
    const l = line.trim();
    if (l.length === 0) {
      entry = undefined;
      continue;
    }
    // Nothing after the end marker is a fault.
    if (l === 'END OF RPT') {
      ended = true;
      continue;
    }
    if (ended) {
      unparsed.push(l);
      continue;
    }
    let texts: string[];
    const e =
      /^([A-Z0-9-]+)\/\/(\d\d[A-Z]{3})\/\/(\d{4})\/\/(\d+)\/\/(\d+)\/\/(.*)$/.exec(
        l,
      );
    if (e) {
      entry = { system: e[1], date: e[2], time: e[3] };
      unparsed.push(`${e[4]},${e[5]}`);
      texts = e[6].split('//');
    } else if (entry) {
      texts = l.split('//');
    } else {
      unparsed.push(l);
      continue;
    }
    for (const t of texts) {
      if (!t.trim()) continue;
      faults.push({
        kind: 'fault',
        description: t.trim(),
        reported_by: [entry.system],
        date: entry.date,
        time: entry.time,
      });
    }
  }
  downlink.report = {
    family: 'fault_list',
    report: list[1],
    name: `Fault List (${titleCase(list[1])})`,
    aircraft_type: `B${sent[1]}`,
    part: Number(list[2]),
    ...(faults.length > 0 ? { faults } : {}),
  };
  return { downlink, unparsed };
}
