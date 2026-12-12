/**
 * Downlink reports from business aircraft (ARINCDirect, Satcom Direct and FDF users). The same
 * framework runs on many labels: an optional two-digit key, then the report.
 *
 *   key        `01`-`09`: the rest is written in that table of the BIZJET set (aoc_cipher_tables.ts);
 *              `00` or no key: plain text.
 *   report     TYPEnn, then position, altitude, departure, destination and the type's own fields,
 *              comma-separated: `TWX03,N36467E023378,293,LGAV,HLLB,0,HLLB,LGIR,HLLM`.
 *              ETA reports can omit the comma after the type.
 *
 * Some feeds keep a message number and flight id in front of the key (`M02AGS7CNC`).
 *
 * Label 17 carries automatic position reports in another layout, `/`-separated (POA01):
 *   `POA01ZD0000/16161849KOPFKTEB/N38 09.2/W077 02.0/328/ 50/368/- 60/AUTORP/10`
 *   flight id / day, day again, time, departure and destination / latitude / longitude /
 *   wind direction / wind speed / flight level / temperature / report kind / 10.
 *
 * Label 8X carries reject notices with the same flight id / day, day again, time header, then the
 * reason and the rejected message on lines of their own (REJ01):
 *   `REJ01ZD0500/11110846\r\n41 INVALID\r\nMSG0207...`
 */
import { decodeAocCipherText } from './aoc_cipher';

export interface BizjetReport {
  /** Message number and flight id in front of the key, when a feed keeps them. */
  preamble?: string;
  /** Table key 1-9, 0 for an explicit plain key (`00`), undefined when sent with no key. */
  key?: number;
  /** The type and its version, such as `TWX03`. */
  type: string;
  /** The type's letters, such as `TWX`. */
  name: string;
  /** The decoded report, from the type on. */
  text: string;
  /** The fields after the type, position first, as sent. */
  fields: string[];
  /** Characters no table position covers. */
  unread: number;
}

const PREAMBLE_RE = /^[A-Z]\d\d[A-Z][A-Z0-9]{6}(?=0\d|[A-Z]{2,3}\d\d,)/;
const TYPE_RE = /^([A-Z]{2,3})(\d{2,3})(?:,|(?=[NS]\d{5}[EW]\d{6}))/;
/** Degrees and decimal minutes: N39310W101130. */
export const BIZJET_POSITION_RE = /^[NS]\d{5}[EW]\d{6}$/;

/** Splits off the preamble and key and decodes the rest. */
function unkey(text: string) {
  const preamble = text.match(PREAMBLE_RE)?.[0];
  const t = preamble ? text.substring(preamble.length) : text;
  if (/^0[1-9]/.test(t)) {
    const key = Number(t[1]);
    const d = decodeAocCipherText('BIZJET', 'downlink', key, t.substring(2));
    return { preamble, key, body: d.text, unread: d.unread };
  }
  if (/^00[A-Z]/.test(t)) {
    return { preamble, key: 0, body: t.substring(2), unread: 0 };
  }
  return { preamble, key: undefined, body: t, unread: 0 };
}

/**
 * Reads a report in the TYPEnn framework, or returns undefined when the text is not one: no type,
 * or a position that is neither a position nor blanked out (`*` when keyed, `-` in plain text).
 */
export function decodeBizjetReport(text: string): BizjetReport | undefined {
  const { preamble, key, body, unread } = unkey(text);
  const m = body.match(TYPE_RE);
  if (!m) return undefined;
  const fields = body.substring(m[0].length).split(',');
  const position = fields[0].trim();
  const blank = key ? /^\**$/.test(position) : /^-{13}$/.test(position);
  if (!BIZJET_POSITION_RE.test(position) && !blank) return undefined;
  return {
    ...(preamble ? { preamble } : {}),
    key,
    type: m[1] + m[2],
    name: m[1],
    text: body,
    fields,
    unread,
  };
}

export interface BizjetPoa {
  preamble?: string;
  key?: number;
  /** POA and its version, such as `POA01`. */
  type: string;
  flightId: string;
  /** The day of the month, sent twice. */
  day: string;
  dayAgain: string;
  /** HHMM. */
  time: string;
  departure: string;
  destination: string;
  latitude: { hemisphere: string; degrees: string; minutes: string };
  longitude: { hemisphere: string; degrees: string; minutes: string };
  windDirection: string;
  windSpeed: string;
  flightLevel: string;
  /** Sign (`-`, `+` or a space) and value, as sent. */
  temperature: string;
  /** AUTORP. */
  kind: string;
  /** The last field (10 on every report seen). */
  last: string;
  /** Anything after the last field. */
  rest: string;
  text: string;
  unread: number;
}

const POA_RE =
  /^(POA\d\d)([A-Z0-9]{0,8})\/(\d\d)(\d\d)(\d{4})([A-Z0-9*]{4})([A-Z0-9*]{4})\/([NS])(\d\d) (\d\d\.\d)\/([EW])(\d{3}) (\d\d\.\d)\/([^/]{3})\/([^/]{3})\/([^/]{3})\/([-+ ][^/]{2,3})\/([A-Z]+)\/(\d+)/;

/** Reads a label 17 POA report, keyed or plain, or returns undefined. */
export function decodeBizjetPoa(text: string): BizjetPoa | undefined {
  const { preamble, key, body, unread } = unkey(text);
  const m = body.match(POA_RE);
  if (!m) return undefined;
  return {
    ...(preamble ? { preamble } : {}),
    key,
    type: m[1],
    flightId: m[2],
    day: m[3],
    dayAgain: m[4],
    time: m[5],
    departure: m[6],
    destination: m[7],
    latitude: { hemisphere: m[8], degrees: m[9], minutes: m[10] },
    longitude: { hemisphere: m[11], degrees: m[12], minutes: m[13] },
    windDirection: m[14],
    windSpeed: m[15],
    flightLevel: m[16],
    temperature: m[17],
    kind: m[18],
    last: m[19],
    rest: body.substring(m[0].length),
    text: body,
    unread,
  };
}

export interface BizjetReject {
  preamble?: string;
  key?: number;
  /** REJ and its version, such as `REJ01`. */
  type: string;
  flightId: string;
  /** The day of the month, sent twice. */
  day: string;
  dayAgain: string;
  /** HHMM. */
  time: string;
  /** The label and the reason, such as `41 INVALID`. */
  reason: string;
  /** The rejected message as it was sent back. */
  echo: string;
  text: string;
  unread: number;
}

const REJECT_RE =
  /^(REJ\d\d)([A-Z0-9]{0,8})\/(\d\d)(\d\d)(\d{4})\r?\n([^\r\n]*)(?:\r?\n([\s\S]*))?$/;

/** Reads a label 8X reject notice, keyed or plain, or returns undefined. */
export function decodeBizjetReject(text: string): BizjetReject | undefined {
  const { preamble, key, body, unread } = unkey(text);
  const m = body.match(REJECT_RE);
  if (!m) return undefined;
  return {
    ...(preamble ? { preamble } : {}),
    key,
    type: m[1],
    flightId: m[2],
    day: m[3],
    dayAgain: m[4],
    time: m[5],
    reason: m[6],
    echo: m[7] ?? '',
    text: body,
    unread,
  };
}
