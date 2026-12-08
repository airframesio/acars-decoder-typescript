import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  dayMonthYear,
  isClock,
  isValidPosition,
  signedTemperature,
  utcEpoch,
  windHundredths,
} from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// Label 17 position report (Wizz Air, Delta, Wamos and others), comma
// separated:
//
//   055900,39007,0729, 12320,N 49.037,E 9.659,08DEC26,34310, 54,- 66
//
// UTC time, altitude (ft), ETA, a value not decoded yet, latitude and
// longitude in decimal degrees, date, wind direction in hundredths of a
// degree and speed (kt), and static air temperature (C).
const REGEX =
  /^(\d{6}),(-?\d{1,5}),(\d{4}),\s*(\d{0,6}),([NS])\s*(\d{1,2}\.\d+),([EW])\s*(\d{1,3}\.\d+),(\d{2}[A-Z]{3}\d{2}),\s*(\d{1,5}),\s*(\d{1,3}),\s*([-+]?\s*\d{1,2})\s*$/;

export class Label_17_POS extends DecoderPlugin {
  name = 'label-17-pos';

  qualifiers() {
    return {
      labels: ['17'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const m = REGEX.exec(message.text.trim());
    const date = m ? dayMonthYear(m[9]) : undefined;
    const latitude = m ? (m[5] === 'S' ? -1 : 1) * Number(m[6]) : NaN;
    const longitude = m ? (m[7] === 'W' ? -1 : 1) * Number(m[8]) : NaN;
    if (
      !m ||
      !date ||
      !isClock(m[1]) ||
      !isValidPosition(latitude, longitude)
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const at = utcEpoch(
      date[0],
      date[1],
      date[2],
      Number(m[1].substring(0, 2)),
      Number(m[1].substring(2, 4)),
      Number(m[1].substring(4, 6)),
    );
    ResultFormatter.timestamp(decodeResult, at);
    ResultFormatter.altitude(decodeResult, Number(m[2]));
    if (isClock(m[3])) {
      ResultFormatter.eta(decodeResult, DateTimeUtils.convertHHMMSSToTod(m[3]));
    } else {
      ResultFormatter.unknown(decodeResult, m[3]);
    }
    if (m[4] !== '') {
      ResultFormatter.unknown(decodeResult, m[4]);
    }
    ResultFormatter.position(decodeResult, { latitude, longitude });
    const wind = windHundredths(m[10], m[11]);
    if (wind) {
      ResultFormatter.wind(decodeResult, wind.direction, wind.speed);
    } else {
      ResultFormatter.unknown(decodeResult, `${m[10]},${m[11]}`);
    }
    const temperature = signedTemperature(m[12]);
    if (!Number.isNaN(temperature)) {
      ResultFormatter.temperature(decodeResult, String(temperature));
    } else {
      ResultFormatter.unknown(decodeResult, m[12]);
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
