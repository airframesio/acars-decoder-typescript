import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// Air Canada and Rouge label 4R reports: a 'C3' header, then ' 1' and the
// report code.
//   'C32AAA 1OSAFL AC0189/07/08 YYZ YEG 152 0556Z 100/0033/0081 A'
//      flight, departure day, report day, route (IATA), a three digit
//      number (the fleet number, it seems), report time, then fields not
//      understood. OSAFL and OSVFL are not understood either.
//   'C32APF 1APUOF 841 0556Z 08/0075/P12'  APU off: number, time, fields
const STATUS_REGEX =
  /^(?<header>C3\S{4}) 1(?<code>OS[A-Z]FL) (?<flight>[A-Z]{2}\d{4})\/(?<depDay>0[1-9]|[12]\d|3[01])\/(?<day>0[1-9]|[12]\d|3[01]) (?<origin>[A-Z]{3}) (?<destination>[A-Z]{3}) (?<number>\d{3}) (?<time>(?:[01]\d|2[0-3])[0-5]\d)Z ?(?<rest>.*)$/s;
const APU_OFF_REGEX =
  /^(?<header>C3\S{4}) 1APUOF (?<number>\d{3}) (?<time>(?:[01]\d|2[0-3])[0-5]\d)Z ?(?<rest>.*)$/s;

export class Label_4R_AC extends DecoderPlugin {
  name = 'label-4r-ac';

  qualifiers() {
    return {
      labels: ['4R'],
      preambles: ['C3'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Status Report');
    const status = STATUS_REGEX.exec(message.text)?.groups;
    const apu = APU_OFF_REGEX.exec(message.text)?.groups;
    const tod = (t: string) => DateTimeUtils.convertHHMMSSToTod(t);
    if (status) {
      ResultFormatter.unknown(decodeResult, `${status.header} 1${status.code}`);
      ResultFormatter.flightNumber(decodeResult, status.flight);
      ResultFormatter.departureDay(decodeResult, Number(status.depDay));
      ResultFormatter.day(decodeResult, Number(status.day));
      ResultFormatter.departureAirport(decodeResult, status.origin, 'IATA');
      ResultFormatter.arrivalAirport(decodeResult, status.destination, 'IATA');
      ResultFormatter.unknown(decodeResult, status.number);
      ResultFormatter.timestamp(decodeResult, tod(status.time));
      if (status.rest.trim()) {
        ResultFormatter.unknown(decodeResult, status.rest.trim());
      }
    } else if (apu) {
      decodeResult.formatted.description = 'APU Off Report';
      ResultFormatter.unknown(decodeResult, apu.header);
      ResultFormatter.unknown(decodeResult, apu.number);
      ResultFormatter.timestamp(decodeResult, tod(apu.time));
      decodeResult.raw.apu_stop_time = tod(apu.time);
      decodeResult.formatted.items.push({
        type: 'time',
        code: 'APU_OFF',
        label: 'APU Off Time',
        value: DateTimeUtils.timestampToString(tod(apu.time)),
      });
      if (apu.rest.trim()) {
        ResultFormatter.unknown(decodeResult, apu.rest.trim());
      }
    } else {
      return this.failUnknown(decodeResult, message.text, options);
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
