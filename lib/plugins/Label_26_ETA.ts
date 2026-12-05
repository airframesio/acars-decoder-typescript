import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_26_ETA extends DecoderPlugin {
  name = 'label-26-eta';
  qualifiers() {
    return { labels: ['26'] };
  }
  decode(message: Message, options: Options = {}): DecodeResult {
    const r = this.initResult(message, 'ETA Report');
    const lines = message.text.split(/\r?\n/);
    const clock = '((?:[01]\\d|2[0-3])[0-5]\\d)';
    const first = lines[0]
      ?.trim()
      .match(new RegExp('^' + clock + '([A-Z]{4})([A-Z0-9]{2,10})/(\\d{2})$'));
    const second = lines[1]
      ?.trim()
      .match(new RegExp('^' + clock + '([A-Z]{4})([ A-Z0-9]*)$'));
    if (!first || !second || Number(first[4]) < 1 || Number(first[4]) > 31)
      return this.failUnknown(r, message.text, options);
    const tod = (v: string) =>
      Number(v.slice(0, 2)) * 3600 + Number(v.slice(2)) * 60;
    ResultFormatter.timestamp(r, tod(first[1]));
    ResultFormatter.departureAirport(r, first[2]);
    ResultFormatter.flightNumber(r, first[3]);
    ResultFormatter.raw(
      r,
      'flight_day',
      'FLIGHT_DAY',
      'Flight Day',
      first[4],
      Number(first[4]),
    );
    ResultFormatter.eta(r, tod(second[1]));
    ResultFormatter.arrivalAirport(r, second[2]);
    const runway = second[3].trim(),
      unknown: string[] = [];
    if (runway) {
      if (
        /^\d{1,2}[LRC]?$/.test(runway) &&
        parseInt(runway, 10) > 0 &&
        parseInt(runway, 10) <= 36
      )
        ResultFormatter.arrivalRunway(r, runway);
      else unknown.push(second[3]);
    }
    unknown.push(...lines.slice(2));
    ResultFormatter.unknown(r, unknown.join('\n').trim());
    this.setDecodeLevel(r, true);
    return r;
  }
}
