import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { isClock, isDayMonth, isValidPosition } from '../utils/report_checks';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_H1_StarPOS extends DecoderPlugin {
  name = 'label-h1-star-pos';
  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['*POS'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    let decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.formatted.description = 'Position Report';
    decodeResult.message = message;

    const msg = message.text;
    // `*POS` then MMDDHHMM, position, five-digit altitude and 15 characters
    // not decoded yet. The position is degrees and minutes (N3954W07759) or
    // with tenths of a minute (N38066W086248); some senders put a line break
    // after `*POS`.
    const match =
      /^\*POS(?:\r\n|\n|\r)?(\d{2})(\d{2})(\d{4})(?:([NS])(\d{2})(\d{2})([EW])(\d{3})(\d{2})|([NS])(\d{2})(\d{3})([EW])(\d{3})(\d{3}))(\d{5})(\S{15})\s*$/.exec(
        msg,
      );
    if (
      !match ||
      !isDayMonth(Number(match[2]), Number(match[1])) ||
      !isClock(match[3])
    ) {
      if (options.debug) {
        console.log(`Decoder: Unknown H1 message: ${msg}`);
      }
      ResultFormatter.unknown(decodeResult, msg);
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
      return decodeResult;
    }

    ResultFormatter.month(decodeResult, Number(match[1]));
    ResultFormatter.day(decodeResult, Number(match[2]));
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(match[3]),
    );
    const latitude = match[4]
      ? CoordinateUtils.getDirection(match[4]) *
        (Number(match[5]) + Number(match[6]) / 60)
      : CoordinateUtils.getDirection(match[10]) *
        (Number(match[11]) + Number(match[12]) / 600);
    const longitude = match[4]
      ? CoordinateUtils.getDirection(match[7]) *
        (Number(match[8]) + Number(match[9]) / 60)
      : CoordinateUtils.getDirection(match[13]) *
        (Number(match[14]) + Number(match[15]) / 600);
    // Minutes 0-59, tenths of a minute 0-599.
    const minutesOk = match[4]
      ? Number(match[6]) < 60 && Number(match[9]) < 60
      : Number(match[12]) < 600 && Number(match[15]) < 600;
    if (minutesOk && isValidPosition(latitude, longitude)) {
      ResultFormatter.position(decodeResult, { latitude, longitude });
    } else {
      const coordinates = match[4]
        ? match.slice(4, 10).join('')
        : match.slice(10, 16).join('');
      ResultFormatter.unknown(decodeResult, coordinates);
    }
    ResultFormatter.altitude(decodeResult, Number(match[16]));
    ResultFormatter.unknown(decodeResult, match[17]);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }
}
