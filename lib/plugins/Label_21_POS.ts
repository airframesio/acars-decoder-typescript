import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { isValidPosition, windHundredths } from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// Position Report
export class Label_21_POS extends DecoderPlugin {
  name = 'label-21-pos';

  qualifiers() {
    return {
      labels: ['21'],
      preambles: ['POS'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    decodeResult.raw.preamble = message.text.substring(0, 3);

    const content = message.text.substring(3);
    const fields = content.split(',');

    if (fields.length == 9) {
      // POSN 37.550W 76.436,  98,110800,23961,25820,  65,-23,114212,KRDU
      processPosition(decodeResult, fields[0].trim());
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[2]),
      );
      ResultFormatter.altitude(decodeResult, Number(fields[3]));
      ResultFormatter.temperature(decodeResult, fields[6].replace(/ /g, ''));
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[7]),
      );
      ResultFormatter.arrivalAirport(decodeResult, fields[8]);

      // Heading (degrees), then the wind: direction in hundredths of a
      // degree and speed in knots. Frontier sends the same values on label
      // 22, where the wind pair shares one field (`26525 112`).
      const heading = fields[1].trim();
      if (/^\d{1,3}$/.test(heading) && Number(heading) <= 360) {
        ResultFormatter.heading(decodeResult, Number(heading));
      } else {
        ResultFormatter.unknown(decodeResult, fields[1]);
      }
      const wind = windHundredths(fields[4], fields[5]);
      if (wind) {
        ResultFormatter.wind(decodeResult, wind.direction, wind.speed);
      } else {
        ResultFormatter.unknownArr(decodeResult, [fields[4], fields[5]]);
      }

      this.setDecodeLevel(decodeResult, true);
    } else {
      // Unknown!
      this.debug(
        options,
        `Unknown variation. Field count: ${fields.length}, content: ${content}`,
      );
      this.setDecodeLevel(decodeResult, false);
    }
    return decodeResult;
  }
}
function processPosition(decodeResult: DecodeResult, value: string) {
  // N 39.841W 75.790
  if (
    value.length === 16 &&
    (value[0] === 'N' || value[0] === 'S') &&
    (value[8] === 'W' || value[8] === 'E')
  ) {
    const latDir = value[0] === 'N' ? 1 : -1;
    const lonDir = value[8] === 'E' ? 1 : -1;
    const latitude = latDir * Number(value.substring(1, 8));
    const longitude = lonDir * Number(value.substring(9, 16));
    if (isValidPosition(latitude, longitude)) {
      ResultFormatter.position(decodeResult, { latitude, longitude });
      return;
    }
  }
  // Not a position this plugin can read: keep the characters.
  ResultFormatter.unknown(decodeResult, value);
}
