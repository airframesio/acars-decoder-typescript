import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

/** INI route header. Date-like prefix and the operator's suffix stay opaque. */
export class Label_10_INI extends DecoderPlugin {
  name = 'label-10-ini';
  qualifiers() {
    return { labels: ['10'], preambles: [':INI'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'Flight Initialisation (INI)');
    const match = message.text.match(
      /^:INI(\d{4})([A-Z]{4})([A-Z]{4})(\d{4}[A-Z0-9][\s\S]*)$/,
    );
    if (!match) return this.failUnknown(result, message.text, options);
    ResultFormatter.departureAirport(result, match[2]);
    ResultFormatter.arrivalAirport(result, match[3]);
    // Recent traffic has 1204 on December 4, not the actual report clock.
    // The suffix includes more than one token; none are established counters.
    ResultFormatter.unknown(result, match[1] + ' ' + match[4]);
    this.setDecodeLevel(result, true);
    return result;
  }
}
