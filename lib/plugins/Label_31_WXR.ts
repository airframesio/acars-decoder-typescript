import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// Southwest label 31 weather request:
//
//   WXR04
//   KOAK,A0000000
//
// The station the weather is wanted for, then flags not known (`A0000000`
// so far). The two digits after WXR are not known either.
export class Label_31_WXR extends DecoderPlugin {
  name = 'label-31-wxr';

  qualifiers() {
    return {
      labels: ['31'],
      preambles: ['WXR'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Weather Request');
    const m = message.text
      .trim()
      .match(/^WXR(\d{2})(?:\r\n|\n|\r)([A-Z]{4}),([A-Z0-9]*)$/);
    if (!m) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.raw(
      decodeResult,
      'weather_station',
      'WX_STN',
      'Weather Station',
      m[2],
    );
    ResultFormatter.unknownArr(decodeResult, [m[1], m[3]]);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
