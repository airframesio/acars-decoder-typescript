import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { DateTimeUtils } from '../DateTimeUtils';
import { ResultFormatter } from '../utils/result_formatter';
import { Waypoint } from '../types/waypoint';

// 'N45129W093113MSP/07 ': a position (degrees, minutes and tenths), then a
// waypoint. The second form is a position with a digit missing.
const POSITION_WAYPOINT_REGEX =
  /^([NS][ \d]{5} ?[EW][ \d]{6}|[NS]\d+[EW]\d{1,6})(.*)$/;

export class Label_4A extends DecoderPlugin {
  name = 'label-4a';

  qualifiers() {
    return {
      labels: ['4A'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Latest New Format');

    decodeResult.decoded = true;
    const fields = message.text.split(',');
    const positionWaypoint =
      fields.length === 6 ? POSITION_WAYPOINT_REGEX.exec(fields[0]) : null;
    if (fields.length === 11) {
      // variant 1
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[0]),
      );
      ResultFormatter.tail(decodeResult, fields[2].replace('.', ''));
      if (fields[3]) ResultFormatter.callsign(decodeResult, fields[3]);
      ResultFormatter.departureAirport(decodeResult, fields[4]);
      ResultFormatter.arrivalAirport(decodeResult, fields[5]);
      // ResultFormatter.altitude(decodeResult, Number(alt) * 100);
      ResultFormatter.unknownArr(decodeResult, fields.slice(8));
    } else if (positionWaypoint) {
      // variant 2
      const [, coords, waypoint] = positionWaypoint;
      ResultFormatter.positionDecimalMinutes(decodeResult, coords);
      let wp1: Waypoint = {
        name: waypoint.trim(),
        time: DateTimeUtils.convertHHMMSSToTod(fields[1].substring(0, 6)),
      };
      ResultFormatter.altitude(
        decodeResult,
        Number(fields[1].substring(6, 9)) * 100,
      );
      let wp2: Waypoint = {
        name: fields[1].substring(9).trim(),
        time: DateTimeUtils.convertHHMMSSToTod(fields[2]),
      };
      ResultFormatter.route(decodeResult, { waypoints: [wp1, wp2] });
      ResultFormatter.temperature(decodeResult, fields[3]);
      ResultFormatter.unknownArr(decodeResult, fields.slice(4));
    } else if (fields.length === 6 && /^\d{6}$/.test(fields[0])) {
      // variant 3
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[0]),
      );
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[1]),
      );
      ResultFormatter.unknown(decodeResult, fields[2]);
      ResultFormatter.altitude(decodeResult, Number(fields[3]));
      ResultFormatter.position(
        decodeResult,
        CoordinateUtils.decodeStringCoordinates(
          (fields[4] + fields[5]).replace(/[ \.]/g, ''),
        ),
      );
    } else {
      decodeResult.decoded = false;
      ResultFormatter.unknown(decodeResult, message.text);
    }

    this.setDecodeLevel(decodeResult, decodeResult.decoded);

    return decodeResult;
  }
}
