import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// Label 52 ground UTC clock: YYMMDD, the day of the week (1 Monday ...
// 7 Sunday) and HHMMSS. '2612082055931' is Tuesday 2026-12-08 05:59:31.
// Sent both ways (clock request and answer).
const CLOCK_REGEX =
  /^(\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])([1-7])((?:[01]\d|2[0-3])[0-5]\d[0-5]\d)\s*$/;

export class Label_52 extends DecoderPlugin {
  name = 'label-52';

  qualifiers() {
    return {
      labels: ['52'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Ground UTC Clock');
    const m = CLOCK_REGEX.exec(message.text);
    if (!m) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const year = 2000 + Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    // The date must exist and the day of the week must match it, else this
    // is something else.
    const utc = new Date(Date.UTC(year, month - 1, day));
    if (
      utc.getUTCMonth() !== month - 1 ||
      utc.getUTCDate() !== day ||
      (utc.getUTCDay() || 7) !== Number(m[4])
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    decodeResult.raw.year = year;
    ResultFormatter.month(decodeResult, month);
    ResultFormatter.day(decodeResult, day);
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(m[5]),
    );
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
