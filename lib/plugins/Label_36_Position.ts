import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_36_Position extends DecoderPlugin {
  name = 'label-36-position';
  qualifiers() {
    return { labels: ['36'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'Position Report');
    const f = message.text
      .trim()
      .split(',')
      .map((x) => x.trim());
    if (
      f.length < 20 ||
      !/^(?:59|71)$/.test(f[0]) ||
      !/^[A-Z]$/.test(f[1]) ||
      !/^(?:[01]\d|2[0-3])[0-5]\d$/.test(f[2]) ||
      !/^[A-Z]{4}$/.test(f[5]) ||
      !/^[+-]?\d{1,2}(?:\.\d+)?$/.test(f[6]) ||
      !/^[+-]?\d{1,3}(?:\.\d+)?$/.test(f[7]) ||
      Math.abs(Number(f[6])) > 90 ||
      Math.abs(Number(f[7])) > 180
    )
      return this.failUnknown(r, message.text, options);
    ResultFormatter.timestamp(
      r,
      Number(f[2].slice(0, 2)) * 3600 + Number(f[2].slice(2)) * 60,
    );
    ResultFormatter.position(r, {
      latitude: Number(f[6]),
      longitude: Number(f[7]),
    });
    ResultFormatter.raw(r, 'report_airport', 'ARPT', 'Report Airport', f[5]);
    // Preserve the second position and all unverified performance/phase fields.
    ResultFormatter.unknown(
      r,
      [...f.slice(0, 2), ...f.slice(3, 5), ...f.slice(8)].join(','),
    );
    this.setDecodeLevel(r, true);
    return r;
  }
}
