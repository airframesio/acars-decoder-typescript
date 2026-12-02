import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';

// Label 15 `REQPOS`: the ground asking the aircraft for a position report
// (Qatar Airways and others). The message carries nothing else.
export class Label_15_REQPOS extends DecoderPlugin {
  name = 'label-15-reqpos';

  qualifiers() {
    return {
      labels: ['15'],
      preambles: ['REQPOS'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Request');
    if (message.text.trim() !== 'REQPOS') {
      return this.failUnknown(decodeResult, message.text, options);
    }
    this.setDecodeLevel(decodeResult, true, 'full');
    return decodeResult;
  }
}
