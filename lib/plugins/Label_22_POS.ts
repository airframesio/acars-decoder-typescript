import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { signedTemperature, windHundredths } from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

// Position Report
export class Label_22_POS extends DecoderPlugin {
  name = 'label-22-pos';

  qualifiers() {
    return {
      labels: ['22'],
      preambles: ['N', 'S'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    const fields = message.text.split(',');

    if (fields.length !== 11) {
      this.debug(
        options,
        `Unknown variation. Field count: ${fields.length}, content: ${fields.join(',')}`,
      );
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    // The position is DDMMSS (degrees, minutes, seconds), e.g. 394138 is
    // 39°41'38", not the decimal fraction 39.4138.
    ResultFormatter.position(
      decodeResult,
      CoordinateUtils.decodeStringCoordinatesDMS(fields[0]),
    );
    if (!decodeResult.raw.position) {
      ResultFormatter.unknown(decodeResult, fields[0]);
    }

    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(fields[2]),
    );
    ResultFormatter.altitude(decodeResult, Number(fields[3]));

    // `-------, , , ,M 51,26525 112, 195,`: placeholders, static air
    // temperature (M is minus), the wind (direction in hundredths of a
    // degree, speed in knots) and the heading, as on Frontier's label 21.
    const rest: string[] = [];
    const notSent = (s: string) => /^[\s-]*$/.test(s);
    for (const f of [fields[1], fields[4], fields[5], fields[6]]) {
      if (!notSent(f)) rest.push(f);
    }
    const temperature = signedTemperature(fields[7]);
    if (!Number.isNaN(temperature)) {
      ResultFormatter.temperature(decodeResult, String(temperature));
    } else if (!notSent(fields[7])) {
      rest.push(fields[7]);
    }
    const windPair = /^\s*(\d{1,5})\s+(\d{1,3})\s*$/.exec(fields[8]);
    const wind = windPair
      ? windHundredths(windPair[1], windPair[2])
      : undefined;
    if (wind) {
      ResultFormatter.wind(decodeResult, wind.direction, wind.speed);
    } else if (!notSent(fields[8])) {
      rest.push(fields[8]);
    }
    const heading = fields[9].trim();
    if (/^\d{1,3}$/.test(heading) && Number(heading) <= 360) {
      ResultFormatter.heading(decodeResult, Number(heading));
    } else if (!notSent(fields[9])) {
      rest.push(fields[9]);
    }
    if (!notSent(fields[10])) rest.push(fields[10]);
    if (rest.length > 0) {
      ResultFormatter.unknownArr(decodeResult, rest);
    }

    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
