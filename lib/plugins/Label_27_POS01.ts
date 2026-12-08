import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  isClock,
  isValidPosition,
  signedTemperature,
  windHundredths,
} from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// Aeroflot label 27 position report (mostly over HFDL):
//
//   POS01AFL1000 /07080544UUEEUMKK FUEL 81 TEMP- 49 WDIR32654 WSPD 59 LATN 57.473 LONE 20.414 ETA0619 TUR ALT 33994
//
// flight, then two digits not decoded yet, the day and UTC time (DDHHMM),
// departure and destination, fuel on board as sent (hundreds of kg on the
// samples seen), static air temperature (C), wind direction in hundredths of
// a degree, wind speed (kt), latitude and longitude in decimal degrees, ETA,
// an optional word not decoded yet (`TUR`) and altitude (ft).
const REGEX =
  /^POS01([A-Z0-9]{3,8})\s*\/(\d{2})(\d{2})(\d{4})([A-Z]{4})([A-Z]{4}) FUEL\s*(\d{1,6}) TEMP\s*([-+]?\s*\d{1,2}) WDIR\s*(\d{1,5}) WSPD\s*(\d{1,3}) LAT([NS])\s*(\d{1,2}\.\d+) LON([EW])\s*(\d{1,3}\.\d+) ETA(\d{4})(?: ([A-Z]{1,5}))? ALT\s*(-?\d{1,5})\s*$/;

export class Label_27_POS01 extends DecoderPlugin {
  name = 'label-27-pos01';

  qualifiers() {
    return {
      labels: ['27'],
      preambles: ['POS01'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const m = REGEX.exec(message.text.trim());
    const latitude = m ? (m[11] === 'S' ? -1 : 1) * Number(m[12]) : NaN;
    const longitude = m ? (m[13] === 'W' ? -1 : 1) * Number(m[14]) : NaN;
    const day = m ? Number(m[3]) : NaN;
    if (
      !m ||
      day < 1 ||
      day > 31 ||
      !isClock(m[4]) ||
      !isValidPosition(latitude, longitude)
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.flightNumber(decodeResult, m[1]);
    // Not the month: the December 2026 samples sent 07 and 08 here (maybe the
    // departure day). Left in remaining until a sample shows what it is.
    ResultFormatter.unknown(decodeResult, m[2]);
    ResultFormatter.day(decodeResult, day);
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(m[4]),
    );
    ResultFormatter.departureAirport(decodeResult, m[5]);
    ResultFormatter.arrivalAirport(decodeResult, m[6]);
    ResultFormatter.currentFuel(decodeResult, Number(m[7]));
    const temperature = signedTemperature(m[8]);
    if (!Number.isNaN(temperature)) {
      ResultFormatter.temperature(decodeResult, String(temperature));
    } else {
      ResultFormatter.unknown(decodeResult, m[8]);
    }
    const wind = windHundredths(m[9], m[10]);
    if (wind) {
      ResultFormatter.wind(decodeResult, wind.direction, wind.speed);
    } else {
      ResultFormatter.unknown(decodeResult, `WDIR${m[9]} WSPD ${m[10]}`);
    }
    ResultFormatter.position(decodeResult, { latitude, longitude });
    if (isClock(m[15])) {
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(m[15]),
      );
    } else {
      ResultFormatter.unknown(decodeResult, `ETA${m[15]}`);
    }
    if (m[16]) {
      ResultFormatter.unknown(decodeResult, m[16]);
    }
    ResultFormatter.altitude(decodeResult, Number(m[17]));
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
