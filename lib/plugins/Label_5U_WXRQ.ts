import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

/**
 * Label 5U weather requests. Layouts seen:
 *
 *   EGSH EHAM EDDH EDDC-SA         stations, then the report kind
 *   SA/ESGG EKCH ESKN ESGJ         report kind, then stations
 *     01 WXRQ   1015/30 KTTN/KPIE .N827NV
 *   /TYP 1/STA KPIE/STA     /STA   flight/day, route, tail, type, stations
 *
 * Report kinds: SA (METAR), FT/FC (TAF) and others kept as sent.
 */
// Kinds seen in a day of production messages (2026-12-01); others stay
// undecoded until they are understood.
const KINDS = new Set(['SA', 'SP', 'FT', 'FC', 'FS', 'AT']);

export class Label_5U_WXRQ extends DecoderPlugin {
  name = 'label-5u-wxrq';

  qualifiers() {
    return {
      labels: ['5U'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Weather Request');
    const text = message.text.trim();

    const ops = text.match(
      /^OS ([A-Z0-9]{3,4})\s*\/WXR([A-Z0-9]{3,4}(?:,[A-Z0-9]{3,4})*)\s*,?$/,
    );
    if (ops) {
      ResultFormatter.raw(
        decodeResult,
        'ops_station',
        'STN',
        'Station',
        ops[1],
      );
      ResultFormatter.weatherRequest(decodeResult, 'WXR', ops[2].split(','));
      this.setDecodeLevel(decodeResult, true);
      return decodeResult;
    }
    const slash = text.match(/^3LFRB\/([A-Z]{4}(?:\/[A-Z]{4})*)$/);
    if (slash) {
      ResultFormatter.weatherRequest(
        decodeResult,
        '3LFRB',
        slash[1].split('/'),
      );
      // Product code is kept as sent; no METAR/TAF or route role is inferred.
      ResultFormatter.unknown(decodeResult, '3LFRB');
      this.setDecodeLevel(decodeResult, true);
      return decodeResult;
    }

    const form =
      /^0?1 WXRQ\s+([A-Z0-9]{1,6})\/(\d{2}) ([A-Z]{4})\/([A-Z]{4}) \.([A-Z0-9-]{2,8})\s*\r?\n\/TYP (\d)((?:\/STA[ A-Z0-9]*)*)$/.exec(
        text,
      );
    if (form && Number(form[2]) >= 1 && Number(form[2]) <= 31) {
      ResultFormatter.flightNumber(decodeResult, form[1]);
      ResultFormatter.day(decodeResult, Number(form[2]));
      ResultFormatter.departureAirport(decodeResult, form[3]);
      ResultFormatter.arrivalAirport(decodeResult, form[4]);
      ResultFormatter.tail(decodeResult, form[5]);
      const stations = form[7]
        .split('/STA')
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      ResultFormatter.weatherRequest(decodeResult, `TYP ${form[6]}`, stations);
      this.setDecodeLevel(decodeResult, true, 'full');
      return decodeResult;
    }

    const trailing = /^((?:[A-Z]{3,4}\s+)*[A-Z]{3,4})-([A-Z]{2})$/.exec(text);
    const leading = /^([A-Z]{2})\/([A-Z]{3,4}(?:\s+[A-Z]{3,4})*)$/.exec(text);
    const kind = trailing ? trailing[2] : leading?.[1];
    if (kind && KINDS.has(kind)) {
      const stations = (trailing ? trailing[1] : leading![2]).split(/\s+/);
      ResultFormatter.weatherRequest(decodeResult, kind, stations);
      this.setDecodeLevel(decodeResult, true, 'full');
      return decodeResult;
    }

    this.debug(options, 'Unknown 5U message:', message.text);
    this.setDecodeLevel(decodeResult, false);
    return decodeResult;
  }
}
