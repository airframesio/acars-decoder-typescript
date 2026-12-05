import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  isHhmmss,
  MaintenanceLru,
  MaintenanceReport,
} from '../utils/maintenance';
import { ResultFormatter } from '../utils/result_formatter';
import { reportItems } from './Label_H1_Maintenance';

export class Label_33 extends DecoderPlugin {
  name = 'label-33';

  qualifiers() {
    return {
      labels: ['33'],
      preambles: [''],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.defaultResult();
    decodeResult.decoder.name = this.name;
    decodeResult.formatted.description = 'Airline Defined Report';
    decodeResult.message = message;

    if (message.text.startsWith('/33 SYS CONF RPT')) {
      return this.systemConfig(decodeResult, message.text, options);
    }

    const parts = message.text.split(',');
    const type = parts[0];
    if (type === '4' && parts.length == 18) {
      ResultFormatter.unknown(decodeResult, parts[1]);
      ResultFormatter.unknown(decodeResult, parts[2]);
      ResultFormatter.departureAirport(decodeResult, parts[3], 'IATA');
      ResultFormatter.arrivalAirport(decodeResult, parts[4], 'IATA');
      ResultFormatter.arrivalRunway(decodeResult, parts[5]);
      ResultFormatter.unknownArr(decodeResult, parts.slice(6));
    } else if (type === '33' && parts.length == 20) {
      ResultFormatter.unknown(decodeResult, parts[1]);
      ResultFormatter.departureAirport(decodeResult, parts[2], 'IATA');
      ResultFormatter.arrivalAirport(decodeResult, parts[3], 'IATA');
      ResultFormatter.arrivalRunway(decodeResult, parts[4]);
      ResultFormatter.unknownArr(decodeResult, parts.slice(5));
    } else if (type === '96' && parts.length == 23) {
      ResultFormatter.unknown(decodeResult, parts[1]);
      ResultFormatter.position(decodeResult, {
        latitude: parseFloat(parts[2]),
        longitude: parseFloat(parts[3]),
      });
      ResultFormatter.altitude(decodeResult, parseInt(parts[4]));
      ResultFormatter.unknown(decodeResult, parts[5]);
      ResultFormatter.departureAirport(decodeResult, parts[6]);
      ResultFormatter.arrivalAirport(decodeResult, parts[7]);
      ResultFormatter.arrivalRunway(decodeResult, parts[8]);
      ResultFormatter.alternateRunway(decodeResult, parts[9]); // backup arrival runway
      ResultFormatter.unknownArr(decodeResult, parts.slice(10));
    } else if (type === '182' && parts.length == 20) {
      ResultFormatter.unknown(decodeResult, parts[1]);
      ResultFormatter.departureAirport(decodeResult, parts[2]);
      ResultFormatter.arrivalAirport(decodeResult, parts[3]);
      ResultFormatter.alternateAirport(decodeResult, parts[4]);
      const rwy = parts[5].split('/');
      ResultFormatter.arrivalRunway(decodeResult, rwy[0]);
      if (rwy[1]) {
        ResultFormatter.unknown(decodeResult, rwy[1], '/');
      }
      const alt = parts[6].split('/');
      ResultFormatter.alternateRunway(decodeResult, alt[0]);
      if (alt[1]) {
        ResultFormatter.unknown(decodeResult, alt[1], '/');
      }
      ResultFormatter.unknownArr(decodeResult, parts.slice(7));
    } else if (type === 'LDR01' && parts.length == 28) {
      ResultFormatter.unknown(decodeResult, parts[1]);
      ResultFormatter.unknown(decodeResult, parts[2]);
      ResultFormatter.unknown(decodeResult, parts[3]);
      ResultFormatter.departureAirport(decodeResult, parts[4]);
      ResultFormatter.arrivalAirport(decodeResult, parts[5]);
      const rwy = parts[6].split('/');
      ResultFormatter.arrivalRunway(decodeResult, rwy[0]);
      if (rwy[1]) {
        ResultFormatter.unknown(decodeResult, rwy[1], '/');
      }
      const alt = parts[7].split('/');
      ResultFormatter.alternateRunway(decodeResult, alt[0]);
      if (alt[1]) {
        ResultFormatter.unknown(decodeResult, alt[1], '/');
      }
      ResultFormatter.unknownArr(decodeResult, parts.slice(8));
    } else if (type === 'P' && parts.length == 29) {
      ResultFormatter.unknown(decodeResult, parts[1]);
      ResultFormatter.timestamp(
        decodeResult,
        Date.parse(parts[2] + ' UTC') / 1000,
      );
      ResultFormatter.unknown(decodeResult, parts[3]);
      ResultFormatter.unknown(decodeResult, parts[4]);
      ResultFormatter.unknown(decodeResult, parts[5]);

      ResultFormatter.departureAirport(decodeResult, parts[6]);
      ResultFormatter.arrivalAirport(decodeResult, parts[7]);
      ResultFormatter.unknownArr(decodeResult, parts.slice(8));
    } else {
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
      return decodeResult;
    }

    decodeResult.decoded = true;
    decodeResult.decoder.decodeLevel = 'partial';

    return decodeResult;
  }

  /**
   * United management unit configuration reports:
   *   /33 SYS CONF RPT   / KIAD EHAM 30 000221
   *   AC TYPE B767 / ACARS 2.5 / MU HW CPN 822-1239-151 / MU SER NO 4K2C3C
   *   CORE CPCI ... / AOC CPCI ... / VM CPCI ... / /TRIGGER STATUS ...
   * Route, day of month and time; then the unit's part and serial numbers.
   * The software part numbers and the trigger status are not read yet.
   */
  private systemConfig(
    decodeResult: DecodeResult,
    text: string,
    options: Options,
  ): DecodeResult {
    const lines = text.split(/\r?\n/);
    const head =
      /^\/33 SYS CONF RPT\s*\/ ([A-Z]{4}) ([A-Z]{4}) (\d\d) (\d{6})\s*$/.exec(
        lines[0],
      );
    const day = head ? Number(head[3]) : NaN;
    if (!head || !isHhmmss(head[4]) || day < 1 || day > 31) {
      ResultFormatter.unknown(decodeResult, text);
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
      if (options.debug) console.log(`Decoder: Unknown 33 message: ${text}`);
      return decodeResult;
    }
    decodeResult.formatted.description = 'System Configuration Report';
    ResultFormatter.departureAirport(decodeResult, head[1]);
    ResultFormatter.arrivalAirport(decodeResult, head[2]);
    ResultFormatter.day(decodeResult, day);
    ResultFormatter.timestamp(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(head[4]),
    );
    const lru: MaintenanceLru = { name: 'Management Unit' };
    let aircraftType: string | undefined;
    const unread: string[] = [];
    for (const line of lines.slice(1)) {
      const l = line.trim();
      if (!l) continue;
      let m: RegExpExecArray | null;
      if ((m = /^AC TYPE (\S+)$/.exec(l))) aircraftType = m[1];
      else if ((m = /^MU HW CPN (\S+)$/.exec(l)))
        lru.hardware_part_number = m[1];
      else if ((m = /^MU SER NO (\S+)$/.exec(l)))
        lru.hardware_serial_number = m[1];
      else unread.push(l);
    }
    const report: MaintenanceReport = {
      family: 'lru_config',
      report: 'SYS CONF',
      name: 'System Configuration Report',
      lru,
    };
    if (aircraftType) report.aircraft_type = aircraftType;
    reportItems(decodeResult, report);
    ResultFormatter.unknownArr(decodeResult, unread, '/');
    decodeResult.decoded = true;
    decodeResult.decoder.decodeLevel = 'partial';
    return decodeResult;
  }
}
