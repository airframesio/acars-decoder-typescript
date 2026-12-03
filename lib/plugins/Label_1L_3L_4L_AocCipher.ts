import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  decodeAocCipher,
  AocCipherDecoded,
  AocCipherDownlinkHeader,
} from '../utils/aoc_cipher';
import { ResultFormatter } from '../utils/result_formatter';

// Downlink types whose layout is read below; others are decoded to text and left in `remaining`.
const DOWNLINK_TYPES: Record<string, string> = {
  '201': 'Free Text',
  '203': 'ETA Report',
  '204': 'ETA Report',
  '209': 'Position Report',
  '214': 'Airport List',
  '216': 'Airport List',
  '220': 'Free Text',
  '226': 'ETA Report',
  '234': 'Progress Report',
  '251': 'Flight Event',
  '252': 'Flight Event',
  '253': 'Flight Event',
  '254': 'Flight Event',
  '255': 'Flight Event',
  '256': 'Flight Event',
  '257': 'Flight Event',
  '258': 'Flight Event',
  '259': 'Flight Event',
  '266': 'Position Report',
  '273': 'Stand Report',
  '281': 'Free Text',
  '297': 'Stand Report',
};

const FLIGHT = '[A-Z][A-Z0-9]\\d{1,4}[A-Z]?';
const FLIGHT_TIME_RE = new RegExp(`^(${FLIGHT}) *,([A-Z]{4}),(\\d{4}|\\d{6})$`);
const BARE_TIME_RE = /^(\d{4}|\d{6})$/;
const AIRPORT_LIST_RE = /^(?:[A-Z]{4})?(?:,(?:[A-Z]{4})?)*$/;
const FREE_TEXT_ADDRESS_RE = /^[A-Z][A-Z0-9]{3,7}$/;

// Plain forms that come without the cipher header.
const ACK_RE = /^(\d{5})1AD(\d{3})(,[\s\S]*)?$/;
const COMMAND_RE = /^(\d{3})00001([A-Z]{2})\/([^\r\n]*)$/;
const FIELDS_RE = /^([0-9A-F]{7})1(\d{3}\/[^\r\n]*)$/;
const WEATHER_RE =
  /\b(?:METAR|TAF|NOSIG|TEMPO|BECMG|CAVOK|Q[01]\d{3}|\d{5}KT|RWY \d{2}[LRC]? COND|(?:FEW|SCT|BKN|OVC)\d{3})\b/;

/**
 * Airline operations (AOC) messages from the Lufthansa group, Austrian, Eurowings, Air Dolomiti, German Air
 * Force): 1L downlinks and 3L / 4L uplinks, enciphered or plain. See utils/aoc_cipher.ts.
 */
export class Label_1L_3L_4L_AocCipher extends DecoderPlugin {
  name = 'label-1l-3l-4l-aoc-cipher';

  qualifiers() {
    return {
      labels: ['1L', '3L', '4L'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Unknown');
    // Only line breaks are dropped: a trailing space is an enciphered character.
    const text = message.text.replace(/[\r\n]+$/, '');

    const d = decodeAocCipher(text, message.label);
    if (!d) {
      if (this.decodePlainForm(decodeResult, text, message.label)) {
        return decodeResult;
      }
      return this.failUnknown(decodeResult, message.text, options);
    }

    this.writeHeader(decodeResult, d);
    const body = d.text.replace(/\r\n/g, '\n').replace(/\s+$/, '');

    if (d.unread > 0) {
      // A character the tables do not cover yet: give the text, read no fields.
      ResultFormatter.unknown(decodeResult, body);
      this.setDecodeLevel(decodeResult, true, 'partial');
      return decodeResult;
    }
    if (d.header.kind === 'uplink') {
      ResultFormatter.text(decodeResult, body);
      this.setDecodeLevel(decodeResult, true);
      return decodeResult;
    }
    this.writeDownlink(decodeResult, d.header, body);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }

  private writeHeader(decodeResult: DecodeResult, d: AocCipherDecoded) {
    const h = d.header;
    if (h.kind === 'downlink') {
      decodeResult.formatted.description = `AOC ${
        DOWNLINK_TYPES[h.type] ?? 'Downlink'
      }`;
      if (h.preamble) decodeResult.raw.preamble = h.preamble;
      ResultFormatter.raw(
        decodeResult,
        'aoc_type',
        'TYPE',
        'Message Type',
        h.type,
      );
      ResultFormatter.sequenceNumber(decodeResult, Number(h.counter));
    } else {
      decodeResult.formatted.description = `AOC Uplink${
        h.title ? ` (${h.title})` : ''
      }`;
      ResultFormatter.raw(
        decodeResult,
        'aoc_uplink',
        'HDR',
        'Uplink Header',
        `${h.prefix}${h.subcode}`,
      );
    }
    const fixed = d.stepping ? '' : ' (fixed)';
    const tables = d.fleet
      ? `${d.fleet}, step ${h.step} from table ${h.table}${fixed}`
      : 'plain text';
    ResultFormatter.raw(
      decodeResult,
      'aoc_tables',
      'TABLES',
      'Character Tables',
      tables,
      d.fleet ?? 'plain',
    );
  }

  private writeDownlink(
    decodeResult: DecodeResult,
    h: AocCipherDownlinkHeader,
    body: string,
  ) {
    switch (h.type) {
      case '209':
      case '266':
        return this.position(decodeResult, body);
      case '203':
      case '204':
      case '226': {
        const m = FLIGHT_TIME_RE.exec(body);
        const t = m ? m[3] : BARE_TIME_RE.exec(body)?.[1];
        if (t && validTime(t)) {
          if (m) {
            ResultFormatter.flightNumber(decodeResult, m[1]);
            ResultFormatter.arrivalAirport(decodeResult, m[2]);
          }
          ResultFormatter.eta(
            decodeResult,
            DateTimeUtils.convertHHMMSSToTod(t),
          );
          return;
        }
        break;
      }
      case '251':
      case '252':
      case '253':
      case '254':
      case '255':
      case '256':
      case '257':
      case '258':
      case '259': {
        const m = FLIGHT_TIME_RE.exec(body);
        const t = m ? m[3] : BARE_TIME_RE.exec(body)?.[1];
        if (t && validTime(t)) {
          if (m) {
            ResultFormatter.flightNumber(decodeResult, m[1]);
            ResultFormatter.raw(
              decodeResult,
              'station',
              'STA',
              'Station',
              m[2],
            );
          }
          ResultFormatter.raw(
            decodeResult,
            'event_time',
            'EVT',
            'Event Time',
            DateTimeUtils.timestampToString(
              DateTimeUtils.convertHHMMSSToTod(t),
            ),
            DateTimeUtils.convertHHMMSSToTod(t),
          );
          return;
        }
        break;
      }
      case '214':
      case '216': {
        if (AIRPORT_LIST_RE.test(body)) {
          const airports = body.split(',').filter((a) => a);
          ResultFormatter.raw(
            decodeResult,
            'airports',
            'APTS',
            'Airports',
            airports.length ? airports.join(', ') : 'none',
            airports,
          );
          return;
        }
        break;
      }
      case '234': {
        // flight, phase letter, destination, ETA HHMM, then values not yet read
        const p = body.split(',');
        if (
          p.length >= 4 &&
          new RegExp(`^ *${FLIGHT}$`).test(p[0]) &&
          /^[A-Z]{4}$/.test(p[2]) &&
          (p[3] === '' || validTime(p[3]))
        ) {
          ResultFormatter.flightNumber(decodeResult, p[0].trim());
          ResultFormatter.arrivalAirport(decodeResult, p[2]);
          if (p[3]) {
            ResultFormatter.eta(
              decodeResult,
              DateTimeUtils.convertHHMMSSToTod(p[3]),
            );
          }
          ResultFormatter.unknownArr(decodeResult, [p[1], ...p.slice(4)]);
          return;
        }
        break;
      }
      case '297':
      case '273': {
        // flight, .registration, date, from, to, then times and stand details not yet read
        const p = body.split(',');
        if (
          p.length >= 5 &&
          new RegExp(`^${FLIGHT}$`).test(p[0]) &&
          /^\.[A-Z0-9-]{4,7}$/.test(p[1]) &&
          /^[A-Z]{4}$/.test(p[3]) &&
          /^[A-Z]{4}$/.test(p[4])
        ) {
          ResultFormatter.flightNumber(decodeResult, p[0]);
          ResultFormatter.tail(decodeResult, p[1].substring(1));
          ResultFormatter.departureAirport(decodeResult, p[3]);
          ResultFormatter.arrivalAirport(decodeResult, p[4]);
          ResultFormatter.unknownArr(decodeResult, [p[2], ...p.slice(5)]);
          return;
        }
        break;
      }
      case '201':
      case '220': {
        // address, then the crew's text
        const i = body.indexOf(',');
        if (i > 0 && FREE_TEXT_ADDRESS_RE.test(body.substring(0, i))) {
          ResultFormatter.groundAddress(decodeResult, body.substring(0, i));
          ResultFormatter.text(decodeResult, body.substring(i + 1));
          return;
        }
        break;
      }
      case '281':
        ResultFormatter.text(decodeResult, body);
        return;
    }
    // A type not read yet, or a body that does not match its type's layout.
    if (body) ResultFormatter.unknown(decodeResult, body);
  }

  /**
   * 209 and 266:
   *   N51102E011119WPT,124748280NEXT,,M45,330005110,79013191,  450
   *   position (DDMM.m / DDDMM.m, or decimal degrees) and waypoint; HHMMSS, flight level and next
   *   waypoint; blank; SAT (optional); wind direction, wind speed and fuel on board; Mach x1000
   *   (--- when not flying), ETA HHMM and one digit not yet read; ground speed (optional).
   */
  private position(decodeResult: DecodeResult, body: string) {
    const p = body.split(',');
    const pos = parsePosition(p[0]);
    const tl = /^(\d{6})([\d -]{3})([A-Z0-9-]*)$/.exec(p[1] ?? '');
    if (!pos || !tl || !validTime(tl[1]) || p[2] !== '') {
      ResultFormatter.unknown(decodeResult, body);
      return;
    }
    ResultFormatter.position(decodeResult, pos.position);
    if (pos.waypoint) {
      ResultFormatter.raw(
        decodeResult,
        'waypoint',
        'WPT',
        'Waypoint',
        pos.waypoint,
      );
    }
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(tl[1]),
    );
    if (/^ *\d+$/.test(tl[2])) {
      ResultFormatter.altitude(decodeResult, Number(tl[2]) * 100);
    }
    if (tl[3]) {
      ResultFormatter.raw(
        decodeResult,
        'next_waypoint',
        'NWPT',
        'Next Waypoint',
        tl[3],
      );
    }

    const rest: string[] = [];
    let i = 3;
    const sat = /^(M|MS|P|PS)(\d{1,3})$/.exec(p[i] ?? '');
    if (sat) {
      ResultFormatter.temperature(
        decodeResult,
        `${sat[1].startsWith('M') ? '-' : ''}${Number(sat[2])}`,
      );
      i++;
    }
    // A direction past 360 leaves the whole field unread, in remaining.
    const windField = /^([\d ]{3}|---)([\d ]{3}|---)(\d{1,5})$/.exec(
      p[i] ?? '',
    );
    const wind =
      windField && !(Number(windField[1]) > 360) ? windField : undefined;
    if (wind) {
      ResultFormatter.wind(
        decodeResult,
        wind[1].trim() && wind[1] !== '---' ? Number(wind[1]) : undefined,
        wind[2].trim() && wind[2] !== '---' ? Number(wind[2]) : undefined,
      );
      ResultFormatter.currentFuel(decodeResult, Number(wind[3]));
      i++;
    }
    // A rejected wind field ends the fields read by position.
    const me =
      windField && !wind
        ? undefined
        : /^(\d{3}|---)(\d{4})(\d)$/.exec(p[i] ?? '');
    if (me && validTime(me[2])) {
      if (me[1] !== '---')
        ResultFormatter.mach(decodeResult, Number(me[1]) / 1000);
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(me[2]),
      );
      rest.push(me[3]);
      i++;
    }
    const gs = /^ *(\d{1,3})$/.exec(p[i] ?? '');
    if (wind && me && gs && i === p.length - 1) {
      ResultFormatter.groundspeed(decodeResult, Number(gs[1]));
      i++;
    }
    rest.push(...p.slice(i));
    if (rest.length) ResultFormatter.unknownArr(decodeResult, rest);
  }

  /** The forms sent without the cipher header. */
  private decodePlainForm(
    decodeResult: DecodeResult,
    text: string,
    label: string,
  ): boolean {
    if (label === '1L') {
      const m = ACK_RE.exec(text);
      if (!m) return false;
      decodeResult.formatted.description = 'AOC Acknowledgement';
      ResultFormatter.sequenceNumber(decodeResult, Number(m[1]));
      ResultFormatter.unknownArr(
        decodeResult,
        m[3] ? [m[2], m[3].substring(1)] : [m[2]],
      );
      this.setDecodeLevel(decodeResult, true);
      return true;
    }
    if (label === '3L') {
      const c = COMMAND_RE.exec(text);
      if (c) {
        decodeResult.formatted.description = `AOC Uplink Command ${c[2]}`;
        ResultFormatter.raw(
          decodeResult,
          'aoc_command',
          'CMD',
          'Command',
          c[2],
        );
        ResultFormatter.unknownArr(decodeResult, [c[1], c[3]]);
        this.setDecodeLevel(decodeResult, true);
        return true;
      }
      const f = FIELDS_RE.exec(text);
      if (f) {
        decodeResult.formatted.description = 'AOC Uplink Fields';
        ResultFormatter.raw(decodeResult, 'aoc_id', 'ID', 'Message Id', f[1]);
        ResultFormatter.unknown(decodeResult, f[2]);
        this.setDecodeLevel(decodeResult, true);
        return true;
      }
      return false;
    }
    if (label === '4L' && WEATHER_RE.test(text)) {
      decodeResult.formatted.description = 'AOC Weather Uplink';
      ResultFormatter.text(decodeResult, text.replace(/\r\n/g, '\n'));
      this.setDecodeLevel(decodeResult, true);
      return true;
    }
    return false;
  }
}

function validTime(t: string): boolean {
  if (!/^\d{4}(\d{2})?$/.test(t)) return false;
  return (
    Number(t.substring(0, 2)) <= 23 &&
    Number(t.substring(2, 4)) <= 59 &&
    (t.length === 4 || Number(t.substring(4, 6)) <= 59)
  );
}

/**
 * N51102E011119 (degrees and tenths of minutes; longitude degrees may be space padded) or
 * N 39.580W 77.339 (decimal degrees), followed by an optional waypoint name.
 */
function parsePosition(
  s: string,
):
  | { position: { latitude: number; longitude: number }; waypoint: string }
  | undefined {
  let lat: number;
  let lon: number;
  let waypoint: string;
  const std = /^([NS])(\d{2})(\d{3})([EW])([\d ]{3})(\d{3})([A-Z0-9-]*)$/.exec(
    s,
  );
  const dec = std
    ? null
    : /^([NS]) *(\d{1,2}\.\d{3})([EW]) *(\d{1,3}\.\d{3})([A-Z0-9-]*)$/.exec(s);
  if (std) {
    const latMin = Number(std[3]) / 10;
    const lonMin = Number(std[6]) / 10;
    if (latMin >= 60 || lonMin >= 60) return undefined;
    lat = Number(std[2]) + latMin / 60;
    lon = Number(std[5].replace(/ /g, '0')) + lonMin / 60;
    if (std[1] === 'S') lat = -lat;
    if (std[4] === 'W') lon = -lon;
    waypoint = std[7].replace(/^-+/, '');
  } else if (dec) {
    lat = Number(dec[2]) * (dec[1] === 'S' ? -1 : 1);
    lon = Number(dec[4]) * (dec[3] === 'W' ? -1 : 1);
    waypoint = dec[5];
  } else {
    return undefined;
  }
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  return {
    position: {
      latitude: Math.round(lat * 1000) / 1000,
      longitude: Math.round(lon * 1000) / 1000,
    },
    waypoint,
  };
}
