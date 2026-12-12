/**
 * Uplinks on labels 41 and 42 in the MSG0x layout. Business-aviation services (ARINCDirect,
 * Satcom Direct, FDF) send them keyed; the plain MSG01 form is also used by airlines, mostly JetBlue.
 *
 *   label 41:  MSG0t kk <body>      t = message type (1-9), kk = table key 01-09, or 00 for plain.
 *                                   Any type can also be sent with no key, as plain text (the
 *                                   usual form for MSG01).
 *   label 42:  TWX03 kk <body>      a reply to a request, named by the request type and its
 *                                   version: TWX (terminal weather), WTA (winds aloft), SIG
 *                                   (SIGMETs), MWX (weather).
 *
 * The body is written in one table of the BIZJET set (aoc_cipher_tables.ts), chosen by the key.
 * Decoded, it opens `,DDHHMM,KIND,`: the day and UTC time the message was written, then its kind
 * (MESSAGE, SDALERT, FDF EMAIL MSG, a PDC form; on label 42 the station and request, such as
 * `KTEB TERM WX`, followed by a line break). Label 42 replies of version 01 put the date in front:
 * `,MMDDYYDDHHMM,TERM WX,`.
 *
 * A message can hold a second part: the first part is cut off and a new header follows, under its
 * own key.
 */
import { decodeAocCipherText } from './aoc_cipher';
import { AOC_CIPHER_UNREAD } from './aoc_cipher_tables';

export const BIZJET_UNREAD = AOC_CIPHER_UNREAD;

export interface BizjetPart {
  /** MSG01-MSG09, or the label 42 request type and version (TWX03). */
  type: string;
  /** Table key 1-9, 0 for an explicit plain key (00), or undefined for MSG01 with no key. */
  key?: number;
  day: number;
  hour: number;
  minute: number;
  /** Month and two-digit year, when the header carries a date (label 42 version 01). */
  month?: number;
  year?: number;
  kind: string;
  /** The decoded text after the kind. */
  text: string;
  /** Characters no table position covers. */
  unread: number;
  /**
   * False when a later part starts before this one ends, or when the message ends inside the
   * kind (no comma or line break after it): then no kind is given and the rest is the text.
   */
  complete: boolean;
}

const PART41_RE = /MSG0([1-9])(\d\d)?/g;
const PART42_RE = /(?:TWX|WTA|SIG|MWX)0[1-9](\d\d)/g;
const HEADER_RE = /^,(\d\d)(\d\d)(\d\d),/;
const DATED_HEADER_RE = /^,(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)(\d\d),/;

interface Start {
  start: number;
  bodyStart: number;
  type: string;
  key?: number;
  dated?: boolean;
}

function decodeBody(key: number | undefined, body: string) {
  if (!key) return { text: body, unread: 0 };
  return decodeAocCipherText('BIZJET', 'uplink', key, body);
}

/**
 * The header `,DDHHMM,` with a day 01-31, an hour 00-23 and a minute 00-59, or with `dated`
 * `,MMDDYYDDHHMM,` whose date exists on the calendar and whose day matches the date's.
 */
function header(text: string, dated = false) {
  if (dated) {
    const m = text.match(DATED_HEADER_RE);
    if (!m) return undefined;
    const [month, mday, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const time = clock(Number(m[4]), Number(m[5]), Number(m[6]));
    const d = new Date(Date.UTC(2000 + year, month - 1, mday));
    if (
      !time ||
      time.day !== mday ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== mday
    )
      return undefined;
    return { ...time, month, year, length: 14 };
  }
  const m = text.match(HEADER_RE);
  if (!m) return undefined;
  const time = clock(Number(m[1]), Number(m[2]), Number(m[3]));
  return time && { ...time, length: 8 };
}

function clock(day: number, hour: number, minute: number) {
  if (day < 1 || day > 31 || hour > 23 || minute > 59) return undefined;
  return { day, hour, minute };
}

function validStart(
  key: number | undefined,
  text: string,
  bodyStart: number,
  dated = false,
) {
  return (
    header(
      decodeBody(key, text.substring(bodyStart, bodyStart + (dated ? 14 : 8)))
        .text,
      dated,
    ) !== undefined
  );
}

function starts41(text: string): Start[] {
  const out: Start[] = [];
  for (const m of text.matchAll(PART41_RE)) {
    const at = m.index!;
    const type = `MSG0${m[1]}`;
    const key = m[2] === undefined ? undefined : Number(m[2]);
    if (key !== undefined && key <= 9 && validStart(key, text, at + 7)) {
      out.push({ start: at, bodyStart: at + 7, type, key });
    } else if (
      (key === undefined || m[1] === '1') &&
      validStart(undefined, text, at + 5)
    ) {
      // No key (usual for MSG01, also seen on MSG02-MSG05): plain, header right after the type.
      out.push({ start: at, bodyStart: at + 5, type });
    }
  }
  return out;
}

function starts42(text: string): Start[] {
  const out: Start[] = [];
  for (const m of text.matchAll(PART42_RE)) {
    const at = m.index!;
    const key = Number(m[1]);
    if (key > 9) continue;
    const dated =
      !validStart(key, text, at + 7) && validStart(key, text, at + 7, true);
    if (dated || validStart(key, text, at + 7)) {
      out.push({
        start: at,
        bodyStart: at + 7,
        type: m[0].substring(0, 5),
        key,
        dated,
      });
    }
  }
  return out;
}

/**
 * Decodes a label 41 or 42 message into its parts, or returns undefined when the text does not
 * open with a part whose decoded header is a valid day and time.
 */
export function decodeBizjet(
  label: string,
  text: string,
): BizjetPart[] | undefined {
  const starts =
    label === '41' ? starts41(text) : label === '42' ? starts42(text) : [];
  if (!starts.length || starts[0].start !== 0) return undefined;
  return starts.map((s, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].start : text.length;
    const body = decodeBody(s.key, text.substring(s.bodyStart, end));
    const { length, ...h } = header(body.text, s.dated)!;
    // After the header: the kind, ended by a comma or a line break, then the text.
    // A kind with no terminator was cut off: it is kept as text, not given as the kind.
    const rest = body.text.substring(length);
    const k = rest.search(/[,\r\n]/);
    const kind = k < 0 ? '' : rest.substring(0, k).trim();
    let after = k < 0 ? rest : rest.substring(k);
    if (k >= 0) {
      after = after.startsWith(',')
        ? after.substring(1)
        : after.replace(/^\r?\n\t?/, '');
    }
    return {
      type: s.type,
      key: s.key,
      ...h,
      kind,
      text: after,
      unread: body.unread,
      complete: i + 1 === starts.length && k >= 0,
    };
  });
}
