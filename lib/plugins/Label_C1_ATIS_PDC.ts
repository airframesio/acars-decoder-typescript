import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  AgmEnvelope,
  Pdc,
  parseAgmAtis,
  parseAgmEnvelope,
  parsePdc,
} from '../utils/agm_uplink';
import { DateTimeUtils } from '../DateTimeUtils';
import { ResultFormatter } from '../utils/result_formatter';
import { formatAtisReport } from './Arinc622_Text';

/**
 * D-ATIS and pre-departure clearances sent as free text behind a Type B AGM
 * header on label C1: Jetstar `.ATISAXS` and Qantas `.SYDAXQF` D-ATIS,
 * Airservices Australia PDCs (`PDC 080515` / `CLEARED TO YANG VIA ...`) and
 * FAA / NAV CANADA layout PDCs (Jazz `.ANPOCQK`). Other AGM uplinks are left
 * to the plugins after this one.
 */
export class Label_C1_ATIS_PDC extends DecoderPlugin {
  name = 'label-c1-atis-pdc';

  qualifiers() {
    return {
      labels: ['C1'],
      preambles: ['.'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'Uplink');
    const env = parseAgmEnvelope(message.text);
    const pdc = env ? parsePdc(env.body) : undefined;
    const atis = env && !pdc ? parseAgmAtis(env.body) : undefined;
    if (!env || (!pdc && !atis)) {
      this.debug(options, `Unknown C1 AGM uplink: ${message.text}`);
      this.setDecodeLevel(result, false);
      return result;
    }
    this.envelope(result, env);
    if (atis) {
      formatAtisReport(result, atis);
      // Jetstar ends with END OF ATIS, Qantas with a dashed END OF MESSAGE;
      // a copy with neither was cut (acarsdec stops at 220 characters).
      const complete = /END OF (ATIS|MESSAGE)\b/.test(env.body);
      this.setDecodeLevel(result, true, complete ? 'full' : 'partial');
      return result;
    }
    this.pdc(result, pdc!);
    return result;
  }

  private envelope(result: DecodeResult, env: AgmEnvelope) {
    ResultFormatter.groundAddress(result, env.groundAddress);
    ResultFormatter.day(result, Number(env.sent.substring(0, 2)));
    ResultFormatter.timestamp(
      result,
      DateTimeUtils.convertHHMMSSToTod(env.sent.substring(2)),
    );
    if (env.registration) ResultFormatter.tail(result, env.registration);
    if (env.flight) ResultFormatter.flightNumber(result, env.flight);
    if (env.msn) {
      ResultFormatter.raw(
        result,
        'message_sequence_number',
        'MSN',
        'Message Sequence Number',
        env.msn,
      );
    }
  }

  private pdc(result: DecodeResult, p: Pdc) {
    result.formatted.description = 'Pre-Departure Clearance';
    ResultFormatter.raw(
      result,
      'pdc_format',
      'PDC_FMT',
      'Format',
      p.format === 'australia' ? 'Airservices Australia' : 'FAA / NAV CANADA',
      p.format,
    );
    if (p.issued) {
      ResultFormatter.raw(
        result,
        'clearance_time',
        'CLR_TIME',
        'Issued',
        `day ${p.issued.substring(0, 2)}, ${p.issued.substring(2, 4)}:${p.issued.substring(4, 6)}Z`,
        p.issued,
      );
    }
    ResultFormatter.callsign(result, p.flight);
    if (p.aircraftType) {
      ResultFormatter.raw(
        result,
        'aircraft_type',
        'ACTYPE',
        'Aircraft Type',
        p.aircraftType,
      );
    }
    if (p.departure) ResultFormatter.departureAirport(result, p.departure);
    if (p.destination) ResultFormatter.arrivalAirport(result, p.destination);
    if (p.departureTime) {
      ResultFormatter.raw(
        result,
        'departure_time',
        'DEP_TIME',
        p.format === 'australia' ? 'Off-Blocks Time' : 'Proposed Departure',
        `${p.departureTime}Z`,
        p.departureTime,
      );
    }
    if (p.runway) ResultFormatter.departureRunway(result, p.runway);
    if (p.sid) {
      ResultFormatter.raw(result, 'clearance_via', 'VIA', 'SID', p.sid);
    }
    if (p.sidName) {
      ResultFormatter.raw(
        result,
        'sid_name',
        'SID_NAME',
        'SID Name',
        p.sidName,
      );
    }
    if (p.route) {
      ResultFormatter.raw(result, 'clearance_route', 'ROUTE', 'Route', p.route);
    }
    if (p.climbAltitude) {
      ResultFormatter.raw(
        result,
        'clearance_altitude',
        'CLR_ALT',
        'Climb To',
        p.climbAltitude,
      );
    }
    if (p.filedAltitude) {
      ResultFormatter.raw(
        result,
        'filed_altitude',
        'FILED_ALT',
        'Filed Altitude',
        `FL${p.filedAltitude.padStart(3, '0')}`,
        p.filedAltitude,
      );
    }
    if (p.squawk) {
      ResultFormatter.raw(result, 'squawk', 'SQUAWK', 'Squawk', p.squawk);
    }
    if (p.frequency) {
      ResultFormatter.raw(
        result,
        'next_frequency',
        'FREQ',
        'Departure Frequency',
        `${p.frequency} MHz`,
        p.frequency,
      );
    }
    if (p.edct) {
      ResultFormatter.raw(result, 'edct', 'EDCT', 'EDCT', `${p.edct}Z`, p.edct);
    }
    if (p.clearanceFrequency) {
      ResultFormatter.raw(
        result,
        'clearance_frequency',
        'CLR_FREQ',
        'Clearance Delivery',
        `${p.clearanceFrequency} MHz`,
        p.clearanceFrequency,
      );
    }
    if (p.identifier) {
      ResultFormatter.raw(
        result,
        'pdc_identifier',
        'PDC_ID',
        'Read-back Identifier',
        p.identifier,
      );
    }
    ResultFormatter.text(result, p.text);
    // A clearance without its route or squawk was cut short.
    const complete =
      p.format === 'australia'
        ? !!(p.destination && p.route && p.squawk)
        : !!(p.destination && p.route);
    this.setDecodeLevel(result, true, complete ? 'full' : 'partial');
  }
}
