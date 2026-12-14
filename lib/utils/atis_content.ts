/**
 * Runways, approaches, surface wind and QNH in the text of one D-ATIS (the
 * body after its header line, `AtisReport.text`).
 *
 * The decoder has no list of an airport's runways, so a runway is read only
 * where the ATIS says what it is used for (`LANDING RWY 27L`, `DEPG RY 4L`,
 * `APPROACH IN USE ILS RY 4R`, `ARRIVALS EXPECT ILS Z RWY 9R APCH`,
 * `RWY 16L FOR DEPS`), and only as a valid designator: 1 to 36, with or
 * without a leading zero, and an optional L, C or R. Runways named anywhere
 * else (NOTAMs, closures, taxi instructions) are left alone, and so is a
 * runway or approach followed by CLSD, OTS, NOT AVBL and the like
 * (`ILS RWY 27R OTS`) or given for later (`... AFTER 1500Z`).
 *
 * Only this message is read: nothing here dates the header time or compares
 * copies of an ATIS.
 */
import type { AtisApproach } from '../types/atis';
import type { Qnh } from '../types/fms';
import { fansJoined } from './fans_text';

/**
 * The surface wind a D-ATIS gives (`09006KT`, `VRB03KT`,
 * `WIND 050 DEG, 4 KT`); a trend wind later in the text is not this one.
 */
export interface AtisWind {
  /** degrees the wind blows from, as sent (`360` stays 360); absent when variable or calm */
  direction?: number;
  /** true when sent as variable (`VRB`) */
  variable?: boolean;
  /** knots; 0 when calm */
  speed: number;
  /** knots */
  gust?: number;
}

export interface AtisContent {
  /** Runways in use for landing, as sent without spaces, in text order. */
  landingRunways: string[];
  /** Runways in use for departure, as sent without spaces, in text order. */
  departureRunways: string[];
  approaches: AtisApproach[];
  wind?: AtisWind;
  qnh?: Qnh;
}

const RWY = '(?:RWYS?|RUNWAYS?|RY)';
// 1-36 with an optional leading zero and side; Schiphol puts a space before
// the side (`18 R`). Not a designator when a unit follows (`9 KT`, `2 NM`).
const DESIGNATOR =
  '(?<!\\d)(?:0?[1-9]|[12]\\d|3[0-6])(?: ?[LCR])?(?![\\dA-Z])(?! ?(?:KTS?|FT|M|KM|NM|SM|DEG|HPA|MIN)\\b)';
// `27L`, `4R, 4L`, `21 AND 24`, `9L, RWY 8`
const LIST = `${DESIGNATOR}(?:\\s*(?:,|&|\\bAND\\b)\\s*(?:${RWY}:? ?)?${DESIGNATOR})*`;

type Use = 'landing' | 'departure' | 'both';

// `d`: the cut-short check needs where the runway list ends.
const RUNWAY_CLAUSES: { re: RegExp; use?: Use }[] = [
  // `LDG AND DEP RWY 23`, `ARR/DEP 1`
  {
    re: new RegExp(
      `\\b(?:LDG|LANDING|ARR|ARRIVALS?)(?: AND |\\/)(?:DEP|DEPG|DEPARTURES?|TKOF|TAKE-?OFF),? (?:${RWY}:? ?)?(${LIST})`,
      'dg',
    ),
    use: 'both',
  },
  // `LANDING RWY 27L`, `MAIN LANDING RWY 18 R`, `ARRIVAL RWY 23R`,
  // `ARR RWY27`, `ARRIVALS, RWY 07L` (not `... FOR ARR, RWY 21`)
  {
    re: new RegExp(
      `(?<!FOR )\\b(?:LANDING|LDG|ARRIVALS?|ARR),? ${RWY}:? ?(${LIST})`,
      'dg',
    ),
    use: 'landing',
  },
  // `DEPARTURE RWY 27R`, `MAIN DEPARTURE RWY 24`, `DEP RWY27`,
  // `TAKEOFF RWY 29R` (not `... FOR DEP, RWY 21 AND RWY 24 FOR ARRIVALS`)
  {
    re: new RegExp(
      `(?<!FOR )\\b(?:DEPARTURES?|DEPARTING|DEP|TKOF|TAKE-?OFF),? ${RWY}:? ?(${LIST})`,
      'dg',
    ),
    use: 'departure',
  },
  // FAA `DEPG RY 4L`, `DEPG 9L, RWY 8`; `DPTG RWY 11R`
  {
    re: new RegExp(`\\b(?:DEPG|DPTG),? (?:${RWY}:? ?)?(${LIST})`, 'dg'),
    use: 'departure',
  },
  // `RWY: 34L FOR ARRS`, `RWY 16L FOR DEPS`, `EXPECT RY 31L KE FOR DEP`
  // (KE: the intersection to depart from)
  {
    re: new RegExp(
      `${RWY}:? ?(${LIST})(?: [A-Z]{1,2}\\d{0,2})? FOR (ARRS?|ARRIVALS?|LANDING|DEPS?|DEPARTURES?|TAKE-?OFF)\\b`,
      'dg',
    ),
  },
];

const APPROACH_TYPE =
  'ILS(?: PRM)?|LOC(?:ALIZER)?(?: BC)?|LDA|SDF|RNAV(?: ?\\((?:GPS|RNP)\\)| GPS| RNP)?|RNP(?: AR)?|GPS|GLS|VOR(?:\\/DME| DME)?|NDB|VISUAL';
// Chart letter: `ILS Z`, `RNAV Y`, or spelled `RNAV YANKEE`.
const VARIANT =
  '[A-Z](?![\\w-])|ALFA|ALPHA|BRAVO|CHARLIE|DELTA|ECHO|FOXTROT|GOLF|HOTEL|INDIA|JULIETT?|KILO|LIMA|MIKE|NOVEMBER|OSCAR|PAPA|QUEBEC|ROMEO|SIERRA|TANGO|UNIFORM|VICTOR|WHISKEY|X-?RAY|YANKEE|ZULU';
const APCH = '(?:APCHS?|APPROACH(?:ES)?)';
// `ILS RY 4R`, `ILS Z RWY 9R APCH`, `VISUAL APPROACH RWY 35`, `RNAV Y 4R`,
// `RNAV GPS Z RY 13L`, `ILS APCH, RWY 07L`, `RNP APCH`
const APPROACH = new RegExp(
  `\\b(${APPROACH_TYPE})(?: (${VARIANT}))?(?: (${APCH}))?(?:,? -?(?:${RWY}:? ?)?(${DESIGNATOR}))?(?: (${APCH}))?`,
  'g',
);
// Approaches come in lists (`ILS RY 4R, ILS RY 4L`, `ILS Z RWY 9R APCH, OR
// VISUAL APPROACH RWY 35`). A list is in use or to expect, every approach in
// it, when EXPECT, EXP or APPROACH IN USE comes right before it, or IN USE
// right after it (`ILS RWY 22L AND RNAV RWY 22R IN USE`, `SIMUL ILS
// APPROACHES IN USE`); not `EXPECT DELAYS DUE TO ILS RWY 22L FLIGHT CHECK`,
// and not `... IN USE AFTER 1500Z`.
const USE_PHRASE = new RegExp(`\\b(?:EXPECT|EXP)\\b|\\b${APCH} IN USE\\b`, 'g');
const LIST_GAP = /^[\s,]*(?:(?:OR|AND)\b[\s,]*)?$/;
// Words that put a runway or approach later. AFTER only with a time
// (`AFTER 1500Z`, Sydney's `AFTER TIME 1200`): ATIS also say `AFTER TAKEOFF`,
// `AFTER VACATING` and `AFTER DEP`.
const FOR_LATER = 'AFTER(?: TIME)? \\d{3,4}Z?|WEF|FM TIME|FROM TIME';
const IN_USE_AFTER = /^\s*IN USE\b/;
const IN_USE_LATER = new RegExp(`^\\s*IN USE\\s*,?\\s*(?:${FOR_LATER})\\b`);

// What follows a runway or approach that is not in use now.
const NOT_IN_USE = new RegExp(
  `^\\s*,?\\s*(?:(?:IS|ARE) )?(?:CLSD|CLOSED|OTS|U\\/S|UNSERVICEABLE|UNAVBL|UNAVAILABLE|INOP|NOT (?:AVBL|AVAILABLE|IN USE)|${FOR_LATER})\\b`,
);
// A clause given for later: `FM TIME 0605 EXPECT RWY 21 FOR DEP` (Perth).
const LATER = new RegExp(`\\b(?:${FOR_LATER})\\b`);

// The clause a match is in: back to the last full stop or `+` (Australian
// field separator).
function clauseBefore(text: string, at: number): string {
  const head = text.substring(0, at);
  return head.substring(
    Math.max(head.lastIndexOf('. '), head.lastIndexOf('+')) + 1,
  );
}

// A copy cut short (only the first blocks of a multi-block uplink) can stop
// inside a designator or before it (`ILS RY 3` for `31R`, `VISUAL APCH R`). A
// whole ATIS ends with its closing words, never on a runway, so a runway or
// approach with at most a word fragment after it is not read.
function endsText(text: string, end: number): boolean {
  return /^ ?\S*$/.test(text.substring(end));
}

// Surface wind and QNH come from the text before any trend (`TREND`,
// `TEMPO`, `BECMG` winds are forecasts); the first one there is read.
// Wind: METAR group (`09006KT`, `VRB03KT`, `32020G29KT`) or words
// (`WIND 050 DEG, 4 KT`, `WIND 090/06KT`, `WIND VRB 03KT`, `WIND CALM`).
const WIND_GROUP = /(?<![\w/])(\d{3}|VRB)(\d{2,3})(?:G(\d{2,3}))?KT\b/;
const WIND_WORDS =
  /\bWIND:? (?:(\d{3}) DEG, (\d{1,3}) KT(?:, GUSTING TO (\d{1,3}) KT)?|(\d{3})\/ ?(\d{1,3}) ?KTS?\b|VRB[ /]?(\d{1,3}) ?KTS?\b|CALM\b)/;
const TREND = /\b(?:TREND|TEMPO|BECMG)\b/;
// A VOLMET sent as the ATIS lists several stations' METARs (its own first,
// in every copy seen): the weather after a second one is not this airport's.
const STATION_REPORT = /\b(?:METAR|SPECI)\b/g;

function ownWeather(text: string): string {
  const before = text.split(TREND)[0];
  const second = Array.from(before.matchAll(STATION_REPORT))[1];
  return second ? before.substring(0, second.index) : before;
}

// `A3013` (inches of mercury, US), `Q1035`, `QNH 1038 HPA`, `QNH: 1023`,
// `QNH1029` (hectopascals). Same ranges as the LDI QNH: 850-1100 hPa,
// 25.00-32.50 inHg. Not `END OF INFO A3623` or `RECEIPT OF INFORMATION
// A3005`: the letter, then a CRC that did not match and was left in the text.
const QNH =
  /(?<![\w/]|INFO |INFORMATION )A([23]\d{3})\b|(?<![\w/]|INFO |INFORMATION )Q(\d{4})\b|\bQNH:? ?(\d{3,4})(?: ?HPA)?\b/;

class RunwaySet {
  private list: { at: number; runway: string }[] = [];

  // `04L` and `4L` are the same runway; the one first in the text is kept,
  // spelling and place (clauses are read before approaches).
  add(at: number, runway: string) {
    const bare = runway.replace(/^0/, '');
    const i = this.list.findIndex((r) => r.runway.replace(/^0/, '') === bare);
    if (i < 0) this.list.push({ at, runway });
    else if (at < this.list[i].at) this.list[i] = { at, runway };
  }

  inTextOrder(): string[] {
    return [...this.list].sort((a, b) => a.at - b.at).map((r) => r.runway);
  }
}

function designators(list: string): string[] {
  return Array.from(list.matchAll(new RegExp(DESIGNATOR, 'g')), (m) =>
    m[0].replace(/\s+/g, ''),
  );
}

function readRunwayClauses(
  text: string,
  landing: RunwaySet,
  departure: RunwaySet,
) {
  for (const { re, use } of RUNWAY_CLAUSES) {
    for (const m of text.matchAll(re)) {
      const end = m.index + m[0].length;
      if (NOT_IN_USE.test(text.substring(end))) continue;
      if (LATER.test(clauseBefore(text, m.index))) continue;
      const u = use ?? (/^(ARR|LANDING)/.test(m[2]) ? 'landing' : 'departure');
      const runways = designators(m[1]);
      // Cut short: the last runway of the list may be incomplete.
      if (endsText(text, m.indices![1][1])) runways.pop();
      for (const rw of runways) {
        if (u !== 'departure') landing.add(m.index, rw);
        if (u !== 'landing') departure.add(m.index, rw);
      }
    }
  }
}

function readApproaches(text: string, landing: RunwaySet): AtisApproach[] {
  const found: AtisApproach[] = [];
  // Sentences end at a full stop before a space (not `118.5`).
  let at = 0;
  for (const sentence of text.split(/\.(?=\s|$)/)) {
    const offset = at;
    at += sentence.length + 1;
    const phraseEnds = Array.from(
      sentence.matchAll(USE_PHRASE),
      (u) => u.index + u[0].length,
    );
    const matches = Array.from(sentence.matchAll(APPROACH));
    const inUse = matches.map(() => false);
    let first = 0;
    matches.forEach((m, i) => {
      const end = m.index + m[0].length;
      const next = matches[i + 1];
      if (next && LIST_GAP.test(sentence.substring(end, next.index))) return;
      // The list is matches[first..i].
      const start = matches[first].index;
      const opener = phraseEnds.filter((p) => p <= start).pop();
      const after = sentence.substring(end);
      if (
        !IN_USE_LATER.test(after) &&
        ((opener !== undefined &&
          LIST_GAP.test(sentence.substring(opener, start))) ||
          IN_USE_AFTER.test(after))
      ) {
        inUse.fill(true, first, i + 1);
      }
      first = i + 1;
    });
    for (const [i, m] of matches.entries()) {
      if (!inUse[i]) continue;
      const [, type, variant, apch, runway, apchAfter] = m;
      const end = m.index + m[0].length;
      // `ILS` alone may be `ILS CRITICAL AREAS`: an approach names its
      // runway or says APCH.
      if (!runway && !apch && !apchAfter) continue;
      if (endsText(text, offset + end)) continue;
      if (NOT_IN_USE.test(sentence.substring(end))) continue;
      if (LATER.test(clauseBefore(text, offset + m.index))) continue;
      const a: AtisApproach = { type };
      if (variant) a.variant = variant[0];
      if (runway) {
        a.runway = runway.replace(/\s+/g, '');
        landing.add(offset + m.index, a.runway);
      }
      found.push(a);
    }
  }
  const same = (x: AtisApproach, y: AtisApproach) =>
    x.type === y.type && x.variant === y.variant;
  // Once per approach; `SIMUL ILS APPROACHES IN USE` after `ILS RY 31R, ILS
  // RY 31L` adds nothing.
  return found.filter(
    (a, i) =>
      found.findIndex((b) => same(a, b) && a.runway === b.runway) === i &&
      (a.runway !== undefined || !found.some((b) => same(a, b) && b.runway)),
  );
}

function windOf(
  direction: string,
  speed: string,
  gust?: string,
): AtisWind | undefined {
  const knots = Number(speed);
  const gusting = gust ? { gust: Number(gust) } : {};
  if (direction === 'VRB') return { variable: true, speed: knots, ...gusting };
  const degrees = Number(direction);
  if (degrees > 360) return undefined;
  if (degrees === 0 && knots === 0) return { speed: 0 };
  return { direction: degrees, speed: knots, ...gusting };
}

function readWind(text: string): AtisWind | undefined {
  const g = text.match(WIND_GROUP);
  const w = text.match(WIND_WORDS);
  if (g && (!w || g.index! <= w.index!)) return windOf(g[1], g[2], g[3]);
  if (!w) return undefined;
  if (w[1]) return windOf(w[1], w[2], w[3]);
  if (w[4]) return windOf(w[4], w[5]);
  if (w[6]) return windOf('VRB', w[6]);
  return { speed: 0 };
}

function readQnh(text: string): Qnh | undefined {
  const m = text.match(QNH);
  if (!m) return undefined;
  if (m[1]) {
    const v = Number(m[1]);
    return v >= 2500 && v <= 3250
      ? { value: v / 100, unit: 'inHg' }
      : undefined;
  }
  const v = Number(m[2] ?? m[3]);
  return v >= 850 && v <= 1100 ? { value: v, unit: 'hPa' } : undefined;
}

export function parseAtisContent(text: string): AtisContent {
  const joined = fansJoined(text).toUpperCase();
  const landing = new RunwaySet();
  const departure = new RunwaySet();
  readRunwayClauses(joined, landing, departure);
  const approaches = readApproaches(joined, landing);
  const content: AtisContent = {
    landingRunways: landing.inTextOrder(),
    departureRunways: departure.inTextOrder(),
    approaches,
  };
  const weather = ownWeather(joined);
  const wind = readWind(weather);
  if (wind) content.wind = wind;
  const qnh = readQnh(weather);
  if (qnh) content.qnh = qnh;
  return content;
}
