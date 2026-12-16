import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';
import { base64ToUint8Array, inflateData } from '../utils/compression';

const textDecoder = new TextDecoder();

export class Label_H1_OHMA extends DecoderPlugin {
  name = 'label-h1-ohma';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['OHMA', '/RTNBOCR.OHMA', '#T1B/RTNBOCR.OHMA'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    let decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.formatted.description = 'OHMA Message';
    decodeResult.message = message;

    try {
      const marker = 'OHMA';
      const markerIndex = message.text.indexOf(marker);
      if (markerIndex === -1) {
        throw new Error('OHMA marker not found');
      }
      const data = message.text.slice(markerIndex + marker.length);
      const compressedBuffer = base64ToUint8Array(data);
      const result = inflateData(compressedBuffer, false);
      if (!result || result.length === 0) {
        throw new Error('Decompression produced no output');
      }
      const jsonText = textDecoder.decode(result);

      let formattedMsg;
      let jsonMessage;
      try {
        jsonMessage = JSON.parse(jsonText).message;
      } catch {
        jsonMessage = jsonText;
      }

      try {
        const ohmaMsg = JSON.parse(jsonMessage);
        formattedMsg = JSON.stringify(ohmaMsg, null, 2);
      } catch {
        formattedMsg = jsonMessage;
      }
      decodeResult.decoded = true;
      decodeResult.decoder.decodeLevel = 'full';
      decodeResult.raw.ohma = jsonText;
      decodeResult.formatted.items.push({
        type: 'ohma',
        code: 'OHMA',
        label: 'OHMA Downlink',
        value: formattedMsg,
      });
    } catch (e) {
      // Unknown
      if (options.debug) {
        console.log(`Decoder: Unknown H1 OHMA message: ${message.text}`, e);
      }
      ResultFormatter.unknown(decodeResult, message.text);
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
    }

    return decodeResult;
  }
}
