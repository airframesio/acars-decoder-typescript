import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_33_Performance extends DecoderPlugin {
  name = 'label-33-performance';
  qualifiers() {
    return { labels: ['33'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'Performance Report');
    const f = message.text.split(',').map((x) => x.trim());
    let origin = '',
      destination = '',
      unknown: string[] = [];
    if (f[0] === '3' && f[1] === 'D' && f.length >= 5) {
      origin = f[2];
      destination = f[3];
      unknown = [...f.slice(0, 2), ...f.slice(4)];
    } else if (f[0] === '96' && /^[CE]$/.test(f[1]) && f.length >= 10) {
      if (
        !/^[+-]?\d{1,2}(?:\.\d+)?$/.test(f[2]) ||
        !/^[+-]?\d{1,3}(?:\.\d+)?$/.test(f[3]) ||
        Math.abs(Number(f[2])) > 90 ||
        Math.abs(Number(f[3])) > 180
      )
        return this.failUnknown(r, message.text, options);
      origin = f[6];
      destination = f[7];
      ResultFormatter.position(r, {
        latitude: Number(f[2]),
        longitude: Number(f[3]),
      });
      unknown = [...f.slice(0, 2), ...f.slice(4, 6), ...f.slice(8)];
    } else return this.failUnknown(r, message.text, options);
    if (!/^[A-Z]{3,4}$/.test(origin) || !/^[A-Z]{3,4}$/.test(destination))
      return this.failUnknown(r, message.text, options);
    ResultFormatter.departureAirport(
      r,
      origin,
      origin.length === 3 ? 'IATA' : 'ICAO',
    );
    ResultFormatter.arrivalAirport(
      r,
      destination,
      destination.length === 3 ? 'IATA' : 'ICAO',
    );
    // Report subtype, runway role, performance values, units and checksum are unresolved.
    ResultFormatter.unknown(r, unknown.join(','));
    this.setDecodeLevel(r, true);
    return r;
  }
}
