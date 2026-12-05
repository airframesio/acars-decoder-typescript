import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_H1_APM extends DecoderPlugin {
  name = 'label-h1-apm';
  qualifiers() {
    return { labels: ['H1'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(
      message,
      'Aircraft Performance Monitoring Report',
    );
    const lines = message.text.split(/\r?\n/);
    const h = lines[0]
      .trim()
      .match(
        /^(?:#CFB)?APM\s+(\d+)\s+([A-Z0-9-]{2,10})\s+([A-Z0-9]{2,10})\s+([A-Z]{4})\s*([A-Z]{4})\s*(\d{2})(\d{2})(\d{2})((?:[01]\d|2[0-3])[0-5]\d[0-5]\d),?$/,
      );
    if (!h) return this.failUnknown(r, message.text, options);
    const day = Number(h[6]),
      month = Number(h[7]) - 1,
      year = 2000 + Number(h[8]),
      clock = h[9];
    const date = new Date(
      Date.UTC(
        year,
        month,
        day,
        Number(clock.slice(0, 2)),
        Number(clock.slice(2, 4)),
        Number(clock.slice(4, 6)),
      ),
    );
    if (
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month ||
      date.getUTCDate() !== day
    )
      return this.failUnknown(r, message.text, options);
    ResultFormatter.tail(r, h[2]);
    ResultFormatter.flightNumber(r, h[3]);
    ResultFormatter.departureAirport(r, h[4]);
    ResultFormatter.arrivalAirport(r, h[5]);
    ResultFormatter.timestamp(r, date.getTime() / 1000);
    const body = lines.slice(1).join('\n');
    // Only the observed ACMF profile's explicit Mach and altitude slots are used.
    // Temperature sensor identity and engine/profile-specific slots remain unresolved.
    if (/^\s*,\s*ACMF\d{4}\s*,/.test(body)) {
      const f = body.split(',').map((x) => x.trim());
      if (
        /^0?\.\d{3}$/.test(f[2] || '') &&
        Number(f[2]) > 0 &&
        Number(f[2]) < 1.2
      )
        ResultFormatter.mach(r, Number(f[2]));
      if (
        /^-?\d{1,5}$/.test(f[11] || '') &&
        Number(f[11]) >= -2000 &&
        Number(f[11]) <= 60000
      )
        ResultFormatter.altitude(r, Number(f[11]));
    }
    // Keep the profile record intact, so unresolved field positions are not lost.
    ResultFormatter.unknown(r, h[1] + '\n' + body);
    this.setDecodeLevel(r, true);
    return r;
  }
}
