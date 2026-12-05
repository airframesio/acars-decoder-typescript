import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_52_DateTime extends DecoderPlugin {
  name = 'label-52-datetime';
  qualifiers() {
    return { labels: ['52'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'Date/Time Report');
    const m = message.text
      .trim()
      .match(/^(\d{2})(\d{2})(\d{2})(\d)((?:[01]\d|2[0-3])[0-5]\d[0-5]\d)$/);
    if (!m) return this.failUnknown(r, message.text, options);
    const year = 2000 + Number(m[1]),
      month = Number(m[2]) - 1,
      day = Number(m[3]);
    const utc = new Date(
      Date.UTC(
        year,
        month,
        day,
        Number(m[5].slice(0, 2)),
        Number(m[5].slice(2, 4)),
        Number(m[5].slice(4, 6)),
      ),
    );
    if (
      utc.getUTCFullYear() !== year ||
      utc.getUTCMonth() !== month ||
      utc.getUTCDate() !== day
    )
      return this.failUnknown(r, message.text, options);
    ResultFormatter.timestamp(r, utc.getTime() / 1000);
    // The digit between YYMMDD and HHMMSS has not been assigned a meaning.
    ResultFormatter.unknown(r, m[4]);
    this.setDecodeLevel(r, true);
    return r;
  }
}
