import { DecoderPlugin } from '../DecoderPlugin';
import { DecodeResult, Message, Options } from '../DecoderPluginInterface';
import {
  Adsc,
  AdscMessage,
  AdscNoncomplianceGroup,
  AdscRequestGroup,
  AdscTag,
} from '../utils/adsc';
import { parseArinc622 } from '../utils/arinc_622';
import { CoordinateUtils } from '../utils/coordinate_utils';
import { ResultFormatter } from '../utils/result_formatter';

const round = (v: number, digits: number) => Number(v.toFixed(digits));

const REPORT_NAMES: Record<string, string> = {
  basic: 'Periodic Report',
  emergency: 'Emergency Report',
  lateral_deviation_change: 'Lateral Deviation Event',
  vertical_rate_change: 'Vertical Rate Event',
  altitude_range: 'Altitude Range Event',
  waypoint_change: 'Waypoint Change Event',
};

const CONTRACT_NAMES: Record<string, string> = {
  periodic: 'Periodic',
  event: 'Event',
  emergency_periodic: 'Emergency Periodic',
};

const GROUP_NAMES: Record<number, string> = {
  7: 'basic report',
  9: 'emergency report',
  10: 'lateral deviation event',
  12: 'flight ID',
  13: 'predicted route',
  14: 'earth reference',
  15: 'air reference',
  16: 'meteo',
  17: 'airframe ID',
  18: 'vertical rate event',
  19: 'altitude range event',
  20: 'waypoint change event',
  21: 'aircraft intent',
  22: 'intermediate projected intent',
  23: 'fixed projected intent',
};

/** "mm:ss" (or "mm:ss.sss") past the hour; ADS-C time has 0.125 s steps. */
function pastHour(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  const whole = Math.floor(s);
  const frac = s - whole;
  const sec =
    String(whole).padStart(2, '0') + (frac ? frac.toFixed(3).slice(1) : '');
  return `${String(m).padStart(2, '0')}:${sec} past the hour`;
}

function noncomplianceText(g: AdscNoncomplianceGroup): string {
  if (g.unrecognized) return 'not recognized';
  if (g.group_unavailable) return 'unavailable';
  const n = g.params.length;
  return n === 0
    ? 'partly unavailable'
    : `parameter${n === 1 ? '' : 's'} ${g.params.join(', ')} unavailable`;
}

function minutes(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  if (m === 0) return `${s} s`;
  return s === 0 ? `${m} min` : `${m} min ${s} s`;
}

function describeGroup(g: AdscRequestGroup): string {
  switch (g.request) {
    case 'reporting_interval':
      // A periodic contract with a zero interval asks for one report (demand contract).
      return g.seconds === 0 ? 'one report now' : `every ${minutes(g.seconds)}`;
    case 'lateral_deviation_threshold':
      return `lateral deviation over ${g.nm} nm`;
    case 'vertical_speed_threshold':
      return `vertical speed ${g.fpm < 0 ? 'below' : 'above'} ${Math.abs(g.fpm)} ft/min`;
    case 'altitude_range':
      return `altitude outside ${g.floor_ft}-${g.ceiling_ft} ft`;
    case 'report_waypoint_changes':
      return 'waypoint changes';
    case 'aircraft_intent':
      return `aircraft intent every ${g.modulus} reports, ${g.projection_time_min} min ahead`;
    default: {
      const name = g.request.replace(/_modulus$/, '').replace(/_/g, ' ');
      const nice =
        {
          'flight id': 'flight ID',
          'predicted route': 'predicted route',
          'earth ref': 'earth reference',
          'air ref': 'air reference',
          meteo: 'meteo',
          'airframe id': 'airframe ID',
        }[name] ?? name;
      return g.every_n === 1
        ? `${nice} every report`
        : `${nice} every ${g.every_n} reports`;
    }
  }
}

/** True for a downlink, false for an uplink, null when the text does not say. */
function adscDirection(
  label: string,
  mfi: string | undefined,
  prefix: string,
): boolean | null {
  for (const l of [label, mfi]) {
    if (l === 'B6') return true;
    if (l === 'A6') return false;
  }
  if (/- ?#/.test(prefix)) return false;
  if (prefix.includes('#')) return true;
  return null;
}

/**
 * FANS-1/A ADS-C (ARINC 745) in the ARINC 622 envelope: reports from the
 * aircraft (label B6, some H1) and contract requests from the ground
 * (label A6, some H1), e.g. `/MLOCAYA.ADS.PH-BVD1424FE5829...`.
 */
export class ADSC extends DecoderPlugin {
  name = 'adsc';

  qualifiers() {
    return {
      labels: ['A6', 'B6', 'H1'],
    };
  }

  decode(message: Message, options: Options = {}): DecodeResult {
    const decodeResult = this.initResult(message, 'ADS-C Message');
    const text = message.text;
    if (!text.includes('.ADS') && !text.includes('.DIS')) {
      return this.failUnknown(decodeResult, text, options);
    }
    const env = parseArinc622(text);
    if (
      !env ||
      env.kind !== 'binary' ||
      (env.imi !== 'ADS' && env.imi !== 'DIS')
    ) {
      return this.failUnknown(decodeResult, text, options);
    }
    const tail = env.tail.replace(/\./g, '');

    const disconnect = env.imi === 'DIS';
    // A6 is ground to air and B6 air to ground. H1 carries both: its MFI
    // (`#M1B/B6 `, `- #MD/A6 `) or else its sublabel form (`#M1B` downlink,
    // `- #MD` uplink) gives the direction. Without either, the groups tell
    // them apart, except for a disconnect (the same reason byte both ways),
    // whose direction stays unknown (null).
    const direction = adscDirection(message.label, env.mfi, env.prefix);
    let downlink: boolean | null;
    let adsc: AdscMessage;
    let consumed: number;
    if (direction !== null) {
      downlink = direction;
      ({ message: adsc, consumed } = Adsc.parseCounted(
        env.bytes,
        downlink,
        disconnect,
      ));
      // A header that names a direction the bytes do not use must not hide
      // a clean decode the other way.
      if (adsc.tags.length === 0) {
        const other = Adsc.parseCounted(env.bytes, !downlink, disconnect);
        if (other.message.tags.length > 0 && !other.message.err) {
          downlink = !downlink;
          adsc = other.message;
          consumed = other.consumed;
        }
      }
    } else if (disconnect) {
      downlink = null;
      ({ message: adsc, consumed } = Adsc.parseCounted(env.bytes, true, true));
    } else {
      ({
        message: adsc,
        downlink,
        consumed,
      } = Adsc.parseEitherDirection(env.bytes));
    }
    if (adsc.tags.length === 0) {
      return this.failUnknown(decodeResult, text, options);
    }

    decodeResult.formatted.description = disconnect
      ? 'ADS-C Disconnect'
      : downlink
        ? 'ADS-C Report'
        : 'ADS-C Contract Request';
    ResultFormatter.groundAddress(decodeResult, env.groundAddress);
    if (tail.length > 0) {
      ResultFormatter.tail(decodeResult, tail);
    }
    ResultFormatter.raw(
      decodeResult,
      'adsc',
      'ADSC',
      'ADS-C',
      `${downlink === null ? 'direction unknown' : downlink ? 'downlink' : 'uplink'}, ${adsc.tags.length} group${adsc.tags.length === 1 ? '' : 's'}${env.crcOk ? '' : ', CRC failed'}`,
      { downlink, crc_ok: env.crcOk, ...adsc },
    );

    let reported = false;
    for (const t of adsc.tags) {
      this.formatTag(decodeResult, t, reported);
      if (t.tag === 'report') reported = true;
    }

    if (adsc.err) {
      // The payload bytes no group could read, as hex.
      ResultFormatter.unknown(
        decodeResult,
        env.payloadHex.substring(consumed * 2),
      );
    }
    if (!env.crcOk) {
      ResultFormatter.unknown(decodeResult, 'CRC failed');
    }
    this.setDecodeLevel(decodeResult, true);
    this.debug(options, 'ADS-C', adsc);
    return decodeResult;
  }

  private formatTag(result: DecodeResult, t: AdscTag, reported: boolean) {
    switch (t.tag) {
      case 'report': {
        const label = REPORT_NAMES[t.kind];
        if (!reported) {
          // The first report is the aircraft's position.
          ResultFormatter.position(result, {
            latitude: round(t.lat, 6),
            longitude: round(t.lon, 6),
          });
          ResultFormatter.altitude(result, t.alt_ft);
          ResultFormatter.raw(
            result,
            'adsc_report_time',
            'ADSC_TIME',
            'Report Time',
            pastHour(t.timestamp_s),
            t.timestamp_s,
          );
        }
        result.formatted.items.push({
          type: 'adsc_report',
          code: 'ADSC_RPT',
          label,
          value:
            `${CoordinateUtils.coordinateString({ latitude: t.lat, longitude: t.lon })}, ` +
            `${t.alt_ft} feet at ${pastHour(t.timestamp_s)}, ` +
            `figure of merit ${t.accuracy}` +
            `${t.nav_redundancy_ok ? '' : ', no nav redundancy'}` +
            `${t.tcas_ok ? '' : ', TCAS unavailable'}`,
        });
        return;
      }
      case 'flight_id':
        ResultFormatter.callsign(result, t.id);
        return;
      case 'airframe_id':
        ResultFormatter.raw(result, 'icao_hex', 'ICAO', 'ICAO Address', t.icao);
        return;
      case 'earth_ref':
        if (t.true_track_valid) {
          ResultFormatter.track(result, round(t.true_track_deg, 1));
        }
        ResultFormatter.groundspeed(result, t.ground_speed_kt);
        ResultFormatter.raw(
          result,
          'vertical_speed',
          'VS',
          'Vertical Speed',
          `${t.vert_speed_fpm} ft/min`,
          t.vert_speed_fpm,
        );
        return;
      case 'air_ref':
        if (t.true_heading_valid) {
          ResultFormatter.heading(result, round(t.true_heading_deg, 1));
        }
        // One step is 0.0005 Mach.
        ResultFormatter.mach(result, round(t.mach, 4));
        if (result.raw.vertical_speed === undefined) {
          ResultFormatter.raw(
            result,
            'vertical_speed',
            'VS',
            'Vertical Speed',
            `${t.vert_speed_fpm} ft/min`,
            t.vert_speed_fpm,
          );
        }
        return;
      case 'meteo':
        ResultFormatter.wind(
          result,
          t.wind_dir_valid ? round(t.wind_dir_deg, 1) : undefined,
          t.wind_speed_kt,
        );
        ResultFormatter.temperature(result, String(round(t.temperature_c, 2)));
        return;
      case 'predicted_route':
        ResultFormatter.route(result, {
          waypoints: [
            {
              name: 'NEXT',
              latitude: round(t.next_lat, 6),
              longitude: round(t.next_lon, 6),
            },
            {
              name: 'NEXT+1',
              latitude: round(t.next_next_lat, 6),
              longitude: round(t.next_next_lon, 6),
            },
          ],
        });
        result.formatted.items.push({
          type: 'adsc_predicted_route',
          code: 'ADSC_PRED',
          label: 'Predicted Route',
          value:
            `next ${CoordinateUtils.coordinateString({ latitude: t.next_lat, longitude: t.next_lon })} ` +
            `at ${t.next_alt_ft} feet in ${minutes(t.next_eta_s)}, then ` +
            `${CoordinateUtils.coordinateString({ latitude: t.next_next_lat, longitude: t.next_next_lon })} ` +
            `at ${t.next_next_alt_ft} feet`,
        });
        return;
      case 'intermediate_projection':
        result.formatted.items.push({
          type: 'adsc_intermediate_projection',
          code: 'ADSC_IPROJ',
          label: 'Intermediate Projected Intent',
          value: `${t.distance_nm} nm${t.true_track_valid ? ` on track ${round(t.true_track_deg, 1)}` : ''}, ${t.alt_ft} feet in ${minutes(t.eta_s)}`,
        });
        return;
      case 'fixed_projection':
        result.formatted.items.push({
          type: 'adsc_fixed_projection',
          code: 'ADSC_FPROJ',
          label: 'Fixed Projected Intent',
          value: `${CoordinateUtils.coordinateString({ latitude: t.lat, longitude: t.lon })} at ${t.alt_ft} feet in ${minutes(t.eta_s)}`,
        });
        return;
      case 'ack':
        this.item(
          result,
          'ACK',
          'Contract Acknowledged',
          `contract ${t.contract}`,
        );
        return;
      case 'nack':
        this.item(
          result,
          'NACK',
          'Contract Rejected',
          `contract ${t.contract}: ${t.reason_text}${t.ext === null ? '' : ` (${t.ext})`}`,
        );
        return;
      case 'noncompliance':
        this.item(
          result,
          'NONCOMP',
          'Contract Noncompliance',
          `contract ${t.contract}: ` +
            t.groups
              .map(
                (g) =>
                  `${GROUP_NAMES[g.tag] ?? `group ${g.tag}`} ${noncomplianceText(g)}`,
              )
              .join(', '),
        );
        return;
      case 'cancel_emergency':
        this.item(
          result,
          'CANCEL_EMERG',
          'Emergency Cancelled',
          'emergency mode cancelled',
        );
        return;
      case 'disconnect_reason':
        this.item(result, 'DISC', 'Disconnect', t.text);
        return;
      case 'cancel_all_contracts':
        this.item(
          result,
          'CANCEL_ALL',
          'Cancel All Contracts',
          'all contracts',
        );
        return;
      case 'cancel_contract':
        this.item(
          result,
          'CANCEL',
          'Cancel Contract',
          `contract ${t.contract}`,
        );
        return;
      case 'uplink_cancel_emergency':
        this.item(
          result,
          'CANCEL_EMERG',
          'Cancel Emergency Contract',
          `contract ${t.contract}`,
        );
        return;
      case 'contract_request': {
        // A modulus of 0 means the group is not requested.
        const requested = t.groups.filter(
          (g) =>
            !(
              ('every_n' in g && g.every_n === 0) ||
              (g.request === 'aircraft_intent' && g.modulus === 0)
            ),
        );
        this.item(
          result,
          'CONTRACT',
          t.kind === 'periodic' &&
            t.groups.some(
              (g) => g.request === 'reporting_interval' && g.seconds === 0,
            )
            ? 'Demand Contract Request'
            : `${CONTRACT_NAMES[t.kind]} Contract Request`,
          `contract ${t.contract}` +
            (requested.length
              ? `: ${requested.map(describeGroup).join(', ')}`
              : ''),
        );
        return;
      }
    }
  }

  private item(
    result: DecodeResult,
    code: string,
    label: string,
    value: string,
  ) {
    result.formatted.items.push({
      type: 'adsc_' + code.toLowerCase(),
      code: 'ADSC_' + code,
      label,
      value,
    });
  }
}
