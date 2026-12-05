import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';
import { DateTimeUtils } from '../DateTimeUtils';

/** Compact operational route header; the numeric prefix and status stay opaque. */
export class Label_17_Route extends DecoderPlugin {
  name = 'label-17-route';
  qualifiers() {
    return { labels: ['17'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'Operational Route Report');

    const spirit = message.text
      .trim()
      .match(/^0,([A-Z]{4})([A-Z]{4})((?:[01]\d|2[0-3])[0-5]\d)$/);
    if (spirit) {
      ResultFormatter.departureAirport(result, spirit[1]);
      ResultFormatter.arrivalAirport(result, spirit[2]);
      ResultFormatter.eta(result, DateTimeUtils.convertHHMMSSToTod(spirit[3]));
      ResultFormatter.unknown(result, '0');
      this.setDecodeLevel(result, true);
      return result;
    }

    const m = message.text.match(
      /^(\d{2}\s*\d{2}17)\s+([A-Z]{3,4})\s+([A-Z]{3,4})(\d)([\s\S]*)$/,
    );
    if (!m) return this.failUnknown(result, message.text, options);
    ResultFormatter.departureAirport(
      result,
      m[2],
      m[2].length === 3 ? 'IATA' : 'ICAO',
    );
    ResultFormatter.arrivalAirport(
      result,
      m[3],
      m[3].length === 3 ? 'IATA' : 'ICAO',
    );
    // Production headers end in the label, e.g. 030024; this is not DDHHMM.
    ResultFormatter.unknown(result, m[1] + ' ' + m[4] + m[5]);
    this.setDecodeLevel(result, true);
    return result;
  }
}
