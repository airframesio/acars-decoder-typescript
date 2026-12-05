import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { formatAcarsFreeText } from '../utils/acars_free_text';
import { ResultFormatter } from '../utils/result_formatter';

// American Airlines (and its regionals) label 5Z downlinks addressed to an
// operations station:
//
//   OS <station> /<command><data>[\r\n<free text>]
//
//   OS KDFW /IR KDFW0653               in range, ETA 06:53
//   OS KBDL /POS043329,N037385,W077219, 36985,781,538,-53 ,158080,070,106,0202
//   OS KCLT /FTM\r\nCRUISE FL350       free text
//   OS AVL /FTMLDR\r\n42700\r\nPHL\r\nAVL\r\nR35\r\nR17   landing data request
//   OS KMIA /FPR    OS KCLT /CLR    OS KMIA /ACK7116
//
// Commands whose data is not understood keep it as unknown.
const OS_REGEX = /^OS ([A-Z0-9]{3,4})[ \t]*\/([A-Z]+)(.*)$/s;

const COMMANDS: Record<string, string> = {
  ACK: 'Acknowledgement',
  CLR: 'Clearance Request',
  FPR: 'Flight Plan Request',
  FTM: 'Free Text',
  IR: 'In Range',
  LDR: 'Landing Data Request',
  POS: 'Position Report',
};

function isClock(value: string): boolean {
  return /^(?:[01]\d|2[0-3])[0-5]\d(?:[0-5]\d)?$/.test(value);
}

/** `N037385` = 37° 38.5', `W157425` = 157° 42.5'. */
function degreesMinutes(value: string): number | undefined {
  const m = value.match(/^([NSEW])(\d{3})(\d{2})(\d)$/);
  if (!m || Number(m[3]) >= 60) {
    return undefined;
  }
  const degrees = Number(m[2]) + Number(m[3] + '.' + m[4]) / 60;
  return m[1] === 'S' || m[1] === 'W' ? -degrees : degrees;
}

export class Label_5Z_OS extends DecoderPlugin {
  name = 'label-5z-os';

  qualifiers() {
    return {
      labels: ['5Z'],
      preambles: ['OS '],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'Operations Station Message');

    const match = message.text.match(OS_REGEX);
    if (!match) {
      return this.failUnknown(decodeResult, message.text, options);
    }
    const station = match[1];
    let command = match[2];
    let data = match[3];

    // The command runs straight into its data (`ACK7116`, `FTMLDR`), so take
    // the longest known command at the start.
    if (!COMMANDS[command]) {
      const known = Object.keys(COMMANDS)
        .sort((a, b) => b.length - a.length)
        .find((c) => command.startsWith(c));
      if (known) {
        data = command.slice(known.length) + data;
        command = known;
      }
    }
    if (command === 'FTM' && /^LDR(?:\r\n|\n|\r)/.test(data)) {
      command = 'LDR';
      data = data.replace(/^LDR/, '');
    }

    ResultFormatter.raw(decodeResult, 'ops_station', 'STN', 'Station', station);
    ResultFormatter.raw(
      decodeResult,
      'message_type',
      'MSG_TYPE',
      'Message Type',
      COMMANDS[command] ? `${COMMANDS[command]} (${command})` : command,
      command,
    );

    switch (command) {
      case 'IR':
        this.inRange(decodeResult, data);
        break;
      case 'POS':
        this.position(decodeResult, data);
        break;
      case 'FTM': {
        const text = data.replace(/^(?:\r\n|\n|\r)/, '');
        if (text.trim()) {
          ResultFormatter.text(decodeResult, formatAcarsFreeText(text));
        } else {
          // A free text message with no text is not complete.
          ResultFormatter.unknown(decodeResult, '/FTM' + data);
        }
        break;
      }
      case 'LDR':
        this.landingDataRequest(decodeResult, data);
        break;
      case 'ACK':
        if (/^\d+$/.test(data)) {
          ResultFormatter.raw(
            decodeResult,
            'acknowledged_message',
            'ACK',
            'Acknowledged Message',
            data,
          );
        } else if (data) {
          ResultFormatter.unknown(decodeResult, data);
        }
        break;
      default:
        // FPR and CLR carry nothing else; other commands keep their data.
        if (!COMMANDS[command]) {
          ResultFormatter.unknown(decodeResult, '/' + command + data);
        } else if (data) {
          ResultFormatter.unknown(decodeResult, data);
        }
    }

    this.setDecodeLevel(decodeResult, true);
    return decodeResult;
  }

  /** ` KDFW0653`: the station again and the ETA. */
  private inRange(decodeResult: DecodeResult, data: string) {
    const m = data.match(/^ ([A-Z0-9]{3,4})(\d{4})$/);
    if (!m || !isClock(m[2])) {
      ResultFormatter.unknown(decodeResult, data);
      return;
    }
    ResultFormatter.arrivalAirport(
      decodeResult,
      m[1],
      m[1].length === 3 ? 'IATA' : 'ICAO',
    );
    ResultFormatter.eta(decodeResult, DateTimeUtils.convertHHMMSSToTod(m[2]));
  }

  /**
   * `043329,N037385,W077219, 36985,781,538,-53 ,158080,070,106,0202`: time,
   * position, altitude, Mach in thousandths, ground speed, outside air
   * temperature, gross weight, wind direction and speed. The last field is
   * not known.
   */
  private position(decodeResult: DecodeResult, data: string) {
    const f = data.split(',').map((s) => s.trim());
    if (f.length < 11 || !isClock(f[0])) {
      ResultFormatter.unknown(decodeResult, data);
      return;
    }
    const latitude = degreesMinutes(f[1]);
    const longitude = degreesMinutes(f[2]);
    if (
      latitude === undefined ||
      longitude === undefined ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180 ||
      !/^[NS]$/.test(f[1][0]) ||
      !/^[EW]$/.test(f[2][0])
    ) {
      ResultFormatter.unknown(decodeResult, data);
      return;
    }
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(f[0]),
    );
    ResultFormatter.position(decodeResult, {
      latitude: Math.round(latitude * 1000) / 1000,
      longitude: Math.round(longitude * 1000) / 1000,
    });
    const unknown: string[] = [];
    const num = (
      i: number,
      check: (n: number) => boolean,
      set: (n: number) => void,
    ) => {
      if (f[i] === '') return;
      const n = Number(f[i]);
      if (/^-?\d+$/.test(f[i]) && check(n)) set(n);
      else unknown.push(f[i]);
    };
    num(
      3,
      (n) => n >= -2000 && n <= 60000,
      (n) => ResultFormatter.altitude(decodeResult, n),
    );
    num(
      4,
      (n) => n > 0 && n < 1000,
      (n) => ResultFormatter.mach(decodeResult, n / 1000),
    );
    num(
      5,
      (n) => n >= 0 && n < 1000,
      (n) => ResultFormatter.groundspeed(decodeResult, n),
    );
    num(
      6,
      (n) => n >= -99 && n <= 60,
      (n) => ResultFormatter.temperature(decodeResult, String(n)),
    );
    num(
      7,
      (n) => n > 0,
      (n) => ResultFormatter.grossWeight(decodeResult, n),
    );
    if (/^\d{3}$/.test(f[8]) && Number(f[8]) <= 360 && /^\d{1,3}$/.test(f[9])) {
      ResultFormatter.wind(decodeResult, Number(f[8]), Number(f[9]));
    } else {
      unknown.push(f[8], f[9]);
    }
    unknown.push(...f.slice(10));
    if (unknown.some((u) => u !== '')) {
      ResultFormatter.unknown(decodeResult, unknown.join(','));
    }
  }

  /** `\r\n42700\r\nPHL\r\nAVL\r\nR35\r\nR17`: weight, from, to, runways. */
  private landingDataRequest(decodeResult: DecodeResult, data: string) {
    const lines = data
      .split(/\r\n|\n|\r/)
      .map((s) => s.trim())
      .filter((s) => s !== '');
    if (
      lines.length < 3 ||
      !/^\d{4,6}$/.test(lines[0]) ||
      !/^[A-Z]{3,4}$/.test(lines[1]) ||
      !/^[A-Z]{3,4}$/.test(lines[2])
    ) {
      ResultFormatter.unknown(decodeResult, data.trim());
      return;
    }
    ResultFormatter.grossWeight(decodeResult, Number(lines[0]));
    const format = (code: string) => (code.length === 3 ? 'IATA' : 'ICAO');
    ResultFormatter.departureAirport(decodeResult, lines[1], format(lines[1]));
    ResultFormatter.arrivalAirport(decodeResult, lines[2], format(lines[2]));
    const runways: string[] = [];
    const unknown: string[] = [];
    for (const line of lines.slice(3)) {
      const m = line.match(/^R(\d{1,2}[LRC]?)$/);
      if (m) runways.push(m[1]);
      else unknown.push(line);
    }
    if (runways.length) {
      ResultFormatter.raw(
        decodeResult,
        'requested_runways',
        'RWYS',
        'Requested Runways',
        runways.join(', '),
        runways,
      );
    }
    if (unknown.length) {
      ResultFormatter.unknown(decodeResult, unknown.join(' '), ' ');
    }
  }
}
