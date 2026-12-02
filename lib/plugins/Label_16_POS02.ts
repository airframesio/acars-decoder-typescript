import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';
import { packedReportHeader, packedPosition } from './Label_12_ETR';

// Label 16 `POS02` position report (Alaska/Hawaiian, WestJet, Air India):
//
//   POS02    ASA101/30010013EGLLKSEA
//   N47442W122183,5372,001300,+176,-145,36,195,0019,-536,207,0.348,+3,24.0
//
// Line 1: flight, `30`, day and time (DDhhmm), origin and destination (the
// same header as label 12 `ETR01`). Line 2: position (degrees and decimal
// minutes), altitude in feet, time (hhmmss), four fields not known, ETA
// (hhmm), vertical rate (feet per minute), a field not known, Mach, static
// air temperature and a last field not known.
export class Label_16_POS02 extends DecoderPlugin {
  name = 'label-16-pos02';

  qualifiers() {
    return {
      labels: ['16'],
      preambles: ['POS02'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const lines = message.text.trim().split(/\r\n|\n|\r/);
    const head = lines[0].match(/^POS02 +(.+)$/);
    const header = head ? packedReportHeader(head[1]) : undefined;
    const f = (lines[1] ?? '').split(',');
    const position = packedPosition(f[0] ?? '');
    if (
      lines.length !== 2 ||
      !header ||
      header.rest !== '' ||
      f.length !== 13 ||
      !position ||
      !/^-?\d{1,5}$/.test(f[1]) ||
      !/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(f[2]) ||
      !/^(?:[01]\d|2[0-3])[0-5]\d$/.test(f[7]) ||
      !/^[-+]?\d{1,5}$/.test(f[8]) ||
      !/^\d?\.\d{3}$/.test(f[10]) ||
      !/^[-+]?\d{1,2}$/.test(f[11])
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    // the header time is normally the line 2 time without the seconds; keep
    // it when it differs
    const [code, headerClock] = header.apply(decodeResult);
    const unknown = [code];
    if (headerClock !== f[2].substring(0, 4)) {
      unknown.push(headerClock);
    }
    ResultFormatter.position(decodeResult, position);
    ResultFormatter.altitude(decodeResult, Number(f[1]));
    ResultFormatter.timestamp(
      decodeResult,
      Number(f[2].substring(0, 2)) * 3600 +
        Number(f[2].substring(2, 4)) * 60 +
        Number(f[2].substring(4, 6)),
    );
    ResultFormatter.eta(
      decodeResult,
      Number(f[7].substring(0, 2)) * 3600 + Number(f[7].substring(2, 4)) * 60,
    );
    ResultFormatter.raw(
      decodeResult,
      'vertical_speed',
      'VSPD',
      'Vertical Rate',
      `${Number(f[8])} ft/min`,
      Number(f[8]),
    );
    ResultFormatter.mach(decodeResult, Number(f[10]));
    ResultFormatter.temperature(decodeResult, String(Number(f[11])));
    unknown.push(...f.slice(3, 7), f[9], f[12]);
    ResultFormatter.unknownArr(decodeResult, unknown);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
