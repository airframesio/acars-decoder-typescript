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
    const positionOk = latitude !== undefined && longitude !== undefined;
    if (positionOk) {
      ResultFormatter.position(decodeResult, { latitude, longitude });
    }
    ResultFormatter.heading(decodeResult, Number(parts[5]));
    ResultFormatter.altitude(decodeResult, 100 * Number(parts[6]));
    ResultFormatter.arrivalAirport(decodeResult, parts[7]);
    const eta = Label_10_Slash.clock(parts[8]);
    if (eta !== undefined) {
      ResultFormatter.eta(decodeResult, eta);
    }
    // A waypoint time of dashes ('----') is no time: the waypoint has none.
    const waypoint = (name: string, field?: string): Waypoint => {
      const time =
        field === undefined ? undefined : Label_10_Slash.clock(field);
      return time === undefined ? { name } : { name, time };
    };
    const waypoints: Waypoint[] = [
      waypoint(parts[11]),
      waypoint(parts[12], parts[13]),
      waypoint(parts[14], parts[15]),
    ];
    ResultFormatter.route(decodeResult, { waypoints: waypoints });

    if (parts[16]) {
      ResultFormatter.departureAirport(decodeResult, parts[16]);
    }

    ResultFormatter.unknownArr(
      decodeResult,
      [
        // A coordinate that is not a position (minutes of 60 or more) stays unread.
        ...(positionOk ? [] : [parts[1], parts[2]]),
        parts[3],
        parts[4],
        ...(eta === undefined ? [parts[8]] : []),
        ...parts.slice(9, 11),
        ...parts.slice(17),
      ],
      '/',
    );

    decodeResult.decoded = true;
    decodeResult.decoder.decodeLevel = 'partial';
    return decodeResult;
  }

  // HHMM or HHMMSS as seconds since midnight; anything else (dashes, hours
  // over 23, minutes or seconds over 59) is no time.
  private static clock(field: string): number | undefined {
    const m = /^([01]\d|2[0-3])([0-5]\d)([0-5]\d)?$/.exec(field);
    if (!m) {
      return undefined;
    }
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3] ?? 0);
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
