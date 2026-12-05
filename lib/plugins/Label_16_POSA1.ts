import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_16_POSA1 extends DecoderPlugin {
  name = 'label-16-posa1';

  qualifiers() {
    return {
      labels: ['16'],
      preambles: ['POSA1'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');

    const fields = message.text.split(',');
    if (fields.length !== 11 || !fields[0].startsWith('POSA1')) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    const position = fields[0].match(
      /^POSA1\s*([NS])\s*(\d{5})([EW])\s*(\d{1,6})\s*$/,
    );
    const clock = /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/;
    if (
      !position ||
      Number(position[2]) > 90000 ||
      Number(position[4]) > 180000 ||
      !clock.test(fields[2].trim()) ||
      !clock.test(fields[5].trim()) ||
      !/^\d{1,3}$/.test(fields[3].trim()) ||
      Number(fields[3]) > 600
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    ResultFormatter.position(decodeResult, {
      latitude: (Number(position[2]) / 1000) * (position[1] === 'S' ? -1 : 1),
      longitude: (Number(position[4]) / 1000) * (position[3] === 'W' ? -1 : 1),
    });
    const waypoint = fields[1].trim();
    const time = DateTimeUtils.convertHHMMSSToTod(fields[2].trim());
    ResultFormatter.altitude(decodeResult, Number(fields[3]) * 100);
    const nextWaypoint = fields[4].trim();
    const nextTime = DateTimeUtils.convertHHMMSSToTod(fields[5].trim());

    ResultFormatter.route(decodeResult, {
      waypoints: [
        { name: waypoint, time: time },
        { name: nextWaypoint, time: nextTime },
      ],
    });
    // The three-digit field is flight level (390 => 39,000 ft), not track.
    ResultFormatter.timestamp(decodeResult, time);
    const oat = fields[7].trim();
    const oatValue = Number(oat.replace(/^M/, '-').replace(/^P/, '+'));
    const knownOat =
      /^[MP+-]?\d{1,3}$/.test(oat) && oatValue >= -100 && oatValue <= 60;
    if (knownOat) ResultFormatter.temperature(decodeResult, oat);
    ResultFormatter.unknownArr(
      decodeResult,
      knownOat ? [fields[6], ...fields.slice(8)] : fields.slice(6),
      ',',
    );
    this.setDecodeLevel(decodeResult, true, 'partial');

    return decodeResult;
  }
}
