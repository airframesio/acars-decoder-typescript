import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { DateTimeUtils } from '../DateTimeUtils';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_4A_DOOR extends DecoderPlugin {
  name = 'label-4a-door';

  qualifiers() {
    return {
      // PSA sends the same report on label 22, sometimes with the door
      // name padded (`DOOR/CARGO     OPEN 0411`)
      labels: ['4A', '22'],
      preambles: ['DOOR'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Latest New Format');

    const m = message.text
      .trim()
      .match(/^DOOR\/([A-Z0-9]+) +([A-Z]+) +((?:[01]\d|2[0-3])[0-5]\d)$/);
    if (!m) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.door_event(decodeResult, m[1], m[2]);
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(m[3] + '00'),
    );
    this.setDecodeLevel(decodeResult, true);

    return decodeResult;
  }
}
