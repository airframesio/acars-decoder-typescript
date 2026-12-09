import { DecodeResult } from '../DecoderPluginInterface';
import { WeatherObservation } from '../types/weather_observation';
import { Arinc702Helper } from './arinc_702_helper';
import { Pdu } from './miam';
import { ResultFormatter } from './result_formatter';
import { plausibleTemperature, splitLines } from './weather_observation_utils';

/**
 * Reads the body of a MIAM application that is not an ACARS label, once the
 * MIAM envelope is open. Returns null, having added nothing, when the body is
 * not one it knows; otherwise true when every field was read.
 */
type AppHandler = (decodeResult: DecodeResult, text: string) => boolean | null;

/**
 * Application handlers, by application id. An application not listed here, or
 * whose body its handler does not recognise, is passed on as text.
 */
const APPS: Record<string, AppHandler> = {
  // Weather requests: the airports (FIRs for SIGMET) the crew wants reports
  // for. The reports come back on the same application, as text.
  '0AT': weatherRequest('ATIS'),
  '0AW': weatherRequest('METAR'),
  '0SM': weatherRequest('SIGMET'),
  '0TF': weatherRequest('TAF'),
  // FMS winds (uplink) and weather observations (downlink)
  '0PW': fmsWinds,
  '0TU': weatherObservations,
  // EFB data, sent as JSON
  '2OO': outOffOnIn,
  // TODO dedicated handlers; until then each key is listed as sent.
  '2AC': efbJson, // {"apt":"EDDB","type":"A"}
  '2FI': efbJson, // flight identity: fnr, dep, std
  '2FR': efbJson, // fuel order: fnr, dep, std, fuelOrder {blockFuel, taxiFuel, uom, altn1, ...}
  '2NM': efbJson, // NOTAM request: notamSelection, notamType, notamItems
  '2FS': efbJson, // uplink
  '2SG': efbJson, // uplink
  '2TD': efbJson, // uplink
  // Not routed yet (passed on as text):
  // '0LN': weather request with runways, `wx-req:v1:EDDF:07*,25*::`
  // '0C2': EFB software versions
  // '0AG': `LH1234,03`, `D-AIST,31`: flight or registration and a number
  // '6FO': free text (uplink)
};

/**
 * Routes the body of a non-ACARS MIAM application. The header items
 * (application id) are already set; this adds what the body holds:
 *
 * 1. an encrypted envelope: its size only, the payload left in `remaining`;
 * 2. an application with a handler: its fields;
 * 3. anything else that reads as text: the text, also in `remaining`.
 *
 * Only whole bodies whose CRC matches are routed; a cut or failed body is left
 * as received. Returns true when the body was read in full.
 */
export function dispatchMiamApp(
  decodeResult: DecodeResult,
  pdu: Pdu,
  payload: string,
): boolean {
  const app = pdu.non_acars!;
  const data = app.data;
  const text = app.text;
  if (!data || !data.length) {
    // a body that did not unpack stays as received
    if (payload && (!pdu.complete || !pdu.crcOk)) {
      decodeResult.remaining = { text: payload };
    }
    if (!pdu.complete) {
      ResultFormatter.unknown(decodeResult, 'incomplete', '/');
      return false;
    }
    if (!pdu.crcOk) {
      ResultFormatter.unknown(decodeResult, 'crc failed', '/');
      return false;
    }
    return true; // an empty message, read in full
  }

  if (!pdu.complete || !pdu.crcOk) {
    // a binary body (a cut encrypted one) stays as received, not as bytes
    decodeResult.remaining = {
      text: text !== undefined && isText(text) ? text : payload,
    };
    ResultFormatter.unknown(
      decodeResult,
      pdu.complete ? 'crc failed' : 'incomplete',
      '/',
    );
    return false;
  }

  const encrypted = encryptedLength(data);
  if (encrypted !== undefined) {
    decodeResult.formatted.items.push({
      type: 'encrypted_payload',
      code: 'ENC',
      label: 'Payload',
      value: `[Encrypted: ${encrypted} bytes, 128-bit block cipher]`,
    });
    ResultFormatter.unknown(decodeResult, payload, '/');
    return false;
  }

  if (text === undefined) return false;
  const handler = app.appId ? APPS[app.appId] : undefined;
  const read = handler ? handler(decodeResult, text) : null;
  if (read !== null) return read;

  ResultFormatter.text(decodeResult, text);
  decodeResult.remaining = { text };
  return false;
}

/** True when the body reads as text: no control characters but tab and line breaks, no replacement characters. */
export function isText(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (
      (c < 32 && c !== 9 && c !== 10 && c !== 13) ||
      c === 127 ||
      c === 0xfffd
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Ciphertext size when the body is an encrypted envelope (as some
 * applications send it): a protobuf message holding a 16-byte value, a small
 * number and a short id, then a ciphertext in whole 16-byte blocks, and
 * optionally a short trailer. Undefined when the body is anything else; the
 * first byte rules out text bodies.
 */
export function encryptedLength(d: Uint8Array): number | undefined {
  let p = 0;
  const varint = (): number => {
    let v = 0;
    for (let s = 0; s <= 28; s += 7) {
      if (p >= d.length) return -1;
      const b = d[p++];
      v |= (b & 0x7f) << s;
      if (!(b & 0x80)) return v;
    }
    return -1;
  };
  if (d[p++] !== 0x0a) return undefined;
  const innerLen = varint();
  if (innerLen < 0) return undefined;
  const innerEnd = p + innerLen;
  if (d[p++] !== 0x0a || varint() !== 16) return undefined;
  p += 16;
  if (d[p++] !== 0x10 || varint() < 0) return undefined;
  if (d[p++] !== 0x1a) return undefined;
  const idLen = varint();
  if (idLen < 0) return undefined;
  p += idLen;
  if (p !== innerEnd || d[p++] !== 0x12) return undefined;
  const length = varint();
  if (length <= 0 || length % 16 !== 0) return undefined;
  p += length;
  if (p < d.length) {
    if (d[p++] !== 0x1a) return undefined;
    const tl = varint();
    if (tl < 0) return undefined;
    p += tl;
  }
  return p === d.length ? length : undefined;
}

// --------------------------------------------------------------- 0TU

/** Format and day, origin, destination. */
const WX_HEAD = /^(\d\dEP)(\d\d)([A-Z0-9]{4})([A-Z0-9]{4})/;
/**
 * One observation: latitude and longitude (degrees, minutes and tenths),
 * HHMM, altitude in tens of feet (`M` below zero), temperature in tenths of a
 * degree C after `P`/`M`, wind direction and speed, then 14 characters not
 * yet known.
 */
const WX_OBS =
  /^([NS])(\d\d)(\d\d\d)([EW])(\d{3})(\d\d\d)(\d\d)(\d\d)(\d{4}|M\d{3})([PM])(\d{3})(\d{3})(\d{3})([A-Z])(.{13})$/;

/**
 * Weather observations (application 0TU): the day of the month, origin and
 * destination, then one line per observation. Every line must fit, or the
 * body is left as text.
 */
function weatherObservations(
  decodeResult: DecodeResult,
  text: string,
): boolean | null {
  const head = WX_HEAD.exec(text);
  if (!head) return null;
  const day = Number(head[2]);
  if (day < 1 || day > 31) return null;

  const observations: WeatherObservation[] = [];
  const unread: string[] = [head[1]];
  for (const line of splitLines(text.substring(head[0].length))) {
    const m = WX_OBS.exec(line);
    if (!m) return null;
    const latMin = Number(m[3]) / 10;
    const lonMin = Number(m[6]) / 10;
    const lat = Number(m[2]) + latMin / 60;
    const lon = Number(m[5]) + lonMin / 60;
    const hh = Number(m[7]);
    const mm = Number(m[8]);
    const temperature = (m[10] === 'M' ? -1 : 1) * (Number(m[11]) / 10);
    const windDirection = Number(m[12]);
    if (
      latMin >= 60 ||
      lonMin >= 60 ||
      lat > 90 ||
      lon > 180 ||
      hh > 23 ||
      mm > 59 ||
      !plausibleTemperature(temperature) ||
      windDirection > 360
    ) {
      return null;
    }
    const alt = m[9];
    observations.push({
      latitude: round(m[1] === 'S' ? -lat : lat),
      longitude: round(m[4] === 'W' ? -lon : lon),
      day,
      time: hh * 3600 + mm * 60,
      altitude: (alt[0] === 'M' ? -Number(alt.substring(1)) : Number(alt)) * 10,
      temperature,
      windDirection,
      windSpeed: Number(m[13]),
    });
    const rest = m[15];
    unread.push(
      [
        m[14],
        rest.slice(0, 4),
        rest.slice(4, 6),
        rest.slice(6, 8),
        rest.slice(8),
      ].join(' '),
    );
  }

  decodeResult.formatted.description = 'Weather Report';
  ResultFormatter.day(decodeResult, day);
  ResultFormatter.departureAirport(decodeResult, head[3]);
  ResultFormatter.arrivalAirport(decodeResult, head[4]);
  for (const obs of observations) {
    ResultFormatter.weatherObservation(decodeResult, obs);
  }
  // the format code and, per line, the fields not yet known
  decodeResult.remaining = { text: unread.join('/') };
  return false;
}

function round(v: number): number {
  return Math.round(v * 1e5) / 1e5;
}

// --------------------------------------------------------------- 0PW

/** One waypoint: name, direction and speed, then level and temperature. */
const WD_POINT = '[A-Z0-9]{1,7},\\d{6}(?:,\\d{3}[PM]\\d{1,2})?';
/** Winds at one flight level, by waypoint. */
const WD_FIELD = new RegExp(`^WD\\d{3},${WD_POINT}(?:\\.${WD_POINT})*\\.?$`);
/** Climb or descent winds: level, direction and speed per group. */
const LEVEL_FIELD = /^(?:CB|DD)\d{9}(?:\.\d{9})*\.?$/;

/**
 * FMS wind uplinks (application 0PW): `/WD` winds at each cruise level by
 * waypoint and `/DD` descent winds, written as in PWI uplinks. Every field
 * must fit, or the body is left as text.
 */
function fmsWinds(decodeResult: DecodeResult, text: string): boolean | null {
  if (!text.startsWith('/')) return null;
  const fields = text.substring(1).split('/');
  if (!fields.every((f) => WD_FIELD.test(f) || LEVEL_FIELD.test(f))) {
    return null;
  }
  decodeResult.formatted.description = 'Pilot Weather Information';
  for (const field of fields) {
    // a closing `.` ends the last group, as after the waypoints of /WD
    Arinc702Helper.processWinds(
      decodeResult,
      field.startsWith('WD') ? field : field.replace(/\.$/, ''),
    );
  }
  return !decodeResult.remaining.text;
}

// --------------------------------------------------------------- weather requests

/** Up to four slots, empty ones kept: `EGSS,EGNX,EGBB,`, `EGLL,,,`. */
const STATION_LIST = /^[A-Z0-9]{3,4}(?:,(?:[A-Z0-9]{3,4})?)*$/;

/** A request for reports of one kind; the body is the list of stations. */
function weatherRequest(kind: string): AppHandler {
  return (decodeResult, text) => {
    if (!STATION_LIST.test(text)) return null;
    decodeResult.formatted.description = 'Weather Request';
    ResultFormatter.weatherRequest(
      decodeResult,
      kind,
      text.split(',').filter((s) => s !== ''),
    );
    return true;
  };
}

// --------------------------------------------------------------- EFB JSON

type Json = Record<string, unknown>;

function jsonObject(text: string): Json | null {
  if (!text.startsWith('{')) return null;
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : null;
  } catch {
    return null;
  }
}

/**
 * EFB data with no dedicated handler: every value is listed under its key
 * path as sent (`fuelOrder.blockFuel`), and the object is kept in
 * `raw.miam_data`. Nothing is interpreted, so the result is partial.
 */
function efbJson(decodeResult: DecodeResult, text: string): boolean | null {
  const obj = jsonObject(text);
  if (!obj) return null;
  decodeResult.raw.miam_data = obj;
  const add = (v: unknown, path: string) => {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [k, x] of Object.entries(v)) add(x, path ? `${path}.${k}` : k);
      return;
    }
    decodeResult.formatted.items.push({
      type: 'miam_data',
      code: 'MIAMDATA',
      label: path,
      value: Array.isArray(v) ? v.map(jsonValue).join(', ') : String(v),
    });
  };
  add(obj, '');
  return false;
}

function jsonValue(v: unknown): string {
  return v && typeof v === 'object' ? JSON.stringify(v) : String(v);
}

/** `2025-12-03T11:19:00Z` as seconds since midnight UTC. */
function isoTime(v: unknown): number | undefined {
  const m =
    typeof v === 'string'
      ? /^\d{4}-\d\d-\d\dT(\d\d):(\d\d):(\d\d)Z$/.exec(v)
      : null;
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : undefined;
}

/**
 * Out, off, on and in (application 2OO): the flight (`fnr`: airline, number,
 * date), departure airport, scheduled departure, the four times, and the fuel
 * at out and in. The fuel has no unit in the message.
 */
function outOffOnIn(decodeResult: DecodeResult, text: string): boolean | null {
  const obj = jsonObject(text);
  if (!obj) return null;
  const {
    fnr,
    dep,
    std,
    out,
    off,
    on,
    in: inn,
    ...rest
  } = obj as {
    fnr?: { a?: unknown; n?: unknown; d?: unknown; [k: string]: unknown };
    dep?: unknown;
    std?: unknown;
    out?: { t?: unknown; f?: unknown; [k: string]: unknown };
    off?: { t?: unknown; [k: string]: unknown };
    on?: { t?: unknown; [k: string]: unknown };
    in?: { t?: unknown; f?: unknown; [k: string]: unknown };
    [k: string]: unknown;
  };
  const times = [out, off, on, inn].map((e) => isoTime(e?.t));
  const date =
    typeof fnr?.d === 'string' ? /^\d{4}-\d\d-(\d\d)Z$/.exec(fnr.d) : null;
  if (
    typeof fnr?.a !== 'string' ||
    typeof fnr.n !== 'number' ||
    !date ||
    typeof dep !== 'string' ||
    times.some((t) => t === undefined)
  ) {
    return null;
  }
  const { a, n, ...fnrRest } = fnr;
  delete fnrRest.d; // read as the departure day

  decodeResult.formatted.description = 'Out/Off/On/In Report';
  ResultFormatter.flightNumber(decodeResult, `${a}${n}`);
  ResultFormatter.departureDay(decodeResult, Number(date[1]));
  ResultFormatter.departureAirport(decodeResult, dep);
  const sched = isoTime(std);
  if (sched !== undefined)
    ResultFormatter.scheduledDeparture(decodeResult, sched);
  else if (std !== undefined) rest.std = std;
  ResultFormatter.out(decodeResult, times[0]!);
  ResultFormatter.off(decodeResult, times[1]!);
  ResultFormatter.on(decodeResult, times[2]!);
  ResultFormatter.in(decodeResult, times[3]!);
  if (typeof out?.f === 'number') {
    ResultFormatter.raw(
      decodeResult,
      'out_fuel',
      'FUEL_OUT',
      'Out of Gate Fuel',
      `${out.f}`,
      out.f,
    );
  }
  if (typeof inn?.f === 'number') {
    ResultFormatter.raw(
      decodeResult,
      'in_fuel',
      'FUEL_IN',
      'In Gate Fuel',
      `${inn.f}`,
      inn.f,
    );
  }
  // anything else (a flight number suffix `fnr.s`, new keys, a fuel that is
  // not a number) is not read
  if (Object.keys(fnrRest).length) rest.fnr = fnrRest;
  const events: [string, Record<string, unknown> | undefined, boolean][] = [
    ['out', out, true],
    ['off', off, false],
    ['on', on, false],
    ['in', inn, true],
  ];
  for (const [name, event, fuel] of events) {
    const unread = { ...event };
    delete unread.t;
    if (fuel && typeof unread.f === 'number') delete unread.f;
    if (Object.keys(unread).length) rest[name] = unread;
  }
  if (Object.keys(rest).length) {
    decodeResult.remaining = { text: JSON.stringify(rest) };
    return false;
  }
  return true;
}
