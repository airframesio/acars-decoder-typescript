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
    B6: 'Request Landing Data',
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
    const header = (data[1] ?? '').split(' '); //data[0] is blank
    const type = header[0];
    const typeDescription = this.descriptions[type];
    // B6 is known as the landing data request (`/B6 LDG DATA REQ   / ...`)
    // or its short form (`/B6 MEXSFO SFO R28L`); the request forms need the
    // field block after the second slash.
    const b6Request = type === 'B6' && data[1].trim() === 'B6 LDG DATA REQ';
    const b6Short =
      type === 'B6' &&
      data.length === 2 &&
      /^B6 [A-Z]{6} [A-Z]{3} R\d{1,2}[LRC]?(?: |$)/.test(data[1]);
    const malformed =
      (type === 'B6' && !(b6Request && data.length >= 3) && !b6Short) ||
      (type === 'B3' && data[1] === 'B3 TO DATA REQ    ' && data.length < 3);

    if (type === 'R3') {
      const short = lines[0].match(
        /^\/R3 ([A-Z]{3})([A-Z]{3}) (\d{4})-(\d{2}) ([A-Z]{3})(?:\s+([\s\S]*))?$/,
      );
      if (short && Number(short[4]) >= 1 && Number(short[4]) <= 31) {
        decodeResult.message = message;
        ResultFormatter.raw(
          decodeResult,
          'message_type',
          'MSG_TYPE',
          'Message Type',
          'HOWGOZIT Request (R3)',
          'R3',
        );
        ResultFormatter.departureAirport(decodeResult, short[1], 'IATA');
        ResultFormatter.arrivalAirport(decodeResult, short[2], 'IATA');
        ResultFormatter.flightNumber(decodeResult, short[3]);
        ResultFormatter.unknown(
          decodeResult,
          [short[4], short[5], short[6] ?? '', ...lines.slice(1)]
            .filter(Boolean)
            .join(' '),
        );
        this.setDecodeLevel(decodeResult, true);
        return decodeResult;
      }
      const fields = data[2]?.trim().split(/\s+/) ?? [];
      if (
        data[1].trim() !== 'R3 HOWGOZIT REQ' ||
        fields.length < 7 ||
        !/^[A-Z]{4}$/.test(fields[0]) ||
        !/^[A-Z]{4}$/.test(fields[1]) ||
        !/^\d{1,2}$/.test(fields[2]) ||
        Number(fields[2]) < 1 ||
        Number(fields[2]) > 31 ||
        !isHhmmss(fields[3]) ||
        !/^\d{4}$/.test(fields[4])
      ) {
        return this.failUnknown(decodeResult, message.text, options);
      }
      decodeResult.message = message;
      ResultFormatter.raw(
        decodeResult,
        'message_type',
        'MSG_TYPE',
        'Message Type',
        'HOWGOZIT Request (R3)',
        'R3',
      );
      ResultFormatter.departureAirport(decodeResult, fields[0]);
      ResultFormatter.arrivalAirport(decodeResult, fields[1]);
      ResultFormatter.timestamp(
        decodeResult,
        DateTimeUtils.convertHHMMSSToTod(fields[3]),
      );
      ResultFormatter.flightNumber(decodeResult, fields[4]);
      // The numeric flight slot agrees with stored flight IDs. Day/airport
      // repetitions have not been established as disposable echoes.
      ResultFormatter.unknown(
        decodeResult,
        [
          fields[2],
          ...fields.slice(5),
          ...data.slice(3),
          ...lines.slice(1),
        ].join(' '),
      );
      this.setDecodeLevel(decodeResult, true);
      return decodeResult;
    }

    if (typeDescription && !malformed) {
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
      } else if (b6Short) {
        // `/B6 MEXSFO SFO R28L [F3]`: route (IATA), landing airport, runway.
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
        ResultFormatter.arrivalRunway(decodeResult, header[3].slice(1));
        // the third field is the landing airport, so far always the arrival
        const rest = header.slice(4);
        if (header[2] !== header[1].substring(3)) rest.unshift(header[2]);
        if (rest.length > 0) {
          ResultFormatter.unknownArr(decodeResult, rest, ' ');
        }
      } else if (type === 'B6') {
        // `/B6 LDG DATA REQ   / KIAD KMSP 30 155039 KMSP R12L/---- F30 G1481`:
        // origin, destination, day, time, landing airport and runway.
        const info = data[2].trim().split(/\s+/);
        const day = Number(info[2]);
        if (
          info.length === 6 &&
          /^[A-Z]{4}$/.test(info[0]) &&
          /^[A-Z]{4}$/.test(info[1]) &&
          /^[A-Z]{4}$/.test(info[4]) &&
          /^\d{1,2}$/.test(info[2]) &&
          day >= 1 &&
          day <= 31 &&
          /^(?:[01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(info[3]) &&
          /^R\d{1,2}[LRC]?$/.test(info[5])
        ) {
          ResultFormatter.departureAirport(decodeResult, info[0]);
          ResultFormatter.arrivalAirport(decodeResult, info[1]);
          ResultFormatter.day(decodeResult, day);
          ResultFormatter.timestamp(
            decodeResult,
            DateTimeUtils.convertHHMMSSToTod(info[3]),
          );
          ResultFormatter.landingAirport(decodeResult, info[4]);
          ResultFormatter.arrivalRunway(decodeResult, info[5].slice(1));
        } else {
          ResultFormatter.unknown(decodeResult, data[2], '/');
        }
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
        const airports = data[2]?.trim().split(/\s+/) ?? [];
        const estimates = data[3]?.trim().split(/\s+/) ?? [];
        if (
          airports.length < 4 ||
          !/^[A-Z]{4}$/.test(airports[0]) ||
          !/^[A-Z]{4}$/.test(airports[1]) ||
          !/^\d{1,2}$/.test(airports[2]) ||
          Number(airports[2]) < 1 ||
          Number(airports[2]) > 31 ||
          !isHhmmss(airports[3]) ||
          estimates.length < 2 ||
          !/^(?:[01]\d|2[0-3])[0-5]\d$/.test(estimates[1])
        ) {
          return this.failUnknown(decodeResult, message.text, options);
        }
        ResultFormatter.departureAirport(decodeResult, airports[0]);
        ResultFormatter.arrivalAirport(decodeResult, airports[1]);
        decodeResult.raw.day = Number(airports[2]);
        ResultFormatter.timestamp(
          decodeResult,
          DateTimeUtils.convertHHMMSSToTod(airports[3]),
        );
        decodeResult.raw.estimate_tag = estimates[0];
        if (estimates[0] === 'EON') {
          ResultFormatter.eta(
            decodeResult,
            DateTimeUtils.convertHHMMSSToTod(estimates[1]),
          );
          ResultFormatter.unknownArr(decodeResult, estimates.slice(2), ' ');
        } else {
          ResultFormatter.unknown(decodeResult, data[3]);
        }
        if (airports.length > 4)
          ResultFormatter.unknownArr(decodeResult, airports.slice(4), ' ');
        if (data.length > 4)
          ResultFormatter.unknownArr(decodeResult, data.slice(4), '/');
        if (lines.length > 1)
          ResultFormatter.unknownArr(decodeResult, lines.slice(1), '\r\n');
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
