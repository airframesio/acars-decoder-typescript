import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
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
    if (!match) {
      this.debug(options, 'Unknown 16 waypoint position report:', message.text);
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    ResultFormatter.route(decodeResult, { waypoints: [{ name: match[1] }] });
    ResultFormatter.position(decodeResult, {
      latitude: (match[2] === 'S' ? -1 : 1) * Number(match[3]),
      longitude: (match[4] === 'W' ? -1 : 1) * Number(match[5]),
    });
    ResultFormatter.altitude(decodeResult, Number(match[6]));
    ResultFormatter.eta(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(match[8]),
    );
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertDateTimeToEpoch(match[10], match[11]),
    );
    ResultFormatter.unknown(decodeResult, `${match[7]},${match[9]}`);
    this.setDecodeLevel(decodeResult, true, 'partial');
    return decodeResult;
  }
}
