import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { isClock, isValidPosition, utcEpoch } from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

/**
 * Label 16 position report led by the last waypoint:
 *
 *   MIROT  ,N 25.123,E 54.666,34013,0464,0049, 10\TS000454,011226
 *
 * Waypoint, latitude, longitude, altitude, two fields not decoded yet
 * (a speed and a three-digit value), ETA HHMM, then `\TS` with the report
 * time HHMMSS and date DDMMYY.
 */
export class Label_16_Waypoint_POS extends DecoderPlugin {
  name = 'label-16-waypoint-pos';

  qualifiers() {
    return {
      labels: ['16'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    const match =
      /^([A-Z0-9][A-Z0-9-]{1,9})\s*,([NS])\s*(\d{1,3}\.\d+),([EW])\s*(\d{1,3}\.\d+),\s*(\d{1,5}),\s*(\d{1,4}),(\d{4}),\s*(\d{1,3})\\TS(\d{6}),(\d{6})\s*$/.exec(
        message.text,
      );
    const latitude = match
      ? (match[2] === 'S' ? -1 : 1) * Number(match[3])
      : NaN;
    const longitude = match
      ? (match[4] === 'W' ? -1 : 1) * Number(match[5])
      : NaN;
    if (!match || !isValidPosition(latitude, longitude)) {
      this.debug(options, 'Unknown 16 waypoint position report:', message.text);
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    ResultFormatter.route(decodeResult, { waypoints: [{ name: match[1] }] });
    ResultFormatter.position(decodeResult, { latitude, longitude });
    ResultFormatter.altitude(decodeResult, Number(match[6]));
    const unknown = [`${match[7]},${match[9]}`];
    if (isClock(match[8])) {
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(match[8]),
      );
    } else {
      unknown.push(match[8]);
    }
    // \TS HHMMSS,DDMMYY
    const [t, d] = [match[10], match[11]];
    const at = utcEpoch(
      2000 + Number(d.substring(4, 6)),
      Number(d.substring(2, 4)),
      Number(d.substring(0, 2)),
      Number(t.substring(0, 2)),
      Number(t.substring(2, 4)),
      Number(t.substring(4, 6)),
    );
    if (Number.isNaN(at)) {
      unknown.push(`${t},${d}`);
    } else {
      ResultFormatter.timestamp(decodeResult, at);
    }
    ResultFormatter.unknown(decodeResult, unknown.join(','));
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
