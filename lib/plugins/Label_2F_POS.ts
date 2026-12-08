import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  isClock,
  isValidPosition,
  signedTemperature,
} from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// Air France label 2F position report: UTC time (HHMM), latitude and
// longitude in signed hundredths of a degree and altitude (ft):
//
//   0557+3976-7211/41348
//
// Some aircraft add the route and more values:
//
//   0558+4822+125/20140 DIAP/LFPG/19964/ +25/ -21/0.62/226128/212411/38.0/DOMUS /BANOX / -33/ 25
//
// departure and destination, a value not decoded yet, a signed value not
// decoded yet, static air temperature (C), Mach, three values not decoded
// yet, the last and next waypoints and two values not decoded yet.
// Latitude and longitude are unpadded hundredths of a degree (`+518` is
// 5.18, `-312` is -3.12), so neither has a fixed width.
const HEAD = /^(\d{4})([+-]\d{1,4})([+-]\d{1,5})\/(-?\d{1,5})(?:\s+(.*))?$/;

export class Label_2F_POS extends DecoderPlugin {
  name = 'label-2f-pos';

  qualifiers() {
    return {
      labels: ['2F'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const m = HEAD.exec(message.text.trim());
    const latitude = m ? Number(m[2]) / 100 : NaN;
    const longitude = m ? Number(m[3]) / 100 : NaN;
    if (!m || !isClock(m[1]) || !isValidPosition(latitude, longitude)) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(m[1]),
    );
    ResultFormatter.position(decodeResult, { latitude, longitude });
    ResultFormatter.altitude(decodeResult, Number(m[4]));

    if (m[5]) {
      const f = m[5].split('/').map((s) => s.trim());
      if (
        f.length < 12 ||
        !/^[A-Z]{4}$/.test(f[0]) ||
        !/^[A-Z]{4}$/.test(f[1])
      ) {
        ResultFormatter.unknown(decodeResult, m[5], ' ');
      } else {
        ResultFormatter.departureAirport(decodeResult, f[0]);
        ResultFormatter.arrivalAirport(decodeResult, f[1]);
        ResultFormatter.unknownArr(decodeResult, [f[2], f[3]], '/');
        const temperature = signedTemperature(f[4]);
        if (!Number.isNaN(temperature)) {
          ResultFormatter.temperature(decodeResult, String(temperature));
        } else {
          ResultFormatter.unknown(decodeResult, f[4], '/');
        }
        if (/^0?\.\d{2,3}$/.test(f[5])) {
          ResultFormatter.mach(decodeResult, Number(f[5]));
        } else {
          ResultFormatter.unknown(decodeResult, f[5], '/');
        }
        ResultFormatter.unknownArr(decodeResult, f.slice(6, 9), '/');
        if (/^[A-Z0-9-]{2,7}$/.test(f[9])) {
          ResultFormatter.waypoint(decodeResult, f[9]);
        } else if (f[9] !== '') {
          ResultFormatter.unknown(decodeResult, f[9], '/');
        }
        if (/^[A-Z0-9-]{2,7}$/.test(f[10])) {
          ResultFormatter.nextWaypoint(decodeResult, f[10]);
        } else if (f[10] !== '') {
          ResultFormatter.unknown(decodeResult, f[10], '/');
        }
        const rest = f.slice(11).filter((s) => s !== '');
        if (rest.length > 0) {
          ResultFormatter.unknownArr(decodeResult, rest, '/');
        }
      }
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
