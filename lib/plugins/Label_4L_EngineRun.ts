import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { isHhmmss, MaintenanceReport } from '../utils/maintenance';
import { ResultFormatter } from '../utils/result_formatter';
import { reportItems } from './Label_H1_Maintenance';

/**
 * Engine run reports on label 4L (Delta, Endeavor):
 *   30154L KMSP KLAX7
 *   /FN 2102
 *   /ENG 1 RUN 150639/ENG 2 RUN 150543
 * The route is two four-character fields (IATA codes are padded with a
 * space). Each engine's start time is HHMMSS, or dashes when the engine was
 * not started (single-engine taxi). The four digits before `4L` and the
 * character after the route are not read yet.
 */
export class Label_4L_EngineRun extends DecoderPlugin {
  name = 'label-4l-engine-run';

  qualifiers() {
    return {
      labels: ['4L'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'Engine Run Report');
    const lines = message.text.split(/\r?\n/);
    const head = /^(\d{4})4L ([A-Z ]{4}) ([A-Z ]{4})(.*)$/.exec(lines[0]);
    const body = lines.slice(1).join('');
    const runs = [...body.matchAll(/\/ENG (\d) RUN (\d{6}|-{6})/g)];
    if (!head || runs.length === 0) {
      return this.failUnknown(result, message.text, options);
    }
    const airport = (v: string, set: 'departure' | 'arrival') => {
      const code = v.trim();
      if (!/^[A-Z]{3,4}$/.test(code)) return;
      const type = code.length === 3 ? 'IATA' : 'ICAO';
      if (set === 'departure') {
        ResultFormatter.departureAirport(result, code, type);
      } else {
        ResultFormatter.arrivalAirport(result, code, type);
      }
    };
    airport(head[2], 'departure');
    airport(head[3], 'arrival');
    const flight = /\/FN ([^/\s]+)/.exec(body);
    if (flight) ResultFormatter.flightNumber(result, flight[1]);

    const report: MaintenanceReport = {
      family: 'engine_run',
      report: 'ENG RUN',
      name: 'Engine Run Report',
      // `------` is an engine that did not run; an invalid clock is kept
      // unread.
      engine_runs: runs
        .filter((r) => r[2] === '------' || isHhmmss(r[2]))
        .map((r) =>
          isHhmmss(r[2])
            ? { engine: Number(r[1]), start: r[2] }
            : { engine: Number(r[1]) },
        ),
    };
    reportItems(result, report);

    const unread = [head[1], head[4].trim()].filter((v) => v !== '');
    const rest = body
      .replace(/\/FN [^/\s]+/, '')
      .replace(/\/ENG \d RUN (\d{6}|-{6})/g, (m, t: string) =>
        t === '------' || isHhmmss(t) ? '' : m,
      )
      .trim();
    if (rest) unread.push(rest);
    ResultFormatter.unknownArr(result, unread, ',');
    this.setDecodeLevel(result, true, 'partial');
    return result;
  }
}
