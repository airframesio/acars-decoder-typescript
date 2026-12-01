import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

/**
 * Slash-separated label 16 position report:
 *
 *   /N 51.278/E 10.220/35999/3011/1531/08580/1707/
 *   /+52.171/+7.071/25988/3011/1534/10000/1601/
 *
 * Latitude, longitude (hemisphere letter or sign), altitude, DDMM, report
 * time HHMM, a field not decoded yet, ETA HHMM.
 */
export class Label_16_Slash_POS extends DecoderPlugin {
  name = 'label-16-slash-pos';

  qualifiers() {
    return {
      labels: ['16'],
      preambles: ['/', ' /'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    const match =
      /^\s*\/([NS+-])\s*(\d{1,3}\.\d+)\/([EW+-])\s*(\d{1,3}\.\d+)\/(\d{1,5})\/(\d{2})(\d{2})\/(\d{4})\/(\d*)\/(\d{4})\/\s*$/.exec(
        message.text,
      );
    if (!match) {
      this.debug(options, 'Unknown 16 slash position report:', message.text);
      this.setDecodeLevel(decodeResult, false);
      return decodeResult;
    }

    const sign = (c: string) => (c === 'S' || c === 'W' || c === '-' ? -1 : 1);
    ResultFormatter.position(decodeResult, {
      latitude: sign(match[1]) * Number(match[2]),
      longitude: sign(match[3]) * Number(match[4]),
    });
    ResultFormatter.altitude(decodeResult, Number(match[5]));
    ResultFormatter.day(decodeResult, Number(match[6]));
    ResultFormatter.month(decodeResult, Number(match[7]));
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(match[8]),
    );
    ResultFormatter.eta(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(match[10]),
    );
    if (match[9].length > 0) {
      ResultFormatter.unknown(decodeResult, match[9]);
    }
    this.setDecodeLevel(decodeResult, true, 'partial');
    return decodeResult;
  }
}
