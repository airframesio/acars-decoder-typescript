import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  Arinc622Text,
  parseArinc622,
  parseArinc622Bare,
} from '../utils/arinc_622';
import {
  AfnMessage,
  AtisMessage,
  AtisReport,
  CLEARANCE_MESSAGE_NAMES,
  Clearance,
  parseAfn,
  parseAtis,
  parseClearance,
} from '../utils/fans_text';
import { parseAtisContent } from '../utils/atis_content';
import { ResultFormatter } from '../utils/result_formatter';
import { AtisApproach } from '../types/atis';

const AFN_NAMES: Record<AfnMessage['type'], string> = {
  contact: 'AFN Logon',
  acknowledgement: 'AFN Logon Acknowledgment',
  contact_advisory: 'AFN Contact Advisory',
  response: 'AFN Contact Advisory Response',
  complete: 'AFN Contact Complete',
  unknown: 'AFN Message',
};

const AFN_APPS: Record<string, string> = { ATC: 'CPDLC', ADS: 'ADS-C' };

// `/PIKCLYA.CLA 1042 261201 EGGX CLRNCE 797...`: oceanic clearance
// acknowledgements some aircraft send without the OC1 IMI and CRC.
const BARE_CLEARANCE =
  /^\/?([A-Z0-9]{7})\.((?:RCD|CDA|RCL|CLA) \d{4} \d{6} [A-Z]{4}[\s\S]*)$/;

/**
 * Character-oriented ATS applications in the ARINC 622 envelope: D-ATIS
 * (TI2), AFN logon, departure (DC1) and oceanic (OC1) clearances and flight
 * system messages (FS1).
 */
export class Arinc622_Text extends DecoderPlugin {
  name = 'arinc-622-text';

  qualifiers() {
    return {
      // A0/B0 AFN, A1/B1/B2 oceanic clearance, A3/B4 departure clearance (B3
      // requests are Label_B3_PDC),
      // A4 FSM, A9/B9 D-ATIS, and any of them on H1.
      labels: [
        'A0',
        'B0',
        'A1',
        'B1',
        'B2',
        'A3',
        'A4',
        'B4',
        'A9',
        'B9',
        'H1',
      ],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const result = this.initResult(message, 'ARINC 622 Message');
    // B9 D-ATIS requests are often sent without the ground address
    const env =
      parseArinc622(message.text) ??
      (message.label === 'B9' ? parseArinc622Bare(message.text) : undefined);

    if (!env || env.kind !== 'text') {
      const bare = message.text.match(BARE_CLEARANCE);
      if (bare) {
        ResultFormatter.groundAddress(result, bare[1]);
        const c = parseClearance(bare[2]);
        if (c) {
          this.clearance(result, c);
          return result;
        }
      }
      this.setDecodeLevel(result, false);
      return result;
    }

    this.envelope(result, env);
    // H1 sublabel (`#M1B`, `- #M1B` -> `M1`).
    const sublabel = env.prefix.match(/#([A-Z0-9]{2})/);
    if (sublabel) ResultFormatter.sublabel(result, sublabel[1]);
    switch (env.imi) {
      case 'TI2':
        this.atis(result, parseAtis(env.text), env.crcOk);
        break;
      case 'AFN': {
        const afn = parseAfn(env.text);
        if (afn) this.afn(result, afn);
        else this.unparsed(result, env, options);
        break;
      }
      case 'DC1':
      case 'OC1':
      case 'FS1': {
        const c = parseClearance(env.text);
        if (c) this.clearance(result, c);
        else this.unparsed(result, env, options);
        break;
      }
    }
    // A failed CRC: the text may be the first blocks only, or damaged, and
    // the four characters that did not match are still in it.
    if (!env.crcOk && result.decoder.decodeLevel === 'full') {
      this.setDecodeLevel(result, true, 'partial');
    }
    return result;
  }

  private envelope(result: DecodeResult, env: Arinc622Text) {
    result.formatted.description = env.application;
    if (env.groundAddress) {
      ResultFormatter.groundAddress(result, env.groundAddress);
    }
    ResultFormatter.raw(
      result,
      'arinc622_imi',
      'IMI',
      'ARINC 622 Application',
      `${env.imi} (${env.application})`,
      env.imi,
    );
    if (env.crc !== undefined) {
      ResultFormatter.checksum(result, env.crc);
    }
    ResultFormatter.raw(
      result,
      'arinc622_crc_ok',
      'CRC',
      'CRC',
      env.crcOk
        ? 'OK'
        : env.crc === undefined
          ? 'Missing (message cut short)'
          : 'Bad',
      env.crcOk,
    );
  }

  private unparsed(result: DecodeResult, env: Arinc622Text, options: Options) {
    this.debug(options, `Unknown ${env.imi} text: ${env.text}`);
    ResultFormatter.text(result, env.text);
    this.setDecodeLevel(result, true, 'partial');
  }

  private atis(result: DecodeResult, atis: AtisMessage, crcOk: boolean) {
    if (atis.kind === 'request') {
      result.formatted.description = 'D-ATIS Request';
      ResultFormatter.raw(
        result,
        'atis_airport',
        'ATIS_ARPT',
        'ATIS Airport',
        atis.airport,
      );
      if (atis.type) {
        ResultFormatter.raw(
          result,
          'atis_type',
          'ATIS_TYPE',
          'ATIS Type',
          atis.type,
        );
      } else {
        ResultFormatter.unknown(result, atis.typeCode);
      }
      // Same key as Label_H1_ATIS: the display width, not a sequence.
      ResultFormatter.raw(
        result,
        'atis_code',
        'ATIS_CODE',
        'Avionics Indicator',
        atis.code,
      );
      this.setDecodeLevel(result, true);
      return;
    }
    if (atis.kind === 'other') {
      ResultFormatter.text(result, atis.text);
      this.setDecodeLevel(result, true, 'partial');
      return;
    }
    formatAtisReport(result, atis, crcOk);
    this.setDecodeLevel(result, true, 'full');
  }

  private afn(result: DecodeResult, afn: AfnMessage) {
    result.formatted.description = AFN_NAMES[afn.type];
    ResultFormatter.raw(
      result,
      'afn_message_type',
      'AFN_TYPE',
      'AFN Message',
      AFN_NAMES[afn.type],
      afn.type,
    );
    if (afn.flight) ResultFormatter.callsign(result, afn.flight);
    if (afn.registration) ResultFormatter.tail(result, afn.registration);
    if (afn.icaoAddress) {
      ResultFormatter.raw(
        result,
        'icao_address',
        'ICAO',
        'ICAO Address',
        afn.icaoAddress,
      );
    }
    if (afn.time) {
      ResultFormatter.raw(
        result,
        'afn_time',
        'AFN_TIME',
        'Time',
        `${afn.time.substring(0, 2)}:${afn.time.substring(2, 4)}:${afn.time.substring(4, 6)}Z`,
        afn.time,
      );
    }
    if (afn.position) {
      ResultFormatter.position(result, afn.position);
    }
    if (afn.facility) {
      ResultFormatter.raw(
        result,
        'atc_facility',
        'ATC_FAC',
        'ATC Center',
        afn.facility,
      );
    }
    if (afn.ackCode !== undefined) {
      ResultFormatter.raw(
        result,
        'afn_ack_code',
        'AFN_ACK',
        'Logon',
        afn.ackCode === '0' ? 'Accepted' : `Code ${afn.ackCode}`,
        afn.ackCode,
      );
    }
    if (afn.nextAddress) {
      ResultFormatter.raw(
        result,
        'afn_next_address',
        'AFN_NEXT',
        afn.type === 'complete' ? 'Contacted' : 'Contact',
        afn.nextAddress,
      );
    }
    if (afn.code !== undefined) {
      ResultFormatter.raw(
        result,
        'afn_code',
        'AFN_CODE',
        'Result',
        afn.code === '0' ? 'OK' : `Code ${afn.code}`,
        afn.code,
      );
    }
    if (afn.applications.length > 0) {
      const isContact = afn.type === 'contact';
      ResultFormatter.raw(
        result,
        'afn_applications',
        'AFN_APPS',
        isContact ? 'Applications' : 'Application Results',
        afn.applications
          .map((a) => {
            const name = AFN_APPS[a.name] ?? a.name;
            if (isContact) return `${name} v${a.value}`;
            const r = a.value === '0' ? 'accepted' : `code ${a.value}`;
            return `${name} ${r}${a.address ? ` (${a.address})` : ''}`;
          })
          .join(', '),
        afn.applications,
      );
    }
    for (const u of afn.unknown) ResultFormatter.unknown(result, u, '/');
    this.setDecodeLevel(result, true);
  }

  private clearance(result: DecodeResult, c: Clearance) {
    const name = CLEARANCE_MESSAGE_NAMES[c.messageType];
    result.formatted.description = name;
    ResultFormatter.raw(
      result,
      'clearance_type',
      'CLR_TYPE',
      'Message',
      `${c.messageType} (${name})`,
      c.messageType,
    );
    if (c.timestamp) {
      ResultFormatter.raw(
        result,
        'clearance_time',
        'CLR_TIME',
        'Time',
        c.timestamp,
      );
    }
    if (c.facility) {
      ResultFormatter.raw(
        result,
        'atc_facility',
        'ATC_FAC',
        'ATC Facility',
        c.facility,
      );
    }
    if (c.sequence) {
      ResultFormatter.raw(
        result,
        'clearance_number',
        'CLR_NUM',
        'Clearance Number',
        c.sequence,
      );
    }
    if (c.flight) ResultFormatter.callsign(result, c.flight);
    const departure =
      c.messageType === 'CLD' ||
      c.messageType === 'CDA' ||
      c.messageType === 'RCD';
    if (departure && c.facility)
      ResultFormatter.departureAirport(result, c.facility);
    if (c.destination) ResultFormatter.arrivalAirport(result, c.destination);
    if (c.runway) ResultFormatter.departureRunway(result, c.runway);
    if (c.via) {
      ResultFormatter.raw(
        result,
        'clearance_via',
        'VIA',
        departure ? 'SID' : 'Entry Point',
        c.via,
      );
    }
    if (c.entryTime) {
      ResultFormatter.raw(
        result,
        'clearance_entry_time',
        'ENTRY_TIME',
        'Entry Time',
        `${c.entryTime}Z`,
        c.entryTime,
      );
    }
    if (c.altitude) {
      ResultFormatter.raw(
        result,
        'clearance_altitude',
        'CLR_ALT',
        'Cleared Level',
        c.altitude,
      );
    }
    if (c.mach) ResultFormatter.mach(result, parseFloat(c.mach));
    if (c.track)
      ResultFormatter.raw(result, 'nat_track', 'NAT', 'NAT Track', c.track);
    if (c.route)
      ResultFormatter.raw(result, 'clearance_route', 'ROUTE', 'Route', c.route);
    if (c.squawk)
      ResultFormatter.raw(result, 'squawk', 'SQUAWK', 'Squawk', c.squawk);
    if (c.frequency) {
      ResultFormatter.raw(
        result,
        'next_frequency',
        'FREQ',
        'Next Frequency',
        `${c.frequency} MHz`,
        c.frequency,
      );
    }
    if (c.atis)
      ResultFormatter.raw(result, 'atis_letter', 'ATIS_LTR', 'ATIS', c.atis);
    if (c.ctot)
      ResultFormatter.raw(result, 'ctot', 'CTOT', 'CTOT', `${c.ctot}Z`, c.ctot);
    if (c.tsat)
      ResultFormatter.raw(result, 'tsat', 'TSAT', 'TSAT', `${c.tsat}Z`, c.tsat);
    if (c.subject) {
      ResultFormatter.raw(
        result,
        'fsm_subject',
        'FSM_SUBJ',
        'About',
        c.subject,
      );
    }
    if (c.status)
      ResultFormatter.raw(
        result,
        'fsm_status',
        'FSM_STATUS',
        'Status',
        c.status,
      );
    if (c.remarks)
      ResultFormatter.raw(result, 'remarks', 'RMK', 'Remarks', c.remarks);
    if (c.reclearance) {
      ResultFormatter.raw(
        result,
        'clearance_reclearance',
        'RECLR',
        'Reclearance',
        c.reclearance,
      );
    }
    ResultFormatter.text(result, c.text);
    if (c.endOfMessage === false) {
      // Shanwick ORCA 5.6: no END OF MESSAGE means the uplink lost data and
      // the clearance must be ignored.
      ResultFormatter.raw(
        result,
        'clearance_end_of_message',
        'EOM',
        'End of Message',
        'Missing (clearance incomplete)',
        false,
      );
      this.setDecodeLevel(result, true, 'partial');
      return;
    }
    this.setDecodeLevel(result, true, 'full');
  }
}

/**
 * Adds a D-ATIS report to a result (the TI2 keys: atis_airport, atis_type,
 * atis_letter, atis_time, atis_available, text; and from the text,
 * atis_landing_runways, atis_departure_runways, atis_approaches, the surface
 * wind as wind_direction, wind_speed, wind_variable and wind_gust, and qnh;
 * arrival_runway and departure_runway when the ATIS is for that phase of
 * flight and a complete copy names one runway for it).
 * `complete`: the whole ATIS arrived (A9: the CRC matches).
 * Shared with the AGM and undelivered uplink plugins.
 */
export function formatAtisReport(
  result: DecodeResult,
  atis: AtisReport,
  complete: boolean,
) {
  result.formatted.description = 'D-ATIS';
  if (atis.airport) {
    ResultFormatter.raw(
      result,
      'atis_airport',
      'ATIS_ARPT',
      'ATIS Airport',
      atis.airport,
    );
  }
  if (atis.type) {
    ResultFormatter.raw(
      result,
      'atis_type',
      'ATIS_TYPE',
      'ATIS Type',
      atis.type,
    );
  }
  if (atis.letter) {
    ResultFormatter.raw(
      result,
      'atis_letter',
      'ATIS_LTR',
      'Information',
      atis.letter,
    );
  }
  if (atis.time) {
    ResultFormatter.raw(
      result,
      'atis_time',
      'ATIS_TIME',
      'ATIS Time',
      `${atis.time}Z`,
      atis.time,
    );
  }
  if (!atis.available) {
    ResultFormatter.raw(
      result,
      'atis_available',
      'ATIS_AVAIL',
      'ATIS Available',
      'No',
      false,
    );
  }
  if (atis.text) {
    formatAtisContent(result, atis, complete);
    ResultFormatter.text(result, atis.text);
  }
}

function formatAtisContent(
  result: DecodeResult,
  atis: AtisReport,
  complete: boolean,
) {
  const c = parseAtisContent(atis.text);
  if (c.landingRunways.length > 0) {
    ResultFormatter.raw(
      result,
      'atis_landing_runways',
      'ATIS_LDG_RWY',
      'Landing Runways',
      c.landingRunways.join(', '),
      c.landingRunways,
    );
  }
  // One runway only from a whole copy: one cut short can lose the second
  // (`ILS RY 22L, ILS RY 2` for 22L and 22R).
  if (complete && atis.type === 'arrival' && c.landingRunways.length === 1) {
    ResultFormatter.arrivalRunway(result, c.landingRunways[0]);
  }
  if (c.departureRunways.length > 0) {
    ResultFormatter.raw(
      result,
      'atis_departure_runways',
      'ATIS_DEP_RWY',
      'Departure Runways',
      c.departureRunways.join(', '),
      c.departureRunways,
    );
  }
  if (
    complete &&
    atis.type === 'departure' &&
    c.departureRunways.length === 1
  ) {
    ResultFormatter.departureRunway(result, c.departureRunways[0]);
  }
  if (c.approaches.length > 0) {
    ResultFormatter.raw(
      result,
      'atis_approaches',
      'ATIS_APCH',
      'Approaches',
      c.approaches.map(approachText).join(', '),
      c.approaches,
    );
  }
  const w = c.wind;
  if (w) {
    // The keys Label_11_LDR gives an airport's wind.
    if (w.variable) ResultFormatter.variableWind(result, w.speed);
    else ResultFormatter.wind(result, w.direction, w.speed);
    if (w.gust !== undefined) {
      ResultFormatter.raw(
        result,
        'wind_gust',
        'GUST',
        'Wind Gust',
        `${w.gust} knots`,
        w.gust,
      );
    }
  }
  if (c.qnh) {
    // Same key and text as the LDI QNH.
    ResultFormatter.raw(
      result,
      'qnh',
      'QNH',
      'QNH',
      c.qnh.unit === 'hPa'
        ? `${c.qnh.value} hPa`
        : `${c.qnh.value.toFixed(2)} inHg`,
      c.qnh,
    );
  }
}

function approachText(a: AtisApproach): string {
  return [a.type, a.variant, a.runway ? `RWY ${a.runway}` : undefined]
    .filter((s) => s !== undefined)
    .join(' ');
}
