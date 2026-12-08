import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  dayMonthYear,
  isClock,
  isValidPosition,
  signedTemperature,
  utcEpoch,
} from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// China Southern label 18 position report:
//
//   POX,CSN3097 ,08DEC26,055609,ZGGG,RCTP,N023.63,E0119.88,290, 157,702, 33.2,-104.3,049,-27.1,062209, 32800,
//
// flight, date, UTC time, departure and destination, latitude and longitude
// in decimal degrees, flight level, a value not decoded yet, Mach x 1000,
// three values not decoded yet, static air temperature (C), ETA (HHMMSS) and
// a last value not decoded yet.
const COORD = /^([NSEW])(\d{1,4}\.\d+)$/;

export class Label_18_POX extends DecoderPlugin {
  name = 'label-18-pox';

  qualifiers() {
    return {
      labels: ['18'],
      preambles: ['POX,'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const f = message.text.trim().split(',');
    if (f.length === 18 && f[17].trim() === '') {
      f.pop();
    }
    const date = f.length === 17 ? dayMonthYear(f[2]) : undefined;
    const lat = COORD.exec(f[6] ?? '');
    const lon = COORD.exec(f[7] ?? '');
    const latitude =
      lat && /[NS]/.test(lat[1])
        ? (lat[1] === 'S' ? -1 : 1) * Number(lat[2])
        : NaN;
    const longitude =
      lon && /[EW]/.test(lon[1])
        ? (lon[1] === 'W' ? -1 : 1) * Number(lon[2])
        : NaN;
    if (
      !date ||
      !/^\d{6}$/.test(f[3]) ||
      !isClock(f[3]) ||
      !/^[A-Z]{4}$/.test(f[4]) ||
      !/^[A-Z]{4}$/.test(f[5]) ||
      !/^\d{3}$/.test(f[8]) ||
      !isValidPosition(latitude, longitude)
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.flightNumber(decodeResult, f[1].trim());
    ResultFormatter.timestamp(
      decodeResult,
      utcEpoch(
        date[0],
        date[1],
        date[2],
        Number(f[3].substring(0, 2)),
        Number(f[3].substring(2, 4)),
        Number(f[3].substring(4, 6)),
      ),
    );
    ResultFormatter.departureAirport(decodeResult, f[4]);
    ResultFormatter.arrivalAirport(decodeResult, f[5]);
    ResultFormatter.position(decodeResult, { latitude, longitude });
    ResultFormatter.altitude(decodeResult, Number(f[8]) * 100);
    ResultFormatter.unknown(decodeResult, f[9].trim());
    if (/^\s*\d{3}$/.test(f[10]) && Number(f[10]) >= 100) {
      ResultFormatter.mach(decodeResult, Number(f[10]) / 1000);
    } else {
      ResultFormatter.unknown(decodeResult, f[10].trim());
    }
    ResultFormatter.unknownArr(
      decodeResult,
      f.slice(11, 14).map((s) => s.trim()),
    );
    const temperature = signedTemperature(f[14]);
    if (!Number.isNaN(temperature)) {
      ResultFormatter.temperature(decodeResult, String(temperature));
    } else {
      ResultFormatter.unknown(decodeResult, f[14].trim());
    }
    if (/^\d{6}$/.test(f[15]) && isClock(f[15])) {
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(f[15]),
      );
    } else {
      ResultFormatter.unknown(decodeResult, f[15].trim());
    }
    if (f[16].trim() !== '') {
      ResultFormatter.unknown(decodeResult, f[16].trim());
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
