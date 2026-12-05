/**
 * Airline operations (AOC) messages on labels 1L (downlink), 3L and 4L (uplink).
 *
 * Downlink (1L):  CCCCC TTT F a b <body>
 *   CCCCC  five-digit message counter kept by the aircraft
 *   TTT    three-digit message type (209 position report, 234 progress, 201 free text, ...)
 *   F      2, 7 or 9 (2 sent automatically, 7 by the crew)
 *   a b    step and starting table, one digit each
 * Some feeds keep the ACARS message number and flight id in front: M85ALH0742 + the above.
 *
 * Uplink (3L, 4L):  <sequence and title>,00dd,a b <body>
 *   e.g. `...1ZAIRPORT WX,0027,00NO CONNECTION TO EHAM ATIS SERVICE`
 *
 * The body is written in table b (see aoc_cipher_tables.ts). When a fleet steps, each time a sent
 * character repeats one already sent since the last step, the table moves on by a (mod 10); line
 * breaks and tabs do not count. Table 0 is plain text, so `a b` = `0 0` is a plain body;
 * `a` other than 0 with `b` 0 never occurs and is rejected.
 *
 * The table set is not in the message. The plugin narrows it by label and type, decodes with each
 * candidate and keeps the one whose text fits the type's layout (a valid position and time, an
 * airport pair, a flight number) or reads clearly as text. If no candidate fits, the message is
 * not decoded rather than guessed.
 */
import {
  AOC_CIPHER_ALPHABETS,
  AOC_CIPHER_TABLE_SETS,
  AOC_CIPHER_UNREAD,
  AocCipherFleet,
} from './aoc_cipher_tables';

export interface AocCipherDownlinkHeader {
  kind: 'downlink';
  counter: string;
  type: string;
  trigger: string;
  step: number;
  table: number;
  body: string;
  /** ACARS message number and flight id some feeds leave in front of the text. */
  preamble?: string;
}

export interface AocCipherUplinkHeader {
  kind: 'uplink';
  /** Everything before `,00dd,`: sequence, routing and title. */
  prefix: string;
  /** The readable title at the end of the prefix (`AIRPORT WX`, `CONNEX INFO`, ...). */
  title: string;
  subcode: string;
  step: number;
  table: number;
  body: string;
}

export type AocCipherHeader = AocCipherDownlinkHeader | AocCipherUplinkHeader;

export interface AocCipherDecoded {
  header: AocCipherHeader;
  /** null when the body is plain text (`a b` = `0 0`). */
  fleet: AocCipherFleet | null;
  stepping: boolean;
  text: string;
  /** Characters printed as AOC_CIPHER_UNREAD. */
  unread: number;
}

const PREAMBLE_RE = /^([A-Z]\d\d[A-Z][A-Z0-9]{2}\d{4})(?=\d{8}[279]\d{2})/;
const DOWNLINK_RE = /^(\d{5})(\d{3})([279])(\d)(\d)([\s\S]*)$/;
const UPLINK_RE = /^([\s\S]*?,)(00\d{1,2}),(\d)(\d)([\s\S]*)$/;
const UPLINK_TITLE_RE =
  /(?:[0-9A-F]{6,12}[0-9A-Z]{2,4}[120][MZ]|^\d{4,8}[0-9A-Z]{2,4}[120][MZ])([\s\S]*)$/;

function uplinkTitle(prefix: string): string {
  const clean = prefix.replace(/,$/, '');
  const m = clean.match(UPLINK_TITLE_RE);
  if (m && m[1].trim()) return m[1].trim();
  const parts = clean.split(',');
  return parts[parts.length - 1].trim();
}

/** Reads the header for the label's direction, or returns undefined. */
export function parseAocCipherHeader(
  text: string,
  label: string,
): AocCipherHeader | undefined {
  if (label === '1L') {
    const pre = PREAMBLE_RE.exec(text);
    const m = DOWNLINK_RE.exec(pre ? text.substring(pre[1].length) : text);
    if (!m) return undefined;
    const step = Number(m[4]);
    const table = Number(m[5]);
    if (table === 0 && step !== 0) return undefined;
    return {
      kind: 'downlink',
      counter: m[1],
      type: m[2],
      trigger: m[3],
      step,
      table,
      body: m[6],
      ...(pre ? { preamble: pre[1] } : {}),
    };
  }
  if (label === '3L' || label === '4L') {
    const m = UPLINK_RE.exec(text);
    if (!m) return undefined;
    const step = Number(m[3]);
    const table = Number(m[4]);
    if (table === 0 && step !== 0) return undefined;
    return {
      kind: 'uplink',
      prefix: m[1],
      title: uplinkTitle(m[1]),
      subcode: m[2],
      step,
      table,
      body: m[5],
    };
  }
  return undefined;
}

// --- tables, built once into lookups by received character ----------------------------------

interface Lookup {
  alphabet: string;
  /** [table 1..9] -> received character -> plain character */
  forward: Map<string, string>[];
  /** the same tables read backwards, for uplinks */
  inverse: Map<string, string>[];
}

const LOOKUPS = new Map<AocCipherFleet, Lookup>();

function lookup(fleet: AocCipherFleet): Lookup {
  let l = LOOKUPS.get(fleet);
  if (l) return l;
  const set = AOC_CIPHER_TABLE_SETS[fleet];
  const alphabet = AOC_CIPHER_ALPHABETS[set.alphabet];
  const forward: Map<string, string>[] = [new Map()];
  const inverse: Map<string, string>[] = [new Map()];
  for (const table of set.tables) {
    const f = new Map<string, string>();
    const i = new Map<string, string>();
    for (let k = 0; k < alphabet.length; k++) {
      if (table[k] === AOC_CIPHER_UNREAD) continue;
      f.set(alphabet[k], table[k]);
      i.set(table[k], alphabet[k]);
    }
    forward.push(f);
    inverse.push(i);
  }
  l = { alphabet, forward, inverse };
  LOOKUPS.set(fleet, l);
  return l;
}

/**
 * Decodes the body with one table set. `stepping` overrides the set's default (some Eurowings
 * aircraft send without stepping).
 */
export function decodeAocCipherBody(
  header: AocCipherHeader,
  fleet: AocCipherFleet,
  stepping: boolean = AOC_CIPHER_TABLE_SETS[fleet].stepping,
): AocCipherDecoded {
  const steps = stepping && header.step !== 0;
  const { text, unread } = decodeTables(
    fleet,
    header.kind,
    header.table,
    steps ? header.step : 0,
    header.body,
  );
  return { header, fleet, stepping: steps, text, unread };
}

/**
 * Decodes text written in one table of a set, for senders whose header is read elsewhere
 * (Southwest's labels 37 and 40). `table` 0 is plain text.
 */
export function decodeAocCipherText(
  fleet: AocCipherFleet,
  kind: 'downlink' | 'uplink',
  table: number,
  body: string,
): { text: string; unread: number } {
  return decodeTables(fleet, kind, table, 0, body);
}

function decodeTables(
  fleet: AocCipherFleet,
  kind: 'downlink' | 'uplink',
  table: number,
  step: number,
  body: string,
): { text: string; unread: number } {
  const set = AOC_CIPHER_TABLE_SETS[fleet];
  const l = lookup(fleet);
  const tables = kind === 'uplink' && set.uplinkInverse ? l.inverse : l.forward;
  const literals = set.literals?.[kind];
  let k = table;
  let seen = new Set<string>();
  let text = '';
  let unread = 0;
  for (const c of body) {
    let p: string | undefined;
    if (k === 0) p = c;
    else if (l.alphabet.includes(c)) p = tables[k].get(c);
    else if (!literals || c === '\r' || c === '\n') p = c;
    else p = literals[c];
    if (p === undefined) unread++;
    text += p ?? AOC_CIPHER_UNREAD;
    if (step && c !== '\r' && c !== '\n' && c !== '\t') {
      if (seen.has(c)) {
        k = (k + step) % 10;
        seen = new Set();
      } else {
        seen.add(c);
      }
    }
  }
  return { text, unread };
}

// --- picking the table set ------------------------------------------------------------------

const FLEET_ORDER: AocCipherFleet[] = [
  'LH_MAIN',
  'EW_V',
  'LH_A350',
  'LH_NEO',
  'OS_OE',
  'EN_DOL',
  'GAF_319',
  'GAF_350',
];

// Types only one operator sends.
const AUSTRIAN_TYPES = new Set(['266', '207', '220', '248']);
const EUROWINGS_TYPES = new Set(['297', '273', '237', '295']);
const A350_SUBCODES = new Set(['0002', '0007', '0008']);

interface Candidate {
  fleet: AocCipherFleet;
  stepping?: boolean;
}

function candidates(header: AocCipherHeader, label: string): Candidate[] {
  const all = (skip?: AocCipherFleet): Candidate[] => {
    const list: Candidate[] = FLEET_ORDER.filter((f) => f !== skip).map(
      (fleet) => ({ fleet }),
    );
    if (header.step !== 0) list.push({ fleet: 'EW_V', stepping: false });
    return list;
  };
  if (label === '4L') return [{ fleet: 'EN_DOL' }];
  if (header.kind === 'uplink') {
    if (A350_SUBCODES.has(header.subcode))
      return [{ fleet: 'LH_A350' }, { fleet: 'GAF_350' }, { fleet: 'LH_MAIN' }];
    // Air Dolomiti uplinks come on 4L, but its aircraft also take some 3L.
    return [...all('EN_DOL'), { fleet: 'EN_DOL' }];
  }
  if (AUSTRIAN_TYPES.has(header.type)) return [{ fleet: 'OS_OE' }];
  if (EUROWINGS_TYPES.has(header.type)) {
    const list: Candidate[] = [{ fleet: 'EW_V', stepping: true }];
    if (header.step !== 0) list.push({ fleet: 'EW_V', stepping: false });
    return list;
  }
  if (header.type === '284') return [{ fleet: 'LH_MAIN' }];
  return all();
}

// Common English and German letter pairs: real text hits well over half, a wrong table about 8%.
const BIGRAMS = new Set([
  'ER',
  'EN',
  'IN',
  'AN',
  'TE',
  'CH',
  'ST',
  'TH',
  'HE',
  'RE',
  'ON',
  'DE',
  'ES',
  'NE',
  'AT',
  'TO',
  'OR',
  'AR',
  'AL',
  'LE',
  'RA',
  'RI',
  'RO',
  'ND',
  'NT',
  'TI',
  'LI',
  'LA',
  'GE',
  'IE',
  'EI',
  'UN',
  'SE',
  'NG',
  'IT',
  'IS',
  'IC',
  'ED',
  'AS',
  'ME',
  'BE',
  'HA',
  'CO',
  'FO',
  'FL',
  'GA',
  'PA',
  'ET',
  'TA',
  'NO',
  'EL',
  'SI',
  'MA',
  'CA',
  'AC',
  'CK',
  'PR',
]);

const POS_STD_RE = /^([NS])(\d{2})(\d{3})([EW])([\d ]{3})(\d{3})/;
// Decimal degrees, each right-justified in three places before the point: `N 38.993W 77.452`,
// `E100.048`, `E   .228`.
export const POS_DEC_RE =
  /^([NS])(?=[ \d]{3}\.) *(\d{0,3}\.\d{3})([EW])(?=[ \d]{3}\.) *(\d{0,3}\.\d{3})/;
const POS_TIME_RE = /^[^,]*,(\d{2})(\d{2})(\d{2})/;
const ROUTE_207_RE = /^[A-Z]{4},[A-Z]{4},(\d{2})(\d{2}),(\d{2})(\d{2}),[NS]/;
const PROGRESS_RE =
  /^\s*(?:LH|EW|4Y|VL|EN|OS|GAF)[A-Z0-9]{2,5},[CDEMABF],(?:[A-Z]{4}|----),(?:(\d{2})(\d{2}))?,/;
const PROGRESS_ALT_RE =
  /^\s*[A-Z0-9]{4,7},[CDEMABF],(?:[A-Z]{4}|----),(?:(\d{2})(\d{2}))?,/;
const STAND_RE = /^(?:(?:EW|4Y|LH|EWG)[A-Z0-9]{1,5},|-*,\.[A-Z0-9-]{4,7},)/;
// Fuel and weight reports: flight, then fields checked far enough to pass the first repeat.
const FLIGHT_LAYOUTS: Record<string, RegExp> = {
  '221':
    /^\s*[A-Z][A-Z0-9]\d{1,4}[A-Z]?,[A-Z]{4},\d+,[A-Z]{3},\d{3,4},\d+,[A-Z]{1,3},/,
  '237': /^\s*[A-Z][A-Z0-9]\d{1,4}[A-Z]?,[A-Z]{4},\d+,\d+,/,
  '295': /^\s*[A-Z][A-Z0-9]\d{1,4}[A-Z]?,\d{1,2},[A-Z]{4},[A-Z]{3},\d*,\d+,/,
  '296': /^\s*[A-Z][A-Z0-9]\d{1,4}[A-Z]?,[A-Z]{4},\d+(?:,\d+){4}/,
  '248': /^\d+,[A-Z]{1,3},\d{3,4},[A-Z]{3},/,
};
// flight, airport, HHMM or HHMMSS: ETA updates and the out/off/on/in event types
// (some aircraft send the time alone)
const FLIGHT_TIME_RE =
  /^\s*(?:[A-Z][A-Z0-9]\d{1,4}[A-Z]? *,[A-Z]{4},)?(\d{2})(\d{2})(\d{2})?\s*$/;
// flight, airport, operator, ... : the long form of 228
const FLIGHT_LEG_RE = /^\s*[A-Z][A-Z0-9]\d{1,4}[A-Z]?,[A-Z]{4},[A-Z]{3},/;
const FLIGHT_COUNT_RE =
  /^\s*(?:[A-Z][A-Z0-9]\d{1,4}[A-Z]?|[A-Z]{3}\d[A-Z0-9]{0,3}|D[A-Z]{4}|OE[A-Z]{3}|I[A-Z]{4}|9H[A-Z]{3}|HB[A-Z]{3}|\d{4}) *,\d{0,3}\s*$/;
const AIRPORT_LIST_RE =
  /^(?=[\s\S]*[A-Z]{4})(?:[A-Z]{4})?(?:,(?:[A-Z]{4})?)*\s*$/;
const ADDRESS_RE =
  /^(?:[COSTM][A-Z]{4}|OM[A-Z]{4}|TAIR2AIR|CC[A-Z]{3,5}|OPS[A-Z]{2,4}),/;
// flight / day, or part n of m, at the start of an uplink: `LH 773 /30 BKK`, `PART 2 OF 7`
const UPLINK_FLIGHT_DAY_RE =
  /^\s*(?:[A-Z][A-Z0-9] ?\d{1,4}[A-Z]? ?\/\d{2}(?:\b|-R)|PART \d+ OF \d+\b)/;
const UPLINK_RE_STRONG =
  /LAST UPDATE:|ARRIVAL PIL|STATUS CLOSED|DEPGATE |ARRGATE |\bLS01 |NEWTOBT|NEWTSAT|\bCI \d|SNOWTAM|NOTAMN|ZFCG:|ETA:\d{4}|ARR GATE |ARR POS |FLTNBR |OFP \d+:|TAXI-IN:|TAXI-DIN:|WEIGHTS IN KILOGRAMS|LATEST ZFW:|WATER PRESELECT|SIGNATURE REPORT|TOBT\d{4}|TSAT\d{4}|MINTOF \d|PAX \d+\/\d+|MCD \d+\/\d+|LOADSHEET|FLIGHT PLAN|METAR |TAF /i;
const KEYWORDS_RE =
  /\b(?:ETA|ETD|PAX|GATE|POS|OFP|ZFW|TOW|FOB|FL\d{2,3}|EDDF|EDDM|EDDK|EDDL|EDDS|EDDB|EDDH|EDDN|EDDV|LOWW|LOWG|LOWI|LOWS|LIPZ|LIMC|LIRF|LTOP|ACCDF|DANKE|GRUSS|HALLO|PLEASE|PLS|THX|THANKS|REGARDS|FUEL|FLIGHT|CREW|STAND|SLOT|CTOT|DELAY|CAPT|INFO|MSG|SORRY|REQUEST|CONFIRM|CHECK|ARR|DEP|STD|STA|ATD|ATA|BAGGAGE|WHEELCHAIR|WCHR|MEDICAL|TECH|MAINT|DEICE|PUSHBACK|BOARDING|RAMP|OPS|DISP|DISPATCH|LIDO|CONNEX|SHL|BPC|EUK|TOT|SKT)\b/gi;

const STRICT_TYPES = new Set([
  '209',
  '266',
  '207',
  '234',
  '297',
  '273',
  '203',
  '204',
  '226',
  '228',
  '251',
  '252',
  '253',
  '254',
  '255',
  '256',
  '257',
  '258',
  '259',
  '267',
]);
const TIME_TYPES = new Set([
  '203',
  '204',
  '226',
  '228',
  '251',
  '252',
  '253',
  '254',
  '255',
  '256',
  '257',
  '258',
  '259',
]);
const TEXT_TYPES = new Set(['201', '220', '281', '284']);

const hhmm = (h: string, m: string) => Number(h) <= 23 && Number(m) <= 59;

// A position, then the time it was taken. Stepping and fixed tables give the same text up to the
// first repeated character, so the check reaches past the position into the time.
function validPosition(d: string): boolean {
  const t = POS_TIME_RE.exec(d);
  if (!t || !hhmm(t[1], t[2]) || Number(t[3]) > 59) return false;
  const s = POS_STD_RE.exec(d);
  if (s) {
    const lonDeg = Number(s[5].trim());
    if (
      Number(s[2]) <= 90 &&
      Number(s[3]) < 600 &&
      !isNaN(lonDeg) &&
      lonDeg <= 180 &&
      Number(s[6]) < 600
    ) {
      return true;
    }
  }
  const dec = POS_DEC_RE.exec(d);
  return !!dec && Number(dec[2]) <= 90 && Number(dec[4]) <= 180;
}

interface Score {
  score: number;
  strong: boolean;
  valid: boolean;
}

/** How well a candidate's text fits its type: layout first, then how readable it is. */
function score(res: AocCipherDecoded): Score {
  const d = res.text;
  let visible = 0;
  let letters = 0;
  let digits = 0;
  let spaces = 0;
  let punct = 0;
  let bad = 0;
  let commas = 0;
  let pairs = 0;
  let hits = 0;
  let prev = '';
  for (const ch of d) {
    if (ch === '\r' || ch === '\n' || ch === '\t') {
      prev = '';
      continue;
    }
    visible++;
    if (/[A-Za-z]/.test(ch)) {
      letters++;
      const up = ch.toUpperCase();
      if (prev) {
        pairs++;
        if (BIGRAMS.has(prev + up)) hits++;
      }
      prev = up;
      continue;
    }
    prev = '';
    if (/[0-9]/.test(ch)) digits++;
    else if (ch === ' ') spaces++;
    else if (',./-:()'.includes(ch)) {
      punct++;
      if (ch === ',') commas++;
    } else bad++;
  }
  if (visible === 0) return { score: -1000, strong: false, valid: false };

  const badRatio = bad / visible;
  const readable = (letters + digits + spaces + punct) / visible;
  const bigram = pairs > 0 ? hits / pairs : 0;
  const keywords = (d.match(KEYWORDS_RE) ?? []).length;
  // Text bodies must also read as text: a keyword or an address can turn up in a wrong reading.
  const readsAsText = pairs < 8 || bigram >= 0.25;

  let s = -res.unread * 18;
  s += Math.round(readable * 35);
  s -= Math.round(badRatio * 120);
  if (pairs >= 4) s += Math.round(bigram * 60);
  s += Math.min(keywords, 8) * 12;

  let strong = false;
  let strict = false;
  const h = res.header;
  if (h.kind === 'downlink') {
    const t = h.type;
    if (t === '209' || t === '266') {
      if (validPosition(d) && badRatio < 0.12) {
        strong = true;
        s += 200;
      }
    } else if (t === '207') {
      const m = ROUTE_207_RE.exec(d);
      if (m && hhmm(m[1], m[2]) && hhmm(m[3], m[4])) {
        strong = true;
        s += 200;
      }
    } else if (t === '234') {
      const m = PROGRESS_RE.exec(d) ?? PROGRESS_ALT_RE.exec(d);
      if (m && (!m[1] || hhmm(m[1], m[2]))) {
        strong = true;
        s += 200;
      }
    } else if (t === '297' || t === '273') {
      if (STAND_RE.test(d) && badRatio < 0.1) {
        strong = true;
        s += 180;
      }
    } else if (TIME_TYPES.has(t)) {
      const m = FLIGHT_TIME_RE.exec(d);
      if (
        (m && hhmm(m[1], m[2]) && (!m[3] || Number(m[3]) <= 59)) ||
        (t === '228' && FLIGHT_LEG_RE.test(d))
      ) {
        strong = true;
        s += 200;
      }
    } else if (t === '267') {
      if (FLIGHT_COUNT_RE.test(d)) {
        strong = true;
        s += 200;
      }
    } else if (FLIGHT_LAYOUTS[t]) {
      if (FLIGHT_LAYOUTS[t].test(d) && badRatio < 0.1) {
        strong = true;
        s += 170;
      }
    } else if (t === '214' || t === '216') {
      if (AIRPORT_LIST_RE.test(d)) {
        strong = true;
        s += 160;
      }
    } else if (TEXT_TYPES.has(t)) {
      if (ADDRESS_RE.test(d) && badRatio < 0.12 && readsAsText) {
        strong = true;
        s += 140;
      }
    }
    strict = STRICT_TYPES.has(t);
  } else if (
    (UPLINK_RE_STRONG.test(d) || UPLINK_FLIGHT_DAY_RE.test(d)) &&
    badRatio < 0.04 &&
    readsAsText
  ) {
    strong = true;
    s += 170;
  }

  if (strong) {
    const valid =
      badRatio < 0.15 && res.unread <= Math.max(2, Math.floor(visible * 0.15));
    return { score: s, strong: valid, valid };
  }
  // Types with a fixed layout must match it.
  if (strict) return { score: s - 60, strong: false, valid: false };
  if (
    visible < 8 ||
    badRatio > 0.08 ||
    res.unread > Math.max(1, Math.floor(visible * 0.1))
  ) {
    return { score: s, strong: false, valid: false };
  }
  const reads =
    (pairs >= 8 && bigram >= 0.34) ||
    (pairs >= 5 && bigram >= 0.42 && spaces >= 1) ||
    (keywords >= 2 && bigram >= 0.22 && badRatio <= 0.05) ||
    (keywords >= 1 && commas >= 2 && badRatio <= 0.03 && bigram >= 0.28);
  return { score: s, strong: false, valid: reads };
}

/**
 * Reads the header and decodes the body, picking the table set from the text. Returns undefined
 * when the text is not one of these messages or no table set gives a confident reading.
 */
export function decodeAocCipher(
  text: string,
  label: string,
): AocCipherDecoded | undefined {
  const header = parseAocCipherHeader(text, label);
  if (!header) return undefined;
  if (header.step === 0 && header.table === 0) {
    return {
      header,
      fleet: null,
      stepping: false,
      text: header.body,
      unread: 0,
    };
  }

  // Score every candidate: a short body can fit its layout under more than one table set.
  const list = candidates(header, label);
  const scored = list
    .map((c) => {
      const res = decodeAocCipherBody(header, c.fleet, c.stepping);
      return { res, sc: score(res) };
    })
    .sort((a, b) => b.sc.score - a.sc.score);
  const best = scored[0];
  if (!best || !best.sc.valid) return undefined;
  // The runner-up that reads differently (the same text from another set is no conflict).
  const rival = scored.find((x) => x !== best && x.res.text !== best.res.text);
  if (best.sc.strong) {
    // A reading that fits its layout loses only to another that also fits.
    const strongRival = scored.find(
      (x) => x !== best && x.sc.strong && x.res.text !== best.res.text,
    );
    if (strongRival && best.sc.score - strongRival.sc.score < 15)
      return undefined;
    return best.res;
  }
  // Text with no layout to check: it must read clearly, and clearly better than the next set.
  if (best.sc.score < 55) return undefined;
  if (rival && best.sc.score - rival.sc.score < 15) return undefined;
  return best.res;
}
