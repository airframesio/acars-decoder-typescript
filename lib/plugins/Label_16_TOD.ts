import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { CoordinateUtils } from '../utils/coordinate_utils';
import {
  isClock,
  isValidPosition,
  monthIndex,
  utcEpoch,
} from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// `N4449.21 W 9254.49`: DDMM.mm and DDDMM.mm with each part's leading zeros
// sent as spaces, so the field keeps its width.
const FIXED_DDM_REGEX =
  /^([NS])([ \d]{2})([ \d]{2})\.(\d{2}) ([EW])([ \d]{3})([ \d]{2})\.(\d{2})$/;

// A space-padded part: spaces only before the digits ('  ' is zero).
function padded(part: string): number {
  return /^ *\d*$/.test(part) ? Number(part.trim() || '0') : NaN;
}

function fixedWidthPosition(
  m: RegExpExecArray,
): { latitude: number; longitude: number } | undefined {
  const latDeg = padded(m[2]);
  const latMin = padded(m[3]);
  const lonDeg = padded(m[6]);
  const lonMin = padded(m[7]);
  if (
    [latDeg, latMin, lonDeg, lonMin].some(Number.isNaN) ||
    latMin >= 60 ||
    lonMin >= 60
  ) {
    return undefined;
  }
  return {
    latitude:
      CoordinateUtils.getDirection(m[1]) *
      (latDeg + (latMin + Number(m[4]) / 100) / 60),
    longitude:
      CoordinateUtils.getDirection(m[5]) *
      (lonDeg + (lonMin + Number(m[8]) / 100) / 60),
  };
}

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
      const part = (s: string, a: number, b: number) =>
        Number(s.substring(a, b));
      const latitude =
        CoordinateUtils.getDirection(dms[4]) *
        CoordinateUtils.dmsToDecimalDegrees(
          part(lat, 0, 2),
          part(lat, 2, 4),
          part(lat, 4, 6),
        );
      const longitude =
        CoordinateUtils.getDirection(dms[6]) *
        CoordinateUtils.dmsToDecimalDegrees(
          part(lon, 0, 3),
          part(lon, 3, 5),
          part(lon, 5, 7),
        );
      if (
        !isClock(dms[1]) ||
        part(lat, 2, 4) > 59 ||
        part(lat, 4, 6) > 59 ||
        part(lon, 3, 5) > 59 ||
        part(lon, 5, 7) > 59 ||
        !isValidPosition(latitude, longitude)
      ) {
        this.debug(options, 'Unknown 16 DMS position report:', message.text);
        this.setDecodeLevel(decodeResult, false);
        return decodeResult;
      }
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(dms[1]),
      );
      ResultFormatter.altitude(decodeResult, Number(dms[2]));
      ResultFormatter.position(decodeResult, { latitude, longitude });
      ResultFormatter.unknown(decodeResult, dms[3]);
      this.setDecodeLevel(decodeResult, true);
      return decodeResult;
    }

    const fields = message.text.split(',');
    // Some senders put a comma between latitude and longitude, in decimal
    // degrees: `152936,37988,1738, 157,N 28.363,W 82.087`.
    if (fields.length === 6) {
      const lat = /^\s*([NS])\s*(\d{1,2}\.\d+)\s*$/.exec(fields[4]);
      const lon = /^\s*([EW])\s*(\d{1,3}\.\d+)\s*$/.exec(fields[5]);
      if (lat && lon) {
        fields.splice(4, 2, `${lat[1]} ${lat[2]} ${lon[1]} ${lon[2]}`);
      }
    }
    // Others lead with the flight and the date:
    // `PC25ZE/30NOV26 15:32:30,35033,1809, 216,N 50.691 E  7.582`.
    let flight: string | undefined;
    let epoch: number | undefined;
    const lead =
      /^([A-Z0-9]{2,8})\/(\d{2})([A-Z]{3})(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(
        fields[0],
      );
    if (lead) {
      const at = utcEpoch(
        2000 + Number(lead[4]),
        monthIndex(lead[3]) + 1,
        Number(lead[2]),
        Number(lead[5]),
        Number(lead[6]),
        Number(lead[7]),
      );
      if (!Number.isNaN(at)) {
        flight = lead[1];
        epoch = at;
        fields[0] = `${lead[5]}${lead[6]}${lead[7]}`;
      }
    }
    const time =
      /^(\d{4}|\d{6})$/.test(fields[0]) && isClock(fields[0])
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
    ResultFormatter.timestamp(decodeResult, epoch ?? time);
    if (fields[1] !== '') {
      ResultFormatter.altitude(decodeResult, Number(fields[1]));
    }
    if (isClock(fields[2])) {
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[2]),
      );
    } else {
      ResultFormatter.unknown(decodeResult, fields[2]);
    }
    ResultFormatter.unknown(decodeResult, fields[3]);
    const temp = fields[4].split('/');
    const posFields = temp[0].trim().split(/\s+/);
    let position: { latitude: number; longitude: number } | undefined;
    // Degrees and decimal minutes in fixed width, leading zeros sent as
    // spaces: `N45 1.25 W 9228.04` is N4501.25 W09228.04.
    const fixed = FIXED_DDM_REGEX.exec(temp[0].trim());
    if (fixed) {
      position = fixedWidthPosition(fixed);
    } else if (posFields.length === 4) {
      position = {
        latitude:
          CoordinateUtils.getDirection(posFields[0]) * Number(posFields[1]),
        longitude:
          CoordinateUtils.getDirection(posFields[2]) * Number(posFields[3]),
      };
    } else if (posFields.length === 2) {
      // Degrees and decimal minutes: `N3835.95 W07858.88`.
      const minutes = (s: string) => Number(s.slice(1)) % 100;
      if (minutes(posFields[0]) < 60 && minutes(posFields[1]) < 60) {
        position = {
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
        };
      }
    }
    if (position && isValidPosition(position.latitude, position.longitude)) {
      ResultFormatter.position(decodeResult, position);
    } else if (fixed || posFields.length === 4 || posFields.length === 2) {
      ResultFormatter.unknown(decodeResult, temp[0]);
    }
    // Other position fields are redacted (`N . MMMM.MMM`).

    if (temp.length > 1) {
      ResultFormatter.flightNumber(decodeResult, temp[1]);
    }
    decodeResult.decoded = true;
    decodeResult.decoder.decodeLevel = 'partial';

    return decodeResult;
  }
}
