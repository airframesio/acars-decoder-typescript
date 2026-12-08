import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  isClock,
  isValidPosition,
  monthIndex,
  utcEpoch,
} from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

/**
 * Comma-separated position report on labels 32 and 17:
 *
 *   P,E,2026-11-30 16:07:42,9650,74815,N 39.295 W 120.526,33998,268,140,-52,363,424,731,1722,
 *   P,R,2026-11-30 15:27:10,5108,62600,N43.541 W079.446,3125,317,35,-01,134,164,255,,
 *
 * `P`, an aircraft family letter, UTC date and time, fuel on board (lb),
 * gross weight (lb), position, altitude (ft), wind direction and speed,
 * static air temperature (C), ground speed, true airspeed, Mach x 1000 and
 * ETA HHMM (empty on some aircraft). The date is also sent as
 * `01DEC26 00:18:19`.
 *
 * SkyWest also sends a short form on label 12, with fuel on board, a letter
 * not decoded yet (`R`, `S`) and the position:
 *
 *   P,E,2026-12-08 05:59:05,4650,R,N 38.798 W 104.699,
 *
 * The same header also leads weather requests:
 *
 *   P,E,2026-12-01 00:00:02,6740,METAR,KPSC,
 */
export class Label_32_CSV_POS extends DecoderPlugin {
  name = 'label-32-csv-pos';

  qualifiers() {
    return {
      labels: ['32', '17', '12'],
      preambles: ['P,'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const fields = message.text.trim().split(',');

    const time = fields.length >= 4 ? parseTime(fields[2]) : NaN;
    if (fields[0] !== 'P' || !/^[A-Z]$/.test(fields[1]) || Number.isNaN(time)) {
      this.debug(options, 'Unknown CSV report:', message.text);
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    // Columns after the last known one, except the empty cell left by the
    // trailing comma.
    const extra = (from: number) => {
      const rest = fields.slice(from);
      if (rest.length > 0 && rest[rest.length - 1].trim() === '') {
        rest.pop();
      }
      if (rest.some((f) => f.trim() !== '')) {
        ResultFormatter.unknown(decodeResult, rest.join(','));
      }
    };
    const family = () =>
      ResultFormatter.raw(
        decodeResult,
        'aircraft_family',
        'FAM',
        'Aircraft Family',
        fields[1],
      );

    if (fields.length >= 6 && /^(METAR|TAF|WINDS)$/.test(fields[4])) {
      decodeResult.formatted.description = 'Weather Request';
      ResultFormatter.timestamp(decodeResult, time);
      family();
      if (/^\d+$/.test(fields[3])) {
        ResultFormatter.currentFuel(decodeResult, Number(fields[3]));
      } else if (fields[3].trim() !== '') {
        ResultFormatter.unknown(decodeResult, fields[3]);
      }
      ResultFormatter.weatherRequest(
        decodeResult,
        fields[4],
        fields[5].trim() === '' ? [] : [fields[5].trim()],
      );
      extra(6);
      this.setDecodeLevel(decodeResult, true);
      return decodeResult;
    }

    const position = /^([NS])\s*(\d{1,2}\.\d+)\s+([EW])\s*(\d{1,3}\.\d+)$/.exec(
      fields[5] ?? '',
    );
    const latitude = position
      ? (position[1] === 'S' ? -1 : 1) * Number(position[2])
      : NaN;
    const longitude = position
      ? (position[3] === 'W' ? -1 : 1) * Number(position[4])
      : NaN;
    if (
      fields.length >= 6 &&
      fields.length < 14 &&
      /^[A-Z]$/.test(fields[4]) &&
      isValidPosition(latitude, longitude)
    ) {
      ResultFormatter.timestamp(decodeResult, time);
      family();
      if (/^\d+$/.test(fields[3])) {
        ResultFormatter.currentFuel(decodeResult, Number(fields[3]));
      } else if (fields[3].trim() !== '') {
        ResultFormatter.unknown(decodeResult, fields[3]);
      }
      ResultFormatter.unknown(decodeResult, fields[4]);
      ResultFormatter.position(decodeResult, { latitude, longitude });
      extra(6);
      this.setDecodeLevel(decodeResult, true);
      return decodeResult;
    }
    if (fields.length < 14 || !isValidPosition(latitude, longitude)) {
      this.debug(options, 'Unknown CSV position report:', message.text);
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    const int = (s: string) => (/^\s*-?\d+\s*$/.test(s) ? Number(s) : NaN);
    // A non-empty field that fails its check goes to `remaining`.
    const unknownIf = (s: string) => {
      if (s.trim() !== '') ResultFormatter.unknown(decodeResult, s);
    };
    ResultFormatter.timestamp(decodeResult, time);
    family();
    const fuel = int(fields[3]);
    if (fuel >= 0) ResultFormatter.currentFuel(decodeResult, fuel);
    else unknownIf(fields[3]);
    const weight = int(fields[4]);
    if (weight >= 0) ResultFormatter.grossWeight(decodeResult, weight);
    else unknownIf(fields[4]);
    ResultFormatter.position(decodeResult, { latitude, longitude });
    const altitude = int(fields[6]);
    if (!Number.isNaN(altitude))
      ResultFormatter.altitude(decodeResult, altitude);
    else unknownIf(fields[6]);
    const windDirection = int(fields[7]);
    const windSpeed = int(fields[8]);
    if (windDirection >= 0 && windDirection <= 360 && windSpeed >= 0) {
      ResultFormatter.wind(decodeResult, windDirection, windSpeed);
    } else {
      if (fields[7].trim() !== '' || fields[8].trim() !== '') {
        ResultFormatter.unknown(decodeResult, `${fields[7]},${fields[8]}`);
      }
    }
    const temperature = fields[9].replace(/\s+/g, '');
    if (/^[-+]?\d+$/.test(temperature)) {
      ResultFormatter.temperature(decodeResult, String(Number(temperature)));
    } else {
      unknownIf(fields[9]);
    }
    if (
      /^\s*\d{1,3}\s*$/.test(fields[10]) &&
      /^\s*\d{1,3}\s*$/.test(fields[11])
    ) {
      ResultFormatter.groundspeed(decodeResult, Number(fields[10]));
      ResultFormatter.airspeed(decodeResult, Number(fields[11]));
    } else {
      // One aircraft family sends other values in these two columns.
      if (fields[10].trim() !== '' || fields[11].trim() !== '') {
        ResultFormatter.unknown(decodeResult, `${fields[10]},${fields[11]}`);
      }
    }
    // Mach in thousandths, an integer.
    if (/^\s*\d{1,4}\s*$/.test(fields[12])) {
      ResultFormatter.mach(decodeResult, Number(fields[12]) / 1000);
    } else {
      unknownIf(fields[12]);
    }
    if (/^\d{4}$/.test(fields[13]) && isClock(fields[13])) {
      ResultFormatter.eta(
        decodeResult,
        Number(fields[13].substring(0, 2)) * 3600 +
          Number(fields[13].substring(2, 4)) * 60,
      );
    } else {
      unknownIf(fields[13]);
    }
    extra(14);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}

/** `2026-11-30 16:07:42` or `01DEC26 00:18:19`, UTC, as seconds since epoch. */
function parseTime(value: string): number {
  const iso = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (iso) {
    return utcEpoch(+iso[1], +iso[2], +iso[3], +iso[4], +iso[5], +iso[6]);
  }
  const dmy = /^(\d{2})([A-Z]{3})(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (dmy && monthIndex(dmy[2]) >= 0) {
    return utcEpoch(
      2000 + +dmy[3],
      monthIndex(dmy[2]) + 1,
      +dmy[1],
      +dmy[4],
      +dmy[5],
      +dmy[6],
    );
  }
  return NaN;
}
