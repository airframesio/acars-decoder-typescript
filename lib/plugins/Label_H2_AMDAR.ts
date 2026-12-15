import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_H2_AMDAR extends DecoderPlugin {
  name = 'label-h2-amdar';
  qualifiers() {
    return { labels: ['H2'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'AMDAR Weather Observations');
    const pattern =
      /([NS])(\d{5})([EW])(\d{6})([ \d-]{4})([MP])(\d{3})(\d{3})(\d{3})G/g;
    const unknown: string[] = [];
    let cursor = 0,
      count = 0;
    for (const m of message.text.matchAll(pattern)) {
      const gap = message.text.slice(cursor, m.index);
      if (gap.trim()) unknown.push(gap);
      cursor = m.index! + m[0].length;
      const latMin = Number(m[2].slice(2)) / 10,
        lonMin = Number(m[4].slice(3)) / 10;
      const latitude = Number(m[2].slice(0, 2)) + latMin / 60,
        longitude = Number(m[4].slice(0, 3)) + lonMin / 60;
      const altitude = Number(m[5].replace(/ /g, '')) * 10,
        temperature = (Number(m[7]) / 10) * (m[6] === 'M' ? -1 : 1),
        direction = Number(m[8]),
        speed = Number(m[9]);
      if (
        !/^ *-? *\d+$/.test(m[5]) ||
        latMin >= 60 ||
        lonMin >= 60 ||
        latitude > 90 ||
        longitude > 180 ||
        altitude < -2000 ||
        altitude > 60000 ||
        temperature < -100 ||
        temperature > 60 ||
        direction > 360 ||
        speed > 300
      ) {
        unknown.push(m[0]);
        continue;
      }
      ResultFormatter.weatherObservation(r, {
        latitude: latitude * (m[1] === 'S' ? -1 : 1),
        longitude: longitude * (m[3] === 'W' ? -1 : 1),
        altitude,
        temperature,
        windDirection: direction,
        windSpeed: speed,
      });
      count++;
    }
    const tail = message.text.slice(cursor);
    if (tail.trim()) unknown.push(tail);
    if (!count) return this.failUnknown(r, message.text, options);
    ResultFormatter.unknown(r, unknown.join(''));
    this.setDecodeLevel(r, true);
    return r;
  }
}
