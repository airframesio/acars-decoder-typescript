import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

// 'N44426W093198': DDMMm / DDDMMm, degrees then minutes and tenths.
const POSITION_REGEX = /^([NS])(\d{2})(\d{2})(\d)([EW])(\d{3})(\d{2})(\d)$/;

// Position Report
export class Label_20_POS extends DecoderPlugin {
  name = 'label-20-pos';

  qualifiers() {
    return {
      labels: ['20'],
      preambles: ['POS'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    decodeResult.raw.preamble = message.text.substring(0, 3);

    const content = message.text.substring(3);
    const fields = content.split(',');

    // 'N44426W093198' is DDMMm / DDDMMm, minutes in tenths (44 deg 42.6 min),
    // as in the ARINC 702 POSN field, not thousandths of a degree.
    if (fields.length == 11) {
      this.debug(options, 'Variation 1 detected');
      this.decodePosition(decodeResult, fields[0]);
    } else if (fields.length == 5) {
      this.debug(options, 'Variation 2 detected');
      this.decodePosition(decodeResult, fields[0]);
    } else {
      this.debug(
        options,
        `Unknown variation. Field count: ${fields.length}, content: ${content}`,
      );
      this.setDecodeLevel(decodeResult, false);
    }
    return decodeResult;
  }

  // Publishes the position, or keeps a field that does not parse or is out
  // of range (minutes of 60 or more, latitude over 90, longitude over 180)
  // in remaining and marks the decode partial.
  private decodePosition(decodeResult: DecodeResult, field: string) {
    const m = POSITION_REGEX.exec(field);
    if (m && Number(m[3]) < 60 && Number(m[7]) < 60) {
      const latitude =
        (m[1] === 'S' ? -1 : 1) *
        CoordinateUtils.decimalMinutesToDecimalDegrees(
          Number(m[2]) * 100 + Number(`${m[3]}.${m[4]}`),
        );
      const longitude =
        (m[5] === 'W' ? -1 : 1) *
        CoordinateUtils.decimalMinutesToDecimalDegrees(
          Number(m[6]) * 100 + Number(`${m[7]}.${m[8]}`),
        );
      if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
        ResultFormatter.position(decodeResult, { latitude, longitude });
        this.setDecodeLevel(decodeResult, true, 'full');
        return;
      }
    }
    ResultFormatter.unknown(decodeResult, field);
    this.setDecodeLevel(decodeResult, true, 'partial');
  }
}
