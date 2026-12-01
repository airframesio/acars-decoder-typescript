/**
 * FANS-1/A ADS-C (ARINC 745) message decoding, ported from libacars
 * `adsc.c` (same output as xng `adsc.rs`; both are tested against the same
 * fixtures).
 *
 * A message is a sequence of tagged groups of big-endian bit fields.
 * Downlinks (reports from the aircraft) and uplinks (contract requests from
 * the ground) use overlapping tag numbers with different meanings, so the
 * direction matters.
 */

class BitReader {
  private pos = 0;
  constructor(private readonly data: Uint8Array) {}

  /** Read `n` bits (n <= 32), MSB first; undefined when the data ends. */
  read(n: number): number | undefined {
    if (this.pos + n > this.data.length * 8) {
      return undefined;
    }
    let v = 0;
    for (let i = 0; i < n; i++) {
      const bit = (this.data[this.pos >> 3] >> (7 - (this.pos & 7))) & 1;
      v = v * 2 + bit;
      this.pos++;
    }
    return v;
  }
}

function signExtend(v: number, n: number): number {
  return v >= 2 ** (n - 1) ? v - 2 ** n : v;
}

// Scaling, exactly as libacars.
const coordinate = (v: number) =>
  (signExtend(v, 21) * (180 - 90 / 2 ** 19)) / 0xfffff;
const altitudeFt = (v: number) => signExtend(v, 16) * 4;
const timestampS = (v: number) => v * 0.125;
const speed = (v: number) => v / 2;
const vertSpeedFpm = (v: number) => signExtend(v, 12) * 16;
const distanceNm = (v: number) => v / 8;
function headingDeg(v: number): number {
  const h = (signExtend(v, 12) * (180 - 90 / 2 ** 10)) / 0x7ff;
  return h < 0 ? h + 360 : h;
}
function windDirDeg(v: number): number {
  const d = (signExtend(v, 9) * (180 - 90 / 2 ** 7)) / 0xff;
  return d < 0 ? d + 360 : d;
}
const temperatureC = (v: number) =>
  (signExtend(v, 12) * (512 - 256 / 2 ** 10)) / 0x7ff;

export type AdscReportKind =
  | 'basic'
  | 'emergency'
  | 'lateral_deviation_change'
  | 'vertical_rate_change'
  | 'altitude_range'
  | 'waypoint_change';

export interface AdscBasicReport {
  tag: 'report';
  kind: AdscReportKind;
  lat: number;
  lon: number;
  alt_ft: number;
  /** Seconds past the hour. */
  timestamp_s: number;
  /** Figure of merit, 0..7 (7 = position accuracy better than 0.05 nm). */
  accuracy: number;
  nav_redundancy_ok: boolean;
  tcas_ok: boolean;
}

export type AdscContractKind = 'periodic' | 'event' | 'emergency_periodic';

export type AdscRequestGroup =
  | { request: 'lateral_deviation_threshold'; nm: number }
  | { request: 'reporting_interval'; seconds: number }
  | { request: 'flight_id_modulus'; every_n: number }
  | { request: 'predicted_route_modulus'; every_n: number }
  | { request: 'earth_ref_modulus'; every_n: number }
  | { request: 'air_ref_modulus'; every_n: number }
  | { request: 'meteo_modulus'; every_n: number }
  | { request: 'airframe_id_modulus'; every_n: number }
  | { request: 'vertical_speed_threshold'; fpm: number }
  | { request: 'altitude_range'; ceiling_ft: number; floor_ft: number }
  | { request: 'report_waypoint_changes' }
  | AdscAircraftIntentRequest;

export interface AdscAircraftIntentRequest {
  request: 'aircraft_intent';
  modulus: number;
  projection_time_min: number;
}

export interface AdscNoncomplianceGroup {
  tag: number;
  unrecognized: boolean;
  group_unavailable: boolean;
  params: number[];
}

export interface AdscNack {
  tag: 'nack';
  contract: number;
  reason: number;
  reason_text: string;
  ext: number | null;
}

export interface AdscPredictedRoute {
  tag: 'predicted_route';
  next_lat: number;
  next_lon: number;
  next_alt_ft: number;
  /** Seconds from the report time to the next waypoint. */
  next_eta_s: number;
  next_next_lat: number;
  next_next_lon: number;
  next_next_alt_ft: number;
}

export interface AdscEarthReference {
  tag: 'earth_ref';
  true_track_valid: boolean;
  true_track_deg: number;
  ground_speed_kt: number;
  vert_speed_fpm: number;
}

export interface AdscAirReference {
  tag: 'air_ref';
  true_heading_valid: boolean;
  true_heading_deg: number;
  mach: number;
  vert_speed_fpm: number;
}

export interface AdscMeteo {
  tag: 'meteo';
  wind_speed_kt: number;
  wind_dir_valid: boolean;
  wind_dir_deg: number;
  temperature_c: number;
}

export interface AdscIntermediateProjection {
  tag: 'intermediate_projection';
  distance_nm: number;
  true_track_valid: boolean;
  true_track_deg: number;
  alt_ft: number;
  eta_s: number;
}

export interface AdscFixedProjection {
  tag: 'fixed_projection';
  lat: number;
  lon: number;
  alt_ft: number;
  eta_s: number;
}

export interface AdscContractRequest {
  tag: 'contract_request';
  kind: AdscContractKind;
  contract: number;
  groups: AdscRequestGroup[];
}

export type AdscTag =
  | { tag: 'ack'; contract: number }
  | AdscNack
  | { tag: 'noncompliance'; contract: number; groups: AdscNoncomplianceGroup[] }
  | { tag: 'cancel_emergency' }
  | AdscBasicReport
  | { tag: 'flight_id'; id: string }
  | AdscPredictedRoute
  | AdscEarthReference
  | AdscAirReference
  | AdscMeteo
  | { tag: 'airframe_id'; icao: string }
  | AdscIntermediateProjection
  | AdscFixedProjection
  | { tag: 'disconnect_reason'; code: number; text: string }
  | { tag: 'cancel_all_contracts' }
  | { tag: 'cancel_contract'; contract: number }
  | { tag: 'uplink_cancel_emergency'; contract: number }
  | AdscContractRequest;

export interface AdscMessage {
  tags: AdscTag[];
  /** True when an unknown or short group stopped decoding early. */
  err: boolean;
}

const NACK_REASONS = [
  'unknown',
  'Duplicate group tag',
  'Duplicate reporting interval tag',
  'Event contract request with no data',
  'Improper operational mode tag',
  'Cancel request of a contract which does not exist',
  'Requested contract already exists',
  'Undefined contract request tag',
  'Undefined error',
  'Not enough data in request',
  'Invalid altitude range: low limit >= high limit',
  'Vertical speed threshold is 0',
  'Aircraft intent projection time is 0',
  'Lateral deviation threshold is 0',
];

const DISCONNECT_REASONS: Record<number, string> = {
  0: 'reason not specified',
  1: 'congestion',
  2: 'application not available',
  8: 'normal disconnect',
};

/** Byte cursor: `take` consumes a group, undefined when too short. */
class Cursor {
  constructor(
    private buf: Uint8Array,
    public pos = 0,
  ) {}
  get done() {
    return this.pos >= this.buf.length;
  }
  next(): number {
    return this.buf[this.pos++];
  }
  peek(): number {
    return this.buf[this.pos];
  }
  take(n: number): Uint8Array | undefined {
    if (this.pos + n > this.buf.length) return undefined;
    const out = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
}

function basicReport(
  b: Uint8Array | undefined,
  kind: AdscReportKind,
): AdscTag | undefined {
  if (!b) return undefined;
  const r = new BitReader(b);
  const lat = coordinate(r.read(21)!);
  const lon = coordinate(r.read(21)!);
  const alt = altitudeFt(r.read(16)!);
  const ts = timestampS(r.read(15)!);
  const flags = r.read(7)!;
  return {
    tag: 'report',
    kind,
    lat,
    lon,
    alt_ft: alt,
    timestamp_s: ts,
    accuracy: (flags >> 1) & 7,
    nav_redundancy_ok: (flags & 1) === 1,
    tcas_ok: ((flags >> 4) & 1) === 1,
  };
}

function flightId(b: Uint8Array): AdscTag {
  const r = new BitReader(b);
  let id = '';
  for (let i = 0; i < 8; i++) {
    let c = r.read(6)!;
    if ((c & 0x20) === 0) c += 0x40;
    id += String.fromCharCode(c);
  }
  return { tag: 'flight_id', id: id.trimEnd() };
}

function noncompliance(c: Cursor): AdscTag | undefined {
  const hdr = c.take(2);
  if (!hdr) return undefined;
  const groups: AdscNoncomplianceGroup[] = [];
  for (let i = 0; i < hdr[1]; i++) {
    const g = c.take(2);
    if (!g) return undefined;
    const unrecognized = (g[1] & 0x80) !== 0;
    const groupUnavailable = (g[1] & 0x40) !== 0;
    const params: number[] = [];
    if (!unrecognized && !groupUnavailable) {
      const cnt = g[1] & 0x0f;
      const packed = c.take(Math.ceil(cnt / 2));
      if (!packed) return undefined;
      for (let j = 0; j < cnt; j++) {
        params.push((packed[j >> 1] >> (((j + 1) % 2) * 4)) & 0xf);
      }
    }
    groups.push({
      tag: g[0],
      unrecognized,
      group_unavailable: groupUnavailable,
      params,
    });
  }
  return { tag: 'noncompliance', contract: hdr[0], groups };
}

function downlinkTag(tag: number, c: Cursor): AdscTag | undefined {
  let b: Uint8Array | undefined;
  switch (tag) {
    case 3:
      b = c.take(1);
      return b && { tag: 'ack', contract: b[0] };
    case 4: {
      b = c.take(2);
      if (!b || b[1] > 13) return undefined;
      let ext: number | null = null;
      if (b[1] === 1 || b[1] === 2 || b[1] === 7) {
        const e = c.take(1);
        if (!e) return undefined;
        ext = e[0];
      }
      return {
        tag: 'nack',
        contract: b[0],
        reason: b[1],
        reason_text: NACK_REASONS[b[1]],
        ext,
      };
    }
    case 5:
      return noncompliance(c);
    case 6:
      return { tag: 'cancel_emergency' };
    case 7:
      return basicReport(c.take(10), 'basic');
    case 9:
      return basicReport(c.take(10), 'emergency');
    case 10:
      return basicReport(c.take(10), 'lateral_deviation_change');
    case 12:
      b = c.take(6);
      return b && flightId(b);
    case 13: {
      b = c.take(17);
      if (!b) return undefined;
      const r = new BitReader(b);
      return {
        tag: 'predicted_route',
        next_lat: coordinate(r.read(21)!),
        next_lon: coordinate(r.read(21)!),
        next_alt_ft: altitudeFt(r.read(16)!),
        next_eta_s: r.read(14)!,
        next_next_lat: coordinate(r.read(21)!),
        next_next_lon: coordinate(r.read(21)!),
        next_next_alt_ft: altitudeFt(r.read(16)!),
      };
    }
    case 14:
    case 15: {
      b = c.take(5);
      if (!b) return undefined;
      const r = new BitReader(b);
      const valid = r.read(1) === 0;
      const angle = headingDeg(r.read(12)!);
      const spd = speed(r.read(13)!);
      const vs = vertSpeedFpm(r.read(12)!);
      if (tag === 14) {
        return {
          tag: 'earth_ref',
          true_track_valid: valid,
          true_track_deg: angle,
          ground_speed_kt: spd,
          vert_speed_fpm: vs,
        };
      }
      return {
        tag: 'air_ref',
        true_heading_valid: valid,
        true_heading_deg: angle,
        mach: spd / 1000,
        vert_speed_fpm: vs,
      };
    }
    case 16: {
      b = c.take(4);
      if (!b) return undefined;
      const r = new BitReader(b);
      const ws = speed(r.read(9)!);
      const dirValid = r.read(1) === 0;
      return {
        tag: 'meteo',
        wind_speed_kt: ws,
        wind_dir_valid: dirValid,
        wind_dir_deg: windDirDeg(r.read(9)!),
        temperature_c: temperatureC(r.read(12)!),
      };
    }
    case 17:
      b = c.take(3);
      return (
        b && {
          tag: 'airframe_id',
          icao: Array.from(b, (x) =>
            x.toString(16).toUpperCase().padStart(2, '0'),
          ).join(''),
        }
      );
    case 18:
      return basicReport(c.take(10), 'vertical_rate_change');
    case 19:
      return basicReport(c.take(10), 'altitude_range');
    case 20:
      return basicReport(c.take(10), 'waypoint_change');
    case 22: {
      b = c.take(8);
      if (!b) return undefined;
      const r = new BitReader(b);
      const d = distanceNm(r.read(16)!);
      const valid = r.read(1) === 0;
      return {
        tag: 'intermediate_projection',
        distance_nm: d,
        true_track_valid: valid,
        true_track_deg: headingDeg(r.read(12)!),
        alt_ft: altitudeFt(r.read(16)!),
        eta_s: r.read(14)!,
      };
    }
    case 23: {
      b = c.take(9);
      if (!b) return undefined;
      const r = new BitReader(b);
      return {
        tag: 'fixed_projection',
        lat: coordinate(r.read(21)!),
        lon: coordinate(r.read(21)!),
        alt_ft: altitudeFt(r.read(16)!),
        eta_s: r.read(14)!,
      };
    }
    default:
      return undefined;
  }
}

const REPORTING_INTERVAL_SCALE = [0, 1, 8, 64];

const MODULUS_REQUESTS = [
  'flight_id_modulus',
  'predicted_route_modulus',
  'earth_ref_modulus',
  'air_ref_modulus',
  'meteo_modulus',
  'airframe_id_modulus',
] as const;

function requestGroup(tag: number, c: Cursor): AdscRequestGroup | undefined {
  if (tag === 20) {
    return { request: 'report_waypoint_changes' };
  }
  if (tag === 19) {
    const b = c.take(4);
    if (!b) return undefined;
    return {
      request: 'altitude_range',
      ceiling_ft: altitudeFt((b[0] << 8) | b[1]),
      floor_ft: altitudeFt((b[2] << 8) | b[3]),
    };
  }
  if (tag === 21) {
    const b = c.take(2);
    if (!b) return undefined;
    return {
      request: 'aircraft_intent',
      modulus: b[0],
      projection_time_min: b[1],
    };
  }
  if (tag < 10 || tag > 18) {
    return undefined;
  }
  const b = c.take(1);
  if (!b) return undefined;
  const x = b[0];
  if (tag === 10) {
    return { request: 'lateral_deviation_threshold', nm: x / 8 };
  }
  if (tag === 11) {
    const seconds = REPORTING_INTERVAL_SCALE[x >> 6] * ((x & 0x3f) + 1);
    return { request: 'reporting_interval', seconds };
  }
  if (tag === 18) {
    return { request: 'vertical_speed_threshold', fpm: signExtend(x, 8) * 64 };
  }
  return { request: MODULUS_REQUESTS[tag - 12], every_n: x };
}

/** Nested groups of a contract request; an unknown tag starts the next request. */
function requestGroups(c: Cursor): AdscRequestGroup[] {
  const groups: AdscRequestGroup[] = [];
  while (!c.done) {
    const start = c.pos;
    const tag = c.next();
    const g = requestGroup(tag, c);
    if (!g) {
      c.pos = start;
      break;
    }
    groups.push(g);
  }
  return groups;
}

function uplinkTag(tag: number, c: Cursor): AdscTag | undefined {
  let b: Uint8Array | undefined;
  switch (tag) {
    case 1:
      return { tag: 'cancel_all_contracts' };
    case 2:
      b = c.take(1);
      return b && { tag: 'cancel_contract', contract: b[0] };
    case 6:
      b = c.take(1);
      return b && { tag: 'uplink_cancel_emergency', contract: b[0] };
    case 7:
    case 8:
    case 9: {
      b = c.take(1);
      if (!b) return undefined;
      const kind: AdscContractKind =
        tag === 7 ? 'periodic' : tag === 8 ? 'event' : 'emergency_periodic';
      return {
        tag: 'contract_request',
        kind,
        contract: b[0],
        groups: requestGroups(c),
      };
    }
    default:
      return undefined;
  }
}

export class Adsc {
  /**
   * Decode an ADS-C payload (CRC removed). `downlink` is true for reports
   * from the aircraft; `disconnect` marks the `DIS` IMI (one reason byte).
   */
  static parse(
    payload: Uint8Array,
    downlink: boolean,
    disconnect = false,
  ): AdscMessage {
    return Adsc.parseCounted(payload, downlink, disconnect).message;
  }

  /**
   * Like `parse`, plus `consumed`: how many payload bytes the groups that
   * decoded used (the byte of a group that failed is not counted).
   */
  static parseCounted(
    payload: Uint8Array,
    downlink: boolean,
    disconnect = false,
  ): { message: AdscMessage; consumed: number } {
    const msg: AdscMessage = { tags: [], err: false };
    if (disconnect) {
      if (payload.length === 0) {
        msg.err = true;
        return { message: msg, consumed: 0 };
      }
      const code = payload[0] >> 4;
      msg.tags.push({
        tag: 'disconnect_reason',
        code,
        text: DISCONNECT_REASONS[code] ?? 'unknown',
      });
      return { message: msg, consumed: 1 };
    }
    const c = new Cursor(payload);
    let consumed = 0;
    while (!c.done) {
      const tag = c.next();
      const t = downlink ? downlinkTag(tag, c) : uplinkTag(tag, c);
      if (!t) {
        msg.err = true;
        break;
      }
      msg.tags.push(t);
      consumed = c.pos;
    }
    return { message: msg, consumed };
  }

  /**
   * Decode a payload whose direction is not known (label H1). Tags 6, 7 and
   * 9 exist both ways, and any 11 bytes starting with 7 read as a downlink
   * basic report, so the direction is the one whose groups account for more
   * of the payload: a side that decodes it all wins; when both do, the
   * uplink (every byte had to be a known group, while a basic report only
   * needs the right length); when neither does, the one that used more
   * bytes, the downlink on a tie.
   */
  static parseEitherDirection(payload: Uint8Array): {
    message: AdscMessage;
    downlink: boolean;
    consumed: number;
  } {
    const down = Adsc.parseCounted(payload, true);
    const up = Adsc.parseCounted(payload, false);
    let downlink: boolean;
    if (down.message.err !== up.message.err) {
      downlink = !down.message.err;
    } else if (!down.message.err) {
      downlink = false;
    } else {
      downlink = down.consumed >= up.consumed;
    }
    const pick = downlink ? down : up;
    return { message: pick.message, downlink, consumed: pick.consumed };
  }
}
