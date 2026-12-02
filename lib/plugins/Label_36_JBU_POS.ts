import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// JetBlue label 36 position report:
//
//   28,E,01DEC26,010824,N 36.589,W 78.066,36030, 12320,KMCO,KLGA,KLGA,31/,/,,...
//   28,E,01DEC26,003330,N3826.2,W07632.5,36997,8000,KTPA,KBOS,KBOS,27/,/,,...
//
// Date (DDMMMYY), time (hhmmss), position (decimal degrees, or degrees and
// decimal minutes), altitude in feet, origin and destination. The fields
// after that (a number that looks like fuel, a third airport, runways and
// flags) are not known.
const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

function coordinate(value: string, latitude: boolean): number | undefined {
  const dir = latitude ? '[NS]' : '[EW]';
  const deg = latitude ? '\\d{1,2}' : '\\d{1,3}';
  let m = value.match(new RegExp(`^(${dir}) ?(${deg}\\.\\d{3})$`));
  let v: number;
  if (m) {
    v = Number(m[2]);
  } else {
    const d = latitude ? '\\d{2}' : '\\d{3}';
    m = value.match(new RegExp(`^(${dir})(${d})([0-5]\\d\\.\\d)$`));
    if (!m) return undefined;
    v = Number(m[2]) + Number(m[3]) / 60;
  }
  if (v > (latitude ? 90 : 180)) return undefined;
  return m[1] === 'S' || m[1] === 'W' ? -v : v;
}

export class Label_36_JBU_POS extends DecoderPlugin {
  name = 'label-36-jbu-pos';

  qualifiers() {
    return {
      labels: ['36'],
      preambles: ['28,E,'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const f = message.text.trim().split(',');
    const date = (f[2] ?? '').match(/^(\d{2})([A-Z]{3})(\d{2})$/);
    const month = date ? MONTHS.indexOf(date[2]) + 1 : 0;
    const latitude = coordinate(f[4] ?? '', true);
    const longitude = coordinate(f[5] ?? '', false);
    if (
      f.length < 10 ||
      !date ||
      month === 0 ||
      !/^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(f[3]) ||
      latitude === undefined ||
      longitude === undefined ||
      !/^-?\d{1,5}$/.test(f[6]) ||
      !/^[A-Z]{4}$/.test(f[8]) ||
      !/^[A-Z]{4}$/.test(f[9])
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const epoch = DateTimeUtils.convertDateTimeToEpoch(
      f[3],
      date[1] + String(month).padStart(2, '0') + date[3],
    );
    if (
      isNaN(epoch) ||
      new Date(epoch * 1000).getUTCDate() !== Number(date[1])
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    ResultFormatter.timestamp(decodeResult, epoch);
    ResultFormatter.position(decodeResult, {
      latitude: Math.round(latitude * 1000) / 1000,
      longitude: Math.round(longitude * 1000) / 1000,
    });
    ResultFormatter.altitude(decodeResult, Number(f[6]));
    ResultFormatter.departureAirport(decodeResult, f[8]);
    ResultFormatter.arrivalAirport(decodeResult, f[9]);
    ResultFormatter.unknownArr(decodeResult, [
      f[0],
      f[1],
      f[7].trim(),
      ...f.slice(10),
    ]);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
