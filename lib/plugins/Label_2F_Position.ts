import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_2F_Position extends DecoderPlugin {
  name = 'label-2f-position';
  qualifiers() {
    return { labels: ['2F'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'Position Report');
    const m = message.text.match(
      /^((?:[01]\d|2[0-3])[0-5]\d)([+-])(\d{1,4})([+-])(\d{1,5})\/(\d[^]*?)\s*$/,
    );
    if (!m || Number(m[3]) > 9000 || Number(m[5]) > 18000)
      return this.failUnknown(r, message.text, options);
    const clock = m[1];
    ResultFormatter.timestamp(
      r,
      Number(clock.slice(0, 2)) * 3600 + Number(clock.slice(2)) * 60,
    );
    ResultFormatter.position(r, {
      latitude: (Number(m[3]) / 100) * (m[2] === '-' ? -1 : 1),
      longitude: (Number(m[5]) / 100) * (m[4] === '-' ? -1 : 1),
    });
    ResultFormatter.unknown(r, m[6]);
    this.setDecodeLevel(r, true);
    return r;
  }
}
