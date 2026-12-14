import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  BIZJET_POSITION_RE,
  BizjetPoa,
  BizjetReject,
  BizjetReport,
  decodeBizjetPoa,
  decodeBizjetReject,
  decodeBizjetReport,
} from '../utils/bizjet_report';
import { decodeAocCipherText } from '../utils/aoc_cipher';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

// By the type's letters.
const DESCRIPTIONS: Record<string, string> = {
  MSG: 'Downlink Message',
  TWX: 'Terminal Weather Request',
  WTA: 'Winds Aloft Request',
  SIG: 'SIGMET Request',
  MWX: 'Weather Request',
  ATI: 'ATIS Request',
  OTS: 'Oceanic Track Request',
  NAT: 'Oceanic Track Request',
  SPN: 'Software Part Numbers',
  REJ: 'Reject Notice',
  TST: 'Test Message',
  POA: 'Automatic Position Report',
};

// Requests whose remaining fields are the stations or waypoints asked for.
const WEATHER: Record<string, string> = {
  TWX: 'Terminal weather',
  WTA: 'Winds aloft',
  SIG: 'SIGMET',
  MWX: 'Weather',
  ATI: 'ATIS',
};

const STATION_RE = /^[A-Z0-9]{3,5}$/;
const AIRPORT_RE = /^[A-Z0-9]{3,4}$/;
/** Blanked out: `*` when keyed, `-` in plain text. */
const MASK_RE = /^(\**|-*)$/;
const HHMM_RE = /^([01]\d|2[0-3])[0-5]\d$/;
/** The year is not sent, so February has 29. */
const DAYS_IN_MONTH = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Drops trailing CR/LF in one backward pass. */
function trimLineEnd(text: string): string {
  let end = text.length;
  while (end > 0) {
    const c = text.charCodeAt(end - 1);
    if (c !== 10 && c !== 13) break;
    end--;
  }
  return text.slice(0, end);
}

/**
 * Downlink reports from business aircraft on labels 17, 41-43, 48, 49, 4A, 4E, 88 and 8X: plain, or
 * written with the BIZJET table set and a two-digit key in front (see utils/bizjet_report.ts).
 * Label 44 sends the same framework; it is not read here.
 */
export class Label_Bizjet_Downlink extends DecoderPlugin {
  name = 'label-bizjet-downlink';

  qualifiers() {
    return {
      labels: ['17', '41', '42', '43', '48', '49', '4A', '4E', '88', '8X'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const text = trimLineEnd(message.text);
    if (message.label === '17') {
      const poa = decodeBizjetPoa(text);
      const result = this.initResult(message, DESCRIPTIONS.POA);
      if (!poa) return this.failUnknown(result, message.text, options);
      this.readPoa(result, poa);
      return this.finish(result, poa.unread);
    }

    if (message.label === '8X') {
      const rej = decodeBizjetReject(text);
      const result = this.initResult(message, DESCRIPTIONS.REJ);
      if (!rej) return this.failUnknown(result, message.text, options);
      return this.finish(result, rej.unread + this.readReject(result, rej));
    }

    const report = decodeBizjetReport(text);
    const result = this.initResult(
      message,
      DESCRIPTIONS[report?.name ?? ''] ?? 'Report',
    );
    if (!report) return this.failUnknown(result, message.text, options);
    this.debug(options, 'report', report.text);
    this.header(result, report.type, report.key, report.preamble);

    const [position, altitude, departure, destination, ...rest] = report.fields;
    this.position(result, position);
    this.altitude(result, altitude);
    this.airport(result, departure, 'departure');
    this.airport(result, destination, 'arrival');
    const more = this.readRest(result, report, rest);
    return this.finish(result, report.unread + more);
  }

  private finish(result: DecodeResult, unread: number): DecodeResult {
    this.setDecodeLevel(result, true, unread > 0 ? 'partial' : undefined);
    return result;
  }

  private header(
    result: DecodeResult,
    type: string,
    key: number | undefined,
    preamble?: string,
  ) {
    ResultFormatter.raw(
      result,
      'message_type',
      'TYPE',
      'Message Type',
      type,
      type,
    );
    if (key !== undefined) {
      const value = key ? `0${key}` : 'plain';
      ResultFormatter.raw(result, 'table_key', 'KEY', 'Table Key', value, key);
    }
    if (preamble) {
      ResultFormatter.raw(
        result,
        'preamble',
        'PRE',
        'Preamble',
        preamble,
        preamble,
      );
    }
  }

  /**
   * A position, or a blanked-out one (all `*` or `-`), which is read as not sent. Minutes of 60 or
   * more, or a latitude past 90 or longitude past 180, are kept unread.
   */
  private position(result: DecodeResult, field: string | undefined) {
    const v = (field ?? '').trim();
    if (!BIZJET_POSITION_RE.test(v)) return;
    const latMin = Number(v.substring(3, 6)) / 10;
    const lonMin = Number(v.substring(10, 13)) / 10;
    const pos = CoordinateUtils.decodeStringCoordinatesDecimalMinutes(v);
    if (
      pos &&
      latMin < 60 &&
      lonMin < 60 &&
      Math.abs(pos.latitude) <= 90 &&
      Math.abs(pos.longitude) <= 180
    ) {
      ResultFormatter.position(result, pos);
    } else {
      ResultFormatter.unknown(result, v);
    }
  }

  /**
   * Hundreds of feet (three characters, left-justified or signed near the ground: `4  `, `-01`), feet
   * (four or five digits, sent by version 01), or GRD on the ground.
   */
  private altitude(result: DecodeResult, field: string | undefined) {
    if (field === undefined) return;
    const v = field.trim();
    // Three characters wide, so a field cut short is not read as a lower altitude.
    if (field.length === 3 && /^-?\d{1,3} *$/.test(field))
      ResultFormatter.altitude(result, Number(v) * 100);
    else if (/^\d{4,5}$/.test(v)) ResultFormatter.altitude(result, Number(v));
    else if (v === 'GRD') ResultFormatter.altitude(result, 0);
    else if (!MASK_RE.test(v)) ResultFormatter.unknown(result, field);
  }

  private airport(
    result: DecodeResult,
    field: string | undefined,
    which: 'departure' | 'arrival',
  ) {
    if (field === undefined) return;
    const v = field.trim();
    if (AIRPORT_RE.test(v)) {
      if (which === 'departure') ResultFormatter.departureAirport(result, v);
      else ResultFormatter.arrivalAirport(result, v);
    } else if (!MASK_RE.test(v)) {
      ResultFormatter.unknown(result, field);
    }
  }

  /** Reads the type's own fields; returns the number of characters left unread in a rejected uplink. */
  private readRest(
    result: DecodeResult,
    report: BizjetReport,
    rest: string[],
  ): number {
    if (rest.length === 0) return 0;
    const name = report.name;
    if (name === 'MSG') {
      // Report time, then free text (which can hold commas of its own).
      const [time, ...words] = rest;
      if (HHMM_RE.test(time.trim())) {
        ResultFormatter.timestamp(
          result,
          DateTimeUtils.convertHHMMSSToTod(time.trim() + '00'),
        );
      } else if (!MASK_RE.test(time.trim())) {
        ResultFormatter.unknown(result, time);
      }
      if (words.length) ResultFormatter.text(result, words.join(','));
      return 0;
    }
    if (name in WEATHER) {
      // TWX sends a one-digit field before the stations.
      const list =
        name === 'TWX' && /^\d$/.test(rest[0].trim()) ? rest.slice(1) : rest;
      if (list !== rest) ResultFormatter.unknown(result, rest[0]);
      const stations = list.map((s) => s.trim()).filter((s) => s.length > 0);
      const bad = stations.filter((s) => !STATION_RE.test(s));
      ResultFormatter.weatherRequest(
        result,
        WEATHER[name],
        stations.filter((s) => STATION_RE.test(s)),
      );
      if (bad.length) ResultFormatter.unknownArr(result, bad);
      return 0;
    }
    if (name === 'OTS' || name === 'NAT') {
      const value = rest.map((s) => s.trim()).join(' ');
      ResultFormatter.raw(
        result,
        'track_request',
        'TRK',
        'Track Request',
        value,
        rest,
      );
      return 0;
    }
    if (name === 'AAI' || name === 'AMI' || report.type === 'SPN03') {
      // A date and time (MMDD, HHMM) at or before the report was sent, then fields not named yet.
      const [date, time, ...more] = rest;
      const mm = Number(date.substring(0, 2));
      const dd = Number(date.substring(2));
      if (
        /^\d{4}$/.test(date) &&
        mm >= 1 &&
        mm <= 12 &&
        dd >= 1 &&
        dd <= DAYS_IN_MONTH[mm - 1] &&
        HHMM_RE.test(time ?? '')
      ) {
        ResultFormatter.raw(
          result,
          'report_time',
          'RTIME',
          'Report Date/Time',
          `${date.substring(0, 2)}-${date.substring(2)} ${time.substring(0, 2)}:${time.substring(2)}`,
          {
            month: mm,
            day: dd,
            time: DateTimeUtils.convertHHMMSSToTod(time + '00'),
          },
        );
        if (more.length) ResultFormatter.unknownArr(result, more);
      } else {
        ResultFormatter.unknownArr(
          result,
          MASK_RE.test(date) && MASK_RE.test(time ?? '') ? more : rest,
        );
      }
      return 0;
    }
    if (name === 'SPN') {
      const parts = rest.map((s) => s.trim()).filter((s) => s.length > 0);
      ResultFormatter.raw(
        result,
        'part_numbers',
        'PN',
        'Software Part Numbers',
        parts.join(', '),
        parts,
      );
      return 0;
    }
    if (name === 'REJ') {
      // The label and the reason (`41 INVALID`), then the rejected message as it was sent back.
      const [reason, ...echo] = rest;
      ResultFormatter.raw(
        result,
        'reject_reason',
        'REJ',
        'Reject Reason',
        reason.trim(),
        reason,
      );
      return this.rejected(result, echo.join(','));
    }
    // Types whose remaining fields are not named yet.
    ResultFormatter.unknownArr(result, rest);
    return 0;
  }

  /**
   * The rejected message, sent back after the reason. An uplink that was sent keyed (`MSG0208...`)
   * comes back with its encoded text as it was, except that `"` and `|` are exchanged, so the text after
   * its own key is decoded once more.
   * Returns the number of characters that stay unread.
   */
  private rejected(result: DecodeResult, echo: string): number {
    if (!echo) return 0;
    const m = echo.match(/^([A-Z]{3}\d\d)(0[1-9])/);
    if (!m) {
      ResultFormatter.text(result, echo);
      return 0;
    }
    const d = decodeAocCipherText(
      'BIZJET',
      'uplink',
      Number(m[2][1]),
      // The echo comes back with '"' and '|' exchanged.
      echo
        .substring(m[0].length)
        .replace(/["|]/g, (c) => (c === '"' ? '|' : '"')),
    );
    ResultFormatter.text(result, m[0] + d.text);
    return d.unread;
  }

  /** Flight id, the day sent twice, and HHMM: the header POA01 and REJ01 share. */
  private slashHeader(
    result: DecodeResult,
    flightId: string,
    day: string,
    dayAgain: string,
    time: string,
  ) {
    if (flightId) {
      ResultFormatter.raw(
        result,
        'flight_id',
        'FLT',
        'Flight ID',
        flightId,
        flightId,
      );
    }
    const d = Number(day);
    if (day === dayAgain && d >= 1 && d <= 31) {
      ResultFormatter.day(result, d);
    } else {
      ResultFormatter.unknown(result, `${day}${dayAgain}`, '/');
    }
    if (HHMM_RE.test(time)) {
      ResultFormatter.timestamp(
        result,
        DateTimeUtils.convertHHMMSSToTod(time + '00'),
      );
    } else {
      ResultFormatter.unknown(result, time, '/');
    }
  }

  private readReject(result: DecodeResult, rej: BizjetReject): number {
    this.header(result, rej.type, rej.key, rej.preamble);
    this.slashHeader(result, rej.flightId, rej.day, rej.dayAgain, rej.time);
    ResultFormatter.raw(
      result,
      'reject_reason',
      'REJ',
      'Reject Reason',
      rej.reason.trim(),
      rej.reason,
    );
    return this.rejected(result, rej.echo);
  }

  private readPoa(result: DecodeResult, poa: BizjetPoa) {
    this.header(result, poa.type, poa.key, poa.preamble);
    this.slashHeader(result, poa.flightId, poa.day, poa.dayAgain, poa.time);
    this.airport(result, poa.departure, 'departure');
    this.airport(result, poa.destination, 'arrival');

    const lat =
      Number(poa.latitude.degrees) + Number(poa.latitude.minutes) / 60;
    const lon =
      Number(poa.longitude.degrees) + Number(poa.longitude.minutes) / 60;
    if (
      lat <= 90 &&
      lon <= 180 &&
      Number(poa.latitude.minutes) < 60 &&
      Number(poa.longitude.minutes) < 60
    ) {
      ResultFormatter.position(result, {
        latitude: poa.latitude.hemisphere === 'S' ? -lat : lat,
        longitude: poa.longitude.hemisphere === 'W' ? -lon : lon,
      });
    } else {
      ResultFormatter.unknown(
        result,
        `${poa.latitude.hemisphere}${poa.latitude.degrees} ${poa.latitude.minutes}`,
        '/',
      );
      ResultFormatter.unknown(
        result,
        `${poa.longitude.hemisphere}${poa.longitude.degrees} ${poa.longitude.minutes}`,
        '/',
      );
    }

    const dir = /^ *\d+$/.test(poa.windDirection)
      ? Number(poa.windDirection)
      : NaN;
    const speed = /^ *\d+$/.test(poa.windSpeed) ? Number(poa.windSpeed) : NaN;
    if (dir <= 360 && !isNaN(speed)) ResultFormatter.wind(result, dir, speed);
    else
      ResultFormatter.unknown(
        result,
        `${poa.windDirection}/${poa.windSpeed}`,
        '/',
      );

    if (/^ *\d+$/.test(poa.flightLevel)) {
      ResultFormatter.altitude(result, Number(poa.flightLevel) * 100);
    } else {
      ResultFormatter.unknown(result, poa.flightLevel, '/');
    }
    const t = poa.temperature.match(/^([-+ ]) *(\d+)$/);
    if (t && t[1] !== ' ')
      ResultFormatter.temperature(result, `${t[1]}${t[2]}`);
    else ResultFormatter.unknown(result, poa.temperature, '/');

    ResultFormatter.raw(
      result,
      'report_kind',
      'KIND',
      'Report Kind',
      poa.kind,
      poa.kind,
    );
    // The last field is 10 on every report heard, ten minutes apart: probably the interval, not confirmed.
    ResultFormatter.unknown(result, poa.last, '/');
    if (poa.rest) ResultFormatter.unknown(result, poa.rest, '/');
  }
}
