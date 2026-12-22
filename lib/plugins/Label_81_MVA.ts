import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_81_MVA extends DecoderPlugin {
  name = 'label-81-mva';
  qualifiers() {
    return { labels: ['81'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'Aircraft Movement Message (MVA)');
    const lines = message.text
      .trim()
      .split(/\r?\n/)
      .map((x) => x.trim());
    const h = lines[1]?.match(
      /^([A-Z0-9]{2,8})\/(\d{2}(?:[A-Z]{3}\d{2})?)\.([A-Z0-9-]{2,10})\.([A-Z]{3,4})$/,
    );
    const event = lines[2]?.match(
      /^(AA|AD)((?:[01]\d|2[0-3])[0-5]\d)(?:\/((?:[01]\d|2[0-3])[0-5]\d))?$/,
    );
    if (
      lines[0] !== 'MVA' ||
      !h ||
      !event ||
      Number(h[2].slice(0, 2)) < 1 ||
      Number(h[2].slice(0, 2)) > 31
    )
      return this.failUnknown(r, message.text, options);
    const tod = (x: string) =>
      Number(x.slice(0, 2)) * 3600 + Number(x.slice(2)) * 60;
    ResultFormatter.flightNumber(r, h[1]);
    ResultFormatter.tail(r, h[3]);
    const airportType = h[4].length === 3 ? 'IATA' : 'ICAO';
    if (event[1] === 'AA') {
      ResultFormatter.arrivalAirport(r, h[4], airportType);
      ResultFormatter.on(r, tod(event[2]));
      if (event[3]) ResultFormatter.in(r, tod(event[3]));
    } else {
      ResultFormatter.departureAirport(r, h[4], airportType);
      ResultFormatter.out(r, tod(event[2]));
      if (event[3]) ResultFormatter.off(r, tod(event[3]));
    }
    // Header date identifies the flight, not necessarily the movement's UTC day.
    // SI FB and other supplementary fields retain their source text and units.
    ResultFormatter.unknown(r, [h[2], ...lines.slice(3)].join('\n'));
    this.setDecodeLevel(r, true);
    return r;
  }
}
