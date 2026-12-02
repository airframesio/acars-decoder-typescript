import { DateTimeUtils } from '../DateTimeUtils';
import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  parseMaintenanceDownlink,
  parseMaintenanceRequest,
} from '../utils/maintenance';
import { ResultFormatter } from '../utils/result_formatter';
import { reportItems } from './Label_H1_Maintenance';

const DESTINATIONS = {
  CFD: 'Maintenance Computer (CMC)',
  DFD: 'Flight Data Acquisition (ACMS)',
};

const REQUEST_KINDS = {
  real_time_parameters: 'Real-Time Parameters',
  report: 'Report',
  parameters: 'Parameters',
};

/**
 * Traffic between the airline's maintenance ground system and the
 * aircraft's maintenance computer or ACMS, addressed by a ground address:
 *
 * - requests uplinked to the aircraft, in the ground-to-ground envelope:
 *   `.BLVBOCR 010000` / `CFD` / `AN B-2437` / `- #CFEM-FUEL-REAL`
 *   (real-time parameters, report and parameter requests; other commands
 *   are shown as sent);
 * - the answers downlinked to the address: `/BLVBOCR.` then a 747-8 CMC
 *   real-time parameter page (`A RPT15 PG1  L-ELECTRICAL REAL`) or a 717
 *   fault list, or `/BLVBOCR.OK` then the command acknowledged.
 */
export class Label_H1_Maintenance_Link extends DecoderPlugin {
  name = 'label-h1-maintenance-link';

  qualifiers() {
    return {
      labels: ['H1'],
      preambles: ['.', '/'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const text = message.text;
    if (text.startsWith('.')) {
      const result = this.initResult(message, 'Maintenance Request');
      const r = parseMaintenanceRequest(text);
      if (!r) return this.failUnknown(result, text, options);
      const q = r.request;
      ResultFormatter.raw(
        result,
        'ground_address',
        'GA',
        'Ground Address',
        q.ground_address,
      );
      ResultFormatter.day(result, q.day);
      ResultFormatter.timestamp(
        result,
        DateTimeUtils.convertHHMMSSToTod(`${q.time}00`),
      );
      ResultFormatter.tail(result, q.tail);
      if (q.msn) {
        ResultFormatter.raw(result, 'msn', 'MSN', 'Serial Number', q.msn);
      }
      ResultFormatter.raw(
        result,
        'maintenance_request',
        'REQ',
        `Request to ${DESTINATIONS[q.destination]}`,
        q.kind
          ? `${REQUEST_KINDS[q.kind]}${q.system ? ` ${q.system}` : ''}${q.report ? ` ${q.report}` : ''}`
          : q.command,
        q,
      );
      for (const p of q.parameters ?? []) {
        result.formatted.items.push({
          type: 'maintenance_parameter',
          code: 'PARAM',
          label: 'Parameter',
          value: p,
        });
      }
      if (r.unparsed.length > 0) {
        ResultFormatter.unknown(result, r.unparsed.join(';'), ';');
      }
      this.setDecodeLevel(result, true);
      return result;
    }

    const result = this.initResult(message, 'Maintenance Report');
    const r = parseMaintenanceDownlink(text);
    if (!r) return this.failUnknown(result, text, options);
    const d = r.downlink;
    ResultFormatter.raw(
      result,
      'ground_address',
      'GA',
      'Ground Address',
      d.ground_address,
    );
    if (d.acknowledged) {
      result.formatted.description = 'Maintenance Command Acknowledged';
      ResultFormatter.raw(
        result,
        'acknowledged_command',
        'ACK',
        'Command',
        d.acknowledged,
      );
    }
    if (d.tail) ResultFormatter.tail(result, d.tail);
    if (d.flight) ResultFormatter.flightNumber(result, d.flight);
    if (d.departure) ResultFormatter.departureAirport(result, d.departure);
    if (d.arrival) ResultFormatter.arrivalAirport(result, d.arrival);
    if (d.timestamp !== undefined && !isNaN(d.timestamp)) {
      ResultFormatter.timestamp(result, d.timestamp);
    }
    if (d.day !== undefined) ResultFormatter.day(result, d.day);
    if (d.month !== undefined) ResultFormatter.month(result, d.month);
    if (d.time) {
      ResultFormatter.timestamp(
        result,
        DateTimeUtils.convertHHMMSSToTod(`${d.time}00`),
      );
    }
    if (d.report) {
      if (d.report.family === 'fault_list') {
        result.formatted.description = 'Fault List';
      } else {
        result.formatted.description = 'Real-Time Parameters';
      }
      reportItems(result, d.report);
    }
    if (r.unparsed.length > 0) {
      ResultFormatter.unknown(result, r.unparsed.join('\n'), '\n');
    }
    this.setDecodeLevel(result, true);
    return result;
  }
}
