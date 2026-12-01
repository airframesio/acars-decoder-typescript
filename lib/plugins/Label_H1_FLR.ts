import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { decodeAirbusFault } from '../utils/airbus_fault';

export class Label_H1_FLR extends DecoderPlugin {
  name = 'label-h1-flr';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['FLR', '#CFBFLR'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Fault Log Report');
    if (!decodeAirbusFault(decodeResult, message.text, '/FR')) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    this.setDecodeLevel(decodeResult, true, 'partial');
    return decodeResult;
  }
}
