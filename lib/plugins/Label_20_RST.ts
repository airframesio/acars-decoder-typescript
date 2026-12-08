import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// KLM / KLM Cityhopper RST report, the same header as their label 10 ETA
// report (Label_10_ETA): a number, 'A', day, message time, flight,
// departure and arrival. 'RST31A08055744KLM41X EHAMESSA'
// It is sent at the gate shortly before departure; what RST stands for is
// not confirmed, so the description stays neutral.
const RST_REGEX =
  /^RST(\d{2})A(0[1-9]|[12]\d|3[01])((?:[01]\d|2[0-3])[0-5]\d[0-5]\d)([A-Z]{3}\d{1,4}[A-Z]{0,2}) ([A-Z]{4})([A-Z]{4})(.*)$/s;

export class Label_20_RST extends DecoderPlugin {
  name = 'label-20-rst';

  qualifiers() {
    return {
      labels: ['20'],
      preambles: ['RST'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'RST Report');
    const m = RST_REGEX.exec(message.text);
    if (!m) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.unknown(decodeResult, m[1]);
    ResultFormatter.day(decodeResult, Number(m[2]));
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(m[3]),
    );
    ResultFormatter.flightNumber(decodeResult, m[4]);
    ResultFormatter.departureAirport(decodeResult, m[5]);
    ResultFormatter.arrivalAirport(decodeResult, m[6]);
    if (m[7].trim()) {
      ResultFormatter.unknown(decodeResult, m[7].trim());
    }
    this.setDecodeLevel(decodeResult, true, 'partial');
    return decodeResult;
  }
}
