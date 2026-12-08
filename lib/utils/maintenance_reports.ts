/**
 * More maintenance and engine monitoring layouts on H1 (round 6, from the
 * latest 50,000 production messages of 2026-12-08):
 *
 * - `<202>JEG`, `<301>JER9`, `<310>JEG`, `<340>NER9`, `<370>FEG` engine
 *   reports (the `<701>` report has its own reader in maintenance.ts),
 * - Boeing 777/787 ACMS reports named `<report><variant>_<n>`: Emirates
 *   `SS0340`, KLM `AHM321`, Air Canada `EB0083`,
 * - Alaska 737 `B07B`, and the second block of a Southwest `B43C`,
 * - Airbus A220 `R001V0106,...` / `R715V0102,...` CSV reports,
 * - Embraer E-Jet `MM<hhmmss><MMDD>` reports,
 * - Air France `OP DATAFUEL` / `OP FUELPROBES`,
 * - Emirates `<REP512B ... DOORS PAGE>`.
 *
 * Only the header fields are read (tail, flight, route, time, phase); the
 * engine and system values in the bodies are not named yet and are left
 * unread. Field meanings were worked out from the messages, not from a
 * published spec. Ported to xng (`xng-acars` maintenance.rs) and, for the
 * engine reports, to event-digger (pkg/maintenance); all read
 * `testdata/maintenance-round6-fixtures.json`, so change them together.
 */
import { DoorEvent, MaintenanceReport, utcEpoch } from './maintenance';

export interface MoreReport {
  report: MaintenanceReport;
  tail?: string;
  flight?: string;
  departure?: string;
  arrival?: string;
  /** Seconds since the epoch, when the report sends a full date. */
  timestamp?: number;
  /** Two-digit years as sent are added to 2000. */
  year?: number;
  /** Reports without a year (Embraer MM): month, day and HHMMSS. */
  month?: number;
  day?: number;
  /** HHMMSS, when only the time of day is known. */
  time?: string;
  latitude?: number;
  longitude?: number;
  altitude?: number;
  /** Header fields and body lines not read, as sent. */
  unread: string[];
}

/** Flight phase names of the ACMS phase codes that are known. */
export const REPORT_PHASES: Record<string, string> = {
  TR: 'Takeoff',
  TO: 'Takeoff',
  CL: 'Climb',
  ER: 'Cruise',
};

// Tail and flight run together (`G-VXXXVIR99F`): the flight is the ICAO
// airline code and number at the end; the tail is the shortest start that
// leaves one.
const TAIL_FLIGHT = '([A-Z0-9][A-Z0-9-]*?)([A-Z]{3}\\d[0-9A-Z]{0,4})';

/** Seconds since the epoch for DDMMYY and HHMMSS, or undefined. */
function ddmmyy(date: string, time: string): number | undefined {
  const year = Number(date.substring(4, 6));
  // Two-digit years outside 2020-2039 are not dates (an Emirates SS0340
  // sends `240746` in the date's place on some legs).
  if (year < 20 || year > 39) return undefined;
  const ts = utcEpoch(
    2000 + year,
    Number(date.substring(2, 4)),
    Number(date.substring(0, 2)),
    Number(time.substring(0, 2)),
    Number(time.substring(2, 4)),
    Number(time.substring(4, 6)),
  );
  return isNaN(ts) ? undefined : ts;
}

function bodyLines(text: string): string[] {
  return text
    .split(/\r\n|\n|\r/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

// ---------------------------------------------------------------------------
// Engine reports `<nnn>XXX`. The report number and a three-letter code (not
// read) start the text, sometimes with one or two numbers after them (not
// read). Then the tail and flight run together and one of two orders:
//   G-VXXXVIR99F TA 229071226190524FACTEGLL ...  phase, counter, DDMMYY hhmmss, route
//   PH-XKOKLM999 HTDAEHAM071226210810 420TO...   route, DDMMYY hhmmss, counter, phase
// ---------------------------------------------------------------------------

const ENGINE_REPORT = new RegExp(
  `^<(\\d{3})>([A-Z]{3})(\\d?)((?:\\s+\\d{1,2})?)\\s+${TAIL_FLIGHT}\\s+` +
    `(?:([A-Z]{2})\\s*(\\d{0,4}?)(\\d{6})(\\d{6})\\s*([A-Z]{4})([A-Z]{4})` +
    `|([A-Z]{4})([A-Z]{4})(\\d{6})(\\d{6})\\s*(\\d{1,4})([A-Z]{2}))`,
);

export function parseEngineReport(text: string): MoreReport | null {
  const m = ENGINE_REPORT.exec(text);
  if (!m || m[1] === '701') return null;
  const first = m[7] !== undefined;
  const [phase, counter, date, time, dep, arr] = first
    ? [m[7], m[8], m[9], m[10], m[11], m[12]]
    : [m[18], m[17], m[15], m[16], m[13], m[14]];
  const r: MoreReport = {
    report: {
      family: 'engine_report',
      report: m[1],
      name: `Engine Report <${m[1]}>`,
      phase,
    },
    tail: m[5],
    flight: m[6],
    departure: dep,
    arrival: arr,
    unread: [m[2] + m[3], m[4].trim(), counter].filter((v) => v),
  };
  const ts = ddmmyy(date, time);
  if (ts !== undefined) r.timestamp = ts;
  else r.unread.push(date + time);
  r.unread.push(...bodyLines(text.substring(m[0].length)));
  return r;
}

// ---------------------------------------------------------------------------
// Boeing 777/787 ACMS reports named `<report><variant>_<n>`:
//   SS0340F_716\r\nA6-XGJ UAE999OMDBFSIA081226055902ER
//     tail, flight, route, DDMMYY, hhmmss, phase
//   AHM321AA_218PH-XVA KLM9TR 218HKJKEHAM3164BSM79949
//     counter and tail together, flight, the counter again, route (no date)
//   EB0083AA_9 2\r\nC-XGEIACA9999 PO 13908/12/2605:57:35
//     a number, tail and flight together, phase, counter, DD/MM/YY hh:mm:ss
// ---------------------------------------------------------------------------

const SS_REPORT = new RegExp(
  `^(SS\\d{4})([A-Z]{1,2})_(\\d*)\\s+([A-Z0-9][A-Z0-9-]{2,7})\\s+([A-Z]{3}\\d[0-9A-Z]{0,4}?)([A-Z]{4})([A-Z]{4})(\\d{6})(\\d{6})([A-Z]{2})`,
);
const AHM_REPORT =
  /^(AHM\d{3})([A-Z]{1,2})_(\d+)([A-Z][A-Z0-9-]{2,7})\s+([A-Z]{3}\d[0-9A-Z]{0,4})\s+(\d+)([A-Z]{4})([A-Z]{4})/;
const EB_REPORT = new RegExp(
  `^(EB\\d{4})([A-Z]{1,2})_(\\d*)\\s+(\\d+)\\s+${TAIL_FLIGHT}\\s+([A-Z]{2})\\s*(\\d{0,4}?)(\\d\\d)/(\\d\\d)/(\\d\\d)(\\d\\d):(\\d\\d):(\\d\\d)`,
);

function acmsName(report: string, phase?: string): string {
  const name = REPORT_PHASES[phase ?? ''];
  return name ? `ACMS ${report} ${name}` : `ACMS ${report}`;
}

export function parseBoeingNamedAcms(text: string): MoreReport | null {
  const ss = SS_REPORT.exec(text);
  if (ss) {
    const r: MoreReport = {
      report: {
        family: 'boeing_acms',
        report: ss[1],
        name: acmsName(ss[1], ss[10]),
        phase: ss[10],
      },
      tail: ss[4],
      flight: ss[5],
      departure: ss[6],
      arrival: ss[7],
      unread: [ss[2] + '_' + ss[3]],
    };
    const ts = ddmmyy(ss[8], ss[9]);
    if (ts !== undefined) r.timestamp = ts;
    else r.unread.push(ss[8] + ss[9]);
    r.unread.push(...bodyLines(text.substring(ss[0].length)));
    return r;
  }
  const ahm = AHM_REPORT.exec(text);
  if (ahm) {
    return {
      report: { family: 'boeing_acms', report: ahm[1], name: acmsName(ahm[1]) },
      tail: ahm[4],
      flight: ahm[5],
      departure: ahm[7],
      arrival: ahm[8],
      unread: [
        `${ahm[2]}_${ahm[3]}`,
        ahm[6],
        ...bodyLines(text.substring(ahm[0].length)),
      ],
    };
  }
  const eb = EB_REPORT.exec(text);
  if (eb) {
    const r: MoreReport = {
      report: {
        family: 'boeing_acms',
        report: eb[1],
        name: acmsName(eb[1], eb[7]),
        phase: eb[7],
      },
      tail: eb[5],
      flight: eb[6],
      unread: [`${eb[2]}_${eb[3]}`, eb[4], eb[8]].filter((v) => v),
    };
    const ts = ddmmyy(
      `${eb[9]}${eb[10]}${eb[11]}`,
      `${eb[12]}${eb[13]}${eb[14]}`,
    );
    if (ts !== undefined) r.timestamp = ts;
    else r.unread.push(eb.slice(9, 15).join(''));
    r.unread.push(...bodyLines(text.substring(eb[0].length)));
    return r;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Boeing 737 ACMS reports read here:
//   B07B\r\n4N999AK 2517 KFLLKSEADC081226055654\r\n...BCG3B-L200-0003(
// Alaska B07B: a digit (not read), tail, flight, route, phase, DDMMYY
// hhmmss and the ACMS software part; the rows after it (an altitude, then
// values) are not read.
//
// The second block of a Southwest B43C cruise report starts inside the
// `OFFOFFAUTOAUTOCLOSED110001ON ON` line of the first, at the same place
// every time (`FAUTO...`), or four characters later when the head block
// was sent behind a `#DFB` sublabel (`SED110001...`).
// ---------------------------------------------------------------------------

const B07B =
  /^B07B\s*(\d?)([A-Z][A-Z0-9-]{2,7})\s+(\d{1,4})\s*([A-Z]{4})([A-Z]{4})([A-Z]{2})(\d{6})(\d{6})/;
const B43C_CONTINUED = /^(?:FAUTOAUTOCLOSED|SED)(\d{6})ON ON/;
const SOFTWARE = /([A-Z]{3}[0-9A-Z]{2}-[A-Z]\d{3}-\d{4})/;

export function parseBoeing737Acms(text: string): MoreReport | null {
  const b = B07B.exec(text);
  if (b) {
    const rest = text.substring(b[0].length);
    const r: MoreReport = {
      report: {
        family: 'boeing_ahm',
        report: 'B07B',
        name: acmsName('B07B', b[6]),
        phase: b[6],
      },
      tail: b[2],
      flight: b[3],
      departure: b[4],
      arrival: b[5],
      unread: b[1] ? [b[1]] : [],
    };
    const ts = ddmmyy(b[7], b[8]);
    if (ts !== undefined) r.timestamp = ts;
    else r.unread.push(b[7] + b[8]);
    const sw = SOFTWARE.exec(rest);
    if (sw) r.report.software = sw[1];
    r.unread.push(...bodyLines(rest));
    return r;
  }
  const c = B43C_CONTINUED.exec(text);
  if (c) {
    return {
      report: {
        family: 'boeing_ahm',
        report: 'B43C',
        name: 'ACMS B43C Cruise (continued)',
        part: 2,
      },
      unread: bodyLines(text),
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Airbus A220 ACMS reports, comma separated:
//   R001V0106,170300,, N999DU,5318410-07,736000,736001,08490,KSLC,KSTL,
//     04:31:17,2026:12:08,2666 ,...
// Report and version, a serial, a blank field, the tail, a part number and
// four fields not read, the route, hh:mm:ss, YYYY:MM:DD and the flight.
// R715 reports end with the position in decimal degrees (`38.8533,-77.0425,:`).
// ---------------------------------------------------------------------------

const A220 =
  /^R(\d{3})V(\d{4}),(\d*),([^,]*),\s*([A-Z0-9-]{3,8}),([^,]*),([^,]*),([^,]*),([^,]*),([A-Z]{4}),([A-Z]{4}),(\d\d):(\d\d):(\d\d),(\d{4}):(\d\d):(\d\d),([^,]*),/;
const A220_POSITION = /,(-?\d{1,2}\.\d{3,6}),(-?\d{1,3}\.\d{3,6}),?:?\s*$/;

export function parseA220Acms(text: string): MoreReport | null {
  const m = A220.exec(text);
  if (!m) return null;
  const report = `R${m[1]}`;
  const r: MoreReport = {
    report: {
      family: 'a220_acms',
      report,
      name: `A220 ACMS Report ${report}`,
    },
    tail: m[5],
    departure: m[10],
    arrival: m[11],
    // The part number and the three fields after it are not named yet.
    unread: [`V${m[2]}`, m[3], m[4], m[6], m[7], m[8], m[9]].filter((v) => v),
  };
  const flight = m[18].trim();
  if (/^[A-Z0-9]{1,8}$/.test(flight) && !/^0+$/.test(flight)) r.flight = flight;
  else if (flight) r.unread.push(flight);
  const ts = utcEpoch(
    Number(m[15]),
    Number(m[16]),
    Number(m[17]),
    Number(m[12]),
    Number(m[13]),
    Number(m[14]),
  );
  if (!isNaN(ts)) r.timestamp = ts;
  else r.unread.push(`${m[15]}:${m[16]}:${m[17]} ${m[12]}:${m[13]}:${m[14]}`);
  let rest = text.substring(m[0].length);
  // Only R715 has been seen ending with a position.
  const pos = report === 'R715' ? A220_POSITION.exec(rest) : null;
  if (pos) {
    const lat = Number(pos[1]);
    const lon = Number(pos[2]);
    if (
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180 &&
      (lat !== 0 || lon !== 0)
    ) {
      r.latitude = lat;
      r.longitude = lon;
      rest = rest.substring(0, pos.index);
    }
  }
  if (rest.trim()) r.unread.push(rest.trim());
  return r;
}

// ---------------------------------------------------------------------------
// Embraer E-Jet `MM` reports (Envoy, Republic, KLM Cityhopper, Air
// Dolomiti): `MM`, hhmmss and MMDD (no year), then either a three-letter
// code and lines of values, or digits and a position in decimal degrees
// (`11854.81313/-1.86531`: `118` not read, then 54.81313, -1.86531). The
// code and values are not read.
// ---------------------------------------------------------------------------

const EMBRAER_MM = /^MM(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)/;
const EMBRAER_MM_POSITION =
  /^(\d{3})(-?\d{1,2}\.\d{3,6})\/(-?\d{1,3}\.\d{3,6})/;

export function parseEmbraerMm(text: string): MoreReport | null {
  const m = EMBRAER_MM.exec(text);
  if (!m) return null;
  const [h, mi, s, mo, d] = m.slice(1, 6).map(Number);
  // No year is sent: 2000 is a leap year, so February 29 is allowed.
  if (h > 23 || mi > 59 || s > 59 || isNaN(utcEpoch(2000, mo, d))) {
    return null;
  }
  let rest = text.substring(m[0].length);
  if (!/^([A-Z]{3}\s|\d{3}-?\d{1,2}\.)/.test(rest)) return null;
  const r: MoreReport = {
    report: { family: 'embraer_mm', report: 'MM', name: 'Embraer MM Report' },
    month: mo,
    day: d,
    time: `${m[1]}${m[2]}${m[3]}`,
    unread: [],
  };
  const pos = EMBRAER_MM_POSITION.exec(rest);
  if (pos) {
    const lat = Number(pos[2]);
    const lon = Number(pos[3]);
    if (
      Math.abs(lat) <= 90 &&
      Math.abs(lon) <= 180 &&
      (lat !== 0 || lon !== 0)
    ) {
      r.latitude = lat;
      r.longitude = lon;
      r.unread.push(pos[1]);
      rest = rest.substring(pos[0].length);
    }
  }
  r.unread.push(...bodyLines(rest));
  return r;
}

// ---------------------------------------------------------------------------
// Air France fuel reports:
//   OP DATAFUEL\r\n0558 36994 2.15 0.7 7700 0 8200 15900 0.834 ...
// hhmm and the altitude in feet (both agree with the message time and the
// cruise level); the fuel values after them are not named yet.
//   OP FUELPROBES\r\n40 74 80 ... 21L22L...28R ...
// fuel probe readings and the probe names (not read).
// ---------------------------------------------------------------------------

const FUEL_REPORT = /^OP (DATAFUEL|FUELPROBES)(?=\s|$)/;

export function parseFuelReport(text: string): MoreReport | null {
  const m = FUEL_REPORT.exec(text);
  if (!m) return null;
  const words = text
    .substring(m[0].length)
    .trim()
    .split(/\s+/)
    .filter((w) => w);
  const r: MoreReport = {
    report: {
      family: 'fuel_report',
      report: m[1],
      name: m[1] === 'DATAFUEL' ? 'Fuel Data Report' : 'Fuel Probes Report',
    },
    unread: [],
  };
  if (m[1] === 'DATAFUEL' && words.length >= 2) {
    const [hhmm, alt] = words;
    if (/^([01]\d|2[0-3])[0-5]\d$/.test(hhmm)) {
      r.time = `${hhmm}00`;
      words.splice(0, 1);
      // Same window as the Southwest snapshot: anything else is another
      // column and stays unread.
      if (
        /^-?\d{1,5}$/.test(alt) &&
        Number(alt) >= -2000 &&
        Number(alt) <= 60000
      ) {
        r.altitude = Number(alt);
        words.splice(0, 1);
      }
    }
  }
  if (words.length) r.unread.push(words.join(' '));
  return r;
}

// ---------------------------------------------------------------------------
// Emirates doors page:
//   <REP512B PRECESION PILOT REPORT - DOORS PAGE>\r\nDATE:08-12-26\r\n
//   L1 DOOR OPEN   :08,05:12:30 ..,..:..:.. ...
// Up to five DD,hh:mm:ss times per door and state; `..` marks an empty slot.
// ---------------------------------------------------------------------------

const DOORS_TITLE = /^<REP(\d{3}[A-Z]?) (.+?)>/;
const DOOR_LINE = /\b([LR]\d|[A-Z]{2,5}) DOOR (OPEN|CLOSED)\s*:/g;
const DOOR_TIME = /(\d\d),(\d\d):(\d\d):(\d\d)/g;
const DOOR_EMPTY = /\.\.,\.\.:\.\.:\.\./g;
const DOORS_DATE = /DATE:(\d\d)-(\d\d)-(\d\d)/;

export function parseDoorsPage(text: string): MoreReport | null {
  const t = DOORS_TITLE.exec(text);
  if (!t || !/DOOR/.test(t[2])) return null;
  const doors: DoorEvent[] = [];
  const unread: string[] = [];
  let body = text.substring(t[0].length);
  const date = DOORS_DATE.exec(body);
  let year: number | undefined;
  let month: number | undefined;
  let day: number | undefined;
  if (date) {
    const [d, mo, y] = date.slice(1, 4).map(Number);
    if (!isNaN(utcEpoch(2000 + y, mo, d))) {
      year = 2000 + y;
      month = mo;
      day = d;
    } else {
      unread.push(date[0]);
    }
    body = body.replace(date[0], ' ');
  }
  const marks = [...body.matchAll(DOOR_LINE)];
  if (marks.length) unread.push(...words(body.substring(0, marks[0].index)));
  marks.forEach((mark, i) => {
    const end = i + 1 < marks.length ? marks[i + 1].index : body.length;
    let slots = body.substring(mark.index! + mark[0].length, end);
    for (const tm of slots.matchAll(DOOR_TIME)) {
      const dd = Number(tm[1]);
      if (
        dd < 1 ||
        dd > 31 ||
        Number(tm[2]) > 23 ||
        Number(tm[3]) > 59 ||
        Number(tm[4]) > 59
      ) {
        unread.push(tm[0]);
        continue;
      }
      doors.push({
        door: mark[1],
        state: mark[2] === 'OPEN' ? 'open' : 'closed',
        day: dd,
        time: `${tm[2]}${tm[3]}${tm[4]}`,
      });
    }
    slots = slots.replace(DOOR_TIME, ' ').replace(DOOR_EMPTY, ' ');
    unread.push(...words(slots));
  });
  // A title alone does not make a doors page.
  if (!doors.length) return null;
  const title = t[2]
    .toLowerCase()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.substring(1) : w))
    .join(' ');
  return {
    report: {
      family: 'door_report',
      report: `REP${t[1]}`,
      name: title,
      doors,
    },
    year,
    month,
    day,
    unread,
  };
}

function words(s: string): string[] {
  const w = s.trim();
  return w ? [w.replace(/\s+/g, ' ')] : [];
}

/** Tries each layout of this file. */
export function parseMoreReports(text: string): MoreReport | null {
  switch (text[0]) {
    case '<':
      return parseEngineReport(text) ?? parseDoorsPage(text);
    case 'S':
      return parseBoeingNamedAcms(text) ?? parseBoeing737Acms(text);
    case 'A':
    case 'E':
      return parseBoeingNamedAcms(text);
    case 'B':
    case 'F':
      return parseBoeing737Acms(text);
    case 'R':
      return parseA220Acms(text);
    case 'M':
      return parseEmbraerMm(text);
    case 'O':
      return parseFuelReport(text);
  }
  return null;
}
