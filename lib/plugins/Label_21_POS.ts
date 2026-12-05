import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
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
      const position = parsePosition(fields[0].trim());
      const clock = /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/;
      const temperature = fields[6].replace(/ /g, '');
      if (
        !position ||
        !clock.test(fields[2].trim()) ||
        !clock.test(fields[7].trim()) ||
        !/^-?\d{1,5}$/.test(fields[3].trim()) ||
        !/^[+-]?\d{1,3}$/.test(temperature) ||
        Number(temperature) < -100 ||
        Number(temperature) > 60 ||
        !/^[A-Z]{4}$/.test(fields[8].trim())
      ) {
        return this.failUnknown(decodeResult, message.text, options);
      }
      ResultFormatter.position(decodeResult, position);
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[2].trim()),
      );
      ResultFormatter.altitude(decodeResult, Number(fields[3]));
      ResultFormatter.temperature(decodeResult, fields[6].replace(/ /g, ''));
      ResultFormatter.eta(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[7].trim()),
      );
      ResultFormatter.arrivalAirport(decodeResult, fields[8].trim());

      ResultFormatter.unknownArr(decodeResult, [
        fields[1],
        fields[4],
        fields[5],
      ]);

      this.setDecodeLevel(decodeResult, true, 'partial');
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
function parsePosition(value: string) {
  // Whole fields avoid dropping the last decimal digit or shifting a 3-digit longitude.
  const match = value.match(
    /^([NS])\s*(\d{1,2}\.\d{3})([EW])\s*(\d{1,3}\.\d{3})$/,
  );
  if (!match || Number(match[2]) > 90 || Number(match[4]) > 180)
    return undefined;
  return {
    latitude: Number(match[2]) * (match[1] === 'S' ? -1 : 1),
    longitude: Number(match[4]) * (match[3] === 'W' ? -1 : 1),
  };
}
