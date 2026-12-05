import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_41_MCM03 extends DecoderPlugin {
  name = 'label-41-mcm03';
  qualifiers() {
    return { labels: ['41'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'Maintenance Message (MCM03)');
    const h = message.text.match(/^\s*\/FB (\d{4})\/AD ([A-Z]{4})\/([^]*)$/);
    if (!h) return this.failUnknown(r, message.text, options);
    const f = h[3].split(',');
    const index = f.findIndex((x) => x.trim() === 'MCM03');
    if (index !== 2 && index !== 3)
      return this.failUnknown(r, message.text, options);
    const coordinate = (value: string, lat: boolean): number | undefined => {
      const text = value.trim(),
        direction = lat ? '[NS]' : '[EW]';
      const decimal = text.match(
        new RegExp(
          '^(' +
            direction +
            ')\\s*(\\d{1,' +
            (lat ? '2' : '3') +
            '}\\.\\d{3})$',
        ),
      );
      const dm = text.match(
        new RegExp(
          '^(' + direction + ')(\\d{' + (lat ? '2' : '3') + '})(\\d{2}\\.\\d)$',
        ),
      );
      if (!decimal && !dm) return undefined;
      const n = decimal
        ? Number(decimal[2])
        : Number(dm![2]) + Number(dm![3]) / 60;
      if ((dm && Number(dm[3]) >= 60) || n > (lat ? 90 : 180)) return undefined;
      return (
        n *
        ((decimal?.[1] || dm![1]) === 'S' || (decimal?.[1] || dm![1]) === 'W'
          ? -1
          : 1)
      );
    };
    const latitude = coordinate(f[0], true),
      longitude = coordinate(f[1], false);
    const body = f.slice(index + 1).join(',');
    if (
      latitude === undefined ||
      longitude === undefined ||
      !body.replace(/[,\s]/g, '')
    )
      return this.failUnknown(r, message.text, options);
    ResultFormatter.position(r, { latitude, longitude });
    ResultFormatter.raw(r, 'report_airport', 'ARPT', 'Report Airport', h[2]);
    const unknown = ['/FB ' + h[1]];
    if (index === 3) {
      const flight = f[2].trim();
      if (/^[A-Z]{2,3}\d[A-Z0-9]{0,5}$/.test(flight))
        ResultFormatter.flightNumber(r, flight);
      else unknown.push(f[2]);
    }
    ResultFormatter.text(r, body);
    ResultFormatter.unknown(r, unknown.join(','));
    this.setDecodeLevel(r, true);
    return r;
  }
}
