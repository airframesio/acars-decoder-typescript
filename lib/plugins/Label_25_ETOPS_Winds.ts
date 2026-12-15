import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_25_ETOPS_Winds extends DecoderPlugin {
  name = 'label-25-winds';
  qualifiers() {
    return { labels: ['25'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'ETOPS Wind Forecast');
    const h = message.text
      .trim()
      .match(
        /^(?:(\d{2})[ \t]*(?:\r?\n)?[ \t]*)?ETOPS WINDS[ \t]*\r?\n([^]*)$/,
      );
    if (!h) return this.failUnknown(r, message.text, options);
    const winds: {
      waypoint: { name: string };
      flightLevel: number;
      windDirection: number;
      windSpeed: number;
    }[] = [];
    const unknown: string[] = h[1] ? [h[1]] : [];
    let station = '',
      used = false;
    for (const original of h[2].split(/\r?\n/)) {
      const line = original.trim();
      if (!line) continue;
      if (/^[A-Z]{4}$/.test(line)) {
        if (station && !used) unknown.push(station);
        station = line;
        used = false;
        continue;
      }
      const w = line.match(/^FL(\d{2,3})\s+(\d{3})\/(\d{1,3})$/);
      if (
        w &&
        station &&
        Number(w[1]) > 0 &&
        Number(w[1]) <= 600 &&
        Number(w[2]) <= 360 &&
        Number(w[3]) <= 300
      ) {
        winds.push({
          waypoint: { name: station },
          flightLevel: Number(w[1]),
          windDirection: Number(w[2]),
          windSpeed: Number(w[3]),
        });
        used = true;
        continue;
      }
      const date = line.match(
        /^(?:FORECAST TIME:\s*)?(\d{2})-(\d{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2})Z$/,
      );
      if (date) {
        const utc = new Date(
          Date.UTC(
            Number(date[3]),
            Number(date[1]) - 1,
            Number(date[2]),
            Number(date[4]),
            Number(date[5]),
            Number(date[6]),
          ),
        );
        if (
          utc.getUTCFullYear() === Number(date[3]) &&
          utc.getUTCMonth() === Number(date[1]) - 1 &&
          utc.getUTCDate() === Number(date[2]) &&
          Number(date[4]) < 24 &&
          Number(date[5]) < 60 &&
          Number(date[6]) < 60
        ) {
          ResultFormatter.raw(
            r,
            'forecast_time',
            'FORECAST_TIME',
            'Forecast Time',
            utc.toISOString(),
          );
          continue;
        }
      }
      unknown.push(original);
    }
    if (station && !used) unknown.push(station);
    if (!winds.length) return this.failUnknown(r, message.text, options);
    ResultFormatter.windData(r, winds);
    ResultFormatter.unknown(r, unknown.join('\n'));
    this.setDecodeLevel(r, true);
    return r;
  }
}
