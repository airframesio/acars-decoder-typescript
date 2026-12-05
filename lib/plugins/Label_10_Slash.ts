import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { Waypoint } from '../types/waypoint';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_10_Slash extends DecoderPlugin {
  name = 'label-10-slash';

  qualifiers() {
    return {
      labels: ['10'],
      preambles: ['/'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.formatted.description = 'Position Report';
    decodeResult.message = message;

    const parts = message.text.split('/');
    if (parts.length < 17) {
      if (options.debug) {
        console.log(`Decoder: Unknown 10 message: ${message.text}`);
      }
      ResultFormatter.unknown(decodeResult, message.text);
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
      return decodeResult;
    }

    // DD.MMm / DDD.MMm: degrees, then minutes and tenths after the point
    // ('N44.494' is 44 degrees 49.4 minutes), not decimal degrees.
    const latitude = Label_10_Slash.decimalMinutes(parts[1], 'NS', 2);
    const longitude = Label_10_Slash.decimalMinutes(parts[2], 'EW', 3);
    if (latitude !== undefined && longitude !== undefined) {
      ResultFormatter.position(decodeResult, { latitude, longitude });
    }
    ResultFormatter.heading(decodeResult, Number(parts[5]));
    ResultFormatter.altitude(decodeResult, 100 * Number(parts[6]));
    ResultFormatter.arrivalAirport(decodeResult, parts[7]);
    ResultFormatter.eta(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(parts[8]),
    );
    const waypoints: Waypoint[] = [
      {
        name: parts[11],
      },
      {
        name: parts[12],
        time: DateTimeUtils.convertHHMMSSToTod(parts[13]),
      },
      {
        name: parts[14],
        time: DateTimeUtils.convertHHMMSSToTod(parts[15]),
      },
    ];
    ResultFormatter.route(decodeResult, { waypoints: waypoints });

    if (parts[16]) {
      ResultFormatter.departureAirport(decodeResult, parts[16]);
    }

    ResultFormatter.unknownArr(
      decodeResult,
      [parts[3], parts[4], ...parts.slice(9, 11), ...parts.slice(17)],
      '/',
    );

    decodeResult.decoded = true;
    decodeResult.decoder.decodeLevel = 'partial';
    return decodeResult;
  }

  private static decimalMinutes(
    field: string,
    hemispheres: string,
    degreeDigits: number,
  ): number | undefined {
    const match = new RegExp(
      `^([${hemispheres}])(\\d{${degreeDigits}})\\.(\\d{3})$`,
    ).exec(field);
    if (!match || Number(match[3]) >= 600) {
      return undefined;
    }
    const value = Number(match[2]) * 100 + Number(match[3]) / 10;
    return (
      CoordinateUtils.getDirection(match[1]) *
      CoordinateUtils.decimalMinutesToDecimalDegrees(value)
    );
  }
}
