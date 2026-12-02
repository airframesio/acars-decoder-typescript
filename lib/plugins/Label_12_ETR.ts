import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

// `<flight>/30<DDhhmm><origin><destination>`, the header of label 12 `ETR01`
// and label 16 `POS02`. The `30` is not known (always 30 so far).
const HEADER_REGEX =
  /^([A-Z0-9]{3,8})\/(\d{2})(0[1-9]|[12]\d|3[01])((?:[01]\d|2[0-3])[0-5]\d)([A-Z]{4})([A-Z]{4})(.*)$/;

export interface PackedReportHeader {
  /** Text after the destination. */
  rest: string;
  /** Adds the fields; returns the `30` and the hhmm, which it does not add. */
  apply: (decodeResult: DecodeResult) => string[];
}

export function packedReportHeader(
  text: string,
): PackedReportHeader | undefined {
  const m = text.match(HEADER_REGEX);
  if (!m) return undefined;
  return {
    rest: m[7],
    apply: (decodeResult) => {
      ResultFormatter.flightNumber(decodeResult, m[1]);
      ResultFormatter.day(decodeResult, Number(m[3]));
      ResultFormatter.departureAirport(decodeResult, m[5]);
      ResultFormatter.arrivalAirport(decodeResult, m[6]);
      return [m[2], m[4]];
    },
  };
}

/** `N47442W122183`: degrees, minutes and tenths. */
export function packedPosition(
  text: string,
): { latitude: number; longitude: number } | undefined {
  const m = text.match(
    /^([NS])(\d{2})([0-5]\d)(\d)([EW])(\d{3})([0-5]\d)(\d)$/,
  );
  if (!m) return undefined;
  const lat = Number(m[2]) + Number(`${m[3]}.${m[4]}`) / 60;
  const lon = Number(m[6]) + Number(`${m[7]}.${m[8]}`) / 60;
  if (lat > 90 || lon > 180) return undefined;
  return {
    latitude: Math.round((m[1] === 'S' ? -lat : lat) * 1000) / 1000,
    longitude: Math.round((m[5] === 'W' ? -lon : lon) * 1000) / 1000,
  };
}

// GoJet label 12 `ETR01` ETA report:
//
//   ETR01G74403/30010000KCAEKORD0043N39561W085244714
//
// Flight, `30`, day and time (DDhhmm), origin and destination, ETA (hhmm),
// position (degrees, minutes and tenths) and three digits not known.
export class Label_12_ETR extends DecoderPlugin {
  name = 'label-12-etr';

  qualifiers() {
    return {
      labels: ['12'],
      preambles: ['ETR01'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'ETA Report');
    const header = packedReportHeader(message.text.trim().substring(5));
    const body = header?.rest.match(
      /^((?:[01]\d|2[0-3])[0-5]\d)([NS]\d{5}[EW]\d{6})(\d*)$/,
    );
    const position = body ? packedPosition(body[2]) : undefined;
    if (!header || !body || !position) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const unknown = header.apply(decodeResult);
    // the header time is the report time
    ResultFormatter.timestamp(
      decodeResult,
      Number(unknown[1].substring(0, 2)) * 3600 +
        Number(unknown[1].substring(2, 4)) * 60,
    );
    unknown.pop();
    ResultFormatter.eta(
      decodeResult,
      Number(body[1].substring(0, 2)) * 3600 +
        Number(body[1].substring(2, 4)) * 60,
    );
    ResultFormatter.position(decodeResult, position);
    if (body[3]) unknown.push(body[3]);
    ResultFormatter.unknownArr(decodeResult, unknown);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
