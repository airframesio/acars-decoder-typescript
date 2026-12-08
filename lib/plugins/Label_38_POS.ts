import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  utcEpoch,
  isValidPosition,
  signedTemperature,
  windHundredths,
} from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// Finnair label 38 position report, longitude first:
//
//   /AY1671/081226/E 15.310/N 54.118/36025/-------/ /- 61/33077/ 96 /100/
//
// flight, date (DDMMYY), longitude and latitude in decimal degrees, altitude
// (ft), two fields left empty, static air temperature (C), wind direction in
// hundredths of a degree and speed (kt), and a value not decoded yet. The
// report carries no time of day.
const REGEX =
  /^\/([A-Z0-9]{2}\d{1,4}[A-Z]?)\/(\d{2})(\d{2})(\d{2})\/([EW])\s*(\d{1,3}\.\d+)\/([NS])\s*(\d{1,2}\.\d+)\/(-?\d{1,5})\/([^/]*)\/([^/]*)\/([^/]*)\/([^/]*)\/([^/]*)\/([^/]*)\/\s*$/;

export class Label_38_POS extends DecoderPlugin {
  name = 'label-38-pos';

  qualifiers() {
    return {
      labels: ['38'],
      preambles: ['/'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const m = REGEX.exec(message.text.trim());
    const longitude = m ? (m[5] === 'W' ? -1 : 1) * Number(m[6]) : NaN;
    const latitude = m ? (m[7] === 'S' ? -1 : 1) * Number(m[8]) : NaN;
    if (
      !m ||
      Number.isNaN(
        utcEpoch(2000 + Number(m[4]), Number(m[3]), Number(m[2]), 0, 0, 0),
      ) ||
      !isValidPosition(latitude, longitude)
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.flightNumber(decodeResult, m[1]);
    ResultFormatter.day(decodeResult, Number(m[2]));
    ResultFormatter.month(decodeResult, Number(m[3]));
    decodeResult.raw.year = 2000 + Number(m[4]);
    ResultFormatter.position(decodeResult, { latitude, longitude });
    ResultFormatter.altitude(decodeResult, Number(m[9]));
    // Not filled on the samples seen: '-------' and ' '.
    for (const empty of [m[10], m[11]]) {
      if (!/^[\s-]*$/.test(empty)) {
        ResultFormatter.unknown(decodeResult, empty.trim());
      }
    }
    const temperature = signedTemperature(m[12]);
    if (!Number.isNaN(temperature)) {
      ResultFormatter.temperature(decodeResult, String(temperature));
    } else if (m[12].trim() !== '') {
      ResultFormatter.unknown(decodeResult, m[12].trim());
    }
    const wind = windHundredths(m[13], m[14]);
    if (wind) {
      ResultFormatter.wind(decodeResult, wind.direction, wind.speed);
    } else {
      ResultFormatter.unknown(decodeResult, `${m[13].trim()},${m[14].trim()}`);
    }
    if (m[15].trim() !== '') {
      ResultFormatter.unknown(decodeResult, m[15].trim());
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
