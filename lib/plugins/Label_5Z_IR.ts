import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// PSA and Republic (American Eagle) label 5Z in range report:
//
//   /IR PHL0100011/UM   /WC 03/IB   /ETA 2037
//   CATERING
//
// Arrival station (IATA) followed by flags not known, unaccompanied minors
// (UM) and wheelchairs (WC) wanted at arrival, IB (not known) and the ETA.
// Lines after the first are free text for the arrival station.
const IR_REGEX =
  /^\/IR ([A-Z]{3})(\d+)\/UM ( {2}|\d{2})\/WC ( {2}|\d{2})\/IB ( {2}|\d{2})\/ETA ((?:[01]\d|2[0-3])[0-5]\d)\s*$/;

export class Label_5Z_IR extends DecoderPlugin {
  name = 'label-5z-ir';

  qualifiers() {
    return {
      labels: ['5Z'],
      preambles: ['/IR '],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'In Range Report');
    const lines = message.text.split(/\r\n|\n|\r/);
    const m = lines[0].match(IR_REGEX);
    if (!m) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.arrivalAirport(decodeResult, m[1], 'IATA');
    ResultFormatter.eta(
      decodeResult,
      Number(m[6].substring(0, 2)) * 3600 + Number(m[6].substring(2, 4)) * 60,
    );
    if (m[3].trim()) {
      ResultFormatter.raw(
        decodeResult,
        'unaccompanied_minors',
        'UM',
        'Unaccompanied Minors',
        `${Number(m[3])}`,
        Number(m[3]),
      );
    }
    if (m[4].trim()) {
      ResultFormatter.raw(
        decodeResult,
        'wheelchairs',
        'WC',
        'Wheelchairs',
        `${Number(m[4])}`,
        Number(m[4]),
      );
    }
    const text = lines.slice(1).join('\r\n').trim();
    if (text) {
      ResultFormatter.text(decodeResult, text);
    }
    ResultFormatter.unknown(decodeResult, m[2]);
    if (m[5].trim()) {
      ResultFormatter.unknown(decodeResult, `IB ${m[5]}`, '/');
    }
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
