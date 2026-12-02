/**
 * Character-oriented ATS applications carried in the ARINC 622 envelope
 * (ARINC 623 and the FANS-1/A AFN): D-ATIS (`TI2`), departure clearance
 * (`DC1`), oceanic clearance (`OC1`), flight system messages (`FS1`) and the
 * ATS Facilities Notification (`AFN`).
 *
 * The parsers take the application text (after `<IMI>/`, without the CRC)
 * and return plain objects; `Arinc622_Text` turns them into decode results.
 * xng and microservice-event-digger port these rules, so change them
 * together.
 */

/** Splits on any line break form senders use (`\r\n`, `\n\t`, bare `\r`). */
export function fansLines(text: string): string[] {
  return text
    .split(/\r\n|\n\t|\r|\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}

/** One line, single spaces: for fields that senders wrap anywhere. */
export function fansJoined(text: string): string {
  return fansLines(text).join(' ').replace(/\s+/g, ' ');
}

/** A clock time `hhmm` (00:00 to 23:59). */
export const HHMM = '(?:[01]\\d|2[0-3])[0-5]\\d';
const HHMM_RE = new RegExp(`^${HHMM}$`);
const HHMMSS_RE = new RegExp(`^${HHMM}[0-5]\\d$`);

/** `hhmm` + `yymmdd` to an ISO 8601 UTC time, or undefined if not a real time. */
export function fansTimestamp(
  hhmm: string,
  yymmdd: string,
): string | undefined {
  if (!HHMM_RE.test(hhmm) || !/^\d{6}$/.test(yymmdd)) return undefined;
  const year = 2000 + +yymmdd.substring(0, 2);
  const month = +yymmdd.substring(2, 4);
  const day = +yymmdd.substring(4, 6);
  // Date.UTC rolls 31 February over to March: a real day survives the trip.
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return undefined;
  }
  return `${year}-${yymmdd.substring(2, 4)}-${yymmdd.substring(4, 6)}T${hhmm.substring(0, 2)}:${hhmm.substring(2, 4)}:00Z`;
}

// ---------------------------------------------------------------------------
// D-ATIS (TI2)

export type AtisType = 'arrival' | 'departure' | 'enroute' | 'combined';

export interface AtisReport {
  kind: 'report';
  /** ICAO (or the 3-letter FAA identifier some US services send). */
  airport?: string;
  type?: AtisType;
  /** Information letter, when the header has one. */
  letter?: string;
  /** Observation time `hhmm` (UTC) from the header or the first `hhmmZ`. */
  time?: string;
  /**
   * False when the opening lines say `INFORMATION NOT AVAILABLE` or
   * `CONTRACT TERMINATED`.
   */
  available: boolean;
  /** Text after the header line. */
  text: string;
}

export interface AtisRequest {
  kind: 'request';
  /**
   * ARINC 623 avionics indicator as sent (`024`): the line width the uplink
   * should wrap at, not a sequence number.
   */
  code: string;
  airport: string;
  type?: AtisType;
  /** Type letter as sent (`A`). */
  typeCode: string;
}

/** A METAR (or other report) the D-ATIS service sends instead of an ATIS. */
export interface AtisOther {
  kind: 'other';
  text: string;
}

export type AtisMessage = AtisReport | AtisRequest | AtisOther;

const ATIS_TYPE: Record<string, AtisType> = {
  ARR: 'arrival',
  DEP: 'departure',
  ENR: 'enroute',
  COM: 'combined',
  A: 'arrival',
  D: 'departure',
  E: 'enroute',
  C: 'combined',
};

// `YSSY ARR ATIS U`, `PHL  DEP ATIS V`, `EGCC ARR ATIS O 2110Z`, `LBSF ATIS J
// 1300Z`, `EIDW ATIS ARR X 1529Z.`, `KSLC ATIS INFO X 1654Z.`, `KLGA ARR ATIS`
const ATIS_HEADER = new RegExp(
  `^([A-Z]{3,4})\\s+(?:(ARR|DEP|ENR|COM)\\s+)?(?:D-)?ATIS(?:\\s+(ARR|DEP))?(?:\\s+INFO(?:RMATION)?)?(?:\\s+([A-Z])(?=\\s|\\.|$))?(?:\\s+(${HHMM})Z)?`,
);
// `ATIS YPPH O  011048`
const ATIS_HEADER_AIRPORT_AFTER = new RegExp(
  `^ATIS\\s+([A-Z]{4})(?:\\s+([A-Z])(?=\\s|$))?(?:\\s+\\d\\d(${HHMM})(?=\\s|$))?`,
);
// Request downlink: `024KDENA`, `024SFO A`
const ATIS_REQUEST = /^(\d{3})([A-Z]{4}|[A-Z]{3} )([A-Z])$/;

export function parseAtis(text: string): AtisMessage {
  const trimmed = text.trim();
  const req = trimmed.match(ATIS_REQUEST);
  if (req) {
    return {
      kind: 'request',
      code: req[1],
      airport: req[2].trim(),
      type: ATIS_TYPE[req[3]],
      typeCode: req[3],
    };
  }

  const lines = text.split(/\r\n|\n\t|\r|\n/);
  const first = lines[0].trim();
  let airport: string | undefined;
  let type: AtisType | undefined;
  let letter: string | undefined;
  let time: string | undefined;

  const h = first.match(ATIS_HEADER);
  const h2 = h ? null : first.match(ATIS_HEADER_AIRPORT_AFTER);
  if (h) {
    airport = h[1];
    // No ARR/DEP/ENR/COM: the header does not say, which is not COM.
    const t = h[2] || h[3];
    type = t ? ATIS_TYPE[t] : undefined;
    letter = h[4];
    time = h[5];
  } else if (h2) {
    airport = h2[1];
    letter = h2[2];
    time = h2[3];
  } else {
    return { kind: 'other', text };
  }

  const rest = lines.slice(1).join('\r\n');
  const restOfFirst = first.substring((h || h2)![0].length);
  const body = (restOfFirst.trim() ? restOfFirst.trim() + '\r\n' : '') + rest;
  if (!time) {
    const t = fansJoined(body).match(/\b([01]\d|2[0-3])([0-5]\d)Z\b/);
    if (t) time = t[1] + t[2];
  }
  const joined = fansJoined(body);
  // A missing letter is not a status (it may have wrapped to the next line).
  // Only the opening lines: the ATIS text itself says NOT AVAILABLE about
  // runways and navaids.
  const available =
    !/\b(INFORMATION NOT ?AVAILABLE|CONTRACT TERMINATED)\b/.test(
      joined.substring(0, 80),
    );
  return {
    kind: 'report',
    airport,
    type,
    letter,
    time,
    available,
    text: body.replace(/^\s+|\s+$/g, ''),
  };
}

// ---------------------------------------------------------------------------
// AFN (ATS Facilities Notification)

export type AfnMessageType =
  | 'contact' // FN_CON, downlink: log on to a centre
  | 'acknowledgement' // FN_AK, uplink: the centre's answer
  | 'contact_advisory' // FN_CAD, uplink: log on to the next centre
  | 'response' // FN_RESP, downlink: answer to a contact advisory
  | 'complete' // FN_COMP, downlink: contact with the next centre made
  | 'unknown';

export interface AfnApplication {
  /** `ATC` (CPDLC), `ADS` (ADS-C). */
  name: string;
  /** Version for contact messages, result code for acknowledgements. */
  value: string;
  /** Ground address when the acknowledgement names one. */
  address?: string;
}

export interface AfnMessage {
  type: AfnMessageType;
  flight?: string;
  /** Registration without the leading pad dots. */
  registration?: string;
  /** ICAO 24-bit address, hex. */
  icaoAddress?: string;
  /** `hhmmss`. */
  time?: string;
  /** FN_CON position. */
  position?: { latitude: number; longitude: number };
  /** FN_CON (versions) and FN_AK (results) application list. */
  applications: AfnApplication[];
  /** FN_AK: reason code (0 = accepted). */
  ackCode?: string;
  /** FN_AK: ICAO code of the centre answering (`KZNY`, `YMMM`). */
  facility?: string;
  /** FN_CAD / FN_COMP: ARINC 622 address of the next centre. */
  nextAddress?: string;
  /** FN_CAD / FN_COMP / FN_RESP: result or reason code. */
  code?: string;
  /** Fields not understood, as sent. */
  unknown: string[];
}

// `N56147W168119`: degrees, minutes and tenths (ARINC 623 Table 1-3A ranges;
// anything outside them is not a position).
function afnPosition(
  s: string,
): { latitude: number; longitude: number } | undefined {
  const m = s.match(/^([NS])(\d{2})(\d{2})(\d)([EW])(\d{3})(\d{2})(\d)$/);
  if (!m) return undefined;
  const latMin = +m[3] + +m[4] / 10;
  const lonMin = +m[7] + +m[8] / 10;
  if (+m[3] > 59 || +m[7] > 59) return undefined;
  if (+m[2] > 90 || (+m[2] === 90 && latMin > 0)) return undefined;
  if (+m[6] > 180 || (+m[6] === 180 && lonMin > 0)) return undefined;
  const lat = +m[2] + latMin / 60;
  const lon = +m[6] + lonMin / 60;
  return {
    latitude: m[1] === 'S' ? -lat : lat,
    longitude: m[5] === 'W' ? -lon : lon,
  };
}

export function parseAfn(text: string): AfnMessage | undefined {
  const groups = text.trim().split('/');
  if (!groups[0].startsWith('FMH')) return undefined;
  const msg: AfnMessage = { type: 'unknown', applications: [], unknown: [] };
  for (const g of groups) {
    const id = g.substring(0, 3);
    const f = g.substring(3).split(',');
    switch (id) {
      case 'FMH':
        if (f[0]) msg.flight = f[0].trim();
        if (f[1]) msg.registration = f[1].replace(/^\.+/, '').trim();
        if (f[2]) {
          if (/^[0-9A-F]{6}$/.test(f[2])) msg.icaoAddress = f[2];
          else msg.unknown.push(f[2]);
        }
        if (f[3]) {
          if (HHMMSS_RE.test(f[3])) msg.time = f[3];
          else msg.unknown.push(f[3]);
        }
        break;
      case 'FPO': {
        msg.type = 'contact';
        const p = afnPosition(f[0]);
        if (p) msg.position = p;
        else msg.unknown.push(g);
        // The value after the position (`,0` on every logon seen) is not
        // documented: kept as unknown until it is.
        if (p) msg.unknown.push(...f.slice(1));
        break;
      }
      case 'FCO':
        msg.type = 'contact';
        msg.applications.push({ name: f[0], value: f[1] ?? '' });
        break;
      case 'FAK':
        msg.type = 'acknowledgement';
        msg.ackCode = f[0];
        if (f[1]) msg.facility = f[1];
        break;
      case 'FAR':
        msg.applications.push({
          name: f[0],
          value: f[1] ?? '',
          ...(f[2] ? { address: f[2] } : {}),
        });
        break;
      case 'FCA':
        msg.type = 'contact_advisory';
        msg.nextAddress = f[0];
        if (f[1] !== undefined) msg.code = f[1];
        break;
      case 'FCP':
        msg.type = 'complete';
        msg.nextAddress = f[0];
        if (f[1] !== undefined) msg.code = f[1];
        break;
      case 'FRP':
        msg.type = 'response';
        msg.code = f[0];
        break;
      default:
        msg.unknown.push(g);
    }
  }
  return msg;
}

// ---------------------------------------------------------------------------
// Departure and oceanic clearances (DC1, OC1) and FSM (FS1)

export type ClearanceMessageType =
  | 'RCD' // departure clearance request (downlink)
  | 'CLD' // departure clearance (uplink)
  | 'CDA' // departure clearance acknowledgement (downlink)
  | 'RCL' // oceanic clearance request (downlink)
  | 'CLX' // oceanic clearance (uplink)
  | 'CLA' // oceanic clearance acknowledgement (downlink)
  | 'FSM'; // flight system message: status of a request (uplink)

export const CLEARANCE_MESSAGE_NAMES: Record<ClearanceMessageType, string> = {
  RCD: 'Departure Clearance Request',
  CLD: 'Departure Clearance',
  CDA: 'Departure Clearance Acknowledgment',
  RCL: 'Oceanic Clearance Request',
  CLX: 'Oceanic Clearance',
  CLA: 'Oceanic Clearance Acknowledgment',
  FSM: 'Flight System Message',
};

export interface Clearance {
  messageType: ClearanceMessageType;
  /** Header time as ISO 8601 UTC. */
  timestamp?: string;
  /** ICAO code of the airport (departure) or oceanic centre (`EGGX`). */
  facility?: string;
  /** Clearance number. */
  sequence?: string;
  /** Callsign (ICAO). */
  flight?: string;
  /** Clearance limit / destination. */
  destination?: string;
  runway?: string;
  /** SID, or the oceanic entry point. */
  via?: string;
  /** Initial or cleared level as sent (`FL060`, `5000 FT`, `F360`). */
  altitude?: string;
  squawk?: string;
  /** Next or departure frequency, MHz. */
  frequency?: string;
  atis?: string;
  /** `hhmm` slot times. */
  ctot?: string;
  tsat?: string;
  /**
   * Oceanic: entry fix time `hhmm`, Mach (`0.83`; sent in hundredths, `M083`),
   * NAT track (`C`, or the word some centers send, `FOXTROT`), route as sent.
   */
  entryTime?: string;
  mach?: string;
  track?: string;
  route?: string;
  /** RCL / FSM free text, or the `ATC/` instructions of an oceanic clearance. */
  remarks?: string;
  /** Oceanic: reclearance number (`RECLEARANCE 1`). */
  reclearance?: string;
  /**
   * CLX / CLA: the `END OF MESSAGE` trailer is there. Without it the uplink
   * lost data and the clearance must be ignored (Shanwick ORCA 5.6).
   */
  endOfMessage?: boolean;
  /** FSM: the message the status is about (`RCD`, `CDA`, `RCL`, `ATIS`). */
  subject?: string;
  /** FSM: `RECEIVED`, `REJECTED`, ... */
  status?: string;
  /** The whole message text as sent (header included), trimmed. */
  text: string;
}

const CLEARANCE_HEADER =
  /^(RCD|CLD|CDA|RCL|CLX|CLA|FSM)\s+(\d{4})\s+(\d{6})\s+([A-Z]{4})(?:\s+(?:PDC|CLRNCE))?(?:\s+(\d{3}))?\b/;

function first(re: RegExp, s: string): string | undefined {
  const m = s.match(re);
  return m ? m[1] : undefined;
}

/** Oceanic Mach is sent in hundredths: `080` is 0.80, `100` is 1.00. */
function oceanicMach(hundredths: string): string {
  return (parseInt(hundredths, 10) / 100).toFixed(2);
}

const NAT_TRACK =
  '[A-Z]|ALPHA|BRAVO|CHARLIE|DELTA|ECHO|FOXTROT|GOLF|HOTEL|INDIA|JULIETT|KILO|LIMA|MIKE|NOVEMBER|OSCAR|PAPA|QUEBEC|ROMEO|SIERRA|TANGO|UNIFORM|VICTOR|WHISKEY|XRAY|YANKEE|ZULU';

export function parseClearance(text: string): Clearance | undefined {
  const joined = fansJoined(text);

  // RCL 040 / DAL31-PIKIL/1427 M081F340 / -RMK/MAX FL350
  const rcl = joined.match(
    new RegExp(
      `^RCL\\s+(\\d{3})\\s+([A-Z0-9]{2,8})-([A-Z0-9]{2,11})\\/(${HHMM})\\s+M(\\d{3})F(\\d{3})(?:\\s+-RMK\\/(.*))?$`,
    ),
  );
  if (rcl) {
    return {
      messageType: 'RCL',
      sequence: rcl[1],
      flight: rcl[2],
      via: rcl[3],
      entryTime: rcl[4],
      mach: oceanicMach(rcl[5]),
      altitude: `F${rcl[6]}`,
      ...(rcl[7] ? { remarks: rcl[7].trim() } : {}),
      text: text.trim(),
    };
  }

  const h = joined.match(CLEARANCE_HEADER);
  if (!h) return undefined;
  const c: Clearance = {
    messageType: h[1] as ClearanceMessageType,
    timestamp: fansTimestamp(h[2], h[3]),
    facility: h[4],
    text: text.trim(),
  };
  let body = joined.substring(h[0].length).trim();
  if (h[5]) c.sequence = h[5];
  else {
    const seq = body.match(/^(?:PDC\s+|CLRNCE\s+)?(\d{3})\b/);
    if (seq) {
      c.sequence = seq[1];
      body = body.substring(seq[0].length).trim();
    }
  }

  if (c.messageType === 'FSM') {
    const s = body.match(
      /^([A-Z0-9]{2,8})\s+(RCD|CDA|RCL|CLA|ATIS|DCL|OCL)\s+([A-Z]+)\b\s*(.*)$/,
    );
    if (s) {
      c.flight = s[1];
      c.subject = s[2];
      c.status = s[3];
      if (s[4]) c.remarks = s[4].trim();
    } else if (body) {
      c.remarks = body;
    }
    return c;
  }

  const clrd = body.match(/\b([A-Z0-9]{2,8}) CLRD TO ([A-Z]{4})\b/);
  if (clrd) {
    c.flight = clrd[1];
    c.destination = clrd[2];
  }
  c.runway = first(/\bOFF (\d{2}[LRC]?)\b/, body);
  c.via = first(/\bVIA ([A-Z0-9]{2,})\b/, body);
  // Squawk digits are octal.
  c.squawk = first(/\bSQUAWK ([0-7]{4})\b/, body);
  c.frequency = first(
    /\b(?:NEXT|AIRBORNE|DEP(?:ARTURE)?) FREQ (\d{3}\.\d{1,3})\b/,
    body,
  );
  c.atis = first(/\bATIS ([A-Z])\b/, body);
  c.ctot = first(new RegExp(`\\bCTOT (${HHMM})\\b`), body);
  c.tsat = first(new RegExp(`\\bTSAT (${HHMM})\\b`), body);
  c.altitude =
    first(/\bMNTN (F\d{3})\b/, body) ??
    first(/\bCLRD (FL\d{3})\b/, body) ??
    first(
      /\bINITIAL CLIMB (?:ALTITUDE )?(FL\d{3}|\d{3,5} ?(?:FT|FEET))\b/,
      body,
    ) ??
    first(/\bCLIMB TO (FL\d{3}|\d{3,5} ?(?:FT|FEET))\b/, body) ??
    first(/\bALT (\d{3,5} ?(?:FT|FEET))\b/, body) ??
    first(/\bOFF \d{2}[LRC]? (\d{3,5} FT)\b/, body);

  if (c.messageType === 'CLX' || c.messageType === 'CLA') {
    const fm = body.match(
      new RegExp(`\\bFM ([A-Z0-9]+)\\/(${HHMM}) MNTN F(\\d{3}) M(\\d{3})\\b`),
    );
    if (fm) {
      c.entryTime = fm[2];
      c.altitude = `F${fm[3]}`;
      c.mach = oceanicMach(fm[4]);
    }
    c.track = first(new RegExp(`\\bNAT (${NAT_TRACK})\\b`), body);
    const route = body.match(
      new RegExp(
        `\\bVIA [A-Z0-9]+ (?:RANDOM ROUTE|NAT (?:${NAT_TRACK})) (.*?) FM [A-Z0-9]+\\/`,
      ),
    );
    if (route) c.route = route[1].trim();
    // `ATC/LEVEL CHANGE NOT BEFORE 1426 AT 53N015W`
    const atc = body.match(/\bATC\/(.*?)(?= RECLEARANCE \d| END OF MESSAGE|$)/);
    if (atc) c.remarks = atc[1].trim();
    c.reclearance = first(/\bRECLEARANCE (\d+)\b/, body);
    c.endOfMessage = /\bEND OF MESSAGE\s*$/.test(body);
  }

  for (const k of Object.keys(c) as (keyof Clearance)[]) {
    if (c[k] === undefined) delete c[k];
  }
  return c;
}
