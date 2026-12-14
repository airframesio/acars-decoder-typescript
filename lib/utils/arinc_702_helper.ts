import type { WeatherReport } from '../types/weather_report';
import { DateTimeUtils } from '../DateTimeUtils';
import { DecodeResult } from '../DecoderPluginInterface';
import { Waypoint } from '../types/waypoint';
import { Wind } from '../types/wind';
import type { LevelWind, TakeoffRunway } from '../types/fms';
import { CoordinateUtils } from './coordinate_utils';
import { FlightPlanUtils } from './flight_plan_utils';
import { MissionNumberUtils } from './mission_number';
import { ResultFormatter } from './result_formatter';
import { RouteUtils } from './route_utils';

// One byte per ASCII char — replaces the Buffer.from(data, 'ascii') idiom so
// the CRC helpers run in browser / Deno / Bun / edge runtimes without Node
// polyfills. Matches the broader Web APIs migration in c78b720.
function asciiStringToBytes(data: string): Uint8Array {
  const bytes = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) bytes[i] = data.charCodeAt(i) & 0xff;
  return bytes;
}

/**
 * Helper class for decoding ARINC 702 messages
 * contains core logic for decoding different types of ARINC 702 messages,
 * as well as utility functions for processing common fields
 *
 * Core format:
 *  IMI/IEIdata/IEIdata/...checksum
 */
export class Arinc702Helper {
  /**
   * Decodes an  ARINC 702 message
   *
   * Steps:
   * 1. Check against known checksum algorithms to determine if message is valid
   * 2. Parse the Imbedded Message Identifier (IMI) to determine the type of message
   * 3. Iterate through the Information Elements (IEI) and decode known fields, while storing unknown fields for further analysis
   *
   * @param decodeResult - object to store decoded results in
   * @param message - message to decode
   * @returns boolean indicating if the message was successfully decoded
   */
  public static decodeH1Message(decodeResult: DecodeResult, message: string) {
    decodeResult.remaining.text = '';
    const checksum = parseInt(message.slice(-4), 16);
    const data = message.slice(0, message.length - 4);
    let checksumAlgorithmUsed = '';
    if (crc16IbmSdlcRev(data) === checksum) {
      // ACARS/VDL2/HFDL/Iridium
      checksumAlgorithmUsed = 'IBM-SDLC reversed';
    } else if (crc16Genibus(data) === checksum) {
      // inmarsat
      checksumAlgorithmUsed = 'GENIBUS';
    } else {
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
      return false;
    }
    const fields = data.split('/');
    // /FB can come after /PR or the POS body: read the declared fuel on board
    // first so those fuel fields agree with it whatever the IEI order is.
    const fuelOnBoard = declaredFuelOnBoard(fields);
    const canDecode = parseMessageType(decodeResult, fields[0], fuelOnBoard);
    if (!canDecode) {
      decodeResult.decoded = false;
      decodeResult.decoder.decodeLevel = 'none';
      return false;
    }
    for (let i = 1; i < fields.length; ++i) {
      const iei = fields[i].substring(0, 2);
      const data = fields[i].substring(2);
      switch (iei) {
        case 'AF':
          processAirField(decodeResult, data.split(','));
          break;
        case 'AC':
        case 'AK':
          processResponse(decodeResult, iei, data);
          break;
        case 'CB':
          processLevelWinds(decodeResult, 'climb', fields[i]);
          break;
        case 'DD':
          processLevelWinds(decodeResult, 'descent', fields[i]);
          break;
        case 'CG':
          processCenterOfGravity(decodeResult, data.split(','));
          break;
        case 'DC':
          processDateCode(decodeResult, data.split(','));
          break;
        case 'DI':
          processResponseTimes(decodeResult, fields[i]);
          break;
        case 'DT': //processDestination?
          processDT(decodeResult, data.split(','));
          break;
        case 'DQ':
          ResultFormatter.desiredAltitude(
            decodeResult,
            parseInt(data, 10) * 100,
          );
          // processDQ(decodeResult, data.split(','));
          break;
        case 'ET':
          processETA(data, decodeResult, fields, i);
          break;
        case 'FB':
          // military OOI reports sometimes send an empty /FB
          if (data === '') {
            break;
          }
          if (/^\d+$/.test(data)) {
            ResultFormatter.currentFuel(decodeResult, Number(data));
          } else {
            // Keep a value this decoder cannot read instead of publishing NaN.
            ResultFormatter.unknown(decodeResult, fields[i], '/');
          }
          break;
        case 'FN':
          decodeResult.raw.flight_number = data;
          break;
        case 'FX':
          ResultFormatter.text(decodeResult, data);
          break;
        case 'GA':
          ResultFormatter.groundAddress(decodeResult, data);
          break;
        case 'ID':
          processIdentification(decodeResult, data.split(','));
          break;
        case 'IN':
          processInEvent(decodeResult, data.split(','));
          break;
        case 'LL':
          processLatLon(decodeResult, data);
          break;
        case 'LR':
          processLandingReport(decodeResult, data.split(','));
          break;
        case 'MR':
          processMessageReference(decodeResult, data.split(','));
          break;
        case 'MT':
          // AMC free text never contains '/' (slashes and commas are sent as '('), so the
          // report ends at the next field like any other
          processWeatherReport(decodeResult, data);
          break;
        case 'OF':
          processOffEvent(decodeResult, data);
          break;
        case 'ON':
          processOnEvent(decodeResult, data);
          break;
        case 'OT':
          processOutEvent(decodeResult, data.split(','));
          break;
        case 'PR':
          processPerformanceData(decodeResult, data.split(','), fuelOnBoard);
          break;
        //case 'PR':
        // TODO: decode /PR fields
        // ResultFormatter.unknown(decodeResult, fields[i], '/');
        // break;
        case 'PS': // Position
          Arinc702Helper.processPS(decodeResult, data.split(','));
          break;
        case 'RF':
        case 'RI':
        case 'RM':
        case 'RP':
        case 'RS':
          // TODO - use key/data instead of whole message
          FlightPlanUtils.processFlightPlan(decodeResult, fields[i].split(':'));
          break;
        case 'RN':
          ResultFormatter.routeNumber(decodeResult, data);
          break;
        case 'RW':
          processRunway(decodeResult, data.split(':'));
          break;
        case 'SM':
          processSummary(decodeResult, data.split(','));
          break;
        case 'SN':
          decodeResult.raw.serial_number = data;
          break;
        case 'SP':
          ResultFormatter.startPoint(decodeResult, data);
          break;
        case 'TD':
          processTimeOfDeparture(decodeResult, data.split(','));
          break;
        case 'TR':
          processTR(decodeResult, data.split(','));
          break;
        case 'TS':
          Arinc702Helper.processTimeStamp(decodeResult, data.split(','));
          break;
        case 'VR':
          ResultFormatter.version(decodeResult, parseInt(data, 10) / 10);
          break;
        case 'WD':
        case 'WM':
        case 'WP':
          // /WM and /WP close military flight plans sent with /RI and /RM the way /WD closes
          // ones sent with /RP
          processWindData(decodeResult, data);
          break;
        case 'WQ':
          processWeatherQuery(decodeResult, data.split(':'));
          break;
        case 'WX':
          processWeatherRequest(decodeResult, data.split(','));
          break;
        default:
          ResultFormatter.unknown(decodeResult, fields[i], '/');
      }
    }

    ResultFormatter.checksumAlgorithm(decodeResult, checksumAlgorithmUsed);
    ResultFormatter.checksum(decodeResult, checksum);

    return true;
  }

  /**
   * One wind field as PWI uplinks carry it, with its two-letter identifier:
   * `WD` winds at one flight level by waypoint, `CB` climb or `DD` descent
   * winds by level. For callers that have the fields but no 702 message
   * around them.
   */
  public static processWinds(decodeResult: DecodeResult, field: string) {
    switch (field.substring(0, 2)) {
      case 'WD':
        processWindData(decodeResult, field.substring(2));
        break;
      case 'CB':
        processLevelWinds(decodeResult, 'climb', field);
        break;
      case 'DD':
        processLevelWinds(decodeResult, 'descent', field);
        break;
      default:
        ResultFormatter.unknown(decodeResult, field, '/');
    }
  }

  public static processPS(decodeResult: DecodeResult, data: string[]) {
    const position = CoordinateUtils.decodeStringCoordinatesDecimalMinutes(
      data[0],
    );
    if (position) {
      ResultFormatter.position(decodeResult, position);
    }
    if (data.length === 9) {
      // variant 7
      processRoute(decodeResult, data[3], data[1], data[5], data[4], undefined);
      ResultFormatter.altitude(decodeResult, Number(data[2]) * 100);
      ResultFormatter.temperature(decodeResult, data[6]);
      processWindAndSpeed(decodeResult, data[7], data[8]);
    }
    if (data.length === 14) {
      // variant 2
      ResultFormatter.altitude(decodeResult, Number(data[3]) * 100);
      processRoute(decodeResult, data[1], data[2], data[4], data[5], data[6]);
      ResultFormatter.temperature(decodeResult, data[7]);
      ResultFormatter.unknownArr(decodeResult, data.slice(8));
    }
  }

  /**
   * Decodes the fields of a POS report after the IMI: the position, then by field count the
   * Southwest layout (21 fields), the short variant (10 or more) or the long one (14 or more).
   *
   * @param decodeResult - object to store decoded results in
   * @param data - the report's comma-separated fields
   */
  /**
   * @param fuelOnBoard the message's numeric `/FB` value, in pounds, if any.
   *   The POSN fuel field is not published again when it matches it, and is
   *   kept as unknown text when it differs.
   */
  public static processPosition(
    decodeResult: DecodeResult,
    data: string[],
    fuelOnBoard?: number,
  ) {
    const position = CoordinateUtils.decodeStringCoordinatesDecimalMinutes(
      data[0],
    );
    if (position) {
      ResultFormatter.position(decodeResult, position);
    }
    if (data.length === SOUTHWEST_POSITION_FIELDS) {
      processSouthwestPosition(decodeResult, data);
      return;
    }
    if (data.length >= 10) {
      // variant 1, short
      ResultFormatter.altitude(decodeResult, Number(data[3]) * 100);
      processRoute(decodeResult, data[1], data[2], data[4], data[5], data[6]);
      ResultFormatter.temperature(decodeResult, data[7]);
      // data[8] is wind, written DDDSSS with leading zeros dropped:
      // `272100` = 272° at 100 kt, `02216` = 022° at 16 kt. The direction is
      // the one the wind comes FROM (meteorological convention).
      const wind = parseWind(data[8]);
      if (wind) {
        ResultFormatter.wind(decodeResult, wind.direction, wind.speed);
      } else if (data[8] !== '') {
        ResultFormatter.unknown(decodeResult, data[8]);
      }
      // data[9] is the fuel remaining on board: the FUEL REMAINING element of
      // ARINC 702A-5 Att. 7 (POS IEI), sent with a 0.1 Klbs scale, i.e.
      // hundreds of pounds, which the NTSB legend confirms (DCA10IA001).
      // Stored in pounds like the other fuel fields. The Southwest 21-field
      // layout has its own fuel field and is handled by
      // processSouthwestPosition.
      if (data[9] !== '') {
        if (!/^\d+$/.test(data[9])) {
          ResultFormatter.unknown(decodeResult, data[9]);
        } else if (fuelOnBoard === undefined) {
          ResultFormatter.remainingFuel(decodeResult, Number(data[9]) * 100);
        } else if (Number(data[9]) * 100 !== fuelOnBoard) {
          // /FB publishes the fuel; keep a disagreeing POSN figure as sent.
          ResultFormatter.unknown(decodeResult, data[9]);
        }
      }
    }
    if (data.length >= 11) {
      // variant 2, long: ground speed, TAS, IAS, suffix
      const groundSpeed = data[10];
      if (/^\d+$/.test(groundSpeed) && Number(groundSpeed) <= 700) {
        ResultFormatter.groundspeed(decodeResult, Number(groundSpeed));
      } else if (groundSpeed !== '') {
        ResultFormatter.unknown(decodeResult, groundSpeed);
      }
    }
    if (data.length >= 12) {
      const tas = data[11].match(/^(\d+)K$/);
      if (tas) {
        ResultFormatter.airspeed(decodeResult, Number(tas[1]));
      } else if (data[11] !== '') {
        ResultFormatter.unknown(decodeResult, data[11]);
      }
    }
    if (data.length >= 13) {
      const ias = data[12].match(/^(\d+)K$/);
      if (ias) {
        ResultFormatter.indicatedAirspeed(decodeResult, Number(ias[1]));
      } else if (data[12] !== '') {
        ResultFormatter.unknown(decodeResult, data[12]);
      }
    }
    if (data.length >= 14) {
      ResultFormatter.raw(
        decodeResult,
        'trailing_suffix',
        'TRAILING_SUFFIX',
        'Trailing Suffix',
        data[13],
        data[13],
      );
    }
    if (data.length > 14) {
      ResultFormatter.unknownArr(decodeResult, data.slice(14));
    }
  }

  public static processTimeStamp(decodeResult: DecodeResult, data: string[]) {
    if (data.length < 2) {
      // no date side to decode: keep the field as unparsed rather than throw
      ResultFormatter.unknownArr(decodeResult, data);
      return;
    }
    if (data.length > 2) {
      const positionData = data.slice(1);
      positionData[0] = positionData[0].substring(6); // strip time from position field
      this.processPosition(decodeResult, positionData);
    }
    let time = DateTimeUtils.convertDateTimeToEpoch(
      data[0],
      data[1].substring(0, 6),
    );

    if (Number.isNaN(time)) {
      // convert DDMMYY to MMDDYY - TODO figure out a better way to determine
      const date =
        data[1].substring(2, 4) +
        data[1].substring(0, 2) +
        data[1].substring(4, 6);
      time = DateTimeUtils.convertDateTimeToEpoch(data[0], date);
    }
    decodeResult.raw.message_timestamp = time;
  }
}

/**
 * Parses a wind field written as DDDSSS with leading zeros dropped.
 * `272100` = 272° at 100 kt; `02216` = 022° at 16 kt. The direction follows
 * the meteorological convention: it is the direction the wind comes FROM.
 *
 * Only 5- and 6-digit values are accepted: a 4-digit value is ambiguous
 * (`1726` can be 172°/6 kt or 017°/26 kt), so it is left to the caller as
 * unknown instead of being guessed.
 *
 * @param value - the raw field, as it appears after the temperature
 * @returns the direction the wind comes from (0-360°) and its speed
 *          (0-200 kt), or undefined when the field is not a plausible wind
 */
export function parseWind(
  value: string,
): { direction: number; speed: number } | undefined {
  if (!/^\d{5,6}$/.test(value)) {
    return undefined;
  }
  const direction = Number(value.slice(0, 3));
  const speed = Number(value.slice(3));
  if (direction > 360 || speed > 200) {
    return undefined;
  }
  return { direction, speed };
}

function processETA(
  data: string,
  decodeResult: DecodeResult,
  fields: string[],
  i: number,
) {
  if (data.length === 5) {
    // 1 digit day
    ResultFormatter.day(decodeResult, Number(data.substring(0, 1)));
    ResultFormatter.eta(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(data.substring(1)),
    );
  } else if (data.length === 6) {
    // 2 digit day
    ResultFormatter.day(decodeResult, Number(data.substring(0, 2)));
    ResultFormatter.eta(
      decodeResult,
      DateTimeUtils.convertHHMMSSToTod(data.substring(2)),
    );
  } else {
    ResultFormatter.unknown(decodeResult, fields[i], '/');
  }
}

function processAirField(decodeResult: DecodeResult, data: string[]) {
  if (data.length === 2) {
    ResultFormatter.departureAirport(decodeResult, data[0]);
    ResultFormatter.arrivalAirport(decodeResult, data[1]);
  } else {
    ResultFormatter.unknown(decodeResult, data.join(','), 'AF/');
  }
}
function processTimeOfDeparture(decodeResult: DecodeResult, data: string[]) {
  if (data.length === 2) {
    decodeResult.raw.planned_departure_time = data[0]; //DDHHMM - TODO: make int
    decodeResult.formatted.items.push({
      type: 'ptd',
      code: 'ptd',
      label: 'Planned Departure Time',
      value: `YYYY-MM-${data[0].substring(0, 2)}T${data[0].substring(2, 4)}:${data[0].substring(4)}:00Z`,
    });

    decodeResult.raw.estimated_departure_time = data[1]; //HHMM - TODO: make int
    decodeResult.formatted.items.push({
      type: 'etd',
      code: 'etd',
      label: 'Estimated Departure Time',
      value: `${data[1].substring(0, 2)}:${data[1].substring(2)}`,
    });
  } else {
    ResultFormatter.unknown(decodeResult, data.join(','), '/TD');
  }
}

function processIdentification(decodeResult: DecodeResult, data: string[]) {
  ResultFormatter.tail(decodeResult, data[0]);
  if (data.length > 1) {
    ResultFormatter.flightNumber(decodeResult, data[1]);
  }
  if (data.length > 2) {
    decodeResult.raw.mission_number = data[2];
    const mission = MissionNumberUtils.parse(data[2]);
    if (mission) {
      ResultFormatter.missionNumber(decodeResult, mission);
    }
  }
}

/**
 * Predicted fuel remaining at destination (ARINC 702A-5 Att. 7 §7, /DT
 * element 3; 0.1 Klbs = hundreds of pounds). Kept separate from
 * fuel_on_board: the /DT figure is a forecast at arrival, not the fuel on
 * board when the report was sent.
 */
function destinationFuel(decodeResult: DecodeResult, value: string) {
  if (!/^\d+$/.test(value)) {
    return false;
  }
  const hundreds = Number(value) * 100;
  if (!Number.isSafeInteger(hundreds)) {
    return false;
  }
  ResultFormatter.raw(
    decodeResult,
    'destination_fuel',
    'DEST_FUEL',
    'Fuel at Destination',
    `${hundreds}`,
    hundreds,
  );
  return true;
}

/**
 * /DT, the destination. Two layouts:
 *
 * - 4 or 5 fields: airport, runway, predicted fuel at destination (hundreds
 *   of pounds), ETA hhmmss, report stimulus (ARINC 702A-5 Att. 7 §7, /DT
 *   element 5; a code whose values are not documented here, kept as sent:
 *   73 on POSN reports, 29/30/041/042/048/116 on PRG reports);
 * - 9 fields (Southwest PRG `DT,KMDW,31R,62,031854,524,N38584W077333,171,73`):
 *   an empty field, the same four, the distance to the destination in nm
 *   (524 nm from the position that follows to KMDW), a position, an unknown
 *   value and the report stimulus.
 *
 * Fields are trimmed: some FMSs pad the fuel (`OBBI,30R, 21,070428,`).
 */
function processDT(decodeResult: DecodeResult, raw: string[]) {
  const data = raw.map((v) => v.trim());
  if (data.length === 9) {
    if (data[0] !== '') {
      ResultFormatter.unknown(decodeResult, data[0]);
    }
    if (!decodeResult.raw.arrival_icao) {
      ResultFormatter.arrivalAirport(decodeResult, data[1]);
    }
    if (data[2] !== '') {
      ResultFormatter.arrivalRunway(decodeResult, data[2]);
    }
    if (data[3] !== '' && !destinationFuel(decodeResult, data[3])) {
      ResultFormatter.unknown(decodeResult, data[3]);
    }
    destinationEta(decodeResult, data[4]);
    if (data[5] !== '' && !destinationDistance(decodeResult, data[5])) {
      ResultFormatter.unknown(decodeResult, data[5]);
    }
    if (data[6] !== '') {
      const position = CoordinateUtils.decodeStringCoordinates(data[6]);
      if (position) {
        ResultFormatter.position(decodeResult, position);
      } else {
        ResultFormatter.unknown(decodeResult, data[6]);
      }
    }
    if (data[7] !== '') {
      ResultFormatter.unknown(decodeResult, data[7]);
    }
    if (data[8] !== '' && !reportStimulus(decodeResult, data[8])) {
      ResultFormatter.unknown(decodeResult, data[8]);
    }
    return;
  }
  if (data.length === 4 || data.length === 5) {
    if (!decodeResult.raw.arrival_icao) {
      ResultFormatter.arrivalAirport(decodeResult, data[0]);
    }
    if (data[1] !== '') {
      ResultFormatter.arrivalRunway(decodeResult, data[1]);
    }
    if (data[2] !== '' && !destinationFuel(decodeResult, data[2])) {
      ResultFormatter.unknown(decodeResult, data[2]);
    }
    destinationEta(decodeResult, data[3]);
    if (data.length > 4 && data[4] !== '') {
      if (!reportStimulus(decodeResult, data[4])) {
        ResultFormatter.unknown(decodeResult, data[4]);
      }
    }
    return;
  }
  ResultFormatter.unknownArr(decodeResult, data, ',');
}

/** /DT ETA: a real hhmmss time of day, else kept in remaining. */
function destinationEta(decodeResult: DecodeResult, value: string) {
  if (value === '') {
    return;
  }
  if (!HHMMSS.test(value)) {
    ResultFormatter.unknown(decodeResult, value);
    return;
  }
  ResultFormatter.eta(decodeResult, DateTimeUtils.convertHHMMSSToTod(value));
}

/** /DT distance to the destination in nautical miles. */
function destinationDistance(decodeResult: DecodeResult, value: string) {
  if (!/^\d{1,5}$/.test(value)) {
    return false;
  }
  ResultFormatter.raw(
    decodeResult,
    'destination_distance',
    'DEST_DIST',
    'Distance to Destination',
    `${Number(value)} nm`,
    Number(value),
  );
  return true;
}

/**
 * The report stimulus closing a /DT element (ARINC 702A-5 Att. 7 §7) and
 * Southwest POSN field 20. The code list is not public, so the value is kept
 * as sent. Every one seen is 1-3 digits (`29`, `73`, `042`, `116`); anything
 * else returns false and the caller keeps it in remaining.
 */
function reportStimulus(decodeResult: DecodeResult, value: string): boolean {
  if (!/^\d{1,3}$/.test(value)) {
    return false;
  }
  ResultFormatter.raw(
    decodeResult,
    'report_stimulus',
    'STIM',
    'Report Stimulus',
    value,
  );
  return true;
}

const RESPONSE_CODES: Record<string, string> = {
  AK: 'Acknowledged',
  AC: 'Accepted',
};

/**
 * /AK and /AC on RES (response) downlinks: the FMS answer to an uplink
 * (`RESPWI/AK,71`, `RESREQ/AK,115`, `RESPWI/AC,55/TS.../DI...`). The value
 * after the comma identifies the uplink being answered (1-3 characters,
 * sometimes hex such as `5B`). AK is sent when an uplink is received, AC when
 * the crew loads it (AC replies carry /DI times). Something before the comma
 * (`AK2612083500,71`, one airline) is kept as unknown.
 */
function processResponse(
  decodeResult: DecodeResult,
  code: string,
  data: string,
) {
  const parts = data.split(',');
  ResultFormatter.raw(
    decodeResult,
    'response_code',
    'RESP',
    'Response',
    RESPONSE_CODES[code],
    code,
  );
  if (parts[0] !== '') {
    ResultFormatter.unknown(decodeResult, code + parts[0], '/');
  }
  const reference = parts[1] ?? '';
  if (/^[0-9A-F]{1,3}$/.test(reference)) {
    ResultFormatter.raw(
      decodeResult,
      'response_reference',
      'RESP_REF',
      'Uplink Reference',
      reference,
    );
  } else if (reference !== '') {
    ResultFormatter.unknown(decodeResult, reference);
  }
  if (parts.length > 2) {
    ResultFormatter.unknownArr(decodeResult, parts.slice(2));
  }
}

const HHMMSS = /^([01]\d|2[0-3])[0-5]\d[0-5]\d$/;

/**
 * /DI on RES ... /AC replies: three hhmmss times (`DI055915,055917,055917`),
 * at or a few seconds before the reply's /TS. Kept in order as seconds since
 * midnight; which FMS event each marks is not documented here. Any other
 * count stays in remaining.
 */
function processResponseTimes(decodeResult: DecodeResult, field: string) {
  const times = field.substring(2).split(',');
  if (times.length !== 3 || !times.every((t) => HHMMSS.test(t))) {
    ResultFormatter.unknown(decodeResult, field, '/');
    return;
  }
  const tods = times.map((t) => DateTimeUtils.convertHHMMSSToTod(t));
  ResultFormatter.raw(
    decodeResult,
    'response_times',
    'RESP_TIMES',
    'Response Times',
    times
      .map((t) => `${t.slice(0, 2)}:${t.slice(2, 4)}:${t.slice(4)}`)
      .join(', '),
    tods,
  );
}

const REQUESTED_ELEMENTS: Record<string, string> = {
  DT: 'Destination',
  PR: 'Performance',
  RP: 'Route',
  PS: 'Position',
  FB: 'Fuel',
  WD: 'Winds',
};

/** REQPOS,DT.PR.RP: the IEIs requested in the answer. */
function requestedElements(decodeResult: DecodeResult, codes: string[]) {
  ResultFormatter.raw(
    decodeResult,
    'requested_elements',
    'REQ_ELEM',
    'Requested Data',
    codes.map((c) => REQUESTED_ELEMENTS[c] ?? c).join(', '),
    codes,
  );
}

/**
 * /CB climb and /DD descent winds on PWI uplinks: `.`-separated
 * `<FL3><dir3><speed3>` groups, e.g. `CB300246040.240246017` = FL300 246° at
 * 40 kt, FL240 246° at 17 kt. /DD may end in `:` and five comma fields, empty
 * in every message seen; anything filled in there stays in remaining.
 */
function processLevelWinds(
  decodeResult: DecodeResult,
  phase: 'climb' | 'descent',
  field: string,
) {
  // Everything after the first colon is extra, later colons included.
  const body = field.substring(2);
  const colon = body.indexOf(':');
  const groups = colon === -1 ? body : body.slice(0, colon);
  const extra = colon === -1 ? undefined : body.slice(colon + 1);
  const winds: LevelWind[] = [];
  for (const g of groups.split('.')) {
    const m = /^(\d{3})(\d{3})(\d{3})$/.exec(g);
    // Climb and descent winds can pass the 200 kt surface wind cap.
    if (!m || Number(m[1]) > 600 || Number(m[2]) > 360 || Number(m[3]) > 400) {
      ResultFormatter.unknown(decodeResult, field, '/');
      return;
    }
    winds.push({
      flightLevel: Number(m[1]),
      windDirection: Number(m[2]),
      windSpeed: Number(m[3]),
    });
  }
  ResultFormatter.raw(
    decodeResult,
    `${phase}_winds`,
    phase === 'climb' ? 'CLB_WIND' : 'DES_WIND',
    phase === 'climb' ? 'Climb Winds' : 'Descent Winds',
    winds
      .map((w) => `FL${w.flightLevel}: ${w.windDirection}° at ${w.windSpeed}kt`)
      .join(', '),
    winds,
  );
  if (extra !== undefined && /[^,]/.test(extra)) {
    ResultFormatter.unknown(decodeResult, extra, ':');
  }
}

function processLandingReport(decodeResult: DecodeResult, data: string[]) {
  if (data.length === 19) {
    ResultFormatter.unknown(decodeResult, data[1]);
    ResultFormatter.flightNumber(decodeResult, data[2]);
    ResultFormatter.departureAirport(decodeResult, data[3]);
    ResultFormatter.arrivalAirport(decodeResult, data[4]);
    ResultFormatter.arrivalRunway(decodeResult, data[5]);
    ResultFormatter.unknown(decodeResult, data.slice(6, 19).join(','));
  } else {
    ResultFormatter.unknown(decodeResult, data.join(','));
  }
}

// trajectory? track?
// ?,?,?,?,?,off-HHMMSS,?,?,?,?,?,dep,arr,dep_rw,?,?,flight_number,?,?,?,?
function processTR(decodeResult: DecodeResult, data: string[]) {
  if (data.length !== 21) {
    ResultFormatter.unknownArr(decodeResult, data, ',');
    return;
  }
  ResultFormatter.unknownArr(decodeResult, data.slice(0, 5), ',');
  ResultFormatter.off(decodeResult, DateTimeUtils.convertHHMMSSToTod(data[5]));
  ResultFormatter.unknownArr(decodeResult, data.slice(6, 11), ',');
  ResultFormatter.departureAirport(decodeResult, data[11]);
  ResultFormatter.arrivalAirport(decodeResult, data[12]);
  ResultFormatter.departureRunway(decodeResult, data[13]);
  ResultFormatter.unknownArr(decodeResult, data.slice(14, 16), ',');
  ResultFormatter.flightNumber(decodeResult, data[16]);
  ResultFormatter.unknownArr(decodeResult, data.slice(17), ',');
}

function processCenterOfGravity(decodeResult: DecodeResult, data: string[]) {
  if (data.length === 1) {
    if (data[0] !== undefined && data[0] !== '') {
      ResultFormatter.cg(decodeResult, parseInt(data[0], 10) / 10);
    }
  } else if (data.length === 3) {
    if (data[0] !== undefined && data[0] !== '') {
      ResultFormatter.cg(decodeResult, parseInt(data[0], 10) / 10, 'center');
    }
    if (data[1] !== undefined && data[1] !== '') {
      ResultFormatter.cg(decodeResult, parseInt(data[1], 10) / 10, 'lower');
    }
    if (data[2] !== undefined && data[2] !== '') {
      ResultFormatter.cg(decodeResult, parseInt(data[2], 10) / 10, 'upper');
    }
  } else {
    ResultFormatter.unknown(decodeResult, data.join(','));
  }
}

function parseMessageType(
  decodeResult: DecodeResult,
  messagePart: string,
  fuelOnBoard?: number,
): boolean {
  const messageParts = messagePart.split(',');
  const messageType = messageParts[0];
  if (messageType.startsWith('POS')) {
    Arinc702Helper.processPosition(
      decodeResult,
      messagePart.substring(3).split(','),
      fuelOnBoard,
    );
    return processIMI(decodeResult, 'POS');
  } else if (messageType.length === 6) {
    const part1 = processIMI(decodeResult, messageType.substring(0, 3));
    const description = decodeResult.formatted.description;
    const part2 = processIMI(decodeResult, messageType.substring(3, 6));
    decodeResult.formatted.description =
      description + ' for ' + decodeResult.formatted.description;
    if (messageParts.length > 1) {
      const rest = messageParts.slice(1).join(',');
      // REQPOS,DT.PR.RP: the IEIs the ground wants in the answer
      if (
        messageType.startsWith('REQ') &&
        /^[A-Z]{2}(\.[A-Z]{2})*$/.test(rest)
      ) {
        requestedElements(decodeResult, rest.split('.'));
      } else {
        // TODO handle REJPWI/REJPOS
        ResultFormatter.unknown(decodeResult, rest, '/');
      }
    }
    return part1 && part2;
  }

  if (messageParts.length > 1) {
    // TODO handle
    ResultFormatter.unknown(decodeResult, messageParts.slice(1).join(','), '/');
  }

  return processIMI(decodeResult, messageType);
}

/**
 * Processes the Imbedded Message Identifier (IMI)
 * which indicates the type of message and is used to determine what the message type is
 * @param decodeResult
 * @param type
 * @returns
 */
function processIMI(decodeResult: DecodeResult, type: string): boolean {
  if (type === 'CRG') {
    // only seen as REQCRG, a ground request carrying nothing but /MR
    decodeResult.formatted.description = 'Cargo Report';
  } else if (type === 'DIS') {
    // military (AMC) report carrying a lat/lon (/LL), /DR and fuel. What DIS stands for is
    // not publicly documented, so the name is left generic. Not the same message as the
    // label 4A DIS report (Label_4A_DIS).
    decodeResult.formatted.description = 'DIS Report';
  } else if (type === 'ENG') {
    // military (AMC) engine data in /EN; the values are not decoded
    decodeResult.formatted.description = 'Engine Report';
  } else if (type === 'FPN') {
    decodeResult.formatted.description = 'Flight Plan';
  } else if (type === 'FTX') {
    decodeResult.formatted.description = 'Free Text';
  } else if (type === 'INI') {
    decodeResult.formatted.description = 'Initial Report';
  } else if (type === 'INR') {
    decodeResult.formatted.description = 'In-Range Report';
  } else if (type === 'LDI') {
    decodeResult.formatted.description = 'Load Distribution Information';
  } else if (type === 'OOI') {
    decodeResult.formatted.description = 'OOOI Event Report';
  } else if (type === 'PER') {
    decodeResult.formatted.description = 'Performance Report';
  } else if (type === 'PRF') {
    decodeResult.formatted.description = 'Profile Report';
  } else if (type === 'POS') {
    decodeResult.formatted.description = 'Position Report';
  } else if (type === 'PRG') {
    decodeResult.formatted.description = 'Progress Report';
  } else if (type === 'PWI') {
    decodeResult.formatted.description = 'Pilot Weather Information';
  } else if (type === 'WXR') {
    decodeResult.formatted.description = 'Weather Report';
  } else if (type === 'REJ') {
    decodeResult.formatted.description = 'Reject';
  } else if (type === 'REQ') {
    decodeResult.formatted.description = 'Request';
  } else if (type === 'RES') {
    decodeResult.formatted.description = 'Response';
  } else if (type === 'SUM') {
    decodeResult.formatted.description = 'Summary Report';
  } else {
    decodeResult.formatted.description = 'Unknown H1 Message';
    return false;
  }
  return true;
}

/**
 * /PR, performance data.
 *
 * The field positions depend on the number of fields in the report:
 *
 * - 11 fields: a 12-field report with its last field (usually derate) missing;
 *   the surviving fields keep their 12-field positions;
 * - 12 fields (AA): 0 gross weight, 1 CG, 2 cruise altitude, 3 fuel on board,
 *   4 plan or block fuel, 5 reserve fuel, 6 cost index, 7 wind,
 *   8 cruise temperature, 9 transition altitude, 10 assumed temperature,
 *   11 derate;
 * - 18 fields (AA/B6): same 0-11, plus 12 assumed temperature, 13 derate,
 *   14 block fuel, 15 taxi fuel, 16 ZFW, 17 ZFW CG;
 * - 19 fields (LATAM/SV/UP): same as 12 but the cruise temperature moves to
 *   field 18.
 *
 * The element names and default order follow ARINC Characteristic 702A-5,
 * Attachment 7 "FMC/Datalink Interface" §7 (PR downlink, 19 fixed-order
 * elements: gross weight, cruise CG, cruise altitude, fuel remaining, plan or
 * block fuel, reserve fuel, cost index, cruise wind, TOC/cruise temperature,
 * climb transition altitude, fuel flow factor, drag factor, perf factor,
 * idle factor, tropopause altitude, taxi fuel, ZFW, ZFW CG, minimum fuel
 * temperature). Airline AOC databases customize the layouts actually seen on the wire:
 * field 14 is block fuel (not tropopause altitude) in the observed 18-field
 * layout, and the 12/19 layouts drop fields 12-17.
 *
 * Units: gross weight, fuel on board, reserve fuel, taxi fuel and ZFW are
 * hundreds of pounds (x100); CG and ZFW CG are 0.1 % MAC; block fuel is
 * pounds; altitude and transition altitude are hundreds of feet; temperatures
 * are degrees Celsius (`M` = negative); assumed temperature is degrees Celsius
 * (accepted 0-100); derate is the probable companion value (accepted -100 to
 * 100, P0 on most reports). Field 7 is stored as a cruise wind, separately
 * from the wind at the aircraft (case 7): the `DDDSSS` format is confirmed,
 * while "cruise altitude" is inferred from the report's purpose.
 *
 * Evidence: the CG matches the A02 CE/CN field on same-flight pairs; ZFW and
 * ZFW CG match the loadsheet (NTSB DCA10IA001: /PR ...1231,334 = ZFW 123.1,
 * ZFW CG 33.4); block fuel is fixed by weight conservation; fields 5/6/15
 * match the REQPER/PQ request of the same flight at the ARINC positions
 * (reserve, cost index, taxi fuel). Fields 10-13 (Pxx/Pyy) are named assumed
 * temperature / derate from the `AT/Pxx` AERODATA and TPS labels; the ARINC
 * default names for those positions are perf factor / idle factor. The exact
 * condition of the assumed temperature (selected vs maximum at MTOW) depends
 * on the AOC host, so it is named but not further interpreted.
 *
 * Field 3 (fuel remaining) is sent in 0.1 Klbs, i.e. hundreds of pounds
 * (ARINC 702A-5, Attachment 7), and is stored in pounds like the other fuel
 * fields. It is the same figure the POSN body (data[9]) and /FB can carry, so
 * it is published once: the field is consumed when a figure already published
 * (fuel_remaining, fuel_on_board or a /FB present in the message) agrees, and
 * left in the remaining text when it differs, so two fuel items with
 * different units cannot appear.
 * Field 4 (plan or block fuel) keeps its raw number: the unit is not
 * documented, observed values are consistent with hundreds of pounds on
 * LS/SV routes. Field counts other than 11, 12, 18 and 19 are not decoded
 * either: their field positions are undocumented, so they stay in the
 * remaining text.
 */
function processPerformanceData(
  decodeResult: DecodeResult,
  data: string[],
  fuelOnBoard?: number,
) {
  if (data.length < 3) {
    ResultFormatter.unknownArr(decodeResult, data, ',');
    return;
  }
  const length = data.length;
  const supportedLayout =
    length === 11 || length === 12 || length === 18 || length === 19;
  const remaining = data.filter((value, i) => {
    // Keep the historical comma pattern for unsupported layouts; only the
    // documented 11/12/18/19 layouts drop their empty padding.
    if (supportedLayout && value === '') {
      return false;
    }
    return !decodePerformanceField(decodeResult, i, value, length, fuelOnBoard);
  });
  if (remaining.length > 0) {
    ResultFormatter.unknown(decodeResult, remaining.join(','), '/PR');
  }
}

/**
 * Reads the fuel on board declared by a `/FB` IEI.
 *
 * `/FB` can appear before or after `/PR`, so it is read once up front and the
 * `/PR` fuel field is compared against it regardless of IEI order.
 *
 * @param fields IEIs of the message, as produced by splitting the body on `/`
 * @returns the last `/FB` value when it is all digits, in pounds as sent, or
 *   `undefined` when the message has no numeric `/FB`
 */
function declaredFuelOnBoard(fields: string[]): number | undefined {
  let fuel: number | undefined;
  for (let i = 1; i < fields.length; ++i) {
    if (fields[i].startsWith('FB')) {
      const value = fields[i].substring(2);
      if (/^\d+$/.test(value)) {
        fuel = Number(value);
      }
    }
  }
  return fuel;
}

/** Parse a signed `P`/`M` performance value (`P48` = 48, `M2` = -2). */
function signedPerformanceValue(value: string): number | undefined {
  if (!/^[MP]\d{1,3}$/.test(value)) {
    return undefined;
  }
  return value.startsWith('M')
    ? -Number(value.slice(1))
    : Number(value.slice(1));
}

/** Decode a cruise temperature field (`M54` = -54, `P0` = 0). */
function decodePerformanceTemperature(
  decodeResult: DecodeResult,
  value: string,
): boolean {
  const temperature = signedPerformanceValue(value);
  if (temperature === undefined) {
    return false;
  }
  ResultFormatter.raw(
    decodeResult,
    'cruise_temperature',
    'CRZ_TEMP',
    'Cruise Temperature (C)',
    `${temperature} degrees`,
    temperature,
  );
  return true;
}

/** Decode the assumed temperature (`Pxx`) from the Pxx/Pyy pair. */
function decodeAssumedTemperature(
  decodeResult: DecodeResult,
  value: string,
): boolean {
  const assumed = signedPerformanceValue(value);
  // Assumed takeoff temperatures above 100 C are not physically plausible.
  if (assumed === undefined || assumed < 0 || assumed > 100) {
    return false;
  }
  ResultFormatter.raw(
    decodeResult,
    'assumed_temperature',
    'TEMP_ASSUMED',
    'Assumed Temperature',
    `${assumed} degrees`,
    assumed,
  );
  return true;
}

/** Decode the probable derate (`Pyy`) from the Pxx/Pyy pair. */
function decodeDerate(decodeResult: DecodeResult, value: string): boolean {
  const derate = signedPerformanceValue(value);
  // A derate is a percentage deviation; keep it within +/-100.
  if (derate === undefined || derate < -100 || derate > 100) {
    return false;
  }
  ResultFormatter.raw(
    decodeResult,
    'derate',
    'DERATE',
    'Derate (probable)',
    `${derate}`,
    derate,
  );
  return true;
}

/** Decodes one /PR field; false leaves it in the remaining text. */
function decodePerformanceField(
  decodeResult: DecodeResult,
  i: number,
  value: string,
  length: number,
  fuelOnBoard?: number,
): boolean {
  const hundreds = /^\d+$/.test(value) ? Number(value) * 100 : undefined;
  // 11 fields is a 12-field report with its last field missing.
  const supportedLayout =
    length === 11 || length === 12 || length === 18 || length === 19;
  switch (i) {
    case 0:
      if (!supportedLayout || hundreds === undefined) {
        return false;
      }
      if (decodeResult.raw.gross_weight === undefined) {
        ResultFormatter.grossWeight(decodeResult, hundreds);
        return true;
      }
      return decodeResult.raw.gross_weight === hundreds;
    case 1: {
      if (!supportedLayout || !/^\d{1,3}$/.test(value)) {
        return false;
      }
      const cg = Number(value) / 10;
      if (cg > 100) {
        return false;
      }
      ResultFormatter.cg(decodeResult, cg);
      return true;
    }
    case 2:
      if (!supportedLayout || !hundreds) {
        return false;
      }
      ResultFormatter.raw(
        decodeResult,
        'cruise_altitude',
        'CRZ_ALT',
        'Cruise Altitude',
        `${hundreds} feet`,
        hundreds,
      );
      return true;
    case 3: {
      // FUEL REMAINING: ARINC 702A-5 Att. 7 §7 (PR element 4), sent with a
      // 0.1 Klbs scale, i.e. hundreds of pounds, so `hundreds` is already in
      // pounds. The POSN body (data[9]) and /FB can carry the same figure;
      // publish it once: consume the field when a published value agrees,
      // leave it in the remaining text when it differs.
      if (!supportedLayout || hundreds === undefined) {
        return false;
      }
      const published = [
        decodeResult.raw.fuel_remaining,
        decodeResult.raw.fuel_on_board,
        fuelOnBoard,
      ].filter((value): value is number => value !== undefined);
      if (published.length > 0) {
        return published.includes(hundreds);
      }
      ResultFormatter.remainingFuel(decodeResult, hundreds);
      return true;
    }
    case 4: {
      // PLAN OR BLOCK FUEL: ARINC Characteristic 702A-5, Attachment 7 §7
      // (PR element 5). Rare on the wire (17/244 816 messages); unit not
      // documented, so the raw number is kept without a unit assertion.
      if (!supportedLayout || !/^\d{1,5}$/.test(value)) {
        return false;
      }
      ResultFormatter.raw(
        decodeResult,
        'plan_or_block_fuel',
        'PLAN_BLOCK_FUEL',
        'Plan or Block Fuel (unit per AOC host)',
        `${value}`,
        Number(value),
      );
      return true;
    }
    case 5: {
      // RESERVE FUEL: ARINC 702A-5 Att. 7 §7 (PR element 6); hundreds of
      // pounds, matching the REQPER/PQ reserve of the same flight.
      if (!supportedLayout || !/^\d{1,3}$/.test(value)) {
        return false;
      }
      const reserve = Number(value) * 100;
      ResultFormatter.raw(
        decodeResult,
        'reserve_fuel',
        'RESERVE',
        'Reserve Fuel',
        `${reserve} pounds`,
        reserve,
      );
      return true;
    }
    case 6: {
      // COST INDEX: ARINC 702A-5 Att. 7 §7 (PR element 7); unitless 0-999.
      if (!supportedLayout || !/^\d{1,3}$/.test(value)) {
        return false;
      }
      const costIndex = Number(value);
      ResultFormatter.raw(
        decodeResult,
        'cost_index',
        'CI',
        'Cost Index',
        `${costIndex}`,
        costIndex,
      );
      return true;
    }
    case 7: {
      // CRUISE WIND: ARINC 702A-5 Att. 7 §7 (PR element 8).
      // Fields 0-11 retain their positions in 11-, 12-, 18-, and 19-field layouts.
      if (length !== 11 && length !== 12 && length !== 18 && length !== 19) {
        return false;
      }
      const wind = parseWind(value);
      if (!wind) {
        return false;
      }
      // Inferred from the performance report's purpose; the DDDSSS format itself is confirmed.
      ResultFormatter.cruiseWind(decodeResult, wind.direction, wind.speed);
      return true;
    }
    case 8:
      return (
        (length === 11 || length === 12 || length === 18) &&
        decodePerformanceTemperature(decodeResult, value)
      );
    case 9:
      if (!supportedLayout || hundreds === undefined) {
        return false;
      }
      ResultFormatter.raw(
        decodeResult,
        'transition_altitude',
        'TRANS_ALT',
        'Transition Altitude',
        `${hundreds} feet`,
        hundreds,
      );
      return true;
    case 10:
      return (
        (length === 11 || length === 12 || length === 19) &&
        decodeAssumedTemperature(decodeResult, value)
      );
    case 11:
      return (
        (length === 11 || length === 12 || length === 19) &&
        decodeDerate(decodeResult, value)
      );
    case 12:
      return length === 18 && decodeAssumedTemperature(decodeResult, value);
    case 13:
      return length === 18 && decodeDerate(decodeResult, value);
    case 14: {
      if (length !== 18 || !/^\d{1,6}$/.test(value)) {
        return false;
      }
      const blockFuel = Number(value);
      ResultFormatter.raw(
        decodeResult,
        'block_fuel',
        'BLOCK_FUEL',
        'Block Fuel',
        `${blockFuel} pounds`,
        blockFuel,
      );
      return true;
    }
    case 15: {
      // TAXI FUEL: ARINC 702A-5 Att. 7 §7 (PR element 16), 18-field layout;
      // hundreds of pounds, echoed from the REQPER/PQ request of the flight.
      if (length !== 18 || !/^\d{1,3}$/.test(value)) {
        return false;
      }
      const taxi = Number(value) * 100;
      if (taxi > 36100) {
        return false;
      }
      ResultFormatter.raw(
        decodeResult,
        'taxi_fuel',
        'TAXI',
        'Taxi Fuel',
        `${taxi} pounds`,
        taxi,
      );
      return true;
    }
    case 16:
      if (length !== 18 || hundreds === undefined) {
        return false;
      }
      ResultFormatter.raw(
        decodeResult,
        'zero_fuel_weight',
        'ZFW',
        'Zero Fuel Weight',
        `${hundreds} pounds`,
        hundreds,
      );
      return true;
    case 17: {
      if (length !== 18 || !/^\d{1,3}$/.test(value)) {
        return false;
      }
      const cg = Number(value) / 10;
      if (cg > 100) {
        return false;
      }
      ResultFormatter.raw(
        decodeResult,
        'zero_fuel_cg',
        'ZFW_CG',
        'Zero Fuel CG',
        `${cg.toFixed(1)} % MAC`,
        cg,
      );
      return true;
    }
    case 18:
      return length === 19 && decodePerformanceTemperature(decodeResult, value);
    default:
      return false;
  }
}

/**
 * Southwest 737 position report: 21 fields, tested on 3,520 reports (2025-11 to 2026-10). No
 * other airline's POS report on disk has 21 fields.
 *
 * 0 position, 1 last waypoint, 2 time over it, 3 altitude (hundreds of feet), 4 next waypoint,
 * 5 distance to it (nm), 6 ETA there, 7 the waypoint after, 8 outside air temperature, 9 wind
 * (DDDSSS), 10 true airspeed, 11 indicated airspeed, 12 gross weight and 13 fuel on board
 * (hundreds of pounds), 14 origin, 15 destination, 16 destination runway, 17 fuel at
 * destination (hundreds of pounds), 18 ETA at destination, 19 distance to destination (nm),
 * 20 unknown (always 73).
 */
const SOUTHWEST_POSITION_FIELDS = 21;
const SOUTHWEST_TIME = /^([01]\d|2[0-3])[0-5]\d[0-5]\d$/;

/** Matches a field; a blank field is skipped and one that does not match is unknown. */
function southwestField(value: string, pattern: RegExp, unknown: string[]) {
  if (value === '') {
    return undefined;
  }
  const m = value.match(pattern);
  if (!m) {
    unknown.push(value);
    return undefined;
  }
  return m;
}

/**
 * Decodes the 21 fields of the Southwest position report (layout above). A blank field is
 * skipped; a field that does not fit its layout, and field 20, go to the remaining text.
 */
function processSouthwestPosition(decodeResult: DecodeResult, data: string[]) {
  const unknown: string[] = [];
  const field = (i: number, pattern: RegExp) =>
    southwestField(data[i], pattern, unknown);

  const altitude = field(3, /^\d+$/);
  if (altitude) {
    ResultFormatter.altitude(decodeResult, Number(altitude[0]) * 100);
  }
  // distance and ETA are blank on a vectors leg
  processRoute(
    decodeResult,
    data[1],
    field(2, SOUTHWEST_TIME)?.[0] ?? '',
    data[4],
    field(6, SOUTHWEST_TIME)?.[0] ?? '',
    data[7],
  );
  // nm; time to the next waypoint x true airspeed agrees on 97.1% of 3,433 reports
  const next = field(5, /^\d+$/);
  if (next) {
    ResultFormatter.raw(
      decodeResult,
      'next_waypoint_distance',
      'NEXT_DIST',
      'Distance to Next Waypoint',
      `${Number(next[0])} nm`,
      Number(next[0]),
    );
  }
  if (field(8, /^[MP]\d+$/)) {
    ResultFormatter.temperature(decodeResult, data[8]);
  }
  const wind = field(9, /^([0-2]\d\d|3[0-5]\d|360)(\d{3})$/);
  if (wind) {
    ResultFormatter.wind(decodeResult, Number(wind[1]), Number(wind[2]));
  }
  // the true airspeed worked out from field 11, the altitude and the temperature is within
  // 5 kt of field 10 on 95.1% of 3,448 reports
  const tas = field(10, /^(\d+)K$/);
  if (tas) {
    ResultFormatter.airspeed(decodeResult, Number(tas[1]));
  }
  const ias = field(11, /^(\d+)K$/);
  if (ias) {
    ResultFormatter.indicatedAirspeed(decodeResult, Number(ias[1]));
  }
  // gross weight less fuel on board stays under each 737 type's maximum zero fuel weight
  const weight = field(12, /^\d+$/);
  if (weight) {
    ResultFormatter.grossWeight(decodeResult, Number(weight[0]) * 100);
  }
  const fuel = field(13, /^\d+$/);
  if (fuel) {
    ResultFormatter.currentFuel(decodeResult, Number(fuel[0]) * 100);
  }
  if (field(14, /^[A-Z]{4}$/)) {
    ResultFormatter.departureAirport(decodeResult, data[14]);
  }
  if (field(15, /^[A-Z]{4}$/)) {
    ResultFormatter.arrivalAirport(decodeResult, data[15]);
  }
  // blank until a runway is entered; then the same as the route's (1,170 of 1,170)
  if (field(16, /^\d{1,2}[A-Z]?$/)) {
    ResultFormatter.arrivalRunway(decodeResult, data[16]);
  }
  // fuel on board less this, over the distance to go, is 10.5 to 12.1 lb a nm (median by type)
  const destinationFuel = field(17, /^\d+$/);
  if (destinationFuel) {
    ResultFormatter.raw(
      decodeResult,
      'destination_fuel',
      'DEST_FUEL',
      'Fuel at Destination',
      `${Number(destinationFuel[0]) * 100}`,
      Number(destinationFuel[0]) * 100,
    );
  }
  const eta = field(18, SOUTHWEST_TIME);
  if (eta) {
    ResultFormatter.eta(decodeResult, DateTimeUtils.convertHHMMSSToTod(eta[0]));
  }
  if (
    data[19] !== '' &&
    data[19] !== undefined &&
    !destinationDistance(decodeResult, data[19])
  ) {
    unknown.push(data[19]);
  }
  if (data[20] !== '' && !reportStimulus(decodeResult, data[20])) {
    unknown.push(data[20]);
  }
  if (unknown.length > 0) {
    ResultFormatter.unknownArr(decodeResult, unknown);
  }
}

function processDateCode(decodeResult: DecodeResult, data: string[]) {
  if (data.length === 1) {
    // noop?
  } else if (data.length === 2) {
    let time = DateTimeUtils.convertDateTimeToEpoch(data[1], data[0]); // HHMMSS
    if (Number.isNaN(time)) {
      // convert DDMMYY to MMDDYY - TODO figure out a better way to determine
      const date =
        data[0].substring(2, 4) +
        data[0].substring(0, 2) +
        data[0].substring(4, 6);
      time = DateTimeUtils.convertDateTimeToEpoch(data[1], date);
    }

    decodeResult.raw.message_timestamp = time;
  }
}

function processWeatherQuery(decodeResult: DecodeResult, data: string[]) {
  if (data.length !== 2) {
    ResultFormatter.unknown(decodeResult, data.join(':'), 'WQ/');
    return;
  }

  const alts = data[0].split('.');
  const route = data[1].split('.');

  ResultFormatter.requestedAltitudes(
    decodeResult,
    alts.map((a) => parseInt(a, 10) * 100),
  );

  const waypoints = route.map((wp) => {
    return { name: wp };
  });
  ResultFormatter.route(decodeResult, { waypoints: waypoints });
}

function processRoute(
  decodeResult: DecodeResult,
  last: string,
  time: string,
  next: string,
  eta: string,
  then?: string,
  date?: string,
) {
  const lastTime = date
    ? DateTimeUtils.convertDateTimeToEpoch(time, date)
    : DateTimeUtils.convertHHMMSSToTod(time);
  const nextTime = date
    ? DateTimeUtils.convertDateTimeToEpoch(eta, date)
    : DateTimeUtils.convertHHMMSSToTod(eta);

  const lastWaypoint = RouteUtils.getWaypoint(last);
  lastWaypoint.time = lastTime;

  const nextWaypoint = RouteUtils.getWaypoint(next);
  nextWaypoint.time = nextTime;

  const thenWaypoint = RouteUtils.getWaypoint(then || '?');

  const waypoints: Waypoint[] = [lastWaypoint, nextWaypoint, thenWaypoint];
  ResultFormatter.route(decodeResult, { waypoints: waypoints });
}

function processWindData(decodeResult: DecodeResult, message: string) {
  const wind = [] as Wind[];

  const flightLevel = Number(message.slice(0, 3));
  const fields = message.slice(4).split('.'); // strip off altitude and comma
  fields.forEach((field) => {
    if (field.length < 4) {
      // probably need a more robust check to determine to skip
      return;
    }
    const data = field.split(',');
    if (data.length < 2) {
      // no wind data after the waypoint: keep the field as unparsed rather than throw
      ResultFormatter.unknownArr(decodeResult, data);
      return;
    }
    const waypoint = { name: data[0] };
    const windData = data[1];
    const windDirection = parseInt(windData.slice(0, 3), 10);
    const windSpeed = parseInt(windData.slice(3), 10);

    if (data.length === 3) {
      const tempData = data[2];
      const tempFlightLevel = Number(tempData.slice(0, 3));
      const tempString = tempData.slice(3);
      const tempDegrees =
        Number(tempString.substring(1)) *
        (tempString.charAt(0) === 'M' ? -1 : 1);
      wind.push({
        waypoint: waypoint,
        flightLevel: flightLevel,
        windDirection: windDirection,
        windSpeed: windSpeed,
        temperature: {
          flightLevel: tempFlightLevel,
          degreesC: tempDegrees,
        },
      });
    } else {
      wind.push({
        waypoint: waypoint,
        flightLevel: flightLevel,
        windDirection: windDirection,
        windSpeed: windSpeed,
      });
    }
  });

  // PWI sends one /WD per flight level: keep them all.
  const earlier = decodeResult.raw.wind_data ?? [];
  ResultFormatter.windData(decodeResult, wind);
  decodeResult.raw.wind_data = [...earlier, ...wind];
}

/**
 * Processes /RW on LDI (takeoff data) reports:
 * `RW<runway>,<fields>.<runway>,<fields>...:<airport>,<QNH>,...`.
 *
 * Each runway's fields keep their positions across the airlines seen:
 * 0 runway, 8 outside air temperature (`P26`), 10 wind (`DDDSSS`),
 * 16 V1/VR/V2 as three 3-digit speeds (`147150156`). The other fields (takeoff
 * weight and limit candidates, flaps, slope or wind component letters, and
 * field 15, an assumed temperature on some airlines and the same value on
 * every runway on others) are kept in remaining,
 * empty ones dropped. The first runway is also the departure runway. After the
 * `:` come the airport and the QNH (`H1007` hPa, `A2992` inHg).
 */
function processRunway(decodeResult: DecodeResult, data: string[]) {
  const runways: TakeoffRunway[] = [];
  const left: string[] = [];
  for (const part of data[0].split('.')) {
    // a trailing dot leaves an empty piece: not a runway
    if (part === '') continue;
    const f = part.split(',');
    const rw: TakeoffRunway = { runway: f[0] };
    const rest: string[] = [];
    f.forEach((v, i) => {
      if (i === 0 || v === '') return;
      if (i === 8 && /^[MP]\d{1,2}$/.test(v)) {
        const oat = signedPerformanceValue(v);
        if (oat !== undefined && oat >= -60 && oat <= 60) {
          rw.outsideAirTemperature = oat;
          return;
        }
      }
      if (i === 10) {
        const wind = parseWind(v);
        if (wind) {
          rw.windDirection = wind.direction;
          rw.windSpeed = wind.speed;
          return;
        }
      }
      if (i === 16) {
        const m = /^(\d{3})(\d{3})(\d{3})$/.exec(v);
        const [v1, vr, v2] = m ? [m[1], m[2], m[3]].map(Number) : [];
        if (m && v1 <= vr && vr <= v2 && v1 >= 80 && v2 <= 220) {
          Object.assign(rw, { v1, vr, v2 });
          return;
        }
      }
      rest.push(v);
    });
    runways.push(rw);
    if (rest.length > 0) left.push(rest.join(','));
  }

  if (runways.length === 0) {
    ResultFormatter.unknownArr(decodeResult, data, ':');
    return;
  }
  ResultFormatter.departureRunway(decodeResult, runways[0].runway);
  ResultFormatter.raw(
    decodeResult,
    'takeoff_runways',
    'TO_DATA',
    'Takeoff Data',
    runways.map(takeoffRunwayText).join('; '),
    runways,
  );
  if (left.length > 0) {
    ResultFormatter.unknownArr(decodeResult, left, '.');
  }
  if (data[1]) {
    const airport = data[1].split(',');
    if (airport[0] !== '') {
      ResultFormatter.departureAirport(decodeResult, airport[0]);
    }
    const extra = airport.slice(1);
    const qnh = /^([HA])(\d{4})$/.exec(extra[0] ?? '');
    const hpa = qnh?.[1] === 'H';
    const sent = Number(qnh?.[2]);
    // H 850-1100 hPa, A 25.00-32.50 inHg; anything else stays in remaining
    if (
      qnh &&
      (hpa ? sent >= 850 && sent <= 1100 : sent >= 2500 && sent <= 3250)
    ) {
      const value = hpa ? sent : sent / 100;
      ResultFormatter.raw(
        decodeResult,
        'qnh',
        'QNH',
        'QNH',
        hpa ? `${value} hPa` : `${value.toFixed(2)} inHg`,
        { value, unit: hpa ? 'hPa' : 'inHg' },
      );
      extra.shift();
    }
    if (extra.some((v) => v !== '')) {
      ResultFormatter.unknownArr(decodeResult, extra, ',');
    }
  }
  if (data.length > 2) {
    ResultFormatter.unknownArr(decodeResult, data.slice(2), ':');
  }
}

function takeoffRunwayText(rw: TakeoffRunway): string {
  const parts = [rw.runway];
  if (rw.v1 !== undefined) parts.push(`V1 ${rw.v1} VR ${rw.vr} V2 ${rw.v2}`);
  if (rw.windDirection !== undefined)
    parts.push(`wind ${rw.windDirection}° at ${rw.windSpeed}kt`);
  if (rw.outsideAirTemperature !== undefined)
    parts.push(`OAT ${rw.outsideAirTemperature}°C`);
  return parts.join(', ');
}
function processSummary(decodeResult: DecodeResult, data: string[]) {
  if (data.length !== 11) {
    return ResultFormatter.unknown(decodeResult, data.join(','), 'SM/');
  }

  ResultFormatter.engineStart(
    decodeResult,
    DateTimeUtils.convertDayTimeToTod(data[0]),
  );
  ResultFormatter.startFuel(decodeResult, 100 * parseInt(data[1], 10));
  ResultFormatter.engineStop(
    decodeResult,
    DateTimeUtils.convertDayTimeToTod(data[2]),
  );
  ResultFormatter.out(decodeResult, DateTimeUtils.convertDayTimeToTod(data[3]));
  ResultFormatter.outFuel(decodeResult, 100 * parseInt(data[4], 10));
  ResultFormatter.off(decodeResult, DateTimeUtils.convertDayTimeToTod(data[5]));
  ResultFormatter.offFuel(decodeResult, 100 * parseInt(data[6], 10));
  ResultFormatter.on(decodeResult, DateTimeUtils.convertDayTimeToTod(data[7]));
  ResultFormatter.onFuel(decodeResult, 100 * parseInt(data[8], 10));
  ResultFormatter.in(decodeResult, DateTimeUtils.convertDayTimeToTod(data[9]));
  ResultFormatter.inFuel(decodeResult, 100 * parseInt(data[10], 10));
}

// CRC-16/IBM-SDLC but nibbles are reversed
function crc16IbmSdlcRev(data: string): number {
  let crc = 0xffff;
  const bytes = asciiStringToBytes(data);

  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) {
      if ((crc & 0x0001) !== 0) {
        crc = (crc >>> 1) ^ 0x8408;
      } else {
        crc = crc >>> 1;
      }
    }
  }
  crc = (crc ^ 0xffff) & 0xffff;

  const nibble1 = (crc >> 12) & 0xf;
  const nibble2 = (crc >> 8) & 0xf;
  const nibble3 = (crc >> 4) & 0xf;
  const nibble4 = crc & 0xf;

  return (nibble4 << 12) | (nibble3 << 8) | (nibble2 << 4) | nibble1;
}

/**
 * Calculates the CRC-16/GENIBUS checksum for a given Uint8Array.
 * @param data The input data as a byte array.
 * @returns The 16-bit checksum as a number.
 */
function crc16Genibus(data: string): number {
  let crc = 0xffff;
  const polynomial = 0x1021;

  const bytes = asciiStringToBytes(data);

  for (const byte of bytes) {
    crc ^= byte << 8;

    for (let i = 0; i < 8; i++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ polynomial) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }

  return (crc ^ 0xffff) & 0xffff;
}
function processMessageReference(decodeResult: DecodeResult, data: string[]) {
  if (data.length !== 2) {
    ResultFormatter.unknown(decodeResult, data.join(','), '/MR');
    return;
  }

  ResultFormatter.sequenceNumber(decodeResult, parseInt(data[0], 10));
  if (data[1] !== '') {
    ResultFormatter.sequenceResponse(decodeResult, parseInt(data[1], 10));
  }
}

/**
 * Wind and speed fields at the end of a 9-field /PS position (military AMC reports):
 * - wind as `ddds`, `dddss` or `dddsss` (direction in degrees, speed in knots), e.g. `208018`;
 * - speed as `T<tas>`, `MT<tas>` or `M<mach * 1000>T<tas>`, e.g. `T302`, `MT250` or `M800T460`
 *   (`M` with no digits is the `MT<tas>` form, which carries no Mach number).
 * A Mach number outside 0.3-1.0 is treated as unreadable. Anything else stays in the remaining text.
 */
function processWindAndSpeed(
  decodeResult: DecodeResult,
  wind: string,
  speed: string,
) {
  const windMatch = /^([0-2]\d\d|3[0-5]\d|360)(\d{1,3})$/.exec(wind);
  if (windMatch) {
    ResultFormatter.wind(
      decodeResult,
      Number(windMatch[1]),
      Number(windMatch[2]),
    );
  } else if (wind !== '') {
    ResultFormatter.unknown(decodeResult, wind);
  }
  const speedMatch = /^(?:M(\d{3})?)?T(\d{3})$/.exec(speed);
  const mach = speedMatch?.[1] ? Number(speedMatch[1]) / 1000 : undefined;
  if (speedMatch && (mach === undefined || (mach >= 0.3 && mach <= 1.0))) {
    if (speedMatch[1]) {
      ResultFormatter.mach(decodeResult, mach as number);
    }
    ResultFormatter.airspeed(decodeResult, Number(speedMatch[2]));
  } else if (speed !== '') {
    ResultFormatter.unknown(decodeResult, speed);
  }
}

/** /LL, a position as N12345E123456 (degrees and decimal minutes) */
function processLatLon(decodeResult: DecodeResult, data: string) {
  // [NS]DDMMm[EW]DDDMMm: degrees, whole minutes and tenths of a minute
  const m = /^[NS](\d{2})(\d{2})\d[EW](\d{3})(\d{2})\d$/.exec(data);
  const inRange =
    m !== null &&
    Number(m[2]) < 60 &&
    Number(m[4]) < 60 &&
    Number(m[1]) <= 90 &&
    Number(m[3]) <= 180 &&
    (Number(m[1]) < 90 || data.substring(3, 6) === '000') &&
    (Number(m[3]) < 180 || data.substring(10, 13) === '000');
  const position = inRange
    ? CoordinateUtils.decodeStringCoordinatesDecimalMinutes(data)
    : undefined;
  if (
    position &&
    Number.isFinite(position.latitude) &&
    Number.isFinite(position.longitude)
  ) {
    ResultFormatter.position(decodeResult, position);
  } else {
    ResultFormatter.unknown(decodeResult, 'LL' + data, '/');
  }
}

/** DDHHMM to a day of the month and a time of day in seconds */
function parseDayTime(value: string): { day: number; tod: number } | undefined {
  if (!/^\d{6}$/.test(value)) {
    return undefined;
  }
  const day = Number(value.substring(0, 2));
  const hour = Number(value.substring(2, 4));
  const minute = Number(value.substring(4, 6));
  if (day < 1 || day > 31 || hour > 23 || minute > 59) {
    return undefined;
  }
  return {
    day,
    tod: DateTimeUtils.convertHHMMSSToTod(value.substring(2) + '00'),
  };
}

/** /OF<DDHHMM>, the takeoff (wheels off) time */
function processOffEvent(decodeResult: DecodeResult, data: string) {
  const off = parseDayTime(data);
  if (!off) {
    ResultFormatter.unknown(decodeResult, 'OF' + data, '/');
    return;
  }
  ResultFormatter.day(decodeResult, off.day);
  ResultFormatter.off(decodeResult, off.tod);
}

/** /ON<DDHHMM>, the landing (wheels on) time */
function processOnEvent(decodeResult: DecodeResult, data: string) {
  const on = parseDayTime(data);
  if (!on) {
    ResultFormatter.unknown(decodeResult, 'ON' + data, '/');
    return;
  }
  ResultFormatter.day(decodeResult, on.day);
  ResultFormatter.on(decodeResult, on.tod);
}

/**
 * /IN<DDHHMM>,<value>, the in-gate time. What the second value is (16 in one sample, empty in
 * another) is not known, so it stays in the remaining text.
 */
function processInEvent(decodeResult: DecodeResult, data: string[]) {
  const time = parseDayTime(data[0]);
  if (!time) {
    ResultFormatter.unknown(decodeResult, 'IN' + data.join(','), '/');
    return;
  }
  ResultFormatter.day(decodeResult, time.day);
  ResultFormatter.in(decodeResult, time.tod);
  if (data.slice(1).some((v) => v !== '')) {
    ResultFormatter.unknown(decodeResult, data.slice(1).join(','), '/IN');
  }
}

/**
 * /WX<DDHHMM>,<code>,<station>,,,,..., a military weather request (REQWXR). Only the station is
 * decoded: the time and the code (2 in every sample) are left in the remaining text, as are any
 * of the empty slots that are filled in.
 */
function processWeatherRequest(decodeResult: DecodeResult, data: string[]) {
  const station = data[2] ?? '';
  if (!/^[A-Z][A-Z0-9]{3}$/.test(station)) {
    ResultFormatter.unknown(decodeResult, 'WX' + data.join(','), '/');
    return;
  }
  ResultFormatter.raw(
    decodeResult,
    'weather_station',
    'WX_STN',
    'Weather Station',
    station,
  );
  const rest = [data[0], data[1], ...data.slice(3).filter((v) => v !== '')];
  ResultFormatter.unknown(decodeResult, 'WX' + rest.join(','), '/');
}

/**
 * /OT<DDHHMM>,<DDHHMM>,<fuel>, the out-of-gate time and the fuel on board then. The second
 * time is earlier than the first by a few minutes in the samples seen and is not decoded.
 */
function processOutEvent(decodeResult: DecodeResult, data: string[]) {
  const out = parseDayTime(data[0]);
  if (!out) {
    ResultFormatter.unknown(decodeResult, 'OT' + data.join(','), '/');
    return;
  }
  ResultFormatter.day(decodeResult, out.day);
  ResultFormatter.out(decodeResult, out.tod);
  // everything after the out time that is not decoded stays in the remaining text
  const rest: string[] = [];
  if (data.length > 1 && data[1] !== '') {
    rest.push(data[1]);
  }
  if (data.length > 2) {
    if (/^\d+$/.test(data[2])) {
      ResultFormatter.outFuel(decodeResult, Number(data[2]));
    } else if (data[2] !== '') {
      rest.push(data[2]);
    }
  }
  rest.push(...data.slice(3).filter((v) => v !== ''));
  if (rest.length > 0) {
    ResultFormatter.unknown(decodeResult, 'OT' + rest.join(','), '/');
  }
}

/**
 * /MT<station>,<HHMM>,<report>, weather text sent in answer to a weather request (WXR),
 * e.g. `MTKADW,0357,TAF KADW 210357Z VRB06KT 9999 FEW250 ...`. The text is usually a METAR
 * or TAF; anything else is kept with type `UNKNOWN`.
 */
function processWeatherReport(decodeResult: DecodeResult, data: string) {
  const match = /^([A-Z0-9]{4}),([01]\d|2[0-3])([0-5]\d),(.*)$/s.exec(data);
  if (!match) {
    ResultFormatter.unknown(decodeResult, 'MT' + data, '/');
    return;
  }
  const [, station, hh, mm, text] = match;
  const time = hh + mm;
  const report = text.trim();
  let type: WeatherReport['type'] = 'UNKNOWN';
  if (/^TAF\b/.test(report)) {
    type = 'TAF';
  } else if (
    /^(?:(?:METAR|SPECI)\s+)?[A-Z][A-Z0-9]{3}\s+\d{6}Z\b/.test(report)
  ) {
    type = 'METAR';
  }
  const labels: Record<WeatherReport['type'], string> = {
    TAF: 'Terminal Aerodrome Forecast',
    METAR: 'Weather Observation',
    UNKNOWN: 'Weather Text',
  };
  const weather: WeatherReport = { station, time, type, report };
  ResultFormatter.raw(
    decodeResult,
    'weather_station',
    'WX_STN',
    'Weather Station',
    station,
  );
  ResultFormatter.raw(
    decodeResult,
    'weather_report',
    'WX',
    labels[type],
    report,
    weather,
  );
}
