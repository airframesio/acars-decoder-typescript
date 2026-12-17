import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';
import { CoordinateUtils } from '../utils/coordinate_utils';

export class Label_10_POS extends DecoderPlugin {
  name = 'label-10-pos';

  qualifiers() {
    return {
      labels: ['10'],
      preambles: ['POS'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    const parts = message.text.split(',');
    if (parts.length !== 12) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    //const time = parts[0].substring(3); //DDHHMM
    const lat = parts[1].trim();
    const lon = parts[2].trim();
    const position = {
      latitude: CoordinateUtils.parseHemisphereCoordinate(lat, 'N') / 100,
      longitude: CoordinateUtils.parseHemisphereCoordinate(lon, 'E') / 100,
    };
    ResultFormatter.position(decodeResult, position);
    ResultFormatter.altitude(decodeResult, Number(parts[7]));
    ResultFormatter.unknownArr(decodeResult, [
      parts[0],
      ...parts.slice(3, 7),
      ...parts.slice(8),
    ]);

    this.setDecodeLevel(decodeResult, true, 'partial');
    return decodeResult;
  }
}
