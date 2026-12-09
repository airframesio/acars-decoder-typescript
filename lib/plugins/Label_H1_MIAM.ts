import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { MIAMCoreUtils } from '../utils/miam';
import { ResultFormatter } from '../utils/result_formatter';
import { Label_MA } from './Label_MA';

/** `#T1B` / `#T2B` sublabel in front of the frame. */
const SUBLABEL = /^#(T\d)B/;
/** T, body padding, header padding, a base-41 header, `/`. */
const FRAME = /^T[AB.-][AB][0-9A-Z:()*+#]{4,15}\//;

/**
 * MIAM single transfers sent on H1 in base 41 (`TBB0...`), optionally behind
 * a `#T1B` or `#T2B` sublabel. Read like label MA messages.
 */
export class Label_H1_MIAM extends Label_MA {
  name = 'label-h1-miam';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['TA', 'TB', 'T-', 'T.', '#T1BT', '#T2BT'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const sub = SUBLABEL.exec(message.text);
    const frame = sub ? message.text.substring(sub[0].length) : message.text;
    if (!FRAME.test(frame)) return this.notDecoded(message);

    // A whole frame must pass its CRC and name a printable application, or it
    // is not taken for MIAM at all.
    const parsed = MIAMCoreUtils.parse(frame);
    if (!parsed.decoded) return this.notDecoded(message);
    const pdu = parsed.message.data;
    const appId = pdu.non_acars
      ? pdu.non_acars.appId
      : pdu.acars
        ? pdu.acars.label + (pdu.acars.sublabel ?? '') + (pdu.acars.mfi ?? '')
        : undefined;
    if ((pdu.complete && !pdu.crcOk) || !appId || !/^[!-~]+$/.test(appId)) {
      return this.notDecoded(message);
    }

    const result = super.decode({ ...message, text: frame }, options);
    result.decoder.name = this.name;
    result.message = message;
    if (sub && result.decoded) {
      // the sublabel goes first, as it comes first in the message
      const before = result.formatted.items.length;
      ResultFormatter.sublabel(result, sub[1]);
      const item = result.formatted.items.splice(before, 1)[0];
      result.formatted.items.unshift(item);
    }
    return result;
  }

  private notDecoded(message: Message): DecodeResult {
    const result = this.defaultResult();
    result.decoder.name = this.name;
    result.message = message;
    return result;
  }
}
