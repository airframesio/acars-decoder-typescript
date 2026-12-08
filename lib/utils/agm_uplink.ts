/**
 * Ground uplinks in the SITA Type B "AGM" form (label C1 and others) that
 * carry a D-ATIS or a pre-departure clearance as free text, and D-ATIS
 * uplinks the network sends back as undelivered (label HX).
 *
 *   .SYDAXQF 080557
 *   AGM
 *   AN VH-ABC/FI QF1234/MA 018I
 *   -  / PDC 080515
 *   QF1234 A320 YPPH 0600
 *   CLEARED TO YANG VIA
 *   ...
 *
 * xng (`crates/xng-acars/src/agm_uplink.rs`) and microservice-event-digger
 * (`pkg/fanstext/agm.go`) port these rules; all three test
 * `testdata/agm-uplink-fixtures.json`, so change them together.
 */
import { AtisReport, parseAtis } from './fans_text';

export interface AgmEnvelope {
  /** Originator (Type B address), `SYDAXQF`. */
  groundAddress: string;
  /** Header time `ddhhmm` (UTC). */
  sent: string;
  registration?: string;
  flight?: string;
  /** Message sequence number (`MA 018I`). */
  msn?: string;
  /** Text after the `-` line, as sent. */
  body: string;
}

const AGM_ENVELOPE =
  /^\.([A-Z0-9]{7}) (\d{6}) *(?:\r?\n\t?)+AGM *(?:\r?\n\t?)+AN ([^\r\n]*)(?:\r?\n\t?)+-/;

export function parseAgmEnvelope(text: string): AgmEnvelope | undefined {
  const m = AGM_ENVELOPE.exec(text);
  if (!m) return undefined;
  const env: AgmEnvelope = {
    groundAddress: m[1],
    sent: m[2],
    body: text.substring(m[0].length),
  };
  m[3]
    .trim()
    .split('/')
    .forEach((field, i) => {
      const f = field.trim();
      if (f.startsWith('FI ')) env.flight = f.substring(3).trim();
      else if (f.startsWith('MA ')) env.msn = f.substring(3).trim();
      else if (i === 0 && /^[A-Z0-9-]{3,8}$/.test(f)) env.registration = f;
    });
  return env;
}

/** A real `ddhhmm`: day 01-31, clock 00:00-23:59. */
export function isDayTime(ddhhmm: string): boolean {
  return /^(0[1-9]|[12]\d|3[01])([01]\d|2[0-3])[0-5]\d$/.test(ddhhmm);
}

function bodyLines(body: string): string[] {
  return body.split(/\r\n|\r|\n/).map((l) => l.replace(/\s+$/, ''));
}

const DASHED_EOM = /^-+\s*END OF MESSAGE\s*-+$/;

/** Body lines without the blank lines and dashed trailer at the end. */
function trimmedLines(body: string): string[] {
  const lines = bodyLines(body);
  while (
    lines.length > 0 &&
    (lines[lines.length - 1].trim() === '' ||
      DASHED_EOM.test(lines[lines.length - 1].trim()))
  ) {
    lines.pop();
  }
  while (lines.length > 0 && lines[0].trim() === '') lines.shift();
  return lines;
}

// ---------------------------------------------------------------------------
// D-ATIS

// Jetstar puts the request header first (`YSSY ENR ATIS N` / `0527Z`) and the
// ATIS's own header line after it (`ATIS YSSY N   080527`).
const REPEATED_HEADER = [/^\d{4}Z$/, /^ATIS [A-Z]{4} [A-Z]\s+\d{6}$/];

/**
 * The D-ATIS an AGM body carries (Jetstar `.ATISAXS`, Qantas `-  ATIS`), or
 * undefined. Uses the TI2 rules (`parseAtis`).
 */
export function parseAgmAtis(body: string): AtisReport | undefined {
  const lines = trimmedLines(body);
  // Leading `/` or `ATIS` marker on the dash line.
  while (lines.length > 0 && /^(\/|ATIS)?$/.test(lines[0].trim())) {
    lines.shift();
  }
  if (lines.length === 0) return undefined;
  const atis = parseAtis(lines.join('\r\n'));
  if (atis.kind !== 'report' || !atis.airport) return undefined;
  const text = bodyLines(atis.text);
  let i = 0;
  for (const re of REPEATED_HEADER) {
    if (i < text.length && re.test(text[i].trim())) i++;
  }
  if (i > 0) {
    atis.text = text
      .slice(i)
      .join('\r\n')
      .replace(/^\s+|\s+$/g, '');
  }
  return atis;
}

// ---------------------------------------------------------------------------
// Pre-departure clearance

export interface Pdc {
  /**
   * `australia` (Airservices: `CLEARED TO <dest> VIA ... DEP: ...`), `faa`
   * (FAA / NAV CANADA layout: callsign, squawk and airport on one line).
   */
  format: 'australia' | 'faa';
  /** `ddhhmm` the clearance was issued (Australian layout). */
  issued?: string;
  flight: string;
  aircraftType?: string;
  departure?: string;
  destination?: string;
  /** Off-blocks (Australia) or proposed (FAA `P0610`) time `hhmm`. */
  departureTime?: string;
  runway?: string;
  sid?: string;
  /** SID as spoken (`AVNEX FIVE`) when the designator is sent too. */
  sidName?: string;
  route?: string;
  /** `CLIMB VIA SID TO: 5000`, as sent. */
  climbAltitude?: string;
  /** FAA filed altitude in hundreds of feet (`370`, three digits), as sent. */
  filedAltitude?: string;
  /** Departure frequency (MHz). */
  frequency?: string;
  squawk?: string;
  edct?: string;
  clearanceFrequency?: string;
  /** FAA: identifier to read back to clearance delivery. */
  identifier?: string;
  /** An END OF MESSAGE trailer (plain or dashed) was sent. */
  endOfMessage: boolean;
  /** The body, blank lines and dashed trailer removed. */
  text: string;
}

const SID_RE = /^[A-Z]{2,5}\d[A-Z]?$/;
const AU_PDC_LINE = /(?:^|[\s/])PDC (\d{6})$/;
const AU_FLIGHT_LINE =
  /^([A-Z0-9]{3,8}) ([A-Z0-9]{2,4}) ([A-Z]{4}) ((?:[01]\d|2[0-3])[0-5]\d)$/;
const AU_CLEARED =
  /\bCLEARED TO ([A-Z]{4}) VIA (?:(\d{2}[LRC]?) )?(.+?) DEP: ?([A-Z0-9]+)\b/;
const AU_ROUTE_STOP = /^(CLIMB|DEP FREQ|SQUAWK|-|END OF)/;
const FAA_FLIGHT_LINE = /^([A-Z0-9]{3,8}) ([0-7]{4}) ([A-Z]{4})$/;
const FAA_EQUIPMENT =
  /^(?:[A-Z]\/)?([A-Z0-9]{2,4})(?:\/[A-Z])? P((?:[01]\d|2[0-3])[0-5]\d)$/;
const FAA_ALTITUDE = /^\d{3}$/;
const FAA_ROUTE_STOP =
  /^(EDCT|USE SID|DEPARTURE RUNWAY|DESTINATION|CONTACT|END OF MESSAGE|CLIMB|EXPECT|DEP FREQ|DEPARTURE FREQ)\b/;

function match(re: RegExp, s: string): string | undefined {
  const m = re.exec(s);
  return m ? m[1] : undefined;
}

/** The pre-departure clearance an AGM body carries, or undefined. */
export function parsePdc(body: string): Pdc | undefined {
  const lines = trimmedLines(body);
  const trimmed = lines.map((l) => l.trim()).filter((l) => l !== '');
  const text = lines.join('\r\n').replace(/^\s+|\s+$/g, '');
  // From the body as sent: the dashed trailer is removed from the text.
  const endOfMessage = /\bEND OF MESSAGE\b/.test(body);

  const auAt = trimmed.findIndex((l) => AU_PDC_LINE.test(l));
  if (auAt >= 0) {
    const f = AU_FLIGHT_LINE.exec(trimmed[auAt + 1] ?? '');
    if (!f) return undefined;
    const rest = trimmed.slice(auAt + 2);
    const joined = rest.join(' ').replace(/\s+/g, ' ');
    const p: Pdc = {
      format: 'australia',
      issued: AU_PDC_LINE.exec(trimmed[auAt])![1],
      flight: f[1],
      aircraftType: f[2],
      departure: f[3],
      departureTime: f[4],
      endOfMessage,
      text,
    };
    const c = AU_CLEARED.exec(joined);
    if (c) {
      p.destination = c[1];
      if (c[2]) p.runway = c[2];
      const name = c[3].trim();
      if (SID_RE.test(c[4])) {
        p.sid = c[4];
        if (name !== c[4]) p.sidName = name;
      } else if (SID_RE.test(name)) {
        p.sid = name;
      } else {
        p.sidName = name;
      }
    }
    const r = rest.findIndex((l) => l.startsWith('ROUTE:'));
    if (r >= 0) {
      const parts = [rest[r].substring(6).trim()];
      for (
        let i = r + 1;
        i < rest.length && !AU_ROUTE_STOP.test(rest[i]);
        i++
      ) {
        parts.push(rest[i]);
      }
      const route = parts.join(' ').trim();
      if (route) p.route = route;
    }
    p.climbAltitude = match(
      /\bCLIMB(?: VIA SID)? TO:? ?(\d{3,5}|FL\d{3}|A\d{3})\b/,
      joined,
    );
    p.frequency = match(/\bDEP FREQ:? ?(\d{3}\.\d{1,3})\b/, joined);
    p.squawk = match(/\bSQUAWK:? ?([0-7]{4})\b/, joined);
    return clean(p);
  }

  const faaAt = trimmed.findIndex((l) => l === 'PDC');
  if (faaAt >= 0) {
    const f = FAA_FLIGHT_LINE.exec(trimmed[faaAt + 1] ?? '');
    if (!f) return undefined;
    const p: Pdc = {
      format: 'faa',
      flight: f[1],
      squawk: f[2],
      departure: f[3],
      endOfMessage,
      text,
    };
    let i = faaAt + 2;
    const e = FAA_EQUIPMENT.exec(trimmed[i] ?? '');
    if (e) {
      p.aircraftType = e[1];
      p.departureTime = e[2];
      i++;
    }
    if (FAA_ALTITUDE.test(trimmed[i] ?? '')) {
      p.filedAltitude = trimmed[i];
      i++;
    }
    const route: string[] = [];
    for (; i < trimmed.length && !FAA_ROUTE_STOP.test(trimmed[i]); i++) {
      route.push(trimmed[i]);
    }
    if (route.length > 0) p.route = route.join(' ');
    const joined = trimmed.slice(i).join(' ').replace(/\s+/g, ' ');
    p.edct = match(/\bEDCT ((?:[01]\d|2[0-3])[0-5]\d)\b/, joined);
    p.sid = match(/\bUSE SID ([A-Z0-9]+)\b/, joined);
    p.runway = match(/\bDEPARTURE RUNWAY (\d{2}[LRC]?)\b/, joined);
    p.destination = match(/\bDESTINATION ([A-Z]{4})\b/, joined);
    p.clearanceFrequency = match(
      /\bCLEARANCE DELIVERY (\d{3}\.\d{1,3})\b/,
      joined,
    );
    p.identifier = match(/\bIDENTIFIER ([A-Z0-9]{3,6})\b/, joined);
    return clean(p);
  }
  return undefined;
}

function clean(p: Pdc): Pdc {
  for (const k of Object.keys(p) as (keyof Pdc)[]) {
    if (p[k] === undefined) delete p[k];
  }
  return p;
}

// ---------------------------------------------------------------------------
// Undelivered uplinks (HX)

export interface UndeliveredUplink {
  /** Ground address the uplink came from. */
  groundAddress: string;
  /** Label the uplink was sent on (`A9`). */
  label: string;
  /** Code after the label (`IV2`), as sent. */
  code: string;
  /** The uplink text (`/BJSATYA.TI2/...`). */
  text: string;
}

const UNDELIVERED =
  /^\/([A-Z0-9]{7})\.([A-Z0-9]{2}) ([A-Z0-9]{3}) (\/[A-Z0-9]{7}\.[\s\S]*)$/;

/** `/BJSATYA.A9 IV2 /BJSATYA.TI2/...`: an uplink sent back undelivered. */
export function parseUndelivered(text: string): UndeliveredUplink | undefined {
  const m = UNDELIVERED.exec(text);
  if (!m) return undefined;
  return { groundAddress: m[1], label: m[2], code: m[3], text: m[4] };
}
