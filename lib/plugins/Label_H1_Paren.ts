import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message } from '../DecoderPluginInterface';
import { ResultFormatter } from '../utils/result_formatter';

export class Label_H1_Paren extends DecoderPlugin {
  name = 'label-h1-paren';
  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['('],
    };
  }

  decode(message: Message): DecodeResult {
    let decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.message = message;

    if (!message.text || !message.text.startsWith('(')) {
      decodeResult.decoded = false;
      return decodeResult;
    }

    const regex =
      /^\(POS-(?<flight>\w+)\s+(?<lat>-?\d{4,5}[NS])(?<lon>\d{5}[EW])\/(?<timestamp>\d{6})\s+F(?<alt>\d{3})\s+RMK\/FUEL\s+(?<fuel>\d{1,3}\.\d)\s+M(?<mach>\d\.\d{2})\)\s*$/;

    const match = message.text.match(regex);
    const latitude = match?.groups ? parseLat(match.groups.lat) : NaN;
    const longitude = match?.groups ? parseLon(match.groups.lon) : NaN;
    // A position that does not read leaves the text for another plugin.
    if (
      match &&
      match.groups &&
      !Number.isNaN(latitude) &&
      !Number.isNaN(longitude)
    ) {
      decodeResult.decoded = true;
      decodeResult.decoder.decodeLevel = 'full';
      decodeResult.formatted.description = 'Position Report';

      ResultFormatter.flightNumber(decodeResult, match.groups.flight);
      ResultFormatter.position(decodeResult, { latitude, longitude });
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(match.groups.timestamp),
      );
      ResultFormatter.altitude(
        decodeResult,
        parseInt(match.groups.alt, 10) * 100,
      );
      ResultFormatter.currentFuel(decodeResult, parseFloat(match.groups.fuel));
      ResultFormatter.mach(decodeResult, parseFloat(match.groups.mach));
    }
    return decodeResult;
  }
}

function parseLat(latStr: string): number {
  // Accepts DDMM or DDMMM (tenths of minutes), anchored so the whole capture is consumed.
  const match = latStr.match(/^(-?)(\d{2})(\d{2})(\d?)([NS])$/);
  if (!match) return NaN;
  let deg = parseInt(match[2]);
  let min = parseInt(match[3]) + (match[4] ? parseInt(match[4]) / 10 : 0);
  if (min >= 60) return NaN;
  let sign = match[5] === 'S' ? -1 : 1;
  const lat = sign * (deg + min / 60);
  return Math.abs(lat) <= 90 ? lat : NaN;
}

function parseLon(lonStr: string): number {
  const match = lonStr.match(/^(\d{3})(\d{2})([EW])$/);
  if (!match) return NaN;
  let deg = parseInt(match[1]);
  let min = parseInt(match[2]);
  if (min > 59 || deg > 180) return NaN;
  let sign = match[3] === 'W' ? -1 : 1;
  return sign * (deg + min / 60);
}
