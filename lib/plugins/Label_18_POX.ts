import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_18_POX extends DecoderPlugin {
  name = 'label-18-pox';
  qualifiers() {
    return { labels: ['18'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'POX Report');
    const f = message.text.split(',').map((x) => x.trim());
    const date = f[2]?.match(
      /^(\d{2})(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)(\d{2})$/,
    );
    if (
      f[0] !== 'POX' ||
      f.length < 6 ||
      !date ||
      !/^[A-Z0-9-]{2,12}$/.test(f[1]) ||
      !/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(f[3]) ||
      !/^[A-Z]{4}$/.test(f[4]) ||
      !/^[A-Z]{4}$/.test(f[5])
    )
      return this.failUnknown(r, message.text, options);
    const month = [
      'JAN',
      'FEB',
      'MAR',
      'APR',
      'MAY',
      'JUN',
      'JUL',
      'AUG',
      'SEP',
      'OCT',
      'NOV',
      'DEC',
    ].indexOf(date[2]);
    const year = 2000 + Number(date[3]),
      day = Number(date[1]);
    const utc = new Date(
      Date.UTC(
        year,
        month,
        day,
        Number(f[3].slice(0, 2)),
        Number(f[3].slice(2, 4)),
        Number(f[3].slice(4, 6)),
      ),
    );
    if (
      utc.getUTCFullYear() !== year ||
      utc.getUTCMonth() !== month ||
      utc.getUTCDate() !== day
    )
      return this.failUnknown(r, message.text, options);
    ResultFormatter.flightNumber(r, f[1]);
    ResultFormatter.timestamp(r, utc.getTime() / 1000);
    ResultFormatter.departureAirport(r, f[4]);
    ResultFormatter.arrivalAirport(r, f[5]);
    // POX tails vary across aircraft; no positional or performance slot is assumed.
    ResultFormatter.unknown(r, message.text.split(',').slice(6).join(','));
    this.setDecodeLevel(r, true, 'partial');
    return r;
  }
}
