import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

/** Observed compact destination / ETA report; the final numeric field is opaque. */
export class Label_22_Compact_ETA extends DecoderPlugin {
  name = 'label-22-compact-eta';
  qualifiers() {
    return { labels: ['22'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'Compact ETA Report');
    const m = message.text
      .trim()
      .match(/^([A-Z]{4})((?:[01]\d|2[0-3])[0-5]\d)(\d{5})$/);
    if (!m) return this.failUnknown(result, message.text, options);
    ResultFormatter.arrivalAirport(result, m[1]);
    ResultFormatter.eta(result, DateTimeUtils.convertHHMMSSToTod(m[2]));
    ResultFormatter.unknown(result, m[3]);
    this.setDecodeLevel(result, true);
    return result;
  }
}
