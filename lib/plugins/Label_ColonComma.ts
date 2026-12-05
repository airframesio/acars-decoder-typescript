import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_ColonComma extends DecoderPlugin {
  name = 'label-colon-comma';

  qualifiers() {
    return {
      labels: [':;'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;

    const kHz = Number(message.text);
    if (!Number.isFinite(kHz) || message.text.trim().length === 0) {
      ResultFormatter.unknown(decodeResult, message.text);
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
      return decodeResult;
    }

    decodeResult.raw.frequency = kHz / 1000;

    decodeResult.formatted.description =
      'Aircraft Transceiver Frequency Change';
    decodeResult.formatted.items.push({
      type: 'frequency',
      label: 'Frequency',
      value: `${decodeResult.raw.frequency} MHz`,
      code: 'FREQ',
    });

    decodeResult.decoded = true;
    decodeResult.decoder.decodeLevel = 'full';

    return decodeResult;
  }
}
