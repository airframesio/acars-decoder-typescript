import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// JetBlue ground message uplink: 'PSO01,080553,MESSAGE, FLT 0712 OK TO PUSH'
// version, day and time (DDHHMM), 'MESSAGE', then free text.
const PSO_REGEX =
  /^PSO\d{2},(0[1-9]|[12]\d|3[01])((?:[01]\d|2[0-3])[0-5]\d),MESSAGE,\s*([\s\S]*?)\s*$/;

export class Label_44_PSO extends DecoderPlugin {
  name = 'label-44-pso';

  qualifiers() {
    return {
      labels: ['44'],
      preambles: ['PSO'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Ground Message');
    const m = PSO_REGEX.exec(message.text);
    if (!m) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.day(decodeResult, Number(m[1]));
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(m[2]),
    );
    if (m[3] !== '') {
      ResultFormatter.text(decodeResult, m[3]);
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
