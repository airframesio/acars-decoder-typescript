import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';

// Finnair ground uplink asking the aircraft for a position report.
export class Label_2F_PACE extends DecoderPlugin {
  name = 'label-2f-pace';

  qualifiers() {
    return {
      labels: ['2F'],
      preambles: ['PACEPOSREQ'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Request');
    if (message.text.trim() !== 'PACEPOSREQ') {
      return this.failUnknown(decodeResult, message.text, options);
    }
    decodeResult.formatted.items.push({
      type: 'request',
      code: 'REQPOS',
      label: 'Request',
      value: 'Position report',
    });
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
