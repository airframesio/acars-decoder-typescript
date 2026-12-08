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

// Korean Air label 41 position report:
//
//   RKSI/VVDN/08DEC26/----/27053/ 44/- 49/0558/0753/N 21.580/E119.282/38002/45400/
//
// departure and destination, date, `----`, wind direction in hundredths of a
// degree and speed (kt), static air temperature (C), UTC time (HHMM), ETA,
// latitude and longitude in decimal degrees, altitude (ft) and a value not
// decoded yet. Another fleet fills the fourth field and sends other values in
// the wind and ETA places (`VTBS/RKSI/08DEC26/1/-87/55/-46/0558/0603/...`,
// an ETA five minutes away 600 NM out); those stay undecoded.
const REGEX =
  /^([A-Z]{4})\/([A-Z]{4})\/(\d{2}[A-Z]{3}\d{2})\/([^/]*)\/([^/]*)\/([^/]*)\/([^/]*)\/(\d{4})\/(\d{4})\/([NS])\s*(\d{1,2}\.\d+)\/([EW])\s*(\d{1,3}\.\d+)\/(-?\d{1,5})\/([^/]*)\/\s*$/;

export class Label_41_POS extends DecoderPlugin {
  name = 'label-41-pos';

  qualifiers() {
    return {
      labels: ['41'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const m = REGEX.exec(message.text.trim());
    const date = m ? dayMonthYear(m[3]) : undefined;
    const latitude = m ? (m[10] === 'S' ? -1 : 1) * Number(m[11]) : NaN;
    const longitude = m ? (m[12] === 'W' ? -1 : 1) * Number(m[13]) : NaN;
    if (
      !m ||
      !date ||
      !isClock(m[8]) ||
      !isValidPosition(latitude, longitude)
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.departureAirport(decodeResult, m[1]);
    ResultFormatter.arrivalAirport(decodeResult, m[2]);
    ResultFormatter.timestamp(
      decodeResult,
      utcEpoch(
        date[0],
        date[1],
        date[2],
        Number(m[8].substring(0, 2)),
        Number(m[8].substring(2, 4)),
        0,
      ),
    );
    const standard = m[4].trim() === '----';
    const wind = standard ? windHundredths(m[5], m[6]) : undefined;
    const temperature = signedTemperature(m[7]);
    if (wind && !Number.isNaN(temperature)) {
      ResultFormatter.wind(decodeResult, wind.direction, wind.speed);
      ResultFormatter.temperature(decodeResult, String(temperature));
    } else {
      ResultFormatter.unknownArr(
        decodeResult,
        [m[4], m[5], m[6], m[7]].map((s) => s.trim()),
        '/',
      );
    }
    if (standard && isClock(m[9])) {
      ResultFormatter.eta(decodeResult, DateTimeUtils.convertHHMMSSToTod(m[9]));
    } else {
      ResultFormatter.unknown(decodeResult, m[9], '/');
    }
    ResultFormatter.position(decodeResult, { latitude, longitude });
    ResultFormatter.altitude(decodeResult, Number(m[14]));
    if (m[15].trim() !== '') {
      ResultFormatter.unknown(decodeResult, m[15].trim(), '/');
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
