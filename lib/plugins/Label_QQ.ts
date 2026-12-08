import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { decodeQSeriesTail } from '../utils/q_series';
import { ResultFormatter } from '../utils/result_formatter';
import { DateTimeUtils } from '../DateTimeUtils';

export class Label_QQ extends DecoderPlugin {
  name = 'label-qq';

  qualifiers() {
    return {
      labels: ['QQ'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.message = message;
    decodeResult.formatted.description = 'OFF Report';

    ResultFormatter.departureAirport(
      decodeResult,
      message.text.substring(0, 4),
    );
    ResultFormatter.arrivalAirport(decodeResult, message.text.substring(4, 8));

    if (message.text.substring(12, 19) === '\r\n001FE') {
      decodeResult.raw.day = message.text.substring(19, 21);
      ResultFormatter.off(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(message.text.substring(21, 27)),
      );
      let latdir = message.text.substring(27, 28);
      let latdeg = Number(message.text.substring(28, 30));
      let latmin = Number(message.text.substring(30, 34));
      let londir = message.text.substring(34, 35);
      let londeg = Number(message.text.substring(35, 38));
      let lonmin = Number(message.text.substring(38, 42));
      let pos = {
        latitude: (latdeg + latmin / 60) * (latdir === 'N' ? 1 : -1),
        longitude: (londeg + lonmin / 60) * (londir === 'E' ? 1 : -1),
      };
      ResultFormatter.unknown(decodeResult, message.text.substring(42, 45));
      ResultFormatter.position(decodeResult, pos);

      const gsField = message.text.substring(45, 48);
      if (decodeResult.remaining.text !== '---' && gsField !== '---') {
        ResultFormatter.groundspeed(decodeResult, Number(gsField));
      } else {
        ResultFormatter.unknown(decodeResult, gsField);
      }
      ResultFormatter.unknown(decodeResult, message.text.substring(48));
    } else {
      const time = message.text.substring(8, 12);
      if (/^\d{4}$/.test(time)) {
        ResultFormatter.off(
          decodeResult,
          DateTimeUtils.convertHHMMSSToTod(time + '00'),
        );
        decodeQSeriesTail(decodeResult, 'QQ', message.text.substring(12));
      } else if (/^(?: {4}|-{4})$/.test(time)) {
        decodeQSeriesTail(decodeResult, 'QQ', message.text.substring(12));
      } else {
        ResultFormatter.unknown(decodeResult, message.text.substring(8));
      }
    }

    decodeResult.decoded = true;
    if (!decodeResult.remaining.text) decodeResult.decoder.decodeLevel = 'full';
    else decodeResult.decoder.decodeLevel = 'partial';

    return decodeResult;
  }
}
