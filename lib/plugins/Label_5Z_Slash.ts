import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import { formatAcarsFreeText } from '../utils/acars_free_text';
import { isHhmmss, MaintenanceApu } from '../utils/maintenance';
import { ResultFormatter } from '../utils/result_formatter';
import { reportItems } from './Label_H1_Maintenance';

export class Label_5Z_Slash extends DecoderPlugin {
  name = 'label-5z-slash';

  descriptions: Record<string, string> = {
    B1: 'Request Weight and Balance',
    B3: 'Request Departure Clearance',
    CD: 'Weight and Balance',
    CG: 'Request Pre-departure clearance, PDC',
    CM: 'Crew Scheduling',
    C3: 'Off Message',
    C4: 'Flight Dispatch',
    C5: 'Maintenance Message',
    C6: 'Customer Service',
    10: 'PIREP',
    C11: 'International PIREP',
    DS: 'Late Message',
    D3: 'Holding Pattern Message',
    D6: 'From-To + Date',
    D7: 'From-To + Alternate + Time',
    EO: 'In Range',
    ET: 'Expected Time',
    PW: 'Position Weather',
    RL: 'Request Release',
    R3: 'Request HOWGOZIT Message',
    R4: 'Request the Latest POSBD',
    TC: 'From-To Fuel',
    WB: 'From-To',
    W1: 'Request Weather for City',
  };

  qualifiers() {
    return {
      labels: ['5Z'],
      preambles: ['/'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;

    decodeResult.formatted.description = 'Airline Designated Downlink';

    const lines = message.text.split('\r\n');
    if (lines[0] === '/TXT') {
      // not UA, but starts with `/`
      ResultFormatter.text(
        decodeResult,
        formatAcarsFreeText(lines.slice(1).join('\r\n')),
      );
      decodeResult.decoded = true;
      decodeResult.decoder.decodeLevel = 'full';
      return decodeResult;
    }

    if (lines[0].trim() === '/APU' && this.apuReport(decodeResult, lines)) {
      return decodeResult;
    }

    const data = lines[0].split('/');
    const header = data[1].split(' '); //data[0] is blank
    const type = header[0];
    const typeDescription = this.descriptions[type];

    if (typeDescription) {
      decodeResult.raw.airline = 'United Airlines';
      decodeResult.formatted.items.push({
        type: 'airline',
        code: 'AIRLINE',
        label: 'Airline',
        value: 'United Airlines',
      });
      decodeResult.raw.message_type = type;
      decodeResult.formatted.items.push({
        type: 'message_type',
        code: 'MSG_TYPE',
        label: 'Message Type',
        value: `${typeDescription} (${type})`,
      });

      if (type === 'B3' && data[1] === 'B3 TO DATA REQ    ') {
        const info = data[2].split(' ');
        //info[0] is blank
        ResultFormatter.departureAirport(decodeResult, info[1]);
        ResultFormatter.arrivalAirport(decodeResult, info[2]);
        decodeResult.raw.day = Number(info[3]);
        ResultFormatter.timestamp(
          decodeResult,
          DateTimeUtils.convertHHMMSSToTod(info[4]),
        );
        ResultFormatter.arrivalRunway(decodeResult, info[5].slice(1));
        ResultFormatter.unknownArr(decodeResult, data.slice(3), '/');
      } else if (type === 'B3') {
        ResultFormatter.departureAirport(
          decodeResult,
          header[1].substring(0, 3),
          'IATA',
        );
        ResultFormatter.arrivalAirport(
          decodeResult,
          header[1].substring(3),
          'IATA',
        );
        decodeResult.raw.day = Number(header[2]);
        ResultFormatter.arrivalRunway(decodeResult, header[3].slice(1));
        if (header.length > 4) {
          ResultFormatter.unknownArr(decodeResult, header.slice(4), '/');
        }
      } else if (type === 'C3' && data[1] === 'C3 GATE REQ       ') {
        const info = data[2].split(' ');
        //info[0] is blank
        ResultFormatter.departureAirport(decodeResult, info[1]);
        ResultFormatter.arrivalAirport(decodeResult, info[2]);
        decodeResult.raw.day = Number(info[3]);
        ResultFormatter.timestamp(
          decodeResult,
          DateTimeUtils.convertHHMMSSToTod(info[4]),
        );
        ResultFormatter.unknownArr(decodeResult, info.slice(5), ' ');
      } else if (type === 'C3') {
        ResultFormatter.departureAirport(
          decodeResult,
          header[1].substring(0, 3),
          'IATA',
        );
        ResultFormatter.arrivalAirport(
          decodeResult,
          header[1].substring(3),
          'IATA',
        );
      } else if (type === 'ET') {
        const airports = data[2].split(' ');
        // aiports[0] is blank
        ResultFormatter.departureAirport(decodeResult, airports[1]);
        ResultFormatter.arrivalAirport(decodeResult, airports[2]);
        decodeResult.raw.day = Number(airports[3]);
        ResultFormatter.timestamp(
          decodeResult,
          DateTimeUtils.convertHHMMSSToTod(airports[4]),
        );

        const estimates = data[3].split(' ');
        ResultFormatter.eta(
          decodeResult,
          DateTimeUtils.convertHHMMSSToTod(estimates[1]),
        );
        ResultFormatter.unknown(decodeResult, estimates[2]);
      } else {
        if (options.debug) {
          console.log(`Decoder: Unkown 5Z RDC format: ${message.text}`);
        }
      }
      decodeResult.decoded = true;
      decodeResult.decoder.decodeLevel = decodeResult.remaining.text
        ? 'partial'
        : 'full';
    } else {
      // Unknown
      if (options.debug) {
        console.log(`Decoder: Unknown 5Z message: ${message.text}`);
      }
      ResultFormatter.unknown(decodeResult, message.text);
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
    }

    return decodeResult;
  }

  /**
   * APU start and stop reports (Republic, PSA):
   *   /APU
   *   /DA KDCA/DS KBOS/OO OFF  /EV STOP /TM 1559/DU 0056
   * Route, flight phase (OUT, OFF...), event, time (HHMM) and how long the
   * APU ran (HHMM; every report seen so far is under an hour).
   */
  private apuReport(decodeResult: DecodeResult, lines: string[]): boolean {
    const fields = new Map<string, string>();
    const other: string[] = [];
    for (const part of lines.slice(1).join('').split('/')) {
      const kv = /^([A-Z]{2}) (.*)$/.exec(part);
      if (kv) fields.set(kv[1], kv[2].trim());
      else if (part.trim()) other.push(part.trim());
    }
    const event = fields.get('EV');
    const time = fields.get('TM');
    if (
      (event !== 'START' && event !== 'STOP') ||
      !/^\d{4}$/.test(time ?? '') ||
      !isHhmmss(`${time}00`)
    )
      return false;
    const type = (v: string) => (v.length === 3 ? 'IATA' : 'ICAO');
    const from = fields.get('DA') ?? '';
    const to = fields.get('DS') ?? '';
    const read = new Set(['EV', 'TM', 'OO']);
    if (/^[A-Z]{3,4}$/.test(from)) {
      ResultFormatter.departureAirport(decodeResult, from, type(from));
      read.add('DA');
    }
    if (/^[A-Z]{3,4}$/.test(to)) {
      ResultFormatter.arrivalAirport(decodeResult, to, type(to));
      read.add('DS');
    }
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(`${time}00`),
    );
    const apu: MaintenanceApu = {};
    if (event === 'START') apu.start = `${time}00`;
    else apu.stop = `${time}00`;
    const phase = fields.get('OO');
    if (phase) apu.phase = phase;
    const duration = /^(\d\d)([0-5]\d)$/.exec(fields.get('DU') ?? '');
    if (duration) {
      apu.run_minutes = Number(duration[1]) * 60 + Number(duration[2]);
      read.add('DU');
    }
    decodeResult.formatted.description = 'APU Report';
    reportItems(decodeResult, {
      family: 'apu_event',
      report: 'APU',
      name: event === 'START' ? 'APU Start' : 'APU Stop',
      apu,
    });
    const unread = [...fields]
      .filter(([k]) => !read.has(k))
      .map(([k, v]) => `${k} ${v}`);
    unread.push(...other);
    if (unread.length > 0) {
      ResultFormatter.unknownArr(decodeResult, unread, '/');
    }
    decodeResult.decoded = true;
    decodeResult.decoder.decodeLevel = decodeResult.remaining.text
      ? 'partial'
      : 'full';
    return true;
  }
}
