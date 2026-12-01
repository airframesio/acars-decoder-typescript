import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// British Airways / BA CityFlyer `FST01` position report:
//
//   FST01<dep ICAO><arr ICAO><N|S><lat><E|W><lon><flight level><rest>
//
// The latitude is whole degrees followed by decimal places: six digits on the
// long-haul fleet (`N481099` = 48.1099), five on the short-haul one
// (`N51156` = 51.156). The longitude is always seven digits, four decimals
// (`E0002939` = 0.2939). The flight level follows in three characters, space
// padded below FL100 (`W0002281 23` = FL023). Long-haul reports carry the
// outside air temperature later on as `M61C` / `P  4C`. Every layout ends
// with the ETA and the report time, hhmm each (`15541535`: ETA 15:54, sent
// at 15:35).
//
// BA CityFlyer (CFE) and a few long-haul reports run more digits straight on
// after the longitude, so the flight level can't be told apart from what
// follows; those keep the rest as unknown.
const FST_REGEX =
  /^FST01([A-Z]{4})([A-Z]{4})([NS])(\d{5,6})([EW])(\d{7})(.*)$/s;
const TEMPERATURE_REGEX = /([MP])( {0,2}\d{1,2})C(?=\s|$)/;
const CLOCK_REGEX = /^(?:[01]\d|2[0-3])[0-5]\d$/;

export class Label_15_FST extends DecoderPlugin {
  name = 'label-15-fst';

  qualifiers() {
    return {
      labels: ['15'],
      preambles: ['FST01'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    const match = message.text.match(FST_REGEX);
    if (!match) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const [, departure, arrival, ns, latDigits, ew, lonDigits, rest] = match;

    const latitude =
      (Number(latDigits) / 10 ** (latDigits.length - 2)) *
      (ns === 'S' ? -1 : 1);
    const longitude = (Number(lonDigits) / 10000) * (ew === 'W' ? -1 : 1);
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    ResultFormatter.position(decodeResult, { latitude, longitude });

    let remaining = rest;
    const times = rest.match(/(\d{4})(\d{4})\s*$/);
    if (times && CLOCK_REGEX.test(times[1]) && CLOCK_REGEX.test(times[2])) {
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(times[2]),
      );
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(times[1]),
      );
      remaining = rest.slice(0, times.index);
    }
    // Flight level: three characters, then a space or the end of the text.
    const level = remaining.match(/^( {0,2}\d{1,3})(?= |$)/);
    if (level && level[1].length === 3) {
      ResultFormatter.altitude(decodeResult, Number(level[1].trim()) * 100);
      remaining = remaining.slice(3);

      const temperature = remaining.match(TEMPERATURE_REGEX);
      if (temperature) {
        const degrees = temperature[2].trim().padStart(2, '0');
        ResultFormatter.temperature(decodeResult, temperature[1] + degrees);
        remaining = remaining.replace(temperature[0], ' ');
      }
    }

    ResultFormatter.departureAirport(decodeResult, departure);
    ResultFormatter.arrivalAirport(decodeResult, arrival);

    const unknown = remaining.trim().replace(/\s+/g, ' ');
    if (unknown) {
      ResultFormatter.unknown(decodeResult, unknown, ' ');
    }

    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
