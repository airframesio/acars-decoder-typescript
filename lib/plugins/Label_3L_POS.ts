import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// Jetstar label 3L position report, decimal degrees and the UTC time:
//
//   S 33.984/E151.553 /UTC 0004
const POS_REGEX =
  /^([NS])\s*(\d{1,2}\.\d{3})\s*\/\s*([EW])\s*(\d{1,3}\.\d{3})\s*\/\s*UTC\s+((?:[01]\d|2[0-3])[0-5]\d)\s*$/;

export class Label_3L_POS extends DecoderPlugin {
  name = 'label-3l-pos';

  qualifiers() {
    return {
      labels: ['3L'],
      preambles: ['N', 'S'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const m = message.text.match(POS_REGEX);
    const latitude = m ? Number(m[2]) : NaN;
    const longitude = m ? Number(m[4]) : NaN;
    if (!m || latitude > 90 || longitude > 180) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.position(decodeResult, {
      latitude: m[1] === 'S' ? -latitude : latitude,
      longitude: m[3] === 'W' ? -longitude : longitude,
    });
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(m[5]),
    );
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
