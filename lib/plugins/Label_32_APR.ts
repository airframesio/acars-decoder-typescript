import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

// Cathay Pacific label 32 position report. The third field is the flight
// number in seven characters, the flight date (YYYYMMDD) and a digit; the
// altitude is in feet.
//
//   APR,V03,CX 327320261130 1,KMIA,PANC,N050.028,W113.507,34001, 545
//   APR,V04,CX 105 20261201 1,0-37.841,+144.784,038,009500
//
// V03 adds the route and gives the position in degrees and decimal minutes
// (N050.028 is 50 deg 02.8 min); V04 signs the position in decimal degrees
// and puts a digit in front of the latitude. The V04 three-digit field is
// the flight level (370 is 37,000 ft). The last field of each version is
// not known.
const HEAD_REGEX =
  /^([A-Z0-9]{2}) ?(\d{1,4}[A-Z]?) *(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01]) (\d)$/;

function validDate(year: number, month: number, day: number): boolean {
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function latLon(lat: number, lon: number): boolean {
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

export class Label_32_APR extends DecoderPlugin {
  name = 'label-32-apr';

  qualifiers() {
    return {
      labels: ['32'],
      preambles: ['APR,'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Position Report');
    const f = message.text.trim().split(',');
    const head = f.length > 2 && f[2].length >= 16 ? f[2] : '';
    const h = head.match(HEAD_REGEX);
    if (
      !h ||
      head.substring(0, 7).trim() !== `${h[1]} ${h[2]}`.trim() ||
      !validDate(Number(h[3]), Number(h[4]), Number(h[5]))
    ) {
      return this.failUnknown(decodeResult, message.text, options);
    }

    const unknown: string[] = [];
    if (f[1] === 'V03' && f.length === 9) {
      const lat = f[5].match(/^([NS])(\d{3})\.(\d{2})(\d)$/);
      const lon = f[6].match(/^([EW])(\d{3})\.(\d{2})(\d)$/);
      if (
        !/^[A-Z]{4}$/.test(f[3]) ||
        !/^[A-Z]{4}$/.test(f[4]) ||
        !lat ||
        !lon ||
        Number(lat[3]) >= 60 ||
        Number(lon[3]) >= 60 ||
        !/^\d{1,5}$/.test(f[7])
      ) {
        return this.failUnknown(decodeResult, message.text, options);
      }
      const latitude =
        (lat[1] === 'S' ? -1 : 1) * Label_32_APR.decimalMinutes(lat);
      const longitude =
        (lon[1] === 'W' ? -1 : 1) * Label_32_APR.decimalMinutes(lon);
      if (!latLon(latitude, longitude)) {
        return this.failUnknown(decodeResult, message.text, options);
      }
      this.header(decodeResult, h);
      ResultFormatter.departureAirport(decodeResult, f[3]);
      ResultFormatter.arrivalAirport(decodeResult, f[4]);
      ResultFormatter.position(decodeResult, { latitude, longitude });
      ResultFormatter.altitude(decodeResult, Number(f[7]));
      unknown.push(h[6], f[8].trim());
    } else if (f[1] === 'V04' && f.length === 7) {
      const lat = f[3].match(/^(\d)([-+]\d{1,2}\.\d{3})$/);
      if (
        !lat ||
        !/^[-+]\d{1,3}\.\d{3}$/.test(f[4]) ||
        !/^\d{3}$/.test(f[5]) ||
        !/^\d{6}$/.test(f[6])
      ) {
        return this.failUnknown(decodeResult, message.text, options);
      }
      const latitude = Number(lat[2]);
      const longitude = Number(f[4]);
      if (!latLon(latitude, longitude)) {
        return this.failUnknown(decodeResult, message.text, options);
      }
      this.header(decodeResult, h);
      ResultFormatter.position(decodeResult, { latitude, longitude });
      ResultFormatter.altitude(decodeResult, Number(f[5]) * 100);
      unknown.push(h[6], lat[1], f[6]);
    } else {
      return this.failUnknown(decodeResult, message.text, options);
    }

    ResultFormatter.unknownArr(decodeResult, unknown);
    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }

  // DDD.MMm: degrees, then minutes and tenths of a minute.
  private static decimalMinutes(m: RegExpMatchArray): number {
    return CoordinateUtils.decimalMinutesToDecimalDegrees(
      Number(m[2]) * 100 + Number(`${m[3]}.${m[4]}`),
    );
  }

  private header(decodeResult: DecodeResult, h: RegExpMatchArray) {
    ResultFormatter.flightNumber(decodeResult, h[1] + h[2]);
    ResultFormatter.departureDay(decodeResult, Number(h[5]));
    ResultFormatter.month(decodeResult, Number(h[4]));
    decodeResult.raw.departure_year = Number(h[3]);
  }
}
