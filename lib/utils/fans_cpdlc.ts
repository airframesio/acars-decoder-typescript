/**
 * FANS-1/A CPDLC (ARINC 622 `AT1`/`CR1`/`CC1`/`DR1` payloads).
 *
 * The payload is an ATCUplinkMessage or ATCDownlinkMessage encoded with
 * unaligned PER (ASN.1 module FANSACTwoWayDataLinkCommunications). The type
 * definitions in `fans_cpdlc_schema.ts` are generated from libacars (MIT) by
 * `scripts/gen_fans_cpdlc_schema.py`, so every message element and argument
 * of the standard decodes. xng and microservice-event-digger use the same
 * schema; the output follows the shared CPDLC structure
 * (`v1.aircraft.cpdlc.message`).
 */
import { FANS_CPDLC_SCHEMA } from './fans_cpdlc_schema';

export type FansType =
  | { k: 'int'; lb: number; bits: number; ub?: number; fmt?: FansFormat }
  | { k: 'bool'; fmt?: FansFormat }
  | { k: 'null'; fmt?: FansFormat }
  | { k: 'enum'; bits: number; values: string[]; fmt?: FansFormat }
  | FansString
  | { k: 'seq'; m: (string | number)[][]; fmt?: FansFormat }
  | { k: 'choice'; bits: number; m: string[][]; fmt?: FansFormat }
  | FansSequenceOf
  | { k: 'alias'; of: string; fmt?: FansFormat };

/** SEQUENCE OF: `lb` + a `lenBits` count, then the items. */
export interface FansSequenceOf {
  k: 'seqof';
  lb: number;
  lenBits: number;
  /** Largest legal count, when the count field can hold more. */
  ub?: number;
  of: string;
  fmt?: FansFormat;
}

/** String: `lb` + a `lenBits` length, then `charBits` per character. */
export interface FansString {
  k: 'str';
  lb: number;
  lenBits: number;
  /** Longest legal length, when the length field can hold more. */
  ub?: number;
  charBits: number;
  /** Characters by PER code, when the type limits its alphabet. */
  alphabet?: string;
  fmt?: FansFormat;
}

export interface FansFormat {
  label?: string;
  unit?: string;
  scale?: number;
  decimals?: number;
  as?: string;
}

export interface FansSchema {
  source: string;
  labels: Record<string, string>;
  types: Record<string, FansType>;
}

/** Decoded ASN.1 value: SEQUENCE → object, CHOICE → `{ alternative: value }`, SEQUENCE OF → array. */
export type FansValue =
  | number
  | string
  | boolean
  | null
  | FansValue[]
  | { [key: string]: FansValue };

export interface CpdlcElement {
  /** `UM20`, `DM6`. */
  id: string;
  /** libacars ASN.1 name, e.g. `uM20Altitude`. */
  tag: string;
  /** Template, e.g. `CLIMB TO AND MAINTAIN [altitude]`. */
  label: string;
  /** Rendered text, e.g. `CLIMB TO AND MAINTAIN FL350`. */
  text: string;
  /** Arguments keyed by the template's bracket names in snake case. */
  values: Record<string, unknown>;
}

export interface CpdlcMessage {
  direction: 'uplink' | 'downlink';
  /** Message identification number. */
  min?: number;
  /** Message reference number. */
  mrn?: number;
  /** `hh:mm:ss` when the message carries a timestamp. */
  timestamp?: string;
  elements: CpdlcElement[];
  /** Elements joined with `, `. */
  text: string;
  /** False when the payload ran out or held an invalid value part way. */
  complete: boolean;
}

/** `raw.cpdlc`: the shared CPDLC structure, minus what the receiver adds. */
export interface CpdlcRaw {
  v: 1;
  source: 'fans';
  direction: 'uplink' | 'downlink';
  kind: 'message' | 'connect_request' | 'connect_confirm' | 'disconnect';
  /** ARINC 622 IMI: AT1, CR1, CC1 or DR1. */
  imi: string;
  /** Plain name of the IMI, e.g. `CPDLC Connect Request`. */
  application: string;
  /** ARINC 622 ground address, e.g. `NYCODYA`. */
  facility: string;
  /** Registration without the padding dots. */
  tail: string;
  min?: number;
  mrn?: number;
  timestamp?: string;
  crc_ok: boolean;
  elements: CpdlcElement[];
  text: string;
  complete: boolean;
  /**
   * H1 only: the payload decodes completely both ways with different
   * meanings (`DM0 WILCO` is also `UM0 UNABLE`). The main reading is the
   * downlink; the other is in `alternative`.
   */
  ambiguous?: boolean;
  alternative?: Pick<
    CpdlcMessage,
    'direction' | 'min' | 'mrn' | 'timestamp' | 'elements' | 'text'
  >;
}

const SCHEMA = FANS_CPDLC_SCHEMA;

class BitReader {
  private pos = 0;
  constructor(private readonly bytes: Uint8Array) {}

  read(n: number): number {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const byte = this.bytes[this.pos >> 3];
      if (byte === undefined) {
        throw new Error('payload too short');
      }
      v = v * 2 + ((byte >> (7 - (this.pos & 7))) & 1);
      this.pos++;
    }
    return v;
  }

  /** Bits left after the last one read. */
  remaining(): number {
    return this.bytes.length * 8 - this.pos;
  }

  /** Whether all remaining bits are zero padding. */
  remainingBitsAreZero(): boolean {
    for (let pos = this.pos; pos < this.bytes.length * 8; pos++) {
      if (((this.bytes[pos >> 3] >> (7 - (pos & 7))) & 1) !== 0) return false;
    }
    return true;
  }
}

function typeOf(name: string): FansType {
  const t = SCHEMA.types[name];
  if (!t) {
    throw new Error(`unknown type ${name}`);
  }
  return t;
}

/** Follows aliases to the type that has the encoding. */
function resolve(name: string): { name: string; t: FansType } {
  let t = typeOf(name);
  while (t.k === 'alias') {
    name = t.of;
    t = typeOf(name);
  }
  return { name, t };
}

function decodeType(name: string, br: BitReader): FansValue {
  const t = resolve(name).t;
  switch (t.k) {
    case 'int': {
      // The codes above the range are not legal values (a heading of 512).
      const n = t.lb + br.read(t.bits);
      if (t.ub !== undefined && n > t.ub) {
        throw new Error(`invalid ${name}`);
      }
      return n;
    }
    case 'bool':
      return br.read(1) === 1;
    case 'null':
      return null;
    case 'enum': {
      const v = t.values[br.read(t.bits)];
      if (v === undefined) {
        throw new Error(`invalid ${name}`);
      }
      return v;
    }
    case 'str': {
      const len = t.lb + br.read(t.lenBits);
      if (t.ub !== undefined && len > t.ub) {
        throw new Error(`invalid ${name} length`);
      }
      let s = '';
      for (let i = 0; i < len; i++) {
        const c = br.read(t.charBits);
        if (t.alphabet) {
          if (c >= t.alphabet.length) {
            throw new Error(`invalid ${name}`);
          }
          s += t.alphabet[c];
        } else {
          s += String.fromCharCode(c);
        }
      }
      return s;
    }
    case 'seq': {
      const present = t.m.map((m) => (m[2] ? br.read(1) === 1 : true));
      const out: { [key: string]: FansValue } = {};
      t.m.forEach((m, i) => {
        if (present[i]) {
          out[m[0] as string] = decodeType(m[1] as string, br);
        }
      });
      return out;
    }
    case 'choice': {
      const idx = br.read(t.bits);
      const alt = t.m[idx];
      if (!alt) {
        throw new Error(`invalid ${name} choice ${idx}`);
      }
      return { [alt[0]]: decodeType(alt[1], br) };
    }
    case 'seqof': {
      const n = t.lb + br.read(t.lenBits);
      if (t.ub !== undefined && n > t.ub) {
        throw new Error(`invalid ${name} length`);
      }
      const out: FansValue[] = [];
      for (let i = 0; i < n; i++) {
        out.push(decodeType(t.of, br));
      }
      return out;
    }
    default:
      throw new Error(`cannot decode ${name}`);
  }
}

/** Enumeration names that are not plain camel case. */
const ENUM_TEXT: Record<string, string> = {
  at: 'AT',
  atorafter: 'AT OR AFTER',
  atorbefore: 'AT OR BEFORE',
  atorabove: 'AT OR ABOVE',
  atorbelow: 'AT OR BELOW',
  // Equipment status: asn1c put the ICAO letter in front of each name.
  aloranA: 'LORAN A',
  cloranC: 'LORAN C',
  ddme: 'DME',
  edecca: 'DECCA',
  fadf: 'ADF',
  ggnss: 'GNSS',
  hhfRTF: 'HF RTF',
  iinertialNavigation: 'INERTIAL NAVIGATION',
  lils: 'ILS',
  momega: 'OMEGA',
  ovor: 'VOR',
  pdoppler: 'DOPPLER',
  rrnavRouteEquipment: 'RNAV ROUTE EQUIPMENT',
  ttacan: 'TACAN',
  uuhfRTF: 'UHF RTF',
  vvhfRTF: 'VHF RTF',
  eitherSide: 'EITHER SIDE',
  northEast: 'NORTHEAST',
  northWest: 'NORTHWEST',
  southEast: 'SOUTHEAST',
  southWest: 'SOUTHWEST',
};

function enumText(v: string): string {
  return (
    ENUM_TEXT[v] ??
    v
      .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
      .replace(/-/g, ' ')
      .toUpperCase()
  );
}

function pad(n: number, w = 2): string {
  return String(n).padStart(w, '0');
}

function obj(v: FansValue): { [key: string]: FansValue } {
  return v as { [key: string]: FansValue };
}

/** The first format found along the alias chain. */
function formatOf(name: string): FansFormat | undefined {
  let t = typeOf(name);
  while (true) {
    if (t.fmt && (t.fmt.unit !== undefined || t.fmt.as)) {
      return t.fmt;
    }
    if (t.k !== 'alias') {
      return t.fmt;
    }
    t = typeOf(t.of);
  }
}

function labelOf(name: string): string | undefined {
  let t = typeOf(name);
  while (true) {
    if (t.fmt?.label) {
      return t.fmt.label;
    }
    if (t.k !== 'alias') {
      return undefined;
    }
    t = typeOf(t.of);
  }
}

function latLonText(v: FansValue, degKey: string, dirKey: string): string {
  const o = obj(v);
  const min = o.minutesLatLon as number | undefined;
  const dir = (o[dirKey] as string)[0].toUpperCase();
  const deg = o[degKey] as number;
  return min === undefined
    ? `${deg}°${dir}`
    : `${deg}°${(min / 10).toFixed(1)}'${dir}`;
}

/** Short text for an argument, used to fill the template brackets. */
export function fansText(name: string, v: FansValue): string {
  const { t } = resolve(name);
  const f = formatOf(name);
  if (name === 'FANSAltitudeFlightLevel') {
    return `FL${v}`;
  }
  if (f?.unit !== undefined && typeof v === 'number') {
    const n = (v * (f.scale ?? 1)).toFixed(f.decimals ?? 0);
    return f.unit === '' ? `M${n}` : `${n}${f.unit}`;
  }
  switch (f?.as) {
    case 'FANSTime':
      return `${pad(obj(v).hours as number)}:${pad(obj(v).minutes as number)}`;
    case 'FANSTimestamp':
      return `${pad(obj(v).hours as number)}:${pad(obj(v).minutes as number)}:${pad(obj(v).seconds as number)}`;
    case 'FANSLatitude':
      return latLonText(v, 'latitudeDegrees', 'latitudeDirection');
    case 'FANSLongitude':
      return latLonText(v, 'longitudeDegrees', 'longitudeDirection');
    case 'FANSBeaconCode':
      return (v as number[]).join('');
  }
  switch (t.k) {
    case 'int':
      return String(v);
    case 'bool':
      return v ? 'YES' : 'NO';
    case 'null':
      return '';
    case 'enum':
      return enumText(v as string);
    case 'str':
      return (v as string).trim();
    case 'choice': {
      const [alt, value] = Object.entries(obj(v))[0];
      const type = t.m.find((m) => m[0] === alt)![1];
      return fansText(type, value);
    }
    case 'seqof': {
      const parts = (v as FansValue[]).map((item) => fansText(t.of, item));
      return parts.join(isCompound(t.of) ? ', ' : ' ');
    }
    case 'seq': {
      const o = obj(v);
      const simple = t.m.filter((m) => m[2]).length <= 1 && t.m.length <= 4;
      const parts: string[] = [];
      for (const m of t.m) {
        const key = m[0] as string;
        if (!(key in o)) continue;
        const text = fansText(m[1] as string, o[key]);
        if (!text) continue;
        const label = labelOf(m[1] as string);
        parts.push(simple || !label ? text : `${label} ${text}`);
      }
      return parts.join(simple ? ' ' : ', ');
    }
  }
  return '';
}

function isCompound(name: string): boolean {
  const { t } = resolve(name);
  return (
    t.k === 'seq' && !(t.m.filter((m) => m[2]).length <= 1 && t.m.length <= 4)
  );
}

function snake(s: string): string {
  return s
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
    .replace(/-/g, '_')
    .toLowerCase();
}

function scaled(name: string, v: number): number {
  const f = formatOf(name);
  const n = v * (f?.scale ?? 1);
  return f?.decimals !== undefined ? Number(n.toFixed(f.decimals)) : n;
}

function latLon(v: FansValue): { lat: number; lon: number } {
  const o = obj(v);
  const part = (p: FansValue, deg: string, dir: string) => {
    const x = obj(p);
    const d = (x[deg] as number) + ((x.minutesLatLon as number) ?? 0) / 600;
    return Number(
      ((x[dir] === 'south' || x[dir] === 'west' ? -1 : 1) * d).toFixed(5),
    );
  };
  return {
    lat: part(o.latitude, 'latitudeDegrees', 'latitudeDirection'),
    lon: part(o.longitude, 'longitudeDegrees', 'longitudeDirection'),
  };
}

const ALTITUDE: Record<string, (v: number) => Record<string, unknown>> = {
  altitudeQNH: (v) => ({ ft: v * 10 }),
  altitudeQNHMeters: (v) => ({ m: v }),
  altitudeQFE: (v) => ({ ft: v * 10, qfe: true }),
  altitudeQFEMeters: (v) => ({ m: v, qfe: true }),
  altitudeGNSSFeet: (v) => ({ ft: v, gnss: true }),
  altitudeGNSSMeters: (v) => ({ m: v, gnss: true }),
  altitudeFlightLevel: (v) => ({ fl: v }),
  altitudeFlightLevelMetric: (v) => ({ m: v * 10, metric_fl: true }),
};

const SPEED: Record<string, (v: number) => Record<string, unknown>> = {
  speedIndicated: (v) => ({ kt: v * 10 }),
  speedIndicatedMetric: (v) => ({ kmh: v * 10 }),
  speedTrue: (v) => ({ kt: v * 10, true_airspeed: true }),
  speedTrueMetric: (v) => ({ kmh: v * 10, true_airspeed: true }),
  speedGround: (v) => ({ kt: v * 10, ground: true }),
  speedGroundMetric: (v) => ({ kmh: v * 10, ground: true }),
  speedMach: (v) => ({ mach: v / 100 }),
  speedMachLarge: (v) => ({ mach: v / 100 }),
};

type Obj = Record<string, unknown>;

/** A fix (with its coordinates when sent) and a bearing. */
function placeBearing(v: FansValue): Obj {
  const o = obj(v);
  return {
    fix: (o.fixName as string).trim(),
    ...(o.latitudeLongitude !== undefined ? latLon(o.latitudeLongitude) : {}),
    ...(fansValue('FANSDegrees', o.degrees) as Obj),
  };
}

/** `31L` style: the direction and L/R/C. */
function runway(v: FansValue): string {
  const o = obj(v);
  const config: Record<string, string> = {
    left: 'L',
    right: 'R',
    center: 'C',
  };
  return (
    String(o.runwayDirection).padStart(2, '0') +
    (config[o.runwayConfiguration as string] ?? '')
  );
}

function procedure(v: FansValue): Obj {
  const o = obj(v);
  const out: Obj = { name: (o.procedure as string).trim() };
  if (o.procedureTransition !== undefined) {
    out.transition = (o.procedureTransition as string).trim();
  }
  return out;
}

/**
 * One element of a route: `{fix}` (plus lat/lon when sent), `{lat, lon}`,
 * `{fix, deg, nm}`, `{place_bearings: [{fix, deg}, {fix, deg}]}`,
 * `{airway}` or `{track, points: [{lat, lon}]}`.
 */
function routeItem(v: FansValue): Obj {
  const [alt, x] = Object.entries(obj(v))[0];
  const o = obj(x);
  switch (alt) {
    case 'publishedIdentifier':
      return {
        fix: (o.fixName as string).trim(),
        ...(o.latitudeLongitude !== undefined
          ? latLon(o.latitudeLongitude)
          : {}),
      };
    case 'latitudeLongitude':
      return latLon(x);
    case 'placeBearingPlaceBearing':
      return { place_bearings: (x as FansValue[]).map(placeBearing) };
    case 'placeBearingDistance':
      return {
        ...placeBearing(x),
        ...(fansValue('FANSDistance', o.distance) as Obj),
      };
    case 'airwayIdentifier':
      return { airway: (x as string).trim() };
    case 'trackDetail':
      return {
        track: (o.trackName as string).trim(),
        points: (o['latitudeLongitude-seqOf'] as FansValue[]).map(latLon),
      };
  }
  const type = (
    resolve('FANSRouteInformation').t as Extract<FansType, { k: 'choice' }>
  ).m.find((m) => m[0] === alt)![1];
  return { [snake(alt)]: fansValue(type, x) };
}

/**
 * The route-plans shape of a `[routeclearance]`: airports, runways,
 * procedures, airway intercept, the route items and the clearance as text.
 * Absent parts are left out.
 */
function routeClearance(v: FansValue): Obj {
  const o = obj(v);
  const out: Obj = {};
  const text = (key: string, as: string) => {
    if (o[key] !== undefined) out[as] = (o[key] as string).trim();
  };
  text('airportDeparture', 'departure_airport');
  text('airportDestination', 'destination_airport');
  text('airwayIntercept', 'airway_intercept');
  if (o.runwayDeparture !== undefined)
    out.departure_runway = runway(o.runwayDeparture);
  if (o.runwayArrival !== undefined)
    out.arrival_runway = runway(o.runwayArrival);
  if (o.procedureDeparture !== undefined)
    out.departure_procedure = procedure(o.procedureDeparture);
  if (o.procedureApproach !== undefined)
    out.approach_procedure = procedure(o.procedureApproach);
  if (o.procedureArrival !== undefined)
    out.arrival_procedure = procedure(o.procedureArrival);
  if (o['routeinformation-seqOf'] !== undefined) {
    out.route = (o['routeinformation-seqOf'] as FansValue[]).map(routeItem);
  }
  if (o.routeInformationAdditional !== undefined) {
    out.additional = fansValue(
      'FANSRouteInformationAdditional',
      o.routeInformationAdditional,
    );
  }
  out.text = fansText('FANSRouteClearance', v);
  return out;
}

/** Structured value of an argument (see the shared CPDLC structure). */
export function fansValue(name: string, v: FansValue): unknown {
  const r = resolve(name);
  const t = r.t;
  if (r.name === 'FANSRouteClearance') {
    return routeClearance(v);
  }
  if (r.name === 'FANSAltitude') {
    const [alt, x] = Object.entries(obj(v))[0];
    return ALTITUDE[alt](x as number);
  }
  if (r.name === 'FANSSpeed') {
    const [alt, x] = Object.entries(obj(v))[0];
    return SPEED[alt](x as number);
  }
  // A speed or frequency typed directly (a position report's ground speed,
  // a departure frequency) has the same shape as one chosen in a CHOICE.
  if (r.name.startsWith('FANSSpeed') && r.name.slice(5, 6) === 'S') {
    const alt = 's' + r.name.slice(6);
    if (SPEED[alt]) return SPEED[alt](v as number);
  }
  if (r.name === 'FANSFrequencyhf') return { khz: v };
  if (r.name === 'FANSFrequencyvhf' || r.name === 'FANSFrequencyuhf') {
    return { mhz: (v as number) / 1000 };
  }
  if (r.name === 'FANSLatitudeLongitude') {
    return latLon(v);
  }
  if (r.name === 'FANSTime' || r.name === 'FANSRemainingFuel') {
    return { hh: obj(v).hours, mm: obj(v).minutes };
  }
  if (r.name === 'FANSPosition') {
    const [alt, x] = Object.entries(obj(v))[0];
    if (alt === 'fixName') return { fix: (x as string).trim() };
    if (alt === 'navaid' || alt === 'airport')
      return { [alt]: (x as string).trim() };
    const type = (t as Extract<FansType, { k: 'choice' }>).m.find(
      (m) => m[0] === alt,
    )![1];
    const inner = fansValue(type, x) as Record<string, unknown>;
    if (alt === 'placeBearingDistance') {
      const { fix_name, latitude_longitude, degrees, distance } = inner;
      return {
        fix: fix_name,
        ...(latitude_longitude as object),
        ...(degrees as object),
        ...(distance as object),
      };
    }
    return inner;
  }
  if (r.name === 'FANSDegrees') {
    const [alt, x] = Object.entries(obj(v))[0];
    return alt === 'degreesTrue' ? { deg: x, true: true } : { deg: x };
  }
  if (r.name === 'FANSDistance' || r.name === 'FANSLegDistance') {
    const [alt, x] = Object.entries(obj(v))[0];
    const type = (t as Extract<FansType, { k: 'choice' }>).m.find(
      (m) => m[0] === alt,
    )![1];
    const n = scaled(type, x as number);
    return /km|metric/i.test(alt) ? { km: n } : { nm: n };
  }
  if (r.name === 'FANSWindSpeed') {
    const [alt, x] = Object.entries(obj(v))[0];
    return alt === 'windSpeedMetric' ? { kmh: x } : { kt: x };
  }
  if (r.name === 'FANSBeaconCode') {
    return (v as number[]).join('');
  }
  if (r.name === 'FANSFrequency') {
    const [alt, x] = Object.entries(obj(v))[0];
    if (alt === 'frequencyhf') return { khz: x };
    if (alt === 'frequencysatchannel') return { satchannel: x };
    return { mhz: (x as number) / 1000 };
  }
  if (r.name === 'FANSICAOUnitName') {
    const o = obj(v);
    const [, facility] = Object.entries(
      obj(o.iCAOFacilityIdentification ?? Object.values(o)[0]),
    )[0];
    return {
      facility: (facility as string).trim(),
      function: o.iCAOFacilityFunction ?? Object.values(o)[1],
    };
  }
  switch (t.k) {
    case 'int':
      return scaled(name, v as number);
    case 'str':
      return r.name === 'FANSFreeText' ? v : (v as string).trim();
    case 'choice': {
      const [alt, x] = Object.entries(obj(v))[0];
      const type = t.m.find((m) => m[0] === alt)![1];
      const inner = fansValue(type, x);
      // Position and similar choices: name the alternative.
      if (
        inner !== null &&
        typeof inner === 'object' &&
        !Array.isArray(inner)
      ) {
        return inner;
      }
      return { [snake(alt)]: inner };
    }
    case 'seqof':
      return (v as FansValue[]).map((x) => fansValue(t.of, x));
    case 'seq': {
      const o = obj(v);
      const out: Record<string, unknown> = {};
      for (const m of t.m) {
        const key = m[0] as string;
        if (key in o) {
          out[RENAME[key] ?? snake(key)] = fansValue(m[1] as string, o[key]);
        }
      }
      return out;
    }
    default:
      return v;
  }
}

/** Clearer names for some run-together ASN.1 member names. */
const RENAME: Record<string, string> = {
  positioncurrent: 'position',
  timeatpositioncurrent: 'time',
  fixnext: 'next_fix',
  timeetaatfixnext: 'next_fix_eta',
  fixnextplusone: 'next_next_fix',
  timeetadestination: 'destination_eta',
  speedground: 'ground_speed',
  'routeinformation-seqOf': 'route',
  'latitudeLongitude-seqOf': 'points',
  aTWalongtrackwaypointsequence: 'along_track_waypoints',
  rTArequiredtimearrivalsequenc: 'required_arrival_times',
};

const BRACKET_KEYS: Record<string, string> = {
  icaounitname: 'unit_name',
  routeclearance: 'route_clearance',
  distanceoffset: 'distance_offset',
  verticalrate: 'vertical_rate',
  procedurename: 'procedure_name',
  freetext: 'free_text',
  icaofacilitydesignation: 'facility_designation',
  tofrom: 'to_from',
  errorinformation: 'error_information',
  beaconcode: 'beacon_code',
  atiscode: 'atis_code',
  versionnumber: 'version_number',
  remainingsouls: 'remaining_souls',
  remainingfuel: 'remaining_fuel',
  predepartureclearance: 'predeparture_clearance',
  positionreport: 'position_report',
  legtype: 'leg_type',
  tp4table: 'tp4_table',
};

type Arg = { type: string; value: FansValue };

/**
 * The members of a SEQUENCE, with a member that is a SEQUENCE OF expanded
 * into its items (`CROSS [position] BETWEEN [time] AND [time]` is a position
 * and a SEQUENCE OF two times).
 */
function expandedMembers(type: string, v: FansValue): Arg[] {
  const r = resolve(type);
  if (r.t.k !== 'seq') return [];
  const o = obj(v);
  const out: Arg[] = [];
  for (const m of r.t.m) {
    const key = m[0] as string;
    const t = resolve(m[1] as string).t;
    if (t.k === 'seqof' && o[key] !== undefined) {
      for (const x of o[key] as FansValue[]) out.push({ type: t.of, value: x });
    } else {
      out.push({ type: m[1] as string, value: o[key] });
    }
  }
  return out;
}

/** Splits an element's value into the arguments its template names. */
function elementArgs(type: string, v: FansValue, count: number): Arg[] {
  if (count === 0) return [];
  const r = resolve(type);
  if (count > 1 && r.t.k === 'seq') {
    if (r.t.m.length === count) {
      const o = obj(v);
      return r.t.m.map((m) => ({
        type: m[1] as string,
        value: o[m[0] as string],
      }));
    }
    const expanded = expandedMembers(type, v);
    if (expanded.length === count) return expanded;
  }
  if (count > 1 && r.t.k === 'seqof' && (v as FansValue[]).length === count) {
    const of = r.t.of;
    return (v as FansValue[]).map((x) => ({ type: of, value: x }));
  }
  return [{ type, value: v }];
}

function element(
  choiceType: 'FANSATCUplinkMsgElementId' | 'FANSATCDownlinkMsgElementId',
  v: FansValue,
): CpdlcElement {
  const t = typeOf(choiceType) as Extract<FansType, { k: 'choice' }>;
  const [tag, value] = Object.entries(obj(v))[0];
  const argType = t.m.find((m) => m[0] === tag)![1];
  const label = (SCHEMA.labels[tag] ?? tag).replace(/\]\[/g, '] [');
  const brackets = [...label.matchAll(/\[([a-z0-9]*)\]/g)].map((m) => m[1]);
  const args = elementArgs(argType, value, brackets.length);
  const values: Record<string, unknown> = {};
  // The template's spacing is collapsed; argument text (free text) is kept
  // as sent.
  const parts = label.split(/\[[a-z0-9]*\]/);
  let text = '';
  let literal = '';
  parts.forEach((part, i) => {
    literal += part;
    if (i === parts.length - 1) return;
    const arg = args[i];
    if (!arg || arg.value === undefined) return;
    const base = BRACKET_KEYS[brackets[i]] ?? (brackets[i] || 'value');
    let key = base;
    for (let n = 2; key in values; n++) key = `${base}_${n}`;
    values[key] = fansValue(arg.type, arg.value);
    const argText = fansText(arg.type, arg.value);
    if (argText === '') return;
    text += literal.replace(/\s+/g, ' ') + argText;
    literal = '';
  });
  text = (text + literal.replace(/\s+/g, ' ')).trim();
  const id = tag.match(/^([ud]M\d+)/)![1].toUpperCase();
  return { id, tag, label, text, values };
}

/**
 * Decodes a FANS-1/A ATC message (ARINC 622 payload without the CRC).
 * Returns undefined when not even the header and first element decode.
 */
export function decodeFansCpdlc(
  bytes: Uint8Array,
  direction: 'uplink' | 'downlink',
  onError?: (error: unknown) => void,
): CpdlcMessage | undefined {
  const up = direction === 'uplink';
  const elementType = up
    ? 'FANSATCUplinkMsgElementId'
    : 'FANSATCDownlinkMsgElementId';
  const messageType = up ? 'FANSATCUplinkMessage' : 'FANSATCDownlinkMessage';
  const msg = typeOf(messageType) as Extract<FansType, { k: 'seq' }>;
  // A regenerated schema must keep header, first element, further elements.
  if (
    msg.m.length !== 3 ||
    msg.m[0][0] !== 'aTCMessageheader' ||
    !(msg.m[2][0] as string).endsWith('seqOf')
  ) {
    throw new Error(`unexpected ${messageType} layout`);
  }
  const br = new BitReader(bytes);
  const result: CpdlcMessage = {
    direction,
    elements: [],
    text: '',
    complete: false,
  };
  try {
    const hasMore = br.read(1) === 1;
    const header = obj(decodeType(msg.m[0][1] as string, br));
    result.min = header.msgIdentificationNumber as number;
    if (header.msgReferenceNumber !== undefined) {
      result.mrn = header.msgReferenceNumber as number;
    }
    if (header.timestamp) {
      result.timestamp = fansText('FANSTimestamp', header.timestamp);
    }
    result.elements.push(element(elementType, decodeType(elementType, br)));
    if (hasMore) {
      for (const e of decodeType(msg.m[2][1] as string, br) as FansValue[]) {
        result.elements.push(element(elementType, e));
      }
    }
    // Unaligned PER pads to a whole octet only.
    result.complete = br.remaining() < 8 && br.remainingBitsAreZero();
  } catch (e) {
    onError?.(e);
    if (result.elements.length === 0) {
      return undefined;
    }
  }
  result.text = result.elements.map((e) => e.text).join(', ');
  return result;
}
