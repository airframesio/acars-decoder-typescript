import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_16_TOD extends DecoderPlugin {
  name = 'label-16-tod';

  qualifiers() {
    return {
      labels: ['16'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.formatted.description = 'Position Report';
    decodeResult.message = message;

    // HHMM, altitude, a field not decoded yet, then degrees, minutes and
    // seconds with leading zeros sent as spaces:
    // `0127,36018,10880,N 452934,W 760531`, `1655,34983,6880,N 492754,W  15508`.
    const dms =
      /^(\d{4}),(\d{1,5}),(\d+),([NS])([ \d]{6,7}),([EW])([ \d]{6,8})$/.exec(
        message.text.trim(),
      );
    if (dms && /^\s*\d{6}$/.test(dms[5]) && /^\s*\d{1,7}$/.test(dms[7])) {
      const lat = dms[5].trim().padStart(6, '0');
      const lon = dms[7].trim().padStart(7, '0');
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(dms[1]),
      );
      ResultFormatter.altitude(decodeResult, Number(dms[2]));
      ResultFormatter.position(decodeResult, {
        latitude:
          CoordinateUtils.getDirection(dms[4]) *
          CoordinateUtils.dmsToDecimalDegrees(
            Number(lat.substring(0, 2)),
            Number(lat.substring(2, 4)),
            Number(lat.substring(4, 6)),
          ),
        longitude:
          CoordinateUtils.getDirection(dms[6]) *
          CoordinateUtils.dmsToDecimalDegrees(
            Number(lon.substring(0, 3)),
            Number(lon.substring(3, 5)),
            Number(lon.substring(5, 7)),
          ),
      });
      ResultFormatter.unknown(decodeResult, dms[3]);
      decodeResult.decoded = true;
      decodeResult.decoder.decodeLevel = 'partial';
      return decodeResult;
    }

    const fields = message.text.split(',');
    // Some senders put a comma between latitude and longitude:
    // `152936,37988,1738, 157,N 28.363,W 82.087`.
    if (
      fields.length === 6 &&
      /^\s*[NS]/.test(fields[4]) &&
      /^\s*[EW]/.test(fields[5])
    ) {
      fields.splice(4, 2, `${fields[4].trim()} ${fields[5].trim()}`);
    }
    // Others lead with the flight and the date:
    // `PC25ZE/30NOV26 15:32:30,35033,1809, 216,N 50.691 E  7.582`.
    let flight: string | undefined;
    let day: number | undefined;
    const lead =
      /^([A-Z0-9]{2,8})\/(\d{2})[A-Z]{3}\d{2} (\d{2}):(\d{2}):(\d{2})$/.exec(
        fields[0],
      );
    if (lead) {
      flight = lead[1];
      day = Number(lead[2]);
      fields[0] = `${lead[3]}${lead[4]}${lead[5]}`;
    }
    const time = /^\d{6}$/.test(fields[0])
      ? DateTimeUtils.convertHHMMSSToTod(fields[0])
      : NaN;
    if (fields.length !== 5 || Number.isNaN(time)) {
      if (options.debug) {
        console.log(`Decoder: Unknown 16 message: ${message.text}`);
      }
      decodeResult.remaining.text = message.text;
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
      return decodeResult;
    }

    if (flight) {
      ResultFormatter.flightNumber(decodeResult, flight);
    }
    if (day !== undefined) {
      ResultFormatter.day(decodeResult, day);
    }
    ResultFormatter.timestamp(decodeResult, time);
    if (fields[1] !== '') {
      ResultFormatter.altitude(decodeResult, Number(fields[1]));
    }
    ResultFormatter.eta(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(fields[2]),
    );
    ResultFormatter.unknown(decodeResult, fields[3]);
    const temp = fields[4].split('/');
    const posFields = temp[0].trim().split(/\s+/);
    if (posFields.length === 4) {
      ResultFormatter.position(decodeResult, {
        latitude:
          CoordinateUtils.getDirection(posFields[0]) * Number(posFields[1]),
        longitude:
          CoordinateUtils.getDirection(posFields[2]) * Number(posFields[3]),
      });
    } else if (posFields.length === 2) {
      ResultFormatter.position(decodeResult, {
        latitude:
          CoordinateUtils.getDirection(posFields[0][0]) *
          CoordinateUtils.decimalMinutesToDecimalDegrees(
            Number(posFields[0].slice(1)),
          ),
        longitude:
          CoordinateUtils.getDirection(posFields[1][0]) *
          CoordinateUtils.decimalMinutesToDecimalDegrees(
            Number(posFields[1].slice(1)),
          ),
      });
    } else {
      // Redacted
      //ResultFormatter.unknown(decodeResult, fields[4]);
    }

    if (temp.length > 1) {
      ResultFormatter.flightNumber(decodeResult, temp[1]);
    }
    decodeResult.decoded = true;
    decodeResult.decoder.decodeLevel = 'partial';

    return decodeResult;
  }
}
