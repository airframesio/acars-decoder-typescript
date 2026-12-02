import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { decodeAirbusFault } from '../utils/airbus_fault';

export class Label_H1_WRN extends DecoderPlugin {
  name = 'label-h1-wrn';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['WRN', '#CFBWRN', '.1/WRN', '#CFB.1/WRN'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Warning Message');
    if (!decodeAirbusFault(decodeResult, message.text, '/WN')) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    this.setDecodeLevel(decodeResult, true, 'partial');
    return decodeResult;
  }
}
