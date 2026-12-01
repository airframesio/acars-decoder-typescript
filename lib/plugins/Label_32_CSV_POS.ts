import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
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
 * The same header also leads weather requests:
 *
 *   P,E,2026-12-01 00:00:02,6740,METAR,KPSC,
 */
export class Label_32_CSV_POS extends DecoderPlugin {
  name = 'label-32-csv-pos';

  qualifiers() {
    return {
      labels: ['32', '17'],
      preambles: ['P,'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const fields = message.text.trim().split(',');

    const time = fields.length >= 4 ? parseTime(fields[2]) : NaN;
    if (fields[0] !== 'P' || Number.isNaN(time)) {
      this.debug(options, 'Unknown CSV report:', message.text);
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    if (fields.length >= 6 && /^(METAR|TAF|WINDS)$/.test(fields[4])) {
      decodeResult.formatted.description = 'Weather Request';
      ResultFormatter.timestamp(decodeResult, time);
      if (/^\d+$/.test(fields[3])) {
        ResultFormatter.currentFuel(decodeResult, Number(fields[3]));
      }
      ResultFormatter.weatherRequest(
        decodeResult,
        fields[4],
        fields[5].trim() === '' ? [] : [fields[5].trim()],
      );
      this.setDecodeLevel(decodeResult, true, 'full');
      return decodeResult;
    }

    const position = /^([NS])\s*(\d{1,2}\.\d+)\s+([EW])\s*(\d{1,3}\.\d+)$/.exec(
      fields[5] ?? '',
    );
    if (fields.length < 14 || !position) {
      this.debug(options, 'Unknown CSV position report:', message.text);
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    const num = (s: string) => (s.trim() === '' ? NaN : Number(s));
    ResultFormatter.timestamp(decodeResult, time);
    if (/^\d+$/.test(fields[3])) {
      ResultFormatter.currentFuel(decodeResult, Number(fields[3]));
    }
    ResultFormatter.grossWeight(decodeResult, num(fields[4]));
    ResultFormatter.position(decodeResult, {
      latitude: (position[1] === 'S' ? -1 : 1) * Number(position[2]),
      longitude: (position[3] === 'W' ? -1 : 1) * Number(position[4]),
    });
    ResultFormatter.altitude(decodeResult, num(fields[6]));
    ResultFormatter.wind(decodeResult, num(fields[7]), num(fields[8]));
    const temperature = fields[9].replace(/\s+/g, '');
    if (/^-?\d+$/.test(temperature)) {
      ResultFormatter.temperature(decodeResult, String(Number(temperature)));
    }
    // The `H` family sends other values in the two speed fields
    // (`476625,297.4`); those stay undecoded.
    let partial = false;
    if (
      /^\s*\d{1,3}\s*$/.test(fields[10]) &&
      /^\s*\d{1,3}\s*$/.test(fields[11])
    ) {
      ResultFormatter.groundspeed(decodeResult, num(fields[10]));
      ResultFormatter.airspeed(decodeResult, num(fields[11]));
    } else {
      ResultFormatter.unknown(decodeResult, `${fields[10]},${fields[11]}`);
      partial = true;
    }
    ResultFormatter.mach(decodeResult, num(fields[12]) / 1000);
    if (/^\d{4}$/.test(fields[13])) {
      ResultFormatter.eta(
        decodeResult,
        Number(fields[13].substring(0, 2)) * 3600 +
          Number(fields[13].substring(2, 4)) * 60,
      );
    }
    this.setDecodeLevel(decodeResult, true, partial ? 'partial' : 'full');
    return decodeResult;
  }
}

const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

/** `2026-11-30 16:07:42` or `01DEC26 00:18:19`, UTC, as seconds since epoch. */
function parseTime(value: string): number {
  const iso = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (iso) {
    return (
      Date.UTC(+iso[1], +iso[2] - 1, +iso[3], +iso[4], +iso[5], +iso[6]) / 1000
    );
  }
  const dmy = /^(\d{2})([A-Z]{3})(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(value);
  if (dmy && MONTHS.includes(dmy[2])) {
    return (
      Date.UTC(
        2000 + +dmy[3],
        MONTHS.indexOf(dmy[2]),
        +dmy[1],
        +dmy[4],
        +dmy[5],
        +dmy[6],
      ) / 1000
    );
  }
  return NaN;
}
